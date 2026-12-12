import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../modules/analysis/core.js';

const core = globalThis.SH6AnalysisCore;
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const env = { ctyTable: core.parseCtyDat(read('cty.dat')), scoringSpec: JSON.parse(read('data/contest_scoring_spec.json')) };

// See docs/engineering/scoring-iaru-vhf.md for independent distances and sources.
// Time, reports and serials are synthetic. Deliberately invalid logged points
// make a fallback to submitted points visible.
function check(station, locator, category, contacts, points, score, name = '2025 IARU Reg. 1 145 MHz Contest') {
  const log = ['[REG1TEST;1]', 'TName=' + name, 'TDate=20250906;20250907', 'PCall=' + station,
    'PWWLo=' + locator, 'PSect=' + category, 'PBand=144 MHz', '[QSORecords;' + contacts.length + ']',
    ...contacts.map(([call, grid, mode = 1, duplicate = ''], i) => {
      const rst = mode === 2 ? '599' : '59';
      return `250906;140${i};${call};${mode};${rst};00${i + 1};${rst};001;;${grid};999;;;;${duplicate}`;
    })].join('\n');
  const { derived } = core.analyzeLogText(log, 'test.edi', {}, env);
  const result = derived.scoring;
  assert.equal(result.ruleId, 'eu_vhf_bundle');
  assert.equal(result.bundle?.subeventModelId, 'distance_only');
  assert.deepEqual(result.computedPointsByIndex, points);
  assert.equal(result.computedQsoPointsTotal, score);
  assert.equal(result.computedMultiplierTotal, 0);
  assert.deepEqual(result.multiplierCredits, []);
  assert.equal(result.computedScore, score);
}

test('IARU R1 145 MHz 2025 SO-LP SP1WSR single contact result', () => {
  check('SP1WSR', 'JO73GJ', 'SO-LP', [['SN7L', 'JO70UR']], [308], 308);
});

test('IARU R1 145 MHz 2025 SO IK6SIO depends on 111.2 km per degree', () => {
  check('IK6SIO', 'JN63ON', 'SO', [['9A0BB', 'JN74UT']], [244], 244);
});

test('IARU Region 1 VHF multioperator counts one contact per band across modes', () => {
  check('S50A', 'JN76AA', 'MO', [
    ['S51A', 'JN76AA'], ['S52A', 'JN77AA'], ['S52A', 'JN77AA', 2],
    ['S53A', 'JN78AA', 2], ['S54A', 'JN79AA', 1, 'D'], ['S55A', '']
  ], [1, 112, 0, 223, 0, 0], 336, 'IARU Region 1 VHF');
});
