import { observedMode } from '../spots/observed-mode.js?v=6.12.2';

export function createSpotMultiplierMapper(core, lookupPrefix) {
  const { normalizeBandToken, normalizeCall, wpxPrefix } = core.radio;
  const multiplierSpotCreditKeyCache = new WeakMap();
  return function mapSpotMultiplierEntities(spot, slot) {
    const fullDerived = slot?.fullDerived || slot?.derived;
    const scoring = fullDerived?.scoring;
    const perspective = scoring?.multiplierPerspective;
    if (!scoring?.multiplierModelSupported || !perspective || !spot?.dxCall) return [];
    const prefix = lookupPrefix(spot.dxCall);
    if (!prefix) return [];
    const band = normalizeBandToken(spot.band || '') || 'UNKNOWN';
    const mode = observedMode(spot);
    const scoringMode = mode ? core.modeKeyForScoring(mode) : '';
    const scope = perspective.countingScope;
    if (!mode && ['per_mode', 'per_band_per_mode'].includes(scope)) return [];
    const facts = {
      qCountryKey: core.normalizeCountryName(prefix.country || ''),
      qCqZone: prefix.cqZone, qItuZone: prefix.ituZone,
      wpx: wpxPrefix(spot.dxCall), call: normalizeCall(spot.dxCall)
    };
    const stationCall = fullDerived?.contestMeta?.stationCallsign || '';
    if (perspective.ruleId === 'croatian_dx') {
      const targets = scoring.analyticalMetadata?.targetDescriptors;
      if (!targets?.bands.includes(band) || !targets.modes.includes(scoringMode) || !targets.rawModes.includes(mode)) return [];
    }
    // A missing station zone historically does not exclude spotted zones.
    const station = { stationCqZone: lookupPrefix(stationCall)?.cqZone ?? NaN };
    let credited = multiplierSpotCreditKeyCache.get(scoring);
    if (!credited) {
      credited = new Set((scoring.multiplierCredits || []).map((row) => [row.group, row.countingScope, row.scopeKey || 'ALL', row.entityKey].join('|')));
      multiplierSpotCreditKeyCache.set(scoring, credited);
    }
    return (perspective.groups || []).map((group) => {
      const entityKey = core.radioMultiplierValue(group, facts, station);
      if (!entityKey) return null;
      const scopeKey = core.multiplierScopeKey(scope, band, scoringMode, group);
      const key = [group, scope, scopeKey, entityKey].join('|');
      if (credited.has(key)) return null;
      const sample = (scoring.multiplierCredits || []).find((row) => row.band === band);
      return {
        key,
        group,
        entityKey,
        entityLabel: group.includes('country') || group.includes('dxcc') || group.includes('wae_') || group.includes('country_entities')
          ? String(prefix.country || entityKey)
          : group.startsWith('cq_zone') ? `CQ zone ${entityKey}`
          : group === 'itu_zone' ? `ITU zone ${entityKey}` : entityKey,
        countingScope: perspective.countingScope,
        scopeKey,
        band,
        mode: mode || 'UNKNOWN',
        rawValue: 1,
        weightedValue: Number(sample?.weight || 1)
      };
    }).filter(Boolean);
  };
}
