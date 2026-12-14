export { createSpotMultiplierMapper } from '../multipliers/spot-identity.js';
import { contestDayOrigins } from '../compare/contest-days.js?v=6.9.0';

export function createSpotsDataRuntime(deps = {}) {
  const {
    getState,
    createSpotsState,
    createRbnState,
    getLoadedCompareSlots,
    getMultiplierCandidateCalls,
    mapSpotMultiplierEntities,
    normalizeBandToken,
    parseBandFromFreq,
    normalizeCall,
    runEngineTask,
    updateDataStatus,
    renderActiveReport,
    refreshOperatingStyleSpotAnchors,
    spotsBaseUrl = '',
    rbnProxyUrl = '',
    rbnSummaryOnlyThreshold = 0
  } = deps;

  // Shared by spot reports, integrity review and multiplier evidence in this runtime.
  // Keep successful historical payloads only; cap memory and avoid stale live-day data.
  const historyCache = new Map(), historyInflight = new Map();
  let historyCacheBytes = 0;
  async function cachedHistory(key, load, complete, live = false, inflightKey = key) {
    const cached = historyCache.get(key);
    if (cached && cached.expires > Date.now()) {
      historyCache.delete(key); historyCache.set(key, cached);
      return cached.value;
    }
    if (cached) { historyCache.delete(key); historyCacheBytes -= cached.bytes; }
    if (historyInflight.has(inflightKey)) return historyInflight.get(inflightKey);
    const pending = (async () => {
      const value = await load();
      if (complete(value)) {
        const bytes = (typeof value === 'string' ? value.length : JSON.stringify(value).length) * 2;
        const limit = 64 * 1024 * 1024;
        if (bytes <= limit) {
          const previous = historyCache.get(key);
          if (previous) { historyCache.delete(key); historyCacheBytes -= previous.bytes; }
          while (historyCache.size && (historyCache.size >= 512 || historyCacheBytes + bytes > limit)) {
            const oldest = historyCache.keys().next().value;
            historyCacheBytes -= historyCache.get(oldest).bytes; historyCache.delete(oldest);
          }
          historyCache.set(key, { value, bytes, expires: live ? Date.now() + 60000 : Infinity });
          historyCacheBytes += bytes;
        }
      }
      return value;
    })();
    historyInflight.set(inflightKey, pending);
    try { return await pending; } finally { historyInflight.delete(inflightKey); }
  }

  function getStateSafe() {
    return typeof getState === 'function' ? getState() : null;
  }

  function getWindowSafe() {
    return typeof window !== 'undefined' ? window : globalThis;
  }

  function resolveSlot(slot) {
    if (slot && typeof slot === 'object') return slot;
    return getStateSafe();
  }

  function createSpotsStateSafe(source = 'spots') {
    if (typeof createSpotsState === 'function') return createSpotsState(source);
    return {
      source,
      status: 'idle',
      error: null,
      errors: [],
      stats: null,
      lastWindowKey: null,
      lastCall: null,
      lastCandidateKey: null,
      lastDaysKey: null,
      lastErrorKey: null,
      lastErrorAt: 0,
      lastErrorStatus: null,
      retryAfterMs: 0,
      retryTimer: null,
      inflightKey: null,
      inflightPromise: null,
      windowMinutes: 15,
      bandFilter: [],
      raw: null,
      totalScanned: 0,
      totalOfUs: 0,
      totalByUs: 0,
      capPerSide: null,
      truncatedOfUs: false,
      truncatedByUs: false,
      summaryOnly: false,
      qsoIndex: null,
      qsoCallIndex: null,
      drillBand: '',
      drillHour: null,
      drillContinent: '',
      drillCqZone: '',
      drillItuZone: ''
    };
  }

  function createRbnStateSafe() {
    if (typeof createRbnState === 'function') return createRbnState();
    return createSpotsStateSafe('rbn');
  }

  function getLoadedCompareSlotsSafe() {
    return Array.isArray(getLoadedCompareSlots?.()) ? getLoadedCompareSlots() : [];
  }

  function normalizeBandTokenSafe(value) {
    if (typeof normalizeBandToken === 'function') return normalizeBandToken(value);
    return String(value || '').trim().toUpperCase();
  }

  function parseBandFromFreqSafe(freqMHz) {
    if (typeof parseBandFromFreq === 'function') return parseBandFromFreq(freqMHz);
    return '';
  }

  function normalizeCallSafe(value) {
    if (typeof normalizeCall === 'function') return normalizeCall(value);
    return String(value || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  function runEngineTaskSafe(type, payload = {}) {
    if (typeof runEngineTask === 'function') return runEngineTask(type, payload);
    return Promise.reject(new Error('engine task unavailable'));
  }

  function updateDataStatusSafe() {
    if (typeof updateDataStatus === 'function') updateDataStatus();
  }

  function renderActiveReportSafe() {
    if (typeof renderActiveReport === 'function') renderActiveReport();
  }

  function refreshOperatingStyleSpotAnchorsSafe(slot) {
    if (typeof refreshOperatingStyleSpotAnchors !== 'function') return;
    refreshOperatingStyleSpotAnchors(slot);
  }

  function formatDayOfYear(ts) {
    const d = new Date(ts);
    const start = Date.UTC(d.getUTCFullYear(), 0, 1);
    const day = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - start) / 86400000) + 1;
    return String(day).padStart(3, '0');
  }

  function buildSpotDayList(minTs, maxTs) {
    if (!Number.isFinite(minTs) || !Number.isFinite(maxTs)) return [];
    const days = [];
    const start = Date.UTC(new Date(minTs).getUTCFullYear(), new Date(minTs).getUTCMonth(), new Date(minTs).getUTCDate());
    const end = Date.UTC(new Date(maxTs).getUTCFullYear(), new Date(maxTs).getUTCMonth(), new Date(maxTs).getUTCDate());
    for (let t = start; t <= end; t += 86400000) {
      const d = new Date(t);
      days.push({
        year: d.getUTCFullYear(),
        doy: formatDayOfYear(t)
      });
    }
    return days;
  }

  function formatSpotDayLabel(day) {
    if (!day || !Number.isFinite(day.year)) return '';
    const dayNum = parseInt(day.doy, 10);
    if (!Number.isFinite(dayNum)) return `${day.year}/${day.doy}`;
    const date = new Date(Date.UTC(day.year, 0, 1));
    date.setUTCDate(date.getUTCDate() + dayNum - 1);
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function buildRbnDayList(minTs, maxTs) {
    if (!Number.isFinite(minTs) || !Number.isFinite(maxTs)) return [];
    const days = [];
    const start = Date.UTC(new Date(minTs).getUTCFullYear(), new Date(minTs).getUTCMonth(), new Date(minTs).getUTCDate());
    const end = Date.UTC(new Date(maxTs).getUTCFullYear(), new Date(maxTs).getUTCMonth(), new Date(maxTs).getUTCDate());
    for (let t = start; t <= end; t += 86400000) {
      const d = new Date(t);
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      days.push(`${y}${m}${day}`);
    }
    return days;
  }

  function formatRbnDayLabel(day) {
    const raw = String(day || '');
    if (!/^\d{8}$/.test(raw)) return raw;
    const y = raw.slice(0, 4);
    const m = raw.slice(4, 6);
    const d = raw.slice(6, 8);
    return `${y}-${m}-${d}`;
  }

  function ensureSpotsState(slot) {
    const target = resolveSlot(slot);
    if (!target || typeof target !== 'object') return createSpotsStateSafe();
    if (!target.spotsState) {
      target.spotsState = createSpotsStateSafe();
    }
    return target.spotsState;
  }

  function getSpotsState() {
    return ensureSpotsState(getStateSafe());
  }

  function ensureRbnState(slot) {
    const target = resolveSlot(slot);
    if (!target || typeof target !== 'object') return createRbnStateSafe();
    if (!target.rbnState) {
      target.rbnState = createRbnStateSafe();
    }
    return target.rbnState;
  }

  function getRbnState() {
    return ensureRbnState(getStateSafe());
  }

  function getSpotStateBySource(slot, source) {
    return source === 'rbn' ? ensureRbnState(slot) : ensureSpotsState(slot);
  }

  function selectRbnDaysForSlot(slot, minTs, maxTs) {
    const allDays = buildRbnDayList(minTs, maxTs);
    if (!allDays.length) return [];
    const rbnState = ensureRbnState(slot);
    const selected = Array.isArray(rbnState.selectedDays) ? rbnState.selectedDays : [];
    const valid = selected.filter((day) => allDays.includes(day));
    let out = [];
    if (allDays.length <= 2) {
      out = allDays.slice();
    } else if (valid.length >= 2) {
      out = valid.slice(0, 2);
    } else if (valid.length === 1) {
      out = [valid[0]];
      const next = allDays.find((day) => day !== valid[0]);
      if (next) out.push(next);
    } else {
      out = allDays.slice(0, 2);
    }
    rbnState.selectedDays = out.slice();
    return out;
  }

  function loadSpotsForSource(slot, source) {
    if (source === 'rbn') return loadRbnForCurrentLog(slot);
    return loadSpotsForCurrentLog(slot);
  }

  function buildSpotWindowKey(minTs, maxTs) {
    return `${minTs || 0}-${maxTs || 0}`;
  }

  function resolveSpotDisplayRange(slot = getStateSafe()) {
    const appState = getStateSafe();
    const target = resolveSlot(slot);
    const rangeFor = (entry) => {
      const range = entry?.derived?.timeRange;
      if (range?.minTs == null || range.maxTs == null) return null;
      const start = Number(range.minTs);
      const end = Number(range.maxTs);
      return Number.isFinite(start) && Number.isFinite(end) && start <= end
        ? { id: entry, start, end, contestId: entry.derived.contestMeta?.contestId }
        : null;
    };
    const local = rangeFor(target);
    if (!local) return { minTs: null, maxTs: null };
    let minTs = local.start;
    let maxTs = local.end;
    if (appState?.compareEnabled) {
      const ranges = [local, ...getLoadedCompareSlotsSafe().map(({ slot }) => rangeFor(slot)).filter(Boolean)];
      const origins = contestDayOrigins(ranges);
      for (const range of ranges) {
        if (origins.get(target) !== origins.get(range.id)) continue;
        minTs = Math.min(minTs, range.start);
        maxTs = Math.max(maxTs, range.end);
      }
    }
    return { minTs, maxTs };
  }

  function isSpotWithinDisplayRange(ts, range) {
    if (!Number.isFinite(ts)) return false;
    if (!range || !Number.isFinite(range.minTs) || !Number.isFinite(range.maxTs)) return true;
    return ts >= range.minTs && ts <= range.maxTs;
  }

  function getSpotHeatmapHours(minTs, maxTs) {
    const full = Array.from({ length: 24 }, (_, hour) => hour);
    if (!Number.isFinite(minTs) || !Number.isFinite(maxTs)) return full;
    if ((maxTs - minTs) >= (24 * 3600000 - 1)) return full;
    const startBucket = Math.floor(minTs / 3600000);
    const endBucket = Math.floor(maxTs / 3600000);
    if (!Number.isFinite(startBucket) || !Number.isFinite(endBucket) || endBucket < startBucket) return full;
    const out = [];
    const seen = new Set();
    for (let bucket = startBucket; bucket <= endBucket; bucket += 1) {
      const hour = ((bucket % 24) + 24) % 24;
      if (!seen.has(hour)) {
        seen.add(hour);
        out.push(hour);
      }
    }
    return out.length ? out : full;
  }

  function parseSpotLine(line) {
    const parts = String(line || '').split('^');
    if (parts.length < 6) return null;
    const freqKHz = parseFloat(parts[0]);
    const dxCall = (parts[1] || '').trim().toUpperCase();
    const ts = parseInt(parts[2], 10) * 1000;
    const comment = (parts[3] || '').trim();
    const spotter = (parts[4] || '').trim().toUpperCase();
    if (!dxCall || !spotter || !Number.isFinite(ts)) return null;
    const freqMHz = Number.isFinite(freqKHz) ? freqKHz / 1000 : null;
    const band = freqMHz ? normalizeBandTokenSafe(parseBandFromFreqSafe(freqMHz) || '') : '';
    return { dxCall, spotter, ts, freqKHz, freqMHz, band, comment };
  }

  function buildQsoTimeIndex(qsos) {
    const map = new Map();
    (qsos || []).forEach((qso) => {
      if (!Number.isFinite(qso.ts)) return;
      const band = normalizeBandTokenSafe(qso.band || '');
      if (!band) return;
      if (!map.has(band)) map.set(band, []);
      map.get(band).push(qso.ts);
    });
    map.forEach((list) => list.sort((a, b) => a - b));
    return map;
  }

  function buildQsoCallIndex(qsos) {
    const map = new Map();
    (qsos || []).forEach((qso) => {
      if (!Number.isFinite(qso.ts) || !qso.call) return;
      const band = normalizeBandTokenSafe(qso.band || '');
      if (!band) return;
      const call = normalizeCallSafe(qso.call);
      if (!call) return;
      if (!map.has(band)) map.set(band, new Map());
      const bandMap = map.get(band);
      if (!bandMap.has(call)) bandMap.set(call, []);
      bandMap.get(call).push(qso.ts);
    });
    map.forEach((bandMap) => {
      bandMap.forEach((list) => list.sort((a, b) => a - b));
    });
    return map;
  }

  function materializeQsoTimeIndex(entries) {
    return new Map((entries || []).map(([band, list]) => [band, Array.isArray(list) ? list.slice() : []]));
  }

  function materializeQsoCallIndex(entries) {
    return new Map((entries || []).map(([band, bandEntries]) => [
      band,
      new Map((bandEntries || []).map(([call, list]) => [call, Array.isArray(list) ? list.slice() : []]))
    ]));
  }

  async function buildSpotIndexesAsync(qsos) {
    const lite = (qsos || []).map((qso) => ({
      ts: qso?.ts,
      band: qso?.band || '',
      call: qso?.call || ''
    }));
    try {
      const data = await runEngineTaskSafe('spotIndexes', { qsos: lite });
      return {
        qsoIndex: materializeQsoTimeIndex(data?.timeIndexEntries),
        qsoCallIndex: materializeQsoCallIndex(data?.callIndexEntries)
      };
    } catch (err) {
      return {
        qsoIndex: buildQsoTimeIndex(qsos),
        qsoCallIndex: buildQsoCallIndex(qsos)
      };
    }
  }

  function hasQsoWithin(band, ts, index, windowMs) {
    if (!band || !index?.has?.(band)) return false;
    const list = index.get(band);
    let lo = 0;
    let hi = list.length - 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const val = list[mid];
      if (val < ts) lo = mid + 1;
      else if (val > ts) hi = mid - 1;
      else return true;
    }
    const candidates = [];
    if (lo < list.length) candidates.push(list[lo]);
    if (lo - 1 >= 0) candidates.push(list[lo - 1]);
    return candidates.some((time) => Math.abs(time - ts) <= windowMs);
  }

  function hasQsoCallWithin(band, call, ts, index, windowMs) {
    if (!band || !call || !index?.has?.(band)) return false;
    const bandMap = index.get(band);
    const key = normalizeCallSafe(call);
    if (!bandMap || !bandMap.has(key)) return false;
    const list = bandMap.get(key);
    let lo = 0;
    let hi = list.length - 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const val = list[mid];
      if (val < ts) lo = mid + 1;
      else if (val > ts) hi = mid - 1;
      else return true;
    }
    const candidates = [];
    if (lo < list.length) candidates.push(list[lo]);
    if (lo - 1 >= 0) candidates.push(list[lo - 1]);
    return candidates.some((time) => Math.abs(time - ts) <= windowMs);
  }

  function getNearestQsoDeltaMinutes(band, ts, index) {
    if (!band || !index?.has?.(band)) return null;
    const list = index.get(band);
    let lo = 0;
    let hi = list.length - 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const val = list[mid];
      if (val < ts) lo = mid + 1;
      else if (val > ts) hi = mid - 1;
      else return 0;
    }
    const candidates = [];
    if (lo < list.length) candidates.push(list[lo]);
    if (lo - 1 >= 0) candidates.push(list[lo - 1]);
    if (!candidates.length) return null;
    const best = Math.min(...candidates.map((time) => Math.abs(time - ts)));
    return best / 60000;
  }

  function getNearestQsoCallDeltaMinutes(band, call, ts, index) {
    if (!band || !call || !index?.has?.(band)) return null;
    const bandMap = index.get(band);
    const key = normalizeCallSafe(call);
    if (!bandMap || !bandMap.has(key)) return null;
    const list = bandMap.get(key);
    let lo = 0;
    let hi = list.length - 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const val = list[mid];
      if (val < ts) lo = mid + 1;
      else if (val > ts) hi = mid - 1;
      else return 0;
    }
    const candidates = [];
    if (lo < list.length) candidates.push(list[lo]);
    if (lo - 1 >= 0) candidates.push(list[lo - 1]);
    if (!candidates.length) return null;
    const best = Math.min(...candidates.map((time) => Math.abs(time - ts)));
    return best / 60000;
  }

  async function fetchSpotFile(url) {
    const match = String(url).match(/\/(\d{4})\/(\d{3})\.dat/);
    const live = !match || Date.UTC(Number(match[1]), 0, Number(match[2]) + 1) > Date.now();
    return cachedHistory('cluster:' + url, () => fetchSpotFileUncached(url), () => true, live);
  }

  async function fetchSpotFileUncached(url) {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
    if (res.status === 429) {
      const retryAfter = String(res.headers.get('retry-after') || '').trim();
      const retryAfterSeconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : null;
      const err = new Error('Rate limited (HTTP 429).');
      err.status = 429;
      err.retryAfterMs = Number.isFinite(retryAfterSeconds) ? retryAfterSeconds * 1000 : 15000;
      throw err;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!/\.gz$/i.test(url)) return res.text();
    if (typeof DecompressionStream !== 'function') {
      throw new Error('gzip not supported in this browser');
    }
    const buffer = await res.arrayBuffer();
    const ds = new DecompressionStream('gzip');
    const stream = new Response(buffer).body.pipeThrough(ds);
    return new Response(stream).text();
  }

  function formatRbnComment(spot) {
    const parts = [];
    if (Number.isFinite(spot.snr)) parts.push(`SNR ${spot.snr} dB`);
    if (Number.isFinite(spot.speed)) parts.push(`Speed ${spot.speed}`);
    if (spot.mode) parts.push(String(spot.mode).toUpperCase());
    if (spot.txMode && spot.txMode !== spot.mode) parts.push(`TX ${String(spot.txMode).toUpperCase()}`);
    if (spot.spotterRaw && spot.spotterRaw !== spot.spotter) parts.push(`Skimmer ${spot.spotterRaw}`);
    return parts.join(' · ');
  }

  function normalizeRbnSpot(raw) {
    if (!raw) return null;
    const spotterRaw = String(raw.spotterRaw || raw.spotter || '').trim();
    const spotter = normalizeCallSafe(raw.spotter || spotterRaw.replace(/-(?:#|U|[0-9]{1,2})$/i, ''));
    const dxCall = normalizeCallSafe(raw.dxCall || '');
    const ts = Number(raw.ts);
    const freqKHz = raw.freqKHz != null ? Number(raw.freqKHz) : Number(raw.freq);
    const freqMHz = Number.isFinite(raw.freqMHz) ? Number(raw.freqMHz) : (Number.isFinite(freqKHz) ? freqKHz / 1000 : null);
    let band = normalizeBandTokenSafe(raw.band || '');
    if (!band && Number.isFinite(freqMHz)) band = normalizeBandTokenSafe(parseBandFromFreqSafe(freqMHz));
    const snr = raw.snr != null ? Number(raw.snr) : (raw.db != null ? Number(raw.db) : null);
    const speed = raw.speed != null ? Number(raw.speed) : null;
    const mode = raw.mode || '';
    const txMode = raw.txMode || raw.tx_mode || '';
    const spot = {
      spotter,
      spotterRaw,
      dxCall,
      ts: Number.isFinite(ts) ? ts : null,
      freqKHz: Number.isFinite(freqKHz) ? freqKHz : null,
      freqMHz: Number.isFinite(freqMHz) ? freqMHz : null,
      band: band || '',
      mode,
      snr: Number.isFinite(snr) ? snr : null,
      speed: Number.isFinite(speed) ? speed : null,
      txMode
    };
    spot.comment = formatRbnComment(spot);
    return spot;
  }

  // Internal view. Copy records only when returning them to a caller.
  function projectRbnDays(cached, days) {
    if (!days.length || !cached.days.some(day => !days.includes(day))) return cached;
    const data = { ...cached };
    for (const key of ['ofUsSpots', 'byUsSpots']) {
      data[key] = data[key].filter(spot => Number.isFinite(Number(spot.ts))
        && days.includes(new Date(Number(spot.ts)).toISOString().slice(0, 10).replace(/-/g, '')));
    }
    data.days = days.slice();
    data.totalOfUs = data.ofUsSpots.length;
    data.totalByUs = data.byUsSpots.length;
    const signature = s => [s.dxCall, s.spotterRaw || s.spotter, s.ts, s.freqKHz, s.txMode || s.mode].join('|');
    data.total = new Set([...data.ofUsSpots, ...data.byUsSpots].map(signature)).size;
    return data;
  }

  const maxRbnRetries = 3;

  function checkRbnBusy(response, body) {
    const message = String(body?.error || body?.status || '');
    if (![429, 503].includes(response.status) && !/\bbusy\b/i.test(message)) return;
    const hint = response.headers.get('Retry-After')?.trim() || '';
    const delay = /^\d+$/.test(hint) ? Number(hint) * 1000 : Date.parse(hint) - Date.now();
    const error = new Error(message || 'RBN temporarily unavailable (HTTP ' + response.status + ')');
    error.status = response.status;
    error.rbnBusy = true;
    if (Number.isFinite(delay)) error.retryAfterMs = Math.max(1000, delay);
    throw error;
  }

  function rbnRetryDelay(error, attempt) {
    return error.retryAfterMs || 15000 * (2 ** attempt);
  }

  async function retryRbnRequest(load, signal, onProgress) {
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      try {
        return await load();
      } catch (error) {
        if (!error.rbnBusy || attempt >= maxRbnRetries) throw error;
        const delay = rbnRetryDelay(error, attempt);
        signal?.throwIfAborted();
        onProgress?.({retryAt: Date.now() + delay});
        await new Promise((resolve, reject) => {
          const cancel = () => { clearTimeout(timer); reject(signal.reason); };
          const timer = setTimeout(() => {
            signal?.removeEventListener('abort', cancel);
            resolve();
          }, delay);
          signal?.addEventListener('abort', cancel, {once:true});
          if (signal?.aborted) cancel();
        });
        onProgress?.({retryAt: null});
      }
    }
  }

  async function fetchRbnSpots(call, days) {
    const wanted = [...new Set(days || [])].sort();
    const dx = normalizeCallSafe(call);
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const complete = data => !data.notFound && data.byUsIncluded!==false && normalizeCallSafe(data.call) === dx
      && Array.isArray(data.ofUsSpots) && Array.isArray(data.days)
      && wanted.every(day => data.days.includes(day))
      && !data.errors?.length && !data.truncatedOfUs && !data.truncatedByUs;
    const prefix = 'rbn:exact:' + rbnProxyUrl + ':' + dx + ':';
    for (const [key, cached] of historyCache) {
      if (key.startsWith(prefix) && cached.expires > Date.now() && complete(cached.value)) {
        historyCache.delete(key); historyCache.set(key, cached);
        return structuredClone(projectRbnDays(cached.value, wanted));
      }
    }
    const data = await cachedHistory(prefix + wanted.join(','),
      () => fetchRbnSpotsUncached(dx, wanted), complete, !wanted.length || wanted.some(day => day >= today));
    return structuredClone(data);
  }

  // Scope is attached to internal cache values, never to the public API payload.
  // Missing scope denotes full date coverage (subject to the direction flag).
  const rbnCoverage = new WeakMap();
  const rbnSignalIds = new WeakMap();
  let nextRbnSignalId = 0;
  // Same conservative canonical wavelength grammar as the proxy. Its readers
  // retain alternate spellings for SH6's normal frequency/band inference.
  function canonicalRbnBand(band) {
    return band.length <= 12 && /^(?:[1-9]\d*|0)(?:\.\d*[1-9])?(?:M|CM|MM)$/.test(band);
  }

  function rbnFilterMode(mode) {
    switch (String(mode || '').trim().toUpperCase()) {
      case 'CW': return 'CW';
      case 'SSB': case 'USB': case 'LSB': case 'PH': case 'PHONE': case 'AM': case 'FM': return 'SSB';
      case 'RTTY': case 'RY': return 'RTTY';
      default: return '';
    }
  }

  function rbnScope(filters, call) {
    if (!filters) return null;
    const listed = filters.bandsByCall?.[call] || [];
    const unique = [...new Set(listed.map(band => String(band).trim().toUpperCase()))].sort();
    // If any requested band cannot be represented, leave this callsign unrestricted.
    const bands = unique.length <= 32 && unique.every(canonicalRbnBand) ? unique : [];
    const from = Number.isSafeInteger(filters.startTs) ? filters.startTs : null;
    const to = Number.isSafeInteger(filters.endTs) ? filters.endTs : null;
    const mode = rbnFilterMode(filters.mode);
    return bands.length || from !== null || to !== null || mode ? { bands, from, to, mode } : null;
  }

  function coversRbnScope(have, want) {
    if (!have) return true;
    if (!want) return false;
    return (have.from === null || (want.from !== null && have.from <= want.from))
      && (have.to === null || (want.to !== null && have.to >= want.to))
      && (!have.mode || have.mode === want.mode)
      && (!have.bands.length || (want.bands.length > 0 && want.bands.every(band => have.bands.includes(band))));
  }

  function filterRbnResult(data, scope) {
    if (!scope) return data;
    const ofUsSpots = data.ofUsSpots.filter(spot => {
      const ts = Number(spot.ts);
      if (spot.ts != null && spot.ts !== '' && Number.isFinite(ts) && ((scope.from !== null && ts < scope.from) || (scope.to !== null && ts > scope.to))) return false;
      const band = String(spot.band || '').trim().toUpperCase();
      // Keep ambiguous fields for SH6's normal frequency and mode inference.
      if (scope.bands.length && canonicalRbnBand(band) && !scope.bands.includes(band)) return false;
      const mode = rbnFilterMode(spot.txMode || spot.tx_mode);
      return !scope.mode || !mode || mode === scope.mode;
    });
    return { ...data, ofUsSpots, byUsSpots: [], byUsIncluded: false,
      total: ofUsSpots.length, totalOfUs: ofUsSpots.length, totalByUs: 0 };
  }

  async function fetchRbnSpotsBatch(calls, days, {signal,onProgress=()=>{},ofUsOnly=false,filters=null} = {}) {
    const wantedCalls=[...new Set(calls.map(normalizeCallSafe).filter(Boolean))];
    const wantedDays=[...new Set(days || [])].sort();
    if(!wantedDays.length || wantedDays.length>7)throw new Error('RBN batch requires one to seven UTC dates.');
    if (filters && !ofUsOnly) throw new Error('Filtered RBN requests require ofUsOnly.');
    const scopes = new Map(wantedCalls.map(call => [call, rbnScope(filters, call)]));
    // A replacement log can cancel its filtered scan without aborting another consumer's scan.
    const requestSignal = filters ? signal : null;
    if (requestSignal && !rbnSignalIds.has(requestSignal)) rbnSignalIds.set(requestSignal, ++nextRbnSignalId);
    const inflightKey = key => requestSignal ? key + ':signal:' + rbnSignalIds.get(requestSignal) : key;

    function groupParams(group, groupDays) {
      const params = new URLSearchParams({ calls: group.join(','), days: groupDays.join(',') });
      if (ofUsOnly) params.set('ofUsOnly', '1');
      const scope = group.map(call => scopes.get(call)).find(Boolean);
      if (!scope) return params;
      params.set('filterVersion', '1');
      if (scope.from !== null) params.set('from', String(scope.from));
      if (scope.to !== null) params.set('to', String(scope.to));
      if (scope.mode) params.set('txMode', scope.mode);
      const bands = [];
      for (const call of group) {
        const requested = scopes.get(call)?.bands;
        if (requested?.length) bands.push(call + ':' + requested.join(','));
      }
      if (bands.length) params.set('bands', bands.join(';'));
      return params;
    }
    const merged=new Map(wantedCalls.map(call=>[call,{call,byUsIncluded:!ofUsOnly,days:[],ofUsSpots:[],byUsSpots:[],errors:[],total:0,totalOfUs:0,totalByUs:0,truncatedOfUs:false,truncatedByUs:false}]));
    // A count-limited response is incomplete even when HTTP succeeded. Preserve
    // complete calls and retry only truncated calls in smaller bounded groups.
    const readGroup=async(group,groupDays)=>{
      if(signal?.aborted)throw new Error('Cancelled');
      const params = groupParams(group, groupDays);
      const url = rbnProxyUrl + '?' + params;
      const data = await retryRbnRequest(async () => {
        const timeout = AbortSignal.timeout(90000);
        const response = await fetch(url, {cache:'no-store', signal:requestSignal ? AbortSignal.any([requestSignal, timeout]) : timeout});
        checkRbnBusy(response);
        if ([400,404,405].includes(response.status)) return null;
        const body = await response.json().catch(error => { if (response.ok) throw error; return null; });
        checkRbnBusy(response, body);
        if (!response.ok) throw new Error(body?.error || 'HTTP ' + response.status);
        if (!body) throw new Error('Invalid RBN batch response');
        return body;
      }, signal, onProgress);
      // Older batch proxies can return base-call spots or false empty results for portable calls.
      if (data === null || (group.some(dx => /[/-]/.test(dx)) && data.exactCallsigns !== true)) {
        const fallback = new Map();
        for (const dx of group) {
          signal?.throwIfAborted();
          const result = await retryRbnRequest(() => fetchRbnSpotsUncached(dx, groupDays, requestSignal), signal, onProgress);
          fallback.set(dx, filterRbnResult(result, scopes.get(dx)));
        }
        return fallback;
      }
      if(data.batchVersion!==1 || !Array.isArray(data.results))throw new Error('Invalid RBN batch response');
      if (data.filterVersion != null && data.filterVersion !== 1) throw new Error('Unsupported RBN filter response.');
      const results=new Map();
      for(const entry of data.results){
        const dx=normalizeCallSafe(entry.call);
        if(!group.includes(dx) || results.has(dx))throw new Error('Unexpected/duplicate RBN batch callsign');
        if(!Array.isArray(entry.days) || !Array.isArray(entry.errors) || !Array.isArray(entry.ofUsSpots) || !Array.isArray(entry.byUsSpots))throw new Error('Invalid RBN per-call result');
        results.set(dx, entry);
      }
      if(group.some(dx=>!results.has(dx)))throw new Error('RBN batch omitted requested callsigns');
      data.results=[]; // Do not retain replaced truncated payloads during recursive retries.
      const retry=group.filter(dx=>{const r=results.get(dx);return !r.errors.length && groupDays.every(day=>r.days.includes(day)) && (r.truncatedOfUs || (!ofUsOnly && r.truncatedByUs));});
      if(retry.length && group.length>1){
        const budget=Math.max(1,Math.min(100000,Number(data.maxSpots) || 100000)*0.9);
        let parts=[],part=[],weight=0;
        for(const dx of retry){const r=results.get(dx),n=Math.max(1,(Number(r.totalOfUs)||0)+(Number(r.totalByUs)||0));if(part.length && weight+n>budget){parts.push(part);part=[];weight=0;}part.push(dx);weight+=n;}
        if(part.length)parts.push(part);
        // Missing/inaccurate totals must still make every retry strictly smaller.
        if(parts.length===1 && parts[0].length===group.length){const mid=Math.ceil(group.length/2);parts=[group.slice(0,mid),group.slice(mid)];}
        onProgress({retryingCalls:retry.length,total:wantedCalls.length*Math.ceil(wantedDays.length/2)});
        for(const smaller of parts)for(const [dx,result] of await readGroup(smaller,groupDays))results.set(dx,result);
      } else if(retry.length && groupDays.length>1){
        const dx=group[0],pieces=[];
        for(const day of groupDays)pieces.push((await readGroup([dx],[day])).get(dx));
        const combined={call:dx,byUsIncluded:!ofUsOnly,days:[],ofUsSpots:[],byUsSpots:[],errors:[],total:0,totalOfUs:0,totalByUs:0,truncatedOfUs:false,truncatedByUs:false};
        for(const piece of pieces){for(const key of ['days','ofUsSpots','byUsSpots','errors'])for(const value of piece[key])combined[key].push(value);for(const key of ['total','totalOfUs','totalByUs'])combined[key]+=Number(piece[key])||0;if(piece.notFound)combined.notFound=true;combined.truncatedOfUs ||= Boolean(piece.truncatedOfUs);combined.truncatedByUs ||= Boolean(piece.truncatedByUs);}
        results.set(dx,combined);
      }
      // A server without the filter-version acknowledgement returned whole-day data.
      // Keep its truncation flags through all recovery attempts before narrowing it.
      if (params.has('filterVersion') && data.filterVersion !== 1) {
        for (const [call, result] of results) results.set(call, filterRbnResult(result, scopes.get(call)));
      }
      return results;
    };
    let completed=0;
    for(let dayIndex=0;dayIndex<wantedDays.length;dayIndex+=2) {
      if(signal?.aborted)throw new Error('Cancelled');
      const groupDays=wantedDays.slice(dayIndex,dayIndex+2),pendingCalls=[];
      const keyFor = dx => {
        const base = 'rbn:exact:' + rbnProxyUrl + ':' + dx + ':' + groupDays.join(',') + (ofUsOnly ? ':ofUs' : '');
        const scope = scopes.get(dx);
        return scope ? base + ':' + JSON.stringify(scope) : base;
      };
      for(const dx of wantedCalls) {
        const prefix='rbn:exact:'+rbnProxyUrl+':'+dx+':';
        const cached=[...historyCache].find(([key,c])=>key.startsWith(prefix) && c.expires>Date.now() && (ofUsOnly || c.value.byUsIncluded!==false) && coversRbnScope(rbnCoverage.get(c.value), scopes.get(dx)) && groupDays.every(d=>c.value.days?.includes(d)));
        if(cached){
          const cachedValue = cached[1].value;
          const projection = coversRbnScope(scopes.get(dx), rbnCoverage.get(cachedValue))
            ? cachedValue : filterRbnResult(cachedValue, scopes.get(dx));
          const data = projectRbnDays(projection, groupDays);
          pendingCalls.push([dx,Promise.resolve(data)]);
        }
        else if(historyInflight.has(inflightKey(keyFor(dx))))pendingCalls.push([dx,historyInflight.get(inflightKey(keyFor(dx)))]);
      }
      const missing=wantedCalls.filter(dx=>!pendingCalls.some(([call])=>call===dx));
      for (let i = 0; i < missing.length;) {
        signal?.throwIfAborted();
        const group = missing.slice(i, i + 32);
        while (group.length > 1 && groupParams(group, groupDays).toString().length > 4096) group.pop();
        i += group.length;
        const request=readGroup(group,groupDays);
        const jobs=group.map(dx=>[dx,cachedHistory(keyFor(dx),async()=>{
          const result=(await request).get(dx);
          if(!result || !Array.isArray(result.days) || !Array.isArray(result.errors) || !Array.isArray(result.ofUsSpots) || !Array.isArray(result.byUsSpots))throw new Error('Invalid RBN per-call result');
          const value = ofUsOnly ? { ...result, byUsIncluded: false, byUsSpots: [], truncatedByUs: false } : result;
          if (scopes.get(dx)) rbnCoverage.set(value, scopes.get(dx));
          return value;
        },result=>!result.notFound && Array.isArray(result.days) && groupDays.every(d=>result.days.includes(d)) && !result.errors?.length && !result.truncatedOfUs && (ofUsOnly || !result.truncatedByUs),
          groupDays.some(day=>day>=new Date().toISOString().slice(0,10).replace(/-/g,'')), inflightKey(keyFor(dx)))]);
        const settled=await Promise.allSettled(jobs.map(([,job])=>job));
        // Stop on failure/rate limiting rather than flooding the serialized archive scanner.
        const failed=settled.find(result=>result.status==='rejected');
        if(failed)throw failed.reason;
        for(let j=0;j<jobs.length;j++)pendingCalls.push([jobs[j][0],Promise.resolve(settled[j].value)]);
        onProgress({completed:completed+=group.length,total:wantedCalls.length*Math.ceil(wantedDays.length/2)});
      }
      for(const [dx,promise] of pendingCalls) {
        const data=await promise,target=merged.get(dx);
        for (const day of data.days) target.days.push(day);
        for (const error of data.errors || []) target.errors.push(structuredClone(error));
        for (const spot of data.ofUsSpots) target.ofUsSpots.push(spot);
        if (!ofUsOnly) for (const spot of data.byUsSpots) target.byUsSpots.push(spot);
        if (data.notFound) target.notFound = true;
        if(groupDays.some(day=>!data.days?.includes(day)))target.errors.push({error:'Response did not confirm requested dates'});
        for(const key of ['total','totalOfUs','totalByUs'])target[key]+=Number(data[key]) || 0;
        target.truncatedOfUs ||= Boolean(data.truncatedOfUs);target.truncatedByUs ||= Boolean(data.truncatedByUs);
      }
    }
    for(const data of merged.values()) {
      data.days=[...new Set(data.days)];
      for (const key of ['ofUsSpots', 'byUsSpots']) {
        const unique = new Map();
        for (const spot of data[key]) {
          const signature = [spot.dxCall, spot.spotterRaw || spot.spotter, spot.ts, spot.freqKHz, spot.txMode || spot.mode].join('|');
          unique.set(signature, spot);
        }
        // Proxy spot fields are scalar. Detach each surviving record once for
        // cold, in-flight and warm readers without cloning discarded rows.
        data[key] = Array.from(unique.values(), spot => ({ ...spot }));
      }
    }
    return merged;
  }

  async function fetchRbnSpotsUncached(call, days, signal) {
    const params = new URLSearchParams();
    if (call) params.set('call', call);
    if (days && days.length) params.set('days', days.join(','));
    const url = `${rbnProxyUrl}?${params.toString()}`;
    const timeout = AbortSignal.timeout(30000);
    const res = await fetch(url, { cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    checkRbnBusy(res);
    if (res.status === 404) {
      return {
        call: String(call || ''),
        days: Array.isArray(days) ? days.slice() : [],
        total: 0,
        totalOfUs: 0,
        totalByUs: 0,
        capPerSide: 0,
        truncatedOfUs: false,
        truncatedByUs: false,
        ofUsSpots: [],
        byUsSpots: [],
        errors: [],
        notFound: true
      };
    }
    const data = await res.json().catch(error => { if (res.ok) throw error; return null; });
    checkRbnBusy(res, data);
    if (!res.ok) throw new Error(data?.error || 'HTTP ' + res.status);
    if (!Array.isArray(data?.ofUsSpots) || !Array.isArray(data.byUsSpots)) throw new Error('Invalid RBN response');
    if (normalizeCallSafe(data.call) !== normalizeCallSafe(call)) throw new Error('Unexpected RBN callsign');
    if (Array.isArray(data.days) && days.some(day => !data.days.includes(day))) {
      data.errors = [...(data.errors || []), {error: 'Response did not confirm requested dates'}];
    }
    return data;
  }

  function loadStationSpotData(target, source, attemptKey, retry, load, apply) {
    const data = getSpotStateBySource(target, source);
    if (data.inflightKey === attemptKey && data.inflightPromise) return data.inflightPromise;
    if (data.lastErrorKey === attemptKey) {
      const elapsed = Date.now() - data.lastErrorAt;
      if (data.status === 'qrx' && elapsed < (data.retryAfterMs || 15000)) return;
      if (data.status === 'error' && !retry && elapsed < 60000) return;
    }
    const retryCount = data.lastErrorKey === attemptKey && data.status === 'qrx' ? data.retryCount || 0 : 0;
    const win = getWindowSafe();
    if (data.retryTimer) win.clearTimeout(data.retryTimer);
    data.retryTimer = null;
    data.status = 'loading';
    data.error = null;
    data.lastErrorKey = null;
    data.lastErrorAt = 0;
    data.lastErrorStatus = null;
    data.retryAfterMs = 0;
    data.errors = [];
    data.stats = null;

    // Publish the entire load before rendering. Re-entrant consumers wait for
    // both the response and derived stats, even while QSO indexes are building.
    const current = () => target[source + 'State'] === data && data.inflightPromise === request;
    const qsos = target.qsoData.qsos;
    const request = Promise.resolve().then(async () => {
      try {
        const indexes = await buildSpotIndexesAsync(qsos);
        if (!current()) return;
        const result = await load();
        if (!current()) return;
        data.qsoIndex = indexes.qsoIndex;
        data.qsoCallIndex = indexes.qsoCallIndex;
        apply(result);
        data.status = 'ready';
        computeSpotsStats(target, data);
        refreshOperatingStyleSpotAnchorsSafe(target);
      } catch (error) {
        if (!current()) return;
        data.lastErrorStatus = Number.isFinite(error?.status) ? error.status : null;
        data.lastErrorKey = attemptKey;
        data.lastErrorAt = Date.now();
        if (source === 'rbn' ? error.rbnBusy && retryCount < maxRbnRetries : error?.status === 429) {
          data.retryCount = retryCount + 1;
          data.status = 'qrx';
          data.retryAfterMs = source === 'rbn' ? rbnRetryDelay(error, retryCount) : error.retryAfterMs || 15000;
          data.retryTimer = win.setTimeout(() => {
            if (target[source + 'State'] === data) loadSpotsForSource(target, source);
          }, data.retryAfterMs);
        } else {
          data.status = 'error';
          data.error = error?.message || 'Failed to load spots.';
        }
      } finally {
        if (current()) {
          data.inflightKey = null;
          data.inflightPromise = null;
          updateDataStatusSafe();
          renderActiveReportSafe();
        }
      }
    });
    data.inflightKey = attemptKey;
    data.inflightPromise = request;
    updateDataStatusSafe();
    renderActiveReportSafe();
    return request;
  }

  async function loadSpotsForCurrentLog(slot = getStateSafe(), retry = false) {
    const target = resolveSlot(slot);
    const spotsState = ensureSpotsState(target);
    if (!target?.derived || !target?.qsoData) return;
    const call = normalizeCallSafe(target.derived.contestMeta?.stationCallsign || '');
    const minTs = target.derived.timeRange?.minTs;
    const maxTs = target.derived.timeRange?.maxTs;
    if (!call || !Number.isFinite(minTs) || !Number.isFinite(maxTs)) {
      spotsState.status = 'error';
      spotsState.error = 'Missing callsign or time range.';
      updateDataStatusSafe();
      renderActiveReportSafe();
      return;
    }
    const win = getWindowSafe();
    const windowKey = buildSpotWindowKey(minTs, maxTs);
    const candidateCalls = typeof getMultiplierCandidateCalls === 'function'
      ? Array.from(getMultiplierCandidateCalls()).map(normalizeCallSafe).filter(Boolean).sort()
      : [];
    const candidateCallSet = new Set(candidateCalls);
    const candidateKey = candidateCalls.join(',');
    const attemptKey = `${call}|${windowKey}|${candidateKey}`;
    if (spotsState.status === 'ready' && spotsState.lastWindowKey === windowKey && spotsState.lastCall === call && spotsState.lastCandidateKey === candidateKey) {
      renderActiveReportSafe();
      return;
    }
    const days = buildSpotDayList(minTs, maxTs);
    const urls = days.map((day) => ({
      day,
      urls: [
        `${spotsBaseUrl}/${day.year}/${day.doy}.dat`,
        `${spotsBaseUrl}/${day.year}/${day.doy}.dat.gz`
      ]
    }));
    return loadStationSpotData(target, 'spots', attemptKey, retry, async () => {
      let total = 0;
      const ofUsSpots = [];
      const byUsSpots = [];
      const candidateSpots = [];
      for (const entry of urls) {
        let text = null;
        let lastErr = null;
        for (const url of entry.urls) {
          try {
            text = await fetchSpotFile(url);
            break;
          } catch (err) {
            if (err?.status === 429) throw err;
            lastErr = err;
          }
        }
        if (text == null) throw lastErr || new Error('Spot file missing');
        const lines = text.split(/\r?\n/);
        for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
          const line = lines[lineIndex];
          if (!line) continue;
          const spot = parseSpotLine(line);
          if (!spot) continue;
          total += 1;
          if (spot.dxCall === call) {
            ofUsSpots.push(spot);
          }
          if (spot.spotter === call) {
            byUsSpots.push(spot);
          }
          const multiplierEntities = typeof mapSpotMultiplierEntities === 'function'
            ? mapSpotMultiplierEntities(spot, target)
            : [];
          if (multiplierEntities.length) candidateSpots.push({ ...spot, multiplierEntities });
          else if (candidateCallSet.has(spot.dxCall)) candidateSpots.push(spot);
          if (lineIndex > 0 && lineIndex % 10000 === 0) {
            await new Promise((resolve) => win.setTimeout(resolve, 0));
          }
        }
      }
      return { total, ofUsSpots, byUsSpots, candidateSpots };
    }, data => {
      spotsState.lastWindowKey = windowKey;
      spotsState.lastCall = call;
      spotsState.lastCandidateKey = candidateKey;
      spotsState.totalScanned = data.total;
      spotsState.raw = { ofUsSpots: data.ofUsSpots, byUsSpots: data.byUsSpots, candidateSpots: data.candidateSpots };
      spotsState.totalOfUs = data.ofUsSpots.length;
      spotsState.totalByUs = data.byUsSpots.length;
      spotsState.capPerSide = null;
      spotsState.truncatedOfUs = false;
      spotsState.truncatedByUs = false;
      spotsState.summaryOnly = false;
    });
  }

  async function loadRbnForCurrentLog(slot = getStateSafe(), retry = false) {
    const target = resolveSlot(slot);
    const rbnState = ensureRbnState(target);
    if (!target?.derived || !target?.qsoData) return;
    const call = normalizeCallSafe(target.derived.contestMeta?.stationCallsign || '');
    const minTs = target.derived.timeRange?.minTs;
    const maxTs = target.derived.timeRange?.maxTs;
    if (!call || !Number.isFinite(minTs) || !Number.isFinite(maxTs)) {
      rbnState.status = 'error';
      rbnState.error = 'Missing callsign or time range.';
      updateDataStatusSafe();
      renderActiveReportSafe();
      return;
    }
    const windowKey = buildSpotWindowKey(minTs, maxTs);
    const days = selectRbnDaysForSlot(target, minTs, maxTs);
    const daysKey = (days || []).join(',');
    const attemptKey = `${call}|${windowKey}|${daysKey}`;
    if (
      rbnState.status === 'ready' && !(retry && (rbnState.errors?.length || rbnState.truncatedOfUs || rbnState.truncatedByUs))
      && rbnState.lastWindowKey === windowKey
      && rbnState.lastCall === call
      && String(rbnState.lastDaysKey || '') === daysKey
    ) {
      renderActiveReportSafe();
      return;
    }
    return loadStationSpotData(target, 'rbn', attemptKey, retry, () => fetchRbnSpots(call, days), data => {
      const ofUsSpots = (data.ofUsSpots || []).map(normalizeRbnSpot).filter(Boolean);
      const byUsSpots = (data.byUsSpots || []).map(normalizeRbnSpot).filter(Boolean);
      rbnState.lastWindowKey = windowKey;
      rbnState.lastCall = call;
      rbnState.lastDaysKey = daysKey;
      rbnState.totalScanned = data.total || data.scanned || 0;
      rbnState.errors = Array.isArray(data.errors) ? data.errors : [];
      rbnState.totalOfUs = Number.isFinite(data.totalOfUs) ? data.totalOfUs : ofUsSpots.length;
      rbnState.totalByUs = Number.isFinite(data.totalByUs) ? data.totalByUs : byUsSpots.length;
      rbnState.capPerSide = Number.isFinite(data.capPerSide) ? data.capPerSide : null;
      rbnState.truncatedOfUs = Boolean(data.truncatedOfUs);
      rbnState.truncatedByUs = Boolean(data.truncatedByUs);
      rbnState.summaryOnly = (rbnState.totalOfUs + rbnState.totalByUs) > rbnSummaryOnlyThreshold;
      rbnState.raw = { ofUsSpots, byUsSpots };
    });
  }

  function computeSpotsStats(slot = getStateSafe(), spotsStateOverride = null) {
    const target = resolveSlot(slot);
    const spotsState = spotsStateOverride || ensureSpotsState(target);
    if (!spotsState.raw || !target?.qsoData) return;
    const windowMinutes = Number(spotsState.windowMinutes) || 15;
    const windowMs = windowMinutes * 60 * 1000;
    const filterSet = new Set(spotsState.bandFilter || []);
    const bandAllowed = (band) => {
      if (!filterSet.size) return true;
      const key = band || 'unknown';
      return filterSet.has(key);
    };
    const displayRange = resolveSpotDisplayRange(target);
    const qsoRecordsByBand = new Map();
    const qsoRecordsByBandCall = new Map();
    (target.qsoData.qsos || []).forEach((qso) => {
      if (!Number.isFinite(qso?.ts)) return;
      const band = normalizeBandTokenSafe(qso.band || '');
      if (!qsoRecordsByBand.has(band)) qsoRecordsByBand.set(band, []);
      qsoRecordsByBand.get(band).push(qso);
      const call = normalizeCallSafe(qso.call || '');
      if (call) {
        const key = `${band}|${call}`;
        if (!qsoRecordsByBandCall.has(key)) qsoRecordsByBandCall.set(key, []);
        qsoRecordsByBandCall.get(key).push(qso);
      }
    });
    qsoRecordsByBand.forEach((list) => list.sort((a, b) => a.ts - b.ts));
    qsoRecordsByBandCall.forEach((list) => list.sort((a, b) => a.ts - b.ts));
    const nearestQso = (band, ts, call = '') => {
      const bandKey = normalizeBandTokenSafe(band || '');
      const wantedCall = normalizeCallSafe(call);
      const list = wantedCall ? (qsoRecordsByBandCall.get(`${bandKey}|${wantedCall}`) || []) : (qsoRecordsByBand.get(bandKey) || []);
      let lo = 0;
      let hi = list.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].ts < ts) lo = mid + 1; else hi = mid; }
      const candidates = [list[lo - 1], list[lo]].filter(Boolean);
      const best = candidates.sort((a, b) => Math.abs(a.ts - ts) - Math.abs(b.ts - ts))[0] || null;
      return best && Math.abs(best.ts - ts) <= windowMs ? best : null;
    };
    const radioIdForQso = (qso) => {
      const value = qso?.txId ?? qso?.raw?.TX_ID ?? qso?.raw?.TRANSMITTER_ID ?? qso?.raw?.RADIO_ID ?? qso?.raw?.RADIO;
      const id = String(value == null ? '' : value).trim().toUpperCase();
      return /^[A-Z0-9][A-Z0-9._-]{0,15}$/.test(id) ? id : null;
    };
    let ofUs = 0;
    let byUs = 0;
    let ofUsMatched = 0;
    let byUsMatched = 0;
    let byUsMatchedDx = 0;
    const spotters = new Map();
    const dxTargets = new Map();
    const bandStats = new Map();
    const responseTimes = [];
    const responseDxTimes = [];
    const heatmap = new Map();
    const ofUsSpots = [];
    const byUsSpots = [];
    (spotsState.raw.ofUsSpots || []).forEach((spot) => {
      if (!isSpotWithinDisplayRange(spot.ts, displayRange)) return;
      if (!bandAllowed(spot.band)) return;
      ofUs += 1;
      spotters.set(spot.spotter, (spotters.get(spot.spotter) || 0) + 1);
      const bandKey = spot.band || 'unknown';
      if (!bandStats.has(bandKey)) bandStats.set(bandKey, { ofUs: 0, ofUsMatched: 0, byUs: 0, byUsMatched: 0 });
      bandStats.get(bandKey).ofUs += 1;
      const matchedQso = nearestQso(spot.band, spot.ts);
      const matched = Boolean(matchedQso);
      if (matched) {
        ofUsMatched += 1;
        bandStats.get(bandKey).ofUsMatched += 1;
      }
      const delta = matchedQso ? Math.abs(matchedQso.ts - spot.ts) / 60000 : null;
      if (matched && Number.isFinite(delta)) responseTimes.push(delta);
      ofUsSpots.push({ ...spot, matched, delta, matchedRadioId: radioIdForQso(matchedQso), radioAttribution: matchedQso ? 'time-nearby inferred' : '' });
      if (spot.band) {
        if (!heatmap.has(spot.band)) heatmap.set(spot.band, Array.from({ length: 24 }, () => 0));
        const hour = new Date(spot.ts).getUTCHours();
        heatmap.get(spot.band)[hour] = (heatmap.get(spot.band)[hour] || 0) + 1;
      }
    });
    (spotsState.raw.byUsSpots || []).forEach((spot) => {
      if (!isSpotWithinDisplayRange(spot.ts, displayRange)) return;
      if (!bandAllowed(spot.band)) return;
      byUs += 1;
      dxTargets.set(spot.dxCall, (dxTargets.get(spot.dxCall) || 0) + 1);
      const bandKey = spot.band || 'unknown';
      if (!bandStats.has(bandKey)) bandStats.set(bandKey, { ofUs: 0, ofUsMatched: 0, byUs: 0, byUsMatched: 0 });
      bandStats.get(bandKey).byUs += 1;
      const matchedAnyQso = nearestQso(spot.band, spot.ts);
      const matched = Boolean(matchedAnyQso);
      if (matched) {
        byUsMatched += 1;
        bandStats.get(bandKey).byUsMatched += 1;
      }
      const matchedDxQso = nearestQso(spot.band, spot.ts, spot.dxCall);
      const matchedDx = Boolean(matchedDxQso);
      const deltaDx = matchedDxQso ? Math.abs(matchedDxQso.ts - spot.ts) / 60000 : null;
      if (matchedDx) {
        byUsMatchedDx += 1;
        if (Number.isFinite(deltaDx)) responseDxTimes.push(deltaDx);
      }
      const matchedQso = matchedDxQso || matchedAnyQso;
      byUsSpots.push({ ...spot, matched, matchedDx, deltaDx: Number.isFinite(deltaDx) ? deltaDx : null, matchedRadioId: radioIdForQso(matchedQso), radioAttribution: matchedQso ? 'time-nearby inferred' : '' });
    });
    const topSpotters = Array.from(spotters.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const topDx = Array.from(dxTargets.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10);
    spotsState.stats = {
      total: spotsState.totalScanned || 0,
      ofUs,
      byUs,
      ofUsMatched,
      byUsMatched,
      byUsMatchedDx,
      topSpotters,
      topDx,
      ofUsSpots,
      byUsSpots,
      bandStats: Array.from(bandStats.entries()).map(([band, info]) => ({ band, ...info })),
      responseTimes,
      responseDxTimes,
      heatmap: Array.from(heatmap.entries()).map(([band, hours]) => ({ band, hours }))
    };
  }

  return {
    buildSpotDayList,
    formatSpotDayLabel,
    buildRbnDayList,
    formatRbnDayLabel,
    ensureSpotsState,
    getSpotsState,
    ensureRbnState,
    getRbnState,
    getSpotStateBySource,
    selectRbnDaysForSlot,
    loadSpotsForSource,
    buildSpotWindowKey,
    resolveSpotDisplayRange,
    isSpotWithinDisplayRange,
    getSpotHeatmapHours,
    parseSpotLine,
    buildQsoTimeIndex,
    buildQsoCallIndex,
    materializeQsoTimeIndex,
    materializeQsoCallIndex,
    buildSpotIndexesAsync,
    hasQsoWithin,
    hasQsoCallWithin,
    getNearestQsoDeltaMinutes,
    getNearestQsoCallDeltaMinutes,
    fetchSpotFile,
    formatRbnComment,
    normalizeRbnSpot,
    fetchRbnSpots: (call, days) => retryRbnRequest(() => fetchRbnSpots(call, days)),
    fetchRbnSpotsBatch,
    loadSpotsForCurrentLog,
    loadRbnForCurrentLog,
    computeSpotsStats
  };
}
