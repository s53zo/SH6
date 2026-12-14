import assert from 'node:assert/strict';
import test from 'node:test';
import '../modules/analysis/core.js';
import { createSpotsDataRuntime, createSpotMultiplierMapper } from '../modules/spots/data-runtime.js';
import { buildMultiplierOpportunities } from '../modules/multipliers/opportunities-model.js';

const core = globalThis.SH6AnalysisCore;
const { parseSpotLine } = createSpotsDataRuntime(core.radio);
const mapSpot = createSpotMultiplierMapper(core, () => ({ country: 'Slovenia', cqZone: 15 }));

function project(comment, scope, credits = []) {
  const event = parseSpotLine('14020^S53F^1770000000^' + comment + '^K1ABC^x');
  const scoring = {
    multiplierModelSupported: true,
    multiplierPerspective: { countingScope: scope, groups: ['wpx_prefix'] },
    multiplierCredits: credits
  };
  event.multiplierEntities = mapSpot(event, { derived: { scoring } });
  const result = buildMultiplierOpportunities({
    slots: [{ id: 'A', callsign: 'W1AW', qsos: [], scoring }],
    clusterSpots: [event]
  });
  return { entities: event.multiplierEntities, candidates: result.candidates };
}

for (const [scope, comment, mode, expected] of [
  ['per_mode', 'CQ test cw', 'CW', 'CW'],
  ['per_band_per_mode', 'PH', 'SSB', '20M|SSB'],
  ['per_band_per_mode', 'CQ USB', 'SSB', '20M|SSB'],
  ['per_mode', 'RTTY', 'RY', 'DIG'],
  ['per_hf_band_group', 'CQ', 'CW', 'HIGH']
]) {
  test('cluster through opportunity report matches scoring ledger for ' + comment, () => {
    const rule = {
      id: 'wpx-test', qso_points: { model: 'fixed', rules: [{ points: 1 }] },
      multipliers: { model: 'single_group', groups: ['wpx_prefix'], counting_scope: scope }
    };
    const qsos = [{ call: 'S53F', band: '20M', mode, ts: 1, country: 'Slovenia', continent: 'EU' }];
    const points = core.computeRuleQsoPoints(rule, qsos, {}, new Set());
    const { credits } = core.computeRuleMultipliers(rule, qsos, {}, points, new Set());
    assert.equal(credits[0].scopeKey, expected);
    const unworked = project(comment, scope);
    assert.equal(unworked.entities[0].scopeKey, expected);
    assert.equal(unworked.candidates.length, 1);
    assert.equal(unworked.candidates[0].scopeKey, expected);
    const worked = project(comment, scope, credits);
    assert.equal(worked.entities.length, 0);
    assert.equal(worked.candidates.length, 0);
  });
}

test('ambiguous cluster comments never establish a mode-specific multiplier', () => {
  for (const comment of ['CQ', 'CW or SSB', 'CW?', 'not CW', 'QSY RTTY', 'S53CW']) {
    assert.equal(project(comment, 'per_mode').entities.length, 0, comment);
    assert.equal(project(comment, 'per_band').entities.length, 1, comment);
  }
});
