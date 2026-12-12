import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../modules/analysis/core.js';
import { buildMultiplierOverviewSource } from '../modules/multipliers/overview-model.js';
import { buildScoreHistory } from '../modules/multipliers/score-adapter.js';

const core = globalThis.SH6AnalysisCore;
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const env = {
  ctyTable: core.parseCtyDat(read('cty.dat')),
  scoringSpec: JSON.parse(read('data/contest_scoring_spec.json'))
};

// ARRL DX rules v2.0, sections 2.3, 5 and OPRG.5.1.
// https://contests.arrl.org/ContestRules/DX-Rules.pdf
function score(station, contacts) {
  const log = [
    'START-OF-LOG: 3.0',
    'CONTEST: ARRL-DX-CW',
    'CALLSIGN: ' + station,
    'CATEGORY-OPERATOR: SINGLE-OP',
    'CATEGORY-MODE: CW',
    ...contacts.map(
      ([call, received], i) =>
        `QSO: 14000 CW 2025-02-16 140${i} ${station} 599 ${station === 'K1ABC' ? 'CT' : 100} ${call} 599 ${received}`
    ),
    'END-OF-LOG:'
  ].join('\n');
  const { derived, qsoData } = core.analyzeLogText(log, 'test.log', {}, env);
  const { scoring } = derived;
  const source = buildMultiplierOverviewSource(qsoData.qsos, scoring, derived.contestMeta, qsoData.events);
  const history = buildScoreHistory(source);
  assert.equal(history.supported, true);
  return { scoring, scores: history.rows.map((row) => row.score) };
}

test('ARRL DX counts maritime and aeronautical contacts for points only', () => {
  const { scoring, scores } = score('K1ABC', [
    ['DL1ABC/MM', 100],
    ['W1AW/AM', 100],
    ['DL1ABC/MM', 100],
    ['JA3YBK', 100]
  ]);
  assert.deepEqual(scoring.computedPointsByIndex, [3, 3, 0, 3]);
  assert.deepEqual(
    scoring.multiplierCredits.map((c) => c.entityKey),
    ['JAPAN']
  );
  assert.deepEqual(scores, [0, 0, 0, 9]);
  assert.equal(scoring.computedScore, 9);
  assert.match(scoring.assumptions.join(' '), /outside/);
});

test('ARRL DX points without any DXCC multipliers yield a zero score', () => {
  const { scoring, scores } = score('K1ABC', [['DL1ABC/MM', 100]]);
  assert.deepEqual(scoring.computedPointsByIndex, [3]);
  assert.equal(scoring.computedScore, 0);
  assert.deepEqual(scores, [0]);
});

test('ARRL DX overseas entrants cannot claim US state credit for an offshore US call', () => {
  const { scoring } = score('S50A', [
    ['W1AW/MM', 'CT'],
    ['N9RV', 'MT']
  ]);
  assert.deepEqual(scoring.computedPointsByIndex, [0, 3]);
  assert.equal(scoring.computedScore, 3);
});
