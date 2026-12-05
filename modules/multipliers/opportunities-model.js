const DEFAULT_WINDOW_MINUTES = 15;
const ALLOWED_WINDOWS = new Set([5, 10, 15, 30, 60]);

function normalizeCall(value) {
  return String(value || '').trim().toUpperCase().replace(/\s+/g, '');
}

function scoringMode(mode) {
  if (mode === 'CW') return 'CW';
  if (['SSB', 'PH', 'PHONE', 'USB', 'LSB', 'AM', 'FM'].includes(mode)) return 'SSB';
  return mode ? 'DIG' : '';
}

function opportunityScope(row, band, mode) {
  switch (row.countingScope) {
    case 'per_band': return band;
    case 'per_mode': return scoringMode(mode);
    case 'per_band_per_mode': return band && mode ? band + '|' + scoringMode(mode) : '';
    case 'per_hf_band_group':
      if (['160M', '80M', '40M'].includes(band)) return 'LOW';
      if (['20M', '15M', '10M'].includes(band)) return 'HIGH';
      return band;
    case 'bartg_hf_mixed': return row.group === 'bartg_continent' ? 'ALL' : band;
    default: return 'ALL';
  }
}

function creditKey(row) {
  const scope = opportunityScope(row, row.band, knownMode(row.mode)) || row.scopeKey || 'ALL';
  return [row.group || '', row.countingScope || '', scope, row.entityKey || ''].join('|');
}

