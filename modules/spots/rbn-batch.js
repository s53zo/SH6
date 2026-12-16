function coversDays(result, days) {
  return Array.isArray(result.days) && days.every(day => result.days.includes(day)) && !result.errors?.length;
}

function isTruncated(result, ofUsOnly) {
  return result.truncatedOfUs || (!ofUsOnly && result.truncatedByUs);
}

export function completeHistory(result, days, ofUsOnly = false) {
  return !result.notFound && coversDays(result, days) && !isTruncated(result, ofUsOnly);
}

export function validateBatch(data, calls, normalizeCall) {
  if (data.batchVersion !== 1 || !Array.isArray(data.results)) throw new Error('Invalid RBN batch response');
  if (data.filterVersion != null && data.filterVersion !== 1) throw new Error('Unsupported RBN filter response.');
  const results = new Map();
  for (const entry of data.results) {
    const call = normalizeCall(entry.call);
    if (!calls.includes(call) || results.has(call)) throw new Error('Unexpected/duplicate RBN batch callsign');
    if (![entry.days, entry.errors, entry.ofUsSpots, entry.byUsSpots].every(Array.isArray)) {
      throw new Error('Invalid RBN per-call result');
    }
    results.set(call, entry);
  }
  if (calls.some(call => !results.has(call))) throw new Error('RBN batch omitted requested callsigns');
  return results;
}

export function needsTruncationRetry(result, days, ofUsOnly = false) {
  return coversDays(result, days) && isTruncated(result, ofUsOnly);
}

export function truncatedCalls(calls, results, days, ofUsOnly) {
  return calls.filter(call => needsTruncationRetry(results.get(call), days, ofUsOnly));
}

export function retryGroups(retry, results, maxSpots, originalSize) {
  const budget = Math.max(1, Math.min(100000, Number(maxSpots) || 100000) * 0.9);
  const groups = [];
  let group = [], weight = 0;
  for (const call of retry) {
    const result = results.get(call);
    const count = Math.max(1, (Number(result.totalOfUs) || 0) + (Number(result.totalByUs) || 0));
    if (group.length && weight + count > budget) {
      groups.push(group);
      group = [];
      weight = 0;
    }
    group.push(call);
    weight += count;
  }
  if (group.length) groups.push(group);
  // Even when the server omits counts, recursive requests must shrink.
  if (groups.length === 1 && group.length === originalSize && originalSize > 1) {
    const mid = Math.ceil(originalSize / 2);
    return [group.slice(0, mid), group.slice(mid)];
  }
  return groups;
}

export function emptyHistory(call, ofUsOnly) {
  return {
    call, byUsIncluded: !ofUsOnly, days: [], ofUsSpots: [], byUsSpots: [], errors: [],
    total: 0, totalOfUs: 0, totalByUs: 0, truncatedOfUs: false, truncatedByUs: false
  };
}

export function mergeDays(call, pieces, ofUsOnly) {
  const combined = emptyHistory(call, ofUsOnly);
  for (const piece of pieces) {
    for (const key of ['days', 'ofUsSpots', 'byUsSpots', 'errors']) {
      if (ofUsOnly && key === 'byUsSpots') continue;
      for (const value of piece[key] || []) combined[key].push(value);
    }
    const ofUs = Number(piece.totalOfUs ?? piece.ofUsSpots.length);
    const byUs = ofUsOnly ? 0 : Number(piece.totalByUs ?? piece.byUsSpots.length);
    combined.totalOfUs += ofUs;
    combined.totalByUs += byUs;
    combined.total += ofUsOnly ? ofUs : Number(piece.total ?? (ofUs + byUs));
    if (piece.notFound) combined.notFound = true;
    combined.truncatedOfUs ||= Boolean(piece.truncatedOfUs);
    combined.truncatedByUs ||= !ofUsOnly && Boolean(piece.truncatedByUs);
  }
  return combined;
}
