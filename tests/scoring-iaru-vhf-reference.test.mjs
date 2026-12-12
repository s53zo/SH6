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

test('IARU 145 MHz counts a station once across prefixes, suffixes and modes', () => {
  check('S50A', 'JN76AA', 'SO', [
    ['S51AAA', 'JN77AA'], ['S51AAA/P', 'JN77AA', 2], ['DL/S51AAA', 'JN77AA'], ['9A/S51AAA', 'JN77AA'],
    ['DL/S52BBB/P', 'JN78AA', 6], ['S52BBB', 'JN78AA'], ['DL/S53CCC/P', 'JN76AA']
  ], [112, 0, 0, 0, 223, 0, 1], 336);
});

test('IARU 145 MHz rejects AM and machine modes, retaining mixed CW/SSB and FM', () => {
  check('S50A', 'JN76AA', 'SO', [
    ['S51A', 'JN77AA', 5], ['S52A', 'JN77AA', 7], ['S53A', 'JN77AA', 8], ['S54A', 'JN77AA', 9],
    ['S51A', 'JN77AA', 3], ['S52A', 'JN77AA', 4], ['S53A', 'JN77AA', 6]
  ], [0, 0, 0, 0, 112, 112, 112], 336);
});

test('IARU 145 MHz credits the first valid contact after a rejected row', () => {
  check('S50A', 'JN76AA', 'SO', [
    ['S51A', '', 1], ['S51A', 'JN77AA', 1], ['S52A', 'JN78AA', 1, 'D'], ['S52A', 'JN78AA', 1]
  ], [0, 112, 0, 223], 335);
});