function finiteTimestamp(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeMode(value) {
  const mode = String(value || '').toUpperCase();
  if (mode === 'PH' || mode === 'PHONE' || mode === 'USB' || mode === 'LSB') return 'SSB';
  if (mode === 'RY' || mode === 'RTTY' || mode === 'DIGI' || mode === 'DIG') return 'DIG';
  return mode;
}

export function isDxccOpportunity(row) {
  const group = String(row.group || '').toLowerCase();
  const entity = String(row.entityKey || '').toUpperCase();
  // Mixed ledgers can award both a DXCC and a local district for the same QSO.
  if (/(?:^|:)DXCC:/.test(entity)) return true;
  if (/(?:^|:)(?:AREA|STATE|DISTRICT|PROVINCE):/.test(entity)) return false;
  if (group === 'ha_dx_county_or_country' && /^[A-Z]{2}$/.test(entity)) return false;
  return group.includes('country') || group.includes('dxcc') || group.includes('wae_');
}

const sixHfBands = ['160M', '80M', '40M', '20M', '15M', '10M'];
const fiveHfBands = sixHfBands.slice(1);
// Legacy rule definitions which omit the eligible_bands list.
const contestBands = {
  cqww: sixHfBands, cqwpx: sixHfBands, cqwwrtty: fiveHfBands, cqwpxrtty: fiveHfBands,
  cq160: ['160M'], cq_vhf: ['6M', '2M'], wae: fiveHfBands,
  wed_minitest_40m: ['40M'], wed_minitest_80m: ['80M']
};

function knownMode(value) {
  const token = String(value || '').trim().toUpperCase();
  return ['', 'UNKNOWN', 'ALL', 'MIXED'].includes(token) ? '' : token;
}

function observedMode(event) {
  return knownMode(event?.txMode || event?.tx_mode) || knownMode(event?.mode)
    || String(event?.comment || '').toUpperCase().match(/\b(CW|SSB|USB|LSB|FT8|FT4|RTTY|PSK31|PSK|JT65|MSK144|FM)\b/)?.[1] || '';
}

function opportunityEligibility(reference) {
  const scoring = reference.scoring;
  const desc = scoring.analyticalMetadata?.targetDescriptors || {};
  const points = scoring.analyticalMetadata?.rule?.qso_points || {};
  const bandTable = Object.keys(points.band_points || {});
  const bands = desc.bands || points.eligible_bands || contestBands[scoring.ruleId] || (bandTable.length ? bandTable : []);
  const allowed = new Set(bands.map(b => b.toUpperCase()));
  const excluded = new Set((desc.excludedBands || points.excluded_bands || []).map(b => b.toUpperCase()));
  const rawModes = new Set((desc.rawModes || points.eligible_modes || []).map(knownMode));
  const groups = new Set((desc.modes || points.eligible_mode_groups || []).map(normalizeMode));
  const excludedModes = new Set((desc.excludedModes || points.excluded_modes || []).map(knownMode));
  const editionMode = knownMode(reference.contestMode)
    || String(reference.contestId || '').toUpperCase().match(/(?:^|[-_ ])(CW|SSB|RTTY)$/)?.[1] || '';
  const accepts = (band, mode) => {
    const b = String(band || '').toUpperCase();
    if (!b || b === 'UNKNOWN' || excluded.has(b) || (allowed.size && !allowed.has(b))) return false;
    const m = knownMode(mode);
    if (!m) return true;
    if (excludedModes.has(m) || (groups.size && !groups.has(scoringMode(m)))) return false;
    // Scoring ledgers use DIG for a family even when the actual QSO was RTTY.
    if (rawModes.size && !rawModes.has(m) && !(m === 'DIG' && [...rawModes].some(raw => scoringMode(raw) === 'DIG'))) return false;
    if (editionMode && scoringMode(m) !== scoringMode(editionMode)) return false;
    return !editionMode || scoringMode(editionMode) !== 'DIG' || ['DIG', 'DATA', 'DIGITAL'].includes(editionMode)
      || m === 'DIG' || m === editionMode;
  };
  return { accepts, editionMode, eligibleBands: [...allowed].filter(band => accepts(band)) };
}

// A candidate's display band is only its first credited band for some rules.
// Use its actual multiplier scope to select all bands on which evidence can count.
export function planOpportunityRbnRequests(model) {
  const { eligibleBands = [], mode, startTs, endTs } = model.rbnSelection || {};
  const planned = new Map();
  for (const candidate of model.candidates) {
    const rowBand = String(candidate.band || '').toUpperCase();
    const rowMode = knownMode(candidate.mode);
    const scope = opportunityScope(candidate, rowBand, rowMode);
    let pool = eligibleBands;
    if (!pool.length && rowBand && rowBand !== 'UNKNOWN') {
      if (['per_band', 'per_band_per_mode'].includes(candidate.countingScope)
          || (candidate.countingScope === 'bartg_hf_mixed' && candidate.group !== 'bartg_continent')) pool = [rowBand];
      else if (candidate.countingScope === 'per_hf_band_group') pool = sixHfBands.includes(rowBand) ? sixHfBands : [rowBand];
    }
    const bands = pool.filter(band => scope && opportunityScope(candidate, band, rowMode) === scope);
    for (const raw of candidate.representativeCallsigns) {
      const call = normalizeCall(raw);
      if (!call || planned.get(call) === null) continue;
      if (!bands.length || !bands.every(band => /^\d+(?:\.\d+)?(?:M|CM|MM)$/.test(band))) {
        planned.set(call, null);
      } else {
        const union = planned.get(call) || new Set();
        for (const band of bands) union.add(band);
        planned.set(call, union);
      }
    }
  }
  const filters = { bandsByCall: Object.create(null) };
  for (const [call, bands] of planned) {
    if (bands) filters.bandsByCall[call] = [...bands].sort();
  }
  if (Number.isFinite(startTs)) filters.startTs = startTs;
  if (Number.isFinite(endTs)) filters.endTs = endTs;
  // A digital family can include several transmit modes. Only an explicit
  // RTTY edition permits an RTTY-only request.
  if (scoringMode(mode) === 'SSB') filters.mode = 'SSB';
  else if (['RTTY', 'RY'].includes(mode)) filters.mode = 'RTTY';
  else if (mode === 'CW') filters.mode = mode;
  return { calls: [...planned.keys()], filters };
}

function eventFitsCandidate(event, candidate, editionMode) {
  const ts = finiteTimestamp(event?.ts ?? event?.timestamp);
  if (ts == null) return false;
  if (Number.isFinite(candidate.contestStartTs) && ts < candidate.contestStartTs) return false;
  if (Number.isFinite(candidate.contestEndTs) && ts > candidate.contestEndTs) return false;
  const band = String(event?.band || '').toUpperCase();
  const mode = knownMode(observedMode(event)) || knownMode(editionMode);
  const eventScope = opportunityScope(candidate, band, mode);
  const candidateScope = opportunityScope(candidate, candidate.band, knownMode(candidate.mode)) || candidate.scopeKey;
  return Boolean(eventScope && eventScope === candidateScope);
}

function buildActivityIndex(qsos) {
  const sorted = [];
  for (const q of qsos) {
    const ts = finiteTimestamp(q?.ts ?? q?.timestamp);
    if (ts != null) sorted.push({ ts, band: String(q.band || '').toUpperCase(), call: q.call || '' });
  }
  sorted.sort((a, b) => a.ts - b.ts);
  const all = [], byBand = new Map();
  for (const q of sorted) {
    // The scan reports the first logged contact when multiple QSOs share a time.
    if (all.at(-1)?.ts !== q.ts) all.push(q);
    let list = byBand.get(q.band);
    if (!list) {
      list = [];
      byBand.set(q.band, list);
    }
    if (list.at(-1)?.ts !== q.ts) list.push(q);
  }
  return { all, byBand };
}

function firstActivityAtOrAfter(rows, ts) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (rows[mid].ts < ts) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function nearestActivity(index, ts, band, windowMs) {
  const i = firstActivityAtOrAfter(index.all, ts);
  const after = index.all[i] || null;
  const before = after?.ts === ts ? after : index.all[i - 1] || null;
  const distance = Math.min(before ? ts - before.ts : Infinity, after ? after.ts - ts : Infinity);
  const closestMs = Number.isFinite(distance) ? distance : null;
  const anyBand = closestMs != null && closestMs <= windowMs;
  let sameBand = anyBand;
  if (band && anyBand) {
    const rows = index.byBand.get(band);
    const first = rows && rows[firstActivityAtOrAfter(rows, ts - windowMs)];
    sameBand = Boolean(first && first.ts <= ts + windowMs);
  }
  return { before, after, closestMs, anyBand, sameBand, inBreak: !anyBand };
}

function evidenceSourceLabel(hasRbn, hasCluster) {
  if (hasRbn && hasCluster) return 'RBN + cluster';
  if (hasRbn) return 'RBN';
  if (hasCluster) return 'Cluster';
  return 'None';
}

function classifyConfidence(factors) {
  if (factors.distinctRbnSkimmers >= 2 && factors.sameBandActivity) return 'High';
  if ((factors.distinctRbnSkimmers >= 1 || factors.distinctClusterSpotters >= 2) && factors.referenceActive) return 'Medium';
  if (factors.qualifyingEvidence > 0) return 'Low';
  return 'No evidence';
}

function confidenceExplanation(factors) {
  if (factors.confidence === 'High') return 'At least two same-continent RBN skimmers heard the candidate while the reference was active on the candidate band.';
  if (factors.confidence === 'Medium') return 'Same-continent reception or repeated cluster evidence overlaps reference-station activity.';
  if (factors.confidence === 'Low') return 'Same-continent evidence exists, but reference activity or band alignment is weak.';
  return 'No qualifying same-continent reception evidence was found.';
}

function comparisonCompatibility(reference, comparison) {
  const a = reference?.scoring?.multiplierPerspective;
  const b = comparison?.scoring?.multiplierPerspective;
  if (!a || !b) return { compatible: false, reason: 'Multiplier perspective metadata is unavailable.' };
  if (String(reference?.scoring?.ruleId || '') !== String(comparison?.scoring?.ruleId || '')) {
    return { compatible: false, reason: 'The logs use different scoring rules.' };
  }
  if (a.compatibilityKey !== b.compatibilityKey) {
    return { compatible: false, reason: 'The logs use incompatible multiplier scopes or station-dependent perspectives.' };
  }
  return { compatible: true, reason: '' };
}

export function buildMultiplierOpportunities(options = {}) {
  const slots = Array.isArray(options.slots) ? options.slots.filter(Boolean) : [];
  const reference = slots.find((slot) => slot.id === options.referenceSlotId) || slots[0] || null;
  const windowMinutes = ALLOWED_WINDOWS.has(Number(options.correlationWindowMinutes))
    ? Number(options.correlationWindowMinutes)
    : DEFAULT_WINDOW_MINUTES;
  if (!reference) return { supported: false, reason: 'No reference log is loaded.', candidates: [], compatibility: [] };
  if (!reference.scoring?.multiplierModelSupported) {
    return { supported: false, reason: 'This contest has no implemented multiplier model.', referenceSlotId: reference.id, candidates: [], compatibility: [] };
  }

  const compatibility = slots.filter((slot) => slot !== reference).map((slot) => ({
    slotId: slot.id,
    ...comparisonCompatibility(reference, slot)
  }));
  const compatibleIds = new Set(compatibility.filter((row) => row.compatible).map((row) => row.slotId));
  const selectedComparisonIds = new Set(Array.isArray(options.comparisonSlotIds) && options.comparisonSlotIds.length
    ? options.comparisonSlotIds
    : Array.from(compatibleIds));
  const comparisons = slots.filter((slot) => compatibleIds.has(slot.id) && selectedComparisonIds.has(slot.id));
  const { accepts: eligible, editionMode, eligibleBands } = opportunityEligibility(reference);
  const ownCall = normalizeCall(reference.callsign);
  const isOwnCall = call => Boolean(ownCall && normalizeCall(call) === ownCall);
  const validCredit = row => eligible(row.band, row.mode);
  const referenceCredits = new Map((reference.scoring.multiplierCredits || []).filter(validCredit).map((row) => [creditKey(row), row]));
  const candidates = new Map();
  const contestStartTs = finiteTimestamp(options.contestStartTs);
  const contestEndTs = finiteTimestamp(options.contestEndTs);
  const resolveDxccPrefix = typeof options.resolveDxccPrefix === 'function' ? options.resolveDxccPrefix : () => '';

  for (const slot of comparisons) {
    for (const credit of (slot.scoring?.multiplierCredits || [])) {
      if (!validCredit(credit) || isOwnCall(credit.callsign)) continue;
      const key = creditKey(credit);
      if (referenceCredits.has(key)) continue;
      let candidate = candidates.get(key);
      if (!candidate) {
        candidate = {
          key, group: credit.group, entityKey: credit.entityKey, entityLabel: credit.entityLabel,
          countingScope: credit.countingScope, scopeKey: credit.scopeKey || 'ALL',
          band: String(credit.band || 'UNKNOWN').toUpperCase(), mode: normalizeMode(credit.mode),
          rawValue: Number(credit.rawCredit || 1), weightedValue: Number(credit.weightedCredit || credit.rawCredit || 1),
          creditedSlots: [], representativeCallsigns: [], comparisonCredits: [], rejectedCredits: [], evidence: [], observations: [],
          contestStartTs, contestEndTs
        };
        candidates.set(key, candidate);
      }
      if (!candidate.creditedSlots.includes(slot.id)) candidate.creditedSlots.push(slot.id);
      const call = normalizeCall(credit.callsign);
      if (call && !candidate.representativeCallsigns.includes(call)) candidate.representativeCallsigns.push(call);
      candidate.comparisonCredits.push({ ...credit, slotId: slot.id });
    }
  }

  for (const rejection of (reference.scoring.multiplierRejections || [])) {
    if (!validCredit(rejection) || isOwnCall(rejection.callsign)) continue;
    const key = creditKey(rejection);
    if (referenceCredits.has(key)) continue;
    let candidate = candidates.get(key);
    if (!candidate) {
      candidate = {
        key, group: rejection.group, entityKey: rejection.entityKey, entityLabel: rejection.entityLabel,
        countingScope: rejection.countingScope, scopeKey: rejection.scopeKey || 'ALL',
        band: String(rejection.band || 'UNKNOWN').toUpperCase(), mode: normalizeMode(rejection.mode),
        rawValue: 1, weightedValue: 1, creditedSlots: [], representativeCallsigns: [], comparisonCredits: [], rejectedCredits: [], evidence: [], observations: [],
        contestStartTs, contestEndTs
      };
      candidates.set(key, candidate);
    }
    const call = normalizeCall(rejection.callsign);
    if (call && !candidate.representativeCallsigns.includes(call)) candidate.representativeCallsigns.push(call);
    candidate.rejectedCredits.push(rejection);
  }

  for (const event of (Array.isArray(options.clusterSpots) ? options.clusterSpots : [])) {
    const ts = finiteTimestamp(event?.ts ?? event?.timestamp);
    if (!eligible(event.band, observedMode(event)) || isOwnCall(event.dxCall || event.call)) continue;
    if (ts == null || (contestStartTs != null && ts < contestStartTs) || (contestEndTs != null && ts > contestEndTs)) continue;
    for (const entity of (event?.multiplierEntities || [])) {
      const key = entity?.entityKey ? creditKey(entity) : '';
      if (!key || referenceCredits.has(key) || !eligible(entity.band || event.band, observedMode(event) || entity.mode)) continue;
      let candidate = candidates.get(key);
      if (!candidate) {
        candidate = {
          key, group: entity.group, entityKey: entity.entityKey, entityLabel: entity.entityLabel,
          dxccPrefix: entity.dxccPrefix || '',
          countingScope: entity.countingScope, scopeKey: entity.scopeKey || 'ALL',
          band: String(entity.band || event.band || 'UNKNOWN').toUpperCase(), mode: normalizeMode(entity.mode || event.mode),
          rawValue: Number(entity.rawValue || 1), weightedValue: Number(entity.weightedValue || entity.rawValue || 1),
          creditedSlots: [], representativeCallsigns: [], comparisonCredits: [], rejectedCredits: [], evidence: [], observations: [],
          contestStartTs, contestEndTs, spottedOnly: true
        };
        candidates.set(key, candidate);
      }
      const call = normalizeCall(event?.dxCall || event?.call);
      if (call && !candidate.representativeCallsigns.includes(call)) candidate.representativeCallsigns.push(call);
    }
  }

  // Credit records contain a scoring-mode group and can index QTC-inclusive
  // events. Match the original QSO by number before using its exact frequency.
  for (const slot of comparisons) {
    const byNumber = new Map((slot.qsos || []).map(q => [q.qsoNumber, q]));
    for (const credit of [...(slot.scoring.multiplierCredits || []), ...(slot.scoring.multiplierRejections || [])]) {
      if (credit.reason && credit.reason !== 'already_credited') continue;
      if (!validCredit(credit) || isOwnCall(credit.callsign)) continue;
      const candidate = candidates.get(creditKey(credit));
      if (!candidate) continue;
      const call = normalizeCall(credit.callsign);
      const q = (credit.qsoNumber != null ? byNumber.get(credit.qsoNumber) : null) || slot.qsos?.[credit.qsoIndex];
      const match = q && (!call || normalizeCall(q.call) === call) && q.band === credit.band && q.ts === credit.timestamp ? q : null;
      const ts = finiteTimestamp(credit.timestamp);
      if (ts != null && ((contestStartTs != null && ts < contestStartTs) || (contestEndTs != null && ts > contestEndTs))) continue;
      if (call && !candidate.representativeCallsigns.includes(call)) candidate.representativeCallsigns.push(call);
      candidate.observations.push({
        call, ts, band: credit.band, mode: match?.raw?.SUBMODE || match?.mode || credit.mode,
        frequencyKHz: match?.freq > 0 ? match.freq * 1000 : null,
        grid: match?.raw?.GRIDSQUARE || match?.raw?.RECEIVED_WWL || match?.grid || '',
        source: 'Log ' + slot.id
      });
    }
  }

  const candidateKeysByCall = new Map();
  for (const candidate of candidates.values()) {
    for (const call of candidate.representativeCallsigns) {
      const keys = candidateKeysByCall.get(call) || [];
      keys.push(candidate.key);
      candidateKeysByCall.set(call, keys);
    }
  }
  const referenceContinent = String(reference.stationContinent || '').toUpperCase();
  const resolveContinent = typeof options.resolveContinent === 'function' ? options.resolveContinent : () => '';
  const sources = [
    ['cluster', Array.isArray(options.clusterSpots) ? options.clusterSpots : []],
    ['rbn', Array.isArray(options.rbnSpots) ? options.rbnSpots : []]
  ];
  for (const [source, events] of sources) {
    for (const event of events) {
      const call = normalizeCall(event?.dxCall || event?.call);
      const mode = observedMode(event);
      if (!eligible(event.band, mode) || isOwnCall(call)) continue;
      const keys = new Set(candidateKeysByCall.get(call));
      if (source === 'cluster') {
        for (const entity of event.multiplierEntities || []) {
          const key = creditKey(entity);
          if (candidates.has(key)) keys.add(key);
        }
      }
      if (!keys.size) continue;
      const receiverCall = normalizeCall(event?.spotter || event?.skimmer);
      const receiverContinent = String(event?.spotterContinent || event?.skimmerContinent || resolveContinent(receiverCall) || '').toUpperCase();
      for (const key of keys) {
        const candidate = candidates.get(key);
        if (!eventFitsCandidate(event, candidate, editionMode)) continue;
        const ts = finiteTimestamp(event?.ts ?? event?.timestamp);
        candidate.observations.push({
          call, ts, band: event.band, mode: mode || editionMode,
          frequencyKHz: event.freqKHz > 0 ? event.freqKHz : null,
          grid: event.dxGrid || '', source: source === 'rbn' ? 'RBN' : 'Cluster'
        });
        if (!referenceContinent || receiverContinent !== referenceContinent) continue;
        candidate.evidence.push({ ...event, source, dxCall: call, receiverCall, receiverContinent, ts });
      }
    }
  }

  const activityIndex = buildActivityIndex((reference.qsos || []).filter(qso => !qso?.isQtc && eligible(qso.band, qso.mode)));
  const windowMs = windowMinutes * 60000;
  const outputCandidates = Array.from(candidates.values()).map((candidate) => {
    const rbnSkimmers = new Set();
    const clusterSpotters = new Set();
    let referenceActive = false;
    let sameBandActivity = false;
    const evidence = candidate.evidence.map((event) => {
      const activity = nearestActivity(activityIndex, event.ts, String(event.band || candidate.band).toUpperCase(), windowMs);
      referenceActive ||= activity.anyBand;
      sameBandActivity ||= activity.sameBand;
      if (event.source === 'rbn') rbnSkimmers.add(event.receiverCall);
      else clusterSpotters.add(event.receiverCall);
      return { ...event, referenceActivity: activity };
    }).sort((a, b) => a.ts - b.ts);
    const factors = {
      qualifyingEvidence: evidence.length,
      distinctRbnSkimmers: rbnSkimmers.size,
      distinctClusterSpotters: clusterSpotters.size,
      referenceActive,
      sameBandActivity
    };
    factors.confidence = classifyConfidence(factors);
    return {
      ...candidate,
      dxccPrefix: isDxccOpportunity(candidate)
        ? String(candidate.dxccPrefix || candidate.representativeCallsigns.map(resolveDxccPrefix).find(Boolean) || '').toUpperCase()
        : '',
      evidence,
      firstEvidenceTs: evidence[0]?.ts ?? null,
      lastEvidenceTs: evidence[evidence.length - 1]?.ts ?? null,
      strongestEvidenceSource: evidenceSourceLabel(rbnSkimmers.size > 0, clusterSpotters.size > 0),
      factors,
      confidence: factors.confidence,
      status: candidate.rejectedCredits.length && !candidate.creditedSlots.length
        ? 'Rejected credit'
        : (candidate.creditedSlots.length
          ? 'Unique to comparison log'
          : (factors.confidence === 'Low' ? 'Weak opportunity' : (factors.confidence === 'No evidence' ? 'No supporting evidence' : 'Plausible opportunity'))),
      explanation: confidenceExplanation(factors)
    };
  });

  const confidenceCounts = { High: 0, Medium: 0, Low: 0, 'No evidence': 0 };
  outputCandidates.forEach((row) => { confidenceCounts[row.confidence] += 1; });
  const rawGap = comparisons.length
    ? Math.max(...comparisons.map((slot) => Number(slot.scoring?.computedRawMultiplierTotal || 0))) - Number(reference.scoring?.computedRawMultiplierTotal || 0)
    : 0;
  const weightedGap = comparisons.length
    ? Math.max(...comparisons.map((slot) => Number(slot.scoring?.computedMultiplierTotal || 0))) - Number(reference.scoring?.computedMultiplierTotal || 0)
    : 0;
  const comparisonLeader = comparisons.slice().sort((a, b) => Number(b.scoring?.computedMultiplierTotal || 0) - Number(a.scoring?.computedMultiplierTotal || 0))[0] || null;
  const aggregateCredits = (credits) => {
    const map = new Map();
    (credits || []).filter(validCredit).forEach((credit) => {
      const band = String(credit.band || 'UNKNOWN').toUpperCase();
      const mode = normalizeMode(credit.mode) || 'ALL';
      const key = `${band}|${mode}`;
      const row = map.get(key) || { band, mode, raw: 0, weighted: 0 };
      row.raw += Number(credit.rawCredit || 0);
      row.weighted += Number(credit.weightedCredit || credit.rawCredit || 0);
      map.set(key, row);
    });
    return map;
  };
  const referenceByBandMode = aggregateCredits(reference.scoring?.multiplierCredits);
  const leaderByBandMode = aggregateCredits(comparisonLeader?.scoring?.multiplierCredits);
  const activeSlots = [reference, ...comparisons];
  const activityByBandMode = new Map();
  activeSlots.forEach((slot) => {
    const creditModesByBand = new Map();
    (slot.scoring?.multiplierCredits || []).filter(validCredit).forEach((credit) => {
      const band = String(credit?.band || '').toUpperCase();
      const mode = normalizeMode(credit?.mode);
      if (!band || !mode) return;
      const modes = creditModesByBand.get(band) || new Set();
      modes.add(mode);
      creditModesByBand.set(band, modes);
    });
    (slot.qsos || []).filter((qso) => !qso?.isQtc).forEach((qso) => {
      const band = String(qso?.band || '').toUpperCase();
      if (!eligible(band, qso.mode)) return;
      const creditModes = Array.from(creditModesByBand.get(band) || []);
      const mode = normalizeMode(qso?.mode || qso?.txMode || qso?.submode) || (creditModes.length === 1 ? creditModes[0] : 'ALL');
      const key = `${band}|${mode}`;
      const row = activityByBandMode.get(key) || { band, mode, loadedQsos: 0, qsosBySlot: {}, timeBoundsBySlot: {} };
      row.loadedQsos += 1;
      row.qsosBySlot[slot.id] = Number(row.qsosBySlot[slot.id] || 0) + 1;
      const ts = finiteTimestamp(qso?.ts ?? qso?.timestamp);
      if (ts != null) {
        const bounds = row.timeBoundsBySlot[slot.id] || { first: ts, last: ts };
        bounds.first = Math.min(bounds.first, ts);
        bounds.last = Math.max(bounds.last, ts);
        row.timeBoundsBySlot[slot.id] = bounds;
      }
      activityByBandMode.set(key, row);
    });
  });
  const bandModeGaps = Array.from(activityByBandMode.keys()).map((key) => {
    const activity = activityByBandMode.get(key);
    const ref = referenceByBandMode.get(key) || { band: key.split('|')[0], mode: key.split('|')[1], raw: 0, weighted: 0 };
    const leader = leaderByBandMode.get(key) || { band: ref.band, mode: ref.mode, raw: 0, weighted: 0 };
    return {
      band: activity.band,
      mode: activity.mode,
      referenceRaw: ref.raw,
      referenceWeighted: ref.weighted,
      leaderRaw: leader.raw,
      leaderWeighted: leader.weighted,
      rawGap: leader.raw - ref.raw,
      weightedGap: leader.weighted - ref.weighted,
      loadedQsos: activity.loadedQsos,
      qsosBySlot: activity.qsosBySlot,
      timeBoundsBySlot: activity.timeBoundsBySlot
    };
  }).sort((a, b) => a.band.localeCompare(b.band) || a.mode.localeCompare(b.mode));
  bandModeGaps.forEach((gap) => {
    const referenceBounds = gap.timeBoundsBySlot?.[reference.id];
    const scopedCandidates = outputCandidates.filter((candidate) => candidate.band === gap.band && (!gap.mode || gap.mode === 'ALL' || !candidate.mode || candidate.mode === 'UNKNOWN' || candidate.mode === gap.mode));
    gap.referenceQsos = Number(gap.qsosBySlot?.[reference.id] || 0);
    gap.operatingHours = referenceBounds ? (referenceBounds.last - referenceBounds.first) / 3600000 : 0;
    gap.sameBandEvidence = scopedCandidates.reduce((sum, candidate) => sum + candidate.evidence.filter((event) => event.referenceActivity?.sameBand).length, 0);
    const strongest = scopedCandidates.slice().sort((a, b) => {
      const rank = { High: 3, Medium: 2, Low: 1, 'No evidence': 0 };
      return (rank[b.confidence] - rank[a.confidence]) || b.weightedValue - a.weightedValue;
    })[0];
    gap.strongestOpportunity = strongest?.dxccPrefix || strongest?.entityLabel || '';
  });
  return {
    supported: true,
    referenceSlotId: reference.id,
    referenceCallsign: reference.callsign || reference.label || reference.id,
    rbnSelection: { eligibleBands, mode: editionMode, startTs: contestStartTs, endTs: contestEndTs },
    referenceRawTotal: Number(reference.scoring?.computedRawMultiplierTotal || 0),
    referenceWeightedTotal: Number(reference.scoring?.computedMultiplierTotal || 0),
    ruleId: reference.scoring.ruleId,
    perspective: reference.scoring.multiplierPerspective,
    windowMinutes,
    compatibility,
    rawGap,
    weightedGap,
    comparisonLeaderSlotId: comparisonLeader?.id || '',
    comparisonLeaderCallsign: comparisonLeader?.callsign || comparisonLeader?.label || comparisonLeader?.id || '',
    comparisonLeaderRawTotal: Number(comparisonLeader?.scoring?.computedRawMultiplierTotal || 0),
    comparisonLeaderWeightedTotal: Number(comparisonLeader?.scoring?.computedMultiplierTotal || 0),
    bandModeGaps,
    confidenceCounts,
    candidates: outputCandidates.sort((a, b) => b.weightedValue - a.weightedValue || a.entityLabel.localeCompare(b.entityLabel))
  };
}

function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function rowsToSafeCsv(headers, rows) {
  const keys = headers.map((header) => typeof header === 'string' ? header : header.key);
  const labels = headers.map((header) => typeof header === 'string' ? header : header.label);
  return [labels.map(csvCell).join(','), ...rows.map((row) => keys.map((key) => csvCell(row?.[key])).join(','))].join('\r\n');
}

export const multiplierOpportunityInternals = {
  creditKey,
  classifyConfidence,
  comparisonCompatibility,
  buildActivityIndex,
  nearestActivity
};
