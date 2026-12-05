import { buildPropagationPair, createPropagationClient, supportsPropagationBand } from '../propagation.js?v=6.3.72';
import { isDxccOpportunity } from './opportunities-model.js?v=6.3.72';

export function coordinatesToGrid(lat, lon) {
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) return '';
  // Convert east-positive longitude and north-positive latitude to six-character Maidenhead.
  const x = Math.min(4319, Math.floor((lon + 180) * 12));
  const y = Math.min(4319, Math.floor((lat + 90) * 24));
  const letter = n => String.fromCharCode(65 + n);
  return letter(Math.floor(x / 240)) + letter(Math.floor(y / 240))
    + Math.floor(x % 240 / 24) + Math.floor(y % 240 / 24)
    + letter(x % 24) + letter(y % 24);
}

function missingTransmitter(value, call) {
  return value?.error === call + ': no SH6 location' || value?.error === call + ': invalid Maidenhead grid';
}

export async function calculateOpportunityPropagation(candidates, {
  station, resolveDxcc, client = createPropagationClient(), signal, onProgress
} = {}) {
  signal?.throwIfAborted();
  const results = new Map();
  const tasks = [];
  const fallbackTasks = [];
  const locations = new Map();
  let total = 0;
  let done = 0;

  function countryLocation(row) {
    if (!locations.has(row.key)) {
      const entity = resolveDxcc?.(row);
      const grid = coordinatesToGrid(entity?.lat, entity?.lon);
      locations.set(row.key, grid && entity.prefix ? { call: entity.prefix, grid } : null);
    }
    return locations.get(row.key);
  }

  function buildTask(row, observation, estimate) {
    const call = String(observation.call || '').trim().toUpperCase();
    const location = estimate ? countryLocation(row) : null;
    if (estimate && !location) return { error: 'DXCC location unavailable' };
    const band = observation.band || row.band;
    const qso = {
      call: location?.call || call, grid: location?.grid || observation.grid, ts: observation.ts, band,
      mode: observation.mode, freq: observation.frequencyKHz > 0 ? observation.frequencyKHz / 1000 : null
    };
    const built = buildPropagationPair(qso, station);
    if (built.error) return { error: built.error.startsWith('SondaML covers') ? 'Model unavailable' : built.error };
    if (!built.pair.mode) return { error: 'Mode has no calibrated reception percentage' };
    return { row, observation, call, pair: built.pair, estimate };
  }

  for (const row of candidates) {
    if (!isDxccOpportunity(row)) continue;
    const observations = row.observations || [];
    const result = { probability: null, best: null, count: observations.length, evaluated: 0, retryError: null, reason: 'No timestamped observation' };
    results.set(row.key, result);
    total += observations.length;
    if (!supportsPropagationBand(row.band) && row.band && row.band !== 'UNKNOWN' &&
        !observations.some(observation => supportsPropagationBand(observation.band))) {
      result.reason = 'Model unavailable';
      done += observations.length;
      continue;
    }
    for (const observation of observations) {
      if (!Number.isFinite(observation.ts)) { done++; continue; }
      const task = buildTask(row, observation, !observation.call);
      if (task.error) { result.reason = task.error; done++; }
      else tasks.push(task);
    }
  }

  function finish(task, value) {
    const result = results.get(task.row.key);
    if (value.error && (!value.result || /service unavailable|lookup unavailable|request deadline/i.test(value.error))) {
      result.retryError = value.error;
    }
    if (Number.isFinite(value.probability)) {
      result.evaluated++;
      if (result.best === null || value.probability > result.probability) {
        result.probability = value.probability;
        result.reason = '';
        result.best = {
          call: task.call || task.pair.tx, source: task.observation.source, ts: task.observation.ts,
          frequencyKHz: task.pair.frequency_khz ?? null, band: task.observation.band || task.row.band,
          mode: task.pair.mode, grid: value.result?.tx?.grid || task.pair.tx_grid || '',
          receiver: task.pair.rx, locationSource: task.estimate ? 'DXCC location estimate'
            : task.pair.tx_grid ? 'Logged grid' : 'Callsign lookup'
        };
      }
    } else if (!result.best) {
      result.reason = value.error || 'Mode has no calibrated reception percentage';
    }
    done++;
    if (done % 128 === 0 || done === total) onProgress?.({ done, total });
  }

  async function run(batch, canRetry) {
    if (!batch.length) return;
    await client.predict(batch.map(task => task.pair), { signal, onResult(index, value) {
      const task = batch[index];
      if (canRetry && !task.estimate && missingTransmitter(value, task.pair.tx)) {
        const fallback = buildTask(task.row, task.observation, true);
        if (!fallback.error) { fallbackTasks.push(fallback); return; }
      }
      finish(task, value);
    } });
    signal?.throwIfAborted();
  }

  onProgress?.({ done, total });
  await run(tasks, true);
  await run(fallbackTasks, false);
  return results;
}
