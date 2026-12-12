import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../modules/analysis/core.js';

// Independent source data and arithmetic in docs/engineering/scoring-arrl.md.
const core = globalThis.SH6AnalysisCore;
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const env = { ctyTable: core.parseCtyDat(read('cty.dat')), scoringSpec: JSON.parse(read('data/contest_scoring_spec.json')) };
const archive = 'ARRL/arrl_international_dx_cw_contest/2025.log';

function check({ station, sent, band, date, rows, sourceDuplicates = [], contest = 'ARRL-DX-CW', mode = 'CW', power = 'LOW' },
  { points, total, credits, score, perspective, variant = 'arrl_dx' }, path = 'test.log') {
  const log = ['START-OF-LOG: 3.0', 'CONTEST: ' + contest, 'CALLSIGN: ' + station,
    'CATEGORY-OPERATOR: SINGLE-OP', 'CATEGORY-ASSISTED: NON-ASSISTED', 'CATEGORY-POWER: ' + power,
    'CATEGORY-BAND: ' + band, 'CATEGORY-MODE: ' + mode,
    ...rows.map(([time, freq, call, received, txMode = 'CW', report], i) => {
      const rst = txMode === 'CW' ? '599' : '59';
      return `QSO: ${freq} ${txMode} ${date} ${time} ${station} ${rst} ${sent || i + 1} ${call} ${report || rst} ${received}`;
    }), 'END-OF-LOG:'].join('\n');
  const parsed = core.parseLogFile(log, 'test.log');
  for (const row of sourceDuplicates) parsed.qsos[row - 1].sourceDuplicate = true;
  const context = { logFile: { name: 'test.log', path }, events: parsed.events, qtcs: parsed.qtcs };
  const { scoring: result } = core.buildDerived(parsed.qsos, context, env);
  assert.equal(result.bundle?.subeventId, variant);
  assert.equal(result.multiplierPerspective.stationPerspective, perspective);
  assert.deepEqual(result.computedPointsByIndex, points);
  assert.equal(result.computedQsoPointsTotal, total);
  assert.deepEqual(result.multiplierCredits.map(c => [c.qsoNumber, c.scopeKey, c.entityKey]), credits);
  assert.ok(result.multiplierCredits.every(c => !c.duplicate));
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

test('ARRL-DX-CW standalone resolves without an archive path', () => {
  check(sweden, swedenResult);
});

test('ARRL DX CW counts once per band and excludes same-side contacts and phone', () => {
  check({
    station: 'K1ABC', sent: 'CT', band: 'ALL', date: '2025-02-16',
    rows: [
      ['1400', 14000, 'DL1ABC', 100], ['1401', 14005, 'W1AW', 'CT'], ['1402', 14008, 'DL1ABC', 100],
      ['1403', 28000, 'DL1ABC', 100], ['1404', 28350, 'JA3YBK', 100, 'PH'], ['1405', 14008, 'VE3ABC', 'ON']
    ]
  }, {
    points: [3, 0, 0, 3, 0, 0], total: 6, score: 12, perspective: 'w_ve',
    credits: [[1, '20M', 'FED REP OF GERMANY'], [4, '10M', 'FED REP OF GERMANY']]
  }, archive);
});

test('ARRL-DX-SSB single band excludes other bands and DX-to-DX', () => {
  check({
    station: 'S50A', sent: 100, band: '15M', date: '2025-03-01', contest: 'ARRL-DX-SSB', mode: 'SSB',
    rows: [
      ['1400', 21200, 'K1ABC', 'CT', 'PH'], ['1401', 21201, 'VO2ABC', 'LB', 'PH'],
      ['1402', 21210, 'DL1ABC', 100, 'PH'], ['1403', 14200, 'N9RV', 'MT', 'PH'],
      ['1404', 21001, 'W3LPL', 'MD'], ['1405', 21211, 'VO1ABC', 'NF', 'PH']
    ]
  }, {
    points: [3, 3, 0, 0, 0, 3], total: 9, score: 27, perspective: 'non_w_ve',
    credits: [[1, '15M', 'CT'], [2, '15M', 'LB'], [6, '15M', 'NF']]
  });
});

test('ARRL 10 m mixed awards one exchange type per QSO and resets credits by mode', () => {
  check({
    station: 'S50A', band: '10M', date: '2026-12-12', contest: 'ARRL-10', mode: 'MIXED',
    rows: [
      ['1400', 28001, 'W1AW', 'CT'], ['1401', 28002, 'W1AW', 'CT'], ['1402', 28350, 'W1AW', 'CT', 'PH'],
      ['1403', 28004, 'KH6ABC', 'HI'], ['1404', 28005, 'XE1ABC', 'JAL'], ['1405', 28006, 'JA3YBK', 12],
      ['1406', 28007, 'K1ABC/MM', 'R2'], ['1407', 28008, 'K1XYZ', 'CT'], ['1408', 14003, 'N9RV', 'MT']
    ]
  }, {
    variant: 'arrl_10m', points: [4, 0, 2, 4, 4, 4, 4, 4, 0], total: 26, score: 156, perspective: 'common',
    credits: [[1, 'CW', 'CT'], [3, 'SSB', 'CT'], [4, 'CW', 'HI'], [5, 'CW', 'JAL'], [6, 'CW', 'JAPAN'], [7, 'CW', 'R2']]
  });
});

test('ARRL 10 m CW-only rejects phone and CW at 28.3 MHz', () => {
  check({
    station: 'S50A', band: '10M', date: '2026-12-12', contest: 'ARRL-10',
    rows: [['1400', 28001, 'W1AW', 'CT'], ['1401', 28300, 'K1ABC', 'CT'], ['1402', 28350, 'W1AW', 'CT', 'PH']]
  }, {
    variant: 'arrl_10m', points: [4, 0, 0], total: 4, score: 4, perspective: 'common',
    credits: [[1, 'CW', 'CT']]
  });
});

test('2025 ARRL 10 m K2GMY SO-MIX-QRP matches the published result', () => {
  check({
    station: 'K2GMY', sent: 'CA', band: '10M', date: '2025-12-14', contest: 'ARRL-10', mode: 'MIXED', power: 'QRP',
    rows: [
      ['1734', 28000, 'NR5NN', 'CA'], ['1742', 28000, 'WE9R', 'WI', 'CW', 59],
      ['1757', 28000, 'NR5NN', 'CA', 'PH'], ['1757', 28000, 'K3SCH', 'CA', 'PH']
    ]
  }, {
    variant: 'arrl_10m', points: [4, 4, 2, 2], total: 12, score: 36, perspective: 'common',
    credits: [[1, 'CW', 'CA'], [2, 'CW', 'WI'], [3, 'SSB', 'CA']]
  }, 'ARRL/arrl_10_meter_contest/2025.log');
});

test('ARRL DX CW treats New Zealand as DX on either side of the contact', () => {
  const common = { band: 'ALL', date: '2025-02-16' };
  check({ ...common, station: 'K1ABC', sent: 'CT', rows: [['1400', 14000, 'ZL1ABC', 100]] }, {
    points: [3], total: 3, score: 3, perspective: 'w_ve', credits: [[1, '20M', 'NEW ZEALAND']]
  });
  check({ ...common, station: 'ZL1ABC', sent: 100, rows: [['1400', 14000, 'K1ABC', 'CT']] }, {
    points: [3], total: 3, score: 3, perspective: 'non_w_ve', credits: [[1, '20M', 'CT']]
  });
});

test('ARRL DX and 10 m do not create a third multiplier for Newfoundland and Labrador', () => {
  for (const [contest, variant, perspective, scope, pts] of [
    ['ARRL-DX-CW', 'arrl_dx', 'non_w_ve', '10M', 3],
    ['ARRL-10', 'arrl_10m', 'common', 'CW', 4]
  ]) {
    check({
      contest, station: 'S50A', sent: 100, band: '10M', date: contest === 'ARRL-10' ? '2026-12-12' : '2025-02-16',
      rows: [['1400', 28001, 'VO1ABC', 'NL'], ['1401', 28002, 'VO1XYZ', 'NF'], ['1402', 28003, 'VO2ABC', 'LB']]
    }, {
      variant, perspective, points: [pts, pts, pts], total: pts * 3, score: pts * 6,
      credits: [[1, scope, 'NF'], [3, scope, 'LB']]
    });
  }
});

test('ARRL 10 m credits the first eligible CW contact after a frequency rejection', () => {
  check({
    station: 'S50A', band: '10M', date: '2026-12-12', contest: 'ARRL-10',
    rows: [['1400', 28300, 'W1AW', 'CT'], ['1401', 28002, 'W1AW', 'CT'], ['1402', 28003, 'W1AW', 'CT']]
  }, {
    variant: 'arrl_10m', points: [0, 4, 0], total: 4, score: 4, perspective: 'common',
    credits: [[2, 'CW', 'CT']]
  });
});

test('ARRL DX skips invalid states and source duplicates before counting call per band', () => {
  check({
    station: 'S50A', sent: 100, band: 'ALL', date: '2025-02-16', sourceDuplicates: [3],
    rows: [
      ['1400', 14000, 'W1AW', 'ZZ'], ['1401', 14001, 'W1AW', 'CT'],
      ['1402', 14002, 'N9RV', 'MT'], ['1403', 14003, 'N9RV', 'MT'], ['1404', 14004, 'N9RV', 'MT']
    ]
  }, {
    points: [0, 3, 0, 3, 0], total: 6, score: 12, perspective: 'non_w_ve',
    credits: [[2, '20M', 'CT'], [4, '20M', 'MT']]
  });
});
