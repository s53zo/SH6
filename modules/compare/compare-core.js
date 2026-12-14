(function initSh6CompareCore(globalScope) {
  'use strict';

  const MODE_DIGITAL = new Set([
    'FT8', 'FT4', 'RTTY', 'PSK', 'PSK31', 'DATA', 'DIGI', 'MFSK',
    'JT65', 'JT9', 'OLIVIA', 'FSK', 'FSK441', 'AMTOR'
  ]);

  const MODE_PHONE = new Set(['SSB', 'USB', 'LSB', 'AM', 'FM', 'PH', 'PHONE']);

  function normalizeMode(mode) {
    return String(mode || '').trim().toUpperCase();
  }

  function modeBucket(mode) {
    // Standalone compare and worker.js also run without the analysis script.
    if (globalScope.SH6AnalysisCore?.radio) return globalScope.SH6AnalysisCore.radio.modeBucket(normalizeMode(mode));
    const value = normalizeMode(mode);
    if (value === 'CW') return 'CW';
    if (MODE_PHONE.has(value)) return 'Phone';
    if (MODE_DIGITAL.has(value)) return 'Digital';
    return 'Digital';
  }

  function classifyCallStructure(call) {
    const match = String(call || '').toUpperCase().match(/^([A-Z]+)(\d+)([A-Z]+)$/);
    if (!match) return 'other';
    return `${match[1].length}x${match[3].length}d${match[2].length}`;
  }

  function getDefaultIndex(qso) {
    if (Number.isFinite(qso?.i)) return qso.i;
    if (Number.isFinite(qso?.id)) return qso.id;
    if (Number.isFinite(qso?.qsoNumber)) return qso.qsoNumber - 1;
    return null;
  }

  function applyLogFilters(qsos, filters = {}) {
    const out = [];
    const search = filters.search || '';
    const fieldFilter = filters.fieldFilter || '';
    const bandFilter = filters.bandFilter || '';
    const modeFilter = filters.modeFilter || '';
    const radioFilter = String(filters.radioFilter || '').trim().toUpperCase();
    const opFilter = filters.opFilter || '';
    const callLenFilter = Number.isFinite(filters.callLenFilter)
      ? filters.callLenFilter
      : (filters.callLenFilter != null ? Number(filters.callLenFilter) : null);
    const callStructFilter = filters.callStructFilter || '';
    const countryFilter = filters.countryFilter || '';
    const continentFilter = filters.continentFilter || '';
    const cqFilter = filters.cqFilter || '';
    const ituFilter = filters.ituFilter || '';
    const rangeFilter = filters.rangeFilter;
    const timeRange = filters.timeRange;
    const headingRange = filters.headingRange;
    const stationQsoRange = filters.stationQsoRange;
    // Worker rows retain whole-log counts. Recount within the report's selected band and radio.
    let scopedCounts;
    if (stationQsoRange && (bandFilter || radioFilter)) {
      scopedCounts = new Map();
      for (const q of applyLogFilters(qsos, { bandFilter, radioFilter })) {
        if (q.call) scopedCounts.set(q.call, (scopedCounts.get(q.call) || 0) + 1);
      }
    }
    const distanceRange = filters.distanceRange;
    const operatingStyleFilter = filters.operatingStyleFilter;

    for (const q of qsos || []) {
      if (filters.monthOfYear && (!Number.isFinite(q.ts) || new Date(q.ts).getUTCMonth() + 1 !== filters.monthOfYear)) continue;
      if (search) {
        const matches = filters.searchKind === 'call' ? q.call === search
          : filters.searchKind === 'wpx' ? q.wpxPrefix === search : q.call?.includes(search);
        if (!matches) continue;
      }
      if (fieldFilter) {
        const grid = String(q.grid || '').toUpperCase();
        const field = fieldFilter.length === 2 ? (q.maidenheadField || grid) : grid;
        if (!field.startsWith(fieldFilter)) continue;
      }
      if (bandFilter && (!q.band || q.band.toUpperCase() !== bandFilter)) continue;
      if (modeFilter && modeFilter !== 'All' && modeBucket(q.mode) !== modeFilter) continue;
      if (radioFilter) {
        const rawRadio = q?.txId ?? q?.raw?.TX_ID ?? q?.raw?.TRANSMITTER_ID ?? q?.raw?.RADIO_ID ?? q?.raw?.RADIO;
        const candidate = String(rawRadio == null ? '' : rawRadio).trim().toUpperCase();
        const radioId = /^[A-Z0-9][A-Z0-9._-]{0,15}$/.test(candidate) ? candidate : '';
        if (radioFilter === '__MISSING__' ? Boolean(radioId) : radioId !== radioFilter) continue;
      }
      if (opFilter && (!q.op || q.op.toUpperCase() !== opFilter)) continue;
      if (Number.isFinite(callLenFilter) && (!q.call || q.call.length !== callLenFilter)) continue;
      if (callStructFilter && (!q.call || classifyCallStructure(q.call) !== callStructFilter)) continue;
      if (countryFilter && (!q.country || q.country.toUpperCase() !== countryFilter)) continue;
      if (continentFilter && (!q.continent || q.continent.toUpperCase() !== continentFilter)) continue;
      if (cqFilter && String(q.cqZone || '') !== cqFilter) continue;
      if (ituFilter && String(q.ituZone || '') !== ituFilter) continue;
      if (operatingStyleFilter) {
        const band = String(operatingStyleFilter.band || '').trim().toUpperCase();
        const role = String(operatingStyleFilter.role || '').trim().toUpperCase();
        const qBand = String(q.operatingStyleBand || q.band || '').trim().toUpperCase();
        const qRole = String(q.operatingStyleRole || '').trim().toUpperCase();
        if (band && band !== 'ALL' && qBand !== band) continue;
        if (role === 'ALL') {
          if (!qRole) continue;
        } else if (role === 'SP') {
          if (qRole !== 'INBAND' && qRole !== 'SEARCH') continue;
        } else if (role === 'OFFBAND') {
          if (qRole !== 'SEARCH') continue;
        } else if (qRole !== role) {
          continue;
        }
      }
      if (rangeFilter && Number.isFinite(rangeFilter.start) && Number.isFinite(rangeFilter.end)) {
        const qsoNumber = Number(q.qsoNumber);
        if (!Number.isFinite(qsoNumber) || qsoNumber < rangeFilter.start || qsoNumber > rangeFilter.end) continue;
        if (rangeFilter.excludeDupes && q.isDupe) continue;
      }
      if (timeRange && Number.isFinite(timeRange.startTs) && Number.isFinite(timeRange.endTs)) {
        if (!Number.isFinite(q.ts) || q.ts < timeRange.startTs || q.ts > timeRange.endTs) continue;
      }
      if (headingRange && Number.isFinite(headingRange.start) && Number.isFinite(headingRange.end)) {
        if (!Number.isFinite(q.bearing) || q.bearing < headingRange.start || Math.floor(q.bearing) > headingRange.end) continue;
      }
      if (stationQsoRange && Number.isFinite(stationQsoRange.min) && Number.isFinite(stationQsoRange.max)) {
        const count = scopedCounts ? scopedCounts.get(q.call) : q.callCount;
        if (!Number.isFinite(count) || count < stationQsoRange.min || count > stationQsoRange.max) continue;
      }
      if (distanceRange && Number.isFinite(distanceRange.start) && Number.isFinite(distanceRange.end)) {
        if (!Number.isFinite(q.distance) || q.distance < distanceRange.start || Math.floor(q.distance) > distanceRange.end) continue;
      }
      out.push(q);
    }

    return out;
  }

  const bucketsPerDay = 144;
  const bucketsPerWeek = 7 * bucketsPerDay;
  const bucketKeys = Array.from({ length: bucketsPerWeek }, (_, index) =>
    `${Math.floor(index / bucketsPerDay)}-${index % bucketsPerDay}`
  );

  function weekBucket(ts) {
    // The Unix epoch is Thursday. Keep the Sunday-first UTC order for pre-1970 logs too.
    const index = Math.floor(ts / 600000) + 4 * bucketsPerDay;
    return ((index % bucketsPerWeek) + bucketsPerWeek) % bucketsPerWeek;
  }

  function buildTenMinuteBuckets(qsos, options = {}) {
    const buckets = new Map();
    const indexGetter = typeof options.indexGetter === 'function' ? options.indexGetter : getDefaultIndex;

    for (const q of qsos || []) {
      const key = Number.isFinite(q.ts) ? bucketKeys[weekBucket(q.ts)] : 'unknown';
      if (!buckets.has(key)) buckets.set(key, []);
      const index = indexGetter(q);
      if (index != null) buckets.get(key).push(index);
    }

    return buckets;
  }

  function buildCompareBucketOrder(bucketMaps, qsoLists = []) {
    const allKeys = new Set();
    for (const map of bucketMaps || []) {
      if (!map || typeof map.forEach !== 'function') continue;
      map.forEach((_, key) => allKeys.add(key));
    }

    const numericKeys = Array.from(allKeys).filter((key) => key !== 'unknown');
    let startIndex = null;
    let minTs = Infinity;
    for (const list of qsoLists || []) {
      for (const qso of list || []) {
        if (Number.isFinite(qso?.ts) && qso.ts < minTs) minTs = qso.ts;
      }
    }
    if (Number.isFinite(minTs)) startIndex = weekBucket(minTs);
    const order = new Map();
    for (const key of numericKeys) {
      const [day, slot] = key.split('-').map(Number);
      order.set(key, (day * bucketsPerDay + slot - (startIndex ?? 0) + bucketsPerWeek) % bucketsPerWeek);
    }
    const numericSorted = numericKeys.sort((left, right) => order.get(left) - order.get(right));
    return allKeys.has('unknown') ? numericSorted.concat(['unknown']) : numericSorted;
  }

  // The standalone comparison worker loads only this script. Keep its
  // contest identity in sync with analysis, without loading the full parser.
  function standaloneContestDuplicate(q, seen) {
    if (!q.call) return false;
    const key = `${q.call}|${q.band || ''}|${q.mode || ''}`;
    if (seen.has(key)) return true;
    seen.set(key, true);
    return false;
  }

  function applyCompareLogFilters(list, filters) {
    if (!filters.radioFilter || !filters.rangeFilter?.excludeDupes) return applyLogFilters(list, filters);
    // Compare holds whole-log flags. Rates marks duplicates after selecting
    // the radio, before narrowing to the peak. Preserve the source rows.
    const seen = new Map();
    const scoped = applyLogFilters(list, { radioFilter: filters.radioFilter, bandFilter: filters.bandFilter });
    const isDuplicate = globalScope.SH6AnalysisCore?.isContestDuplicate || standaloneContestDuplicate;
    const unique = scoped.filter(q => !isDuplicate(q, seen));
    return applyLogFilters(unique, { ...filters, rangeFilter: { ...filters.rangeFilter, excludeDupes: false } });
  }

  function buildCompareBucketPayload(logs = [], filters = {}, options = {}) {
    const filtered = logs.map((list) => applyCompareLogFilters(list || [], filters));
    return bucketFilteredLogs(filtered, options);
  }

  function bucketFilteredLogs(filtered, options = {}) {
    const bucketMaps = filtered.map((list) => buildTenMinuteBuckets(list, options));
    const orderedKeys = buildCompareBucketOrder(bucketMaps, filtered);
    const buckets = orderedKeys.map((key) => ({
      key,
      lists: bucketMaps.map((map) => map.get(key) || [])
    }));
    const totalRows = buckets.reduce((sum, bucket) => {
      const lengths = bucket.lists.map((list) => list.length);
      return sum + Math.max(1, ...lengths);
    }, 0);

    return {
      counts: filtered.map((list) => list.length),
      totalRows,
      buckets
    };
  }

  const api = {
    normalizeMode,
    modeBucket,
    classifyCallStructure,
    applyLogFilters,
    applyCompareLogFilters,
    buildTenMinuteBuckets,
    buildCompareBucketOrder,
    buildOrderedBucketKeys: buildCompareBucketOrder,
    bucketFilteredLogs,
    buildCompareBucketPayload
  };

  const existing = globalScope && typeof globalScope.SH6CompareCore === 'object' && globalScope.SH6CompareCore
    ? globalScope.SH6CompareCore
    : {};
  globalScope.SH6CompareCore = Object.assign({}, existing, api);
})(typeof globalThis !== 'undefined' ? globalThis : self);
