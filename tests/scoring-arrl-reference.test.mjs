import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../modules/analysis/core.js';

// Independent source data and arithmetic in docs/engineering/scoring-arrl.md.
const core = globalThis.SH6AnalysisCore;
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const env = { ctyTable: core.parseCtyDat(read('cty.dat')), scoringSpec: JSON.parse(read('data/contest_scoring_spec.json')) };
const archive = 'ARRL/arrl_international_dx_cw_contest/2025.log';

function check({ station, sent, band, date, rows, contest = 'ARRL-DX-CW', mode = 'CW' },
  { points, total, credits, score, perspective, variant = 'arrl_dx' }, path = 'test.log') {
  const log = ['START-OF-LOG: 3.0', 'CONTEST: ' + contest, 'CALLSIGN: ' + station,
    'CATEGORY-OPERATOR: SINGLE-OP', 'CATEGORY-ASSISTED: NON-ASSISTED', 'CATEGORY-POWER: LOW',
    'CATEGORY-BAND: ' + band, 'CATEGORY-MODE: ' + mode,
    ...rows.map(([time, freq, call, received, txMode = 'CW'], i) => {
      const rst = txMode === 'CW' ? '599' : '59';
      return `QSO: ${freq} ${txMode} ${date} ${time} ${station} ${rst} ${sent || i + 1} ${call} ${rst} ${received}`;
    }), 'END-OF-LOG:'].join('\n');
  const parsed = core.parseLogFile(log, 'test.log');
  const context = { logFile: { name: 'test.log', path }, events: parsed.events, qtcs: parsed.qtcs };
  const { scoring: result } = core.buildDerived(parsed.qsos, context, env);
  assert.equal(result.bundle?.subeventId, variant);
  assert.equal(result.multiplierPerspective.stationPerspective, perspective);
  assert.deepEqual(result.computedPointsByIndex, points);
  assert.equal(result.computedQsoPointsTotal, total);
  assert.deepEqual(result.multiplierCredits.map(c => [c.qsoNumber, c.scopeKey, c.entityKey]), credits);
  assert.equal(result.computedMultiplierTotal, credits.length);
  assert.equal(result.computedScore, score);
}

const sweden = {
  station: 'SM4TU', sent: 100, band: 'ALL', date: '2025-02-16',
  rows: [
    ['1403', 14000, 'K0SN', 'MT'], ['1408', 14000, 'N9RV', 'MT'], ['1417', 14000, 'K7RI', 'WA'],
    ['1426', 28000, 'W3LPL', 'MD'], ['1429', 28000, 'N0YY', 'VA']
  ]
};
const swedenResult = {
  points: [3, 3, 3, 3, 3], total: 15, score: 60, perspective: 'non_w_ve',
  credits: [[1, '20M', 'MT'], [3, '20M', 'WA'], [4, '10M', 'MD'], [5, '10M', 'VA']]
};

test('2025 ARRL DX CW SM4TU SOLP matches the published all-band result', () => {
  check(sweden, swedenResult, archive);
});

test('2025 ARRL DX CW NF6R SOLP-40 includes Hawaii and counts EA8 once', () => {
  check({
    station: 'NF6R', sent: 'CA', band: '40M', date: '2025-02-15',
    rows: [
      ['0457', 7003, 'EA8RM', 'K'], ['0510', 7023, 'CE3CT', 'KW'], ['0516', 7029, 'ED1R', 100],
      ['0519', 7030, 'NH7T', 'K'], ['0536', 7037, 'PJ2T', 'K'], ['0539', 7043, 'EF6T', 'K'],
      ['0544', 7046, 'ED8X', 'KW']
    ]
  }, {
    points: [3, 3, 3, 3, 3, 3, 3], total: 21, score: 126, perspective: 'w_ve',
    credits: [[1, '40M', 'CANARY ISLANDS'], [2, '40M', 'CHILE'], [3, '40M', 'SPAIN'],
      [4, '40M', 'HAWAII'], [5, '40M', 'CURACAO'], [6, '40M', 'BALEARIC ISLANDS']]
  }, archive);
});
