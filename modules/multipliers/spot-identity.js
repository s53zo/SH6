export function createSpotMultiplierMapper(core, lookupPrefix) {
  const { normalizeBandToken, normalizeMode, normalizeCall, wpxPrefix } = core.radio;
  const multiplierSpotCreditKeyCache = new WeakMap();
  return function mapSpotMultiplierEntities(spot, slot) {
    const fullDerived = slot?.fullDerived || slot?.derived;
    const scoring = fullDerived?.scoring;
    const perspective = scoring?.multiplierPerspective;
    if (!scoring?.multiplierModelSupported || !perspective || !spot?.dxCall) return [];
    const prefix = lookupPrefix(spot.dxCall);
    if (!prefix) return [];
    const band = normalizeBandToken(spot.band || '') || 'UNKNOWN';
    const mode = normalizeMode(spot.mode || '');
    const scope = perspective.countingScope;
    if (!mode && ['per_mode', 'per_band_per_mode'].includes(scope)) return [];
    // Preserve the published spot key format, including its legacy HF labels.
    const scopeKey = scope === 'per_hf_band_group'
      ? (core.multiplierScopeKey(scope, band, mode) === 'LOW' ? 'LOW_HF' : 'HIGH_HF')
      : scope === 'bartg_hf_mixed' ? 'ALL' : core.multiplierScopeKey(scope, band, mode);
    const facts = {
      qCountryKey: core.normalizeCountryName(prefix.country || ''),
      qCqZone: prefix.cqZone, qItuZone: prefix.ituZone,
      wpx: wpxPrefix(spot.dxCall), call: normalizeCall(spot.dxCall)
    };
    const stationCall = fullDerived?.contestMeta?.stationCallsign || '';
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
      const key = [group, perspective.countingScope, scopeKey, entityKey].join('|');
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
