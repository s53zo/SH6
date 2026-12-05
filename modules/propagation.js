const endpoint = 'https://azure.s53m.com/sondaml/v1/predict';
const bands = new Set(['80m', '60m', '40m', '30m', '20m', '17m', '15m', '12m', '10m']);
const modes = new Set(['CW', 'RTTY', 'FT8', 'FT4', 'PSK', 'USB', 'LSB']);
const gridPattern = /^[A-R]{2}\d{2}(?:[A-X]{2}(?:\d{2})?)?$/i;
const callPattern = /^[A-Z0-9]+(?:\/[A-Z0-9]+)*$/;

function firstGrid(...values) {
  return values.map(value => String(value || '').trim().toUpperCase()).find(value => gridPattern.test(value));
}

export function supportsPropagationBand(band) {
  return bands.has(String(band || '').trim().toLowerCase());
}

export function buildPropagationPair(qso, { stationCall, stationGrid } = {}, reverse = false) {
  const local = String(qso?.raw?.STATION_CALLSIGN || stationCall || '').trim().toUpperCase();
  const remote = String(qso?.call || '').trim().toUpperCase();
  if (![local, remote].every(call => call.length <= 32 && callPattern.test(call))) {
    return { error: 'A valid callsign is required at both ends of the path.' };
  }
  if (!Number.isFinite(qso.ts) || qso.ts > Date.now() || !Number.isFinite(new Date(qso.ts).getTime())) {
    return { error: 'A past QSO date and time are required.' };
  }
  const band = String(qso.band || '').trim().toLowerCase();
  if (!supportsPropagationBand(band)) return { error: 'SondaML covers 80, 60, 40, 30, 20, 17, 15, 12 and 10 metres.' };
  const [date, time] = new Date(qso.ts).toISOString().split('T');
  const at = date.split('-').reverse().join('/') + ' ' + time.slice(0, 5);
  const localGrid = firstGrid(qso.raw?.MY_GRIDSQUARE, qso.myGrid, stationGrid);
  const remoteGrid = firstGrid(qso.raw?.GRIDSQUARE, qso.raw?.RECEIVED_WWL, qso.grid);
  const pair = { tx: reverse ? local : remote, rx: reverse ? remote : local, at };
  const [txGrid, rxGrid] = reverse ? [localGrid, remoteGrid] : [remoteGrid, localGrid];
  if (txGrid) pair.tx_grid = txGrid;
  if (rxGrid) pair.rx_grid = rxGrid;
  if (Number.isFinite(qso.freq) && qso.freq > 0) pair.frequency_khz = Number((qso.freq * 1000).toFixed(6));
  else pair.band = band;
  const mode = [qso.raw?.SUBMODE, qso.raw?.MODE, qso.mode]
    .map(value => String(value || '').trim().toUpperCase()).find(value => modes.has(value));
  if (mode) pair.mode = mode;
  return { pair };
}

function pause(ms, signal) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener('abort', abort, { once: true });
  });
}

function retryDelay(header, attempt) {
  const seconds = Number(header);
  if (header != null && Number.isFinite(seconds)) return Math.max(1000, seconds * 1000);
  const retryAt = Date.parse(header);
  return Number.isFinite(retryAt) ? Math.max(1000, retryAt - Date.now()) : 1000 * (2 ** attempt);
}

function predictionValue(data, result) {
  if (result?.error) return { error: String(result.error), result };
  const first = result?.predictions?.[0];
  if (!first) return { error: 'SondaML returned no prediction for this QSO.' };
  const probability = first.mode_assessment?.probability;
  const weather = {};
  for (const prediction of result.predictions) {
    const id = prediction.weather_id;
    if (id && Object.hasOwn(data.weather || {}, id)) weather[id] = data.weather[id];
  }
  return {
    result, model: data.model, upstream_revision: data.upstream_revision, weather,
    probability: Number.isFinite(probability) && probability >= 0 && probability <= 1 ? probability : null
  };
}

export function createPropagationClient({ fetchImpl = globalThis.fetch } = {}) {
  // One batch at a time leaves capacity on the public service. Separate predict()
  // jobs (e.g. opening a reverse path) can interleave between archive batches.
  const cache = new Map();
  let queue = Promise.resolve();
  let nextRequestAt = 0;

  async function fetchBatch(entries, signal) {
    const body = JSON.stringify({ pairs: entries.map(({ pair }, i) => ({ ...pair, id: String(i) })) });
    for (let attempt = 0; ; attempt++) {
      const remaining = nextRequestAt - Date.now();
      if (remaining > 0) await pause(remaining, signal);
      signal?.throwIfAborted();
      const timeout = AbortSignal.timeout(105000);
      const response = await fetchImpl(endpoint, {
        method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
        body, signal: signal ? AbortSignal.any([signal, timeout]) : timeout
      });
      if (response.status === 429) {
        nextRequestAt = Date.now() + retryDelay(response.headers.get('Retry-After'), attempt);
        if (attempt < 3) continue;
      }
      if (!response.ok) throw new Error('SondaML request failed (HTTP ' + response.status + ').');
      const data = await response.json();
      if (!Array.isArray(data?.results)) throw new Error('Invalid SondaML response.');
      return data;
    }
  }

  async function predict(pairs, { onResult, signal } = {}) {
    const values = Array(pairs.length);
    const unique = new Map();
    function publish(entry, value) {
      for (const i of entry.indices) {
        values[i] = value;
        onResult?.(i, value);
      }
    }
    signal?.throwIfAborted();
    pairs.forEach((pair, i) => {
      const key = JSON.stringify(pair);
      if (cache.has(key)) publish({ indices: [i] }, cache.get(key));
      else if (unique.has(key)) unique.get(key).indices.push(i);
      else unique.set(key, { key, pair, indices: [i] });
    });
    const entries = Array.from(unique.values());
    let offset = 0;
    while (offset < entries.length) {
      signal?.throwIfAborted();
      const batch = [], dates = new Set();
      while (offset < entries.length && batch.length < 1000) {
        const entry = entries[offset];
        const date = entry.pair.at.slice(0, 10);
        if (dates.size === 2 && !dates.has(date)) break;
        dates.add(date);
        batch.push(entry);
        offset++;
      }
      const run = queue.then(async () => {
        signal?.throwIfAborted();
        const needed = batch.filter(entry => !cache.has(entry.key));
        const loaded = new Map();
        if (needed.length) {
          const data = await fetchBatch(needed, signal);
          for (let i = 0; i < needed.length; i++) {
            const result = data.results[i];
            const value = result?.id === String(i) ? predictionValue(data, result) : { error: 'Missing SondaML result.' };
            const key = needed[i].key;
            loaded.set(key, value);
            if (!value.error) cache.set(key, value);
          }
        }
        for (const entry of batch) publish(entry, loaded.get(entry.key) || cache.get(entry.key));
      });
      queue = run.catch(() => {});
      try {
        await run;
      } catch (error) {
        signal?.throwIfAborted();
        // A transport failure affects the job. Stop queued work, making every
        // unfinished row retryable on the next explicit request.
        const failed = { error: error?.message || 'SondaML request failed.' };
        for (const entry of [...batch, ...entries.slice(offset)]) publish(entry, failed);
        break;
      }
    }
    return values;
  }
  return { predict };
}
