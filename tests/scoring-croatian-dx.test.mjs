import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';
import { createSpotMultiplierMapper } from '../modules/multipliers/spot-identity.js';
import { buildScoreHistory } from '../modules/multipliers/score-adapter.js';
import '../modules/analysis/core.js';

const core = globalThis.SH6AnalysisCore;
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const env = {
  ctyTable: core.parseCtyDat(read('cty.dat')),
  scoringSpec: JSON.parse(read('data/contest_scoring_spec.json'))
};

const dates = { 2024: 21, 2025: 20, 2026: 19, 2027: 18 };
function score(
  rows,
  { year = 2026, station = 'S53M', contest = '9A-DX', path = '', band = 'ALL', mode = 'MIXED' } = {}
) {
  const log = [
    'START-OF-LOG: 3.0',
    'CONTEST: ' + contest,
    'CALLSIGN: ' + station,
    'CATEGORY-BAND: ' + band,
    'CATEGORY-MODE: ' + mode,
    ...rows.map(
      ([
        call,
        received,
        freq = 14020,
        tx = 'CW',
        time = '1500',
        day = 0,
        sent = station.startsWith('9A') ? 'OS' : '28'
      ]) => {
        const report = tx === 'CW' ? '599' : '59';
        return `QSO: ${freq} ${tx} ${year}-12-${dates[year] + day} ${time} ${station} ${report} ${sent} ${call} ${report} ${received}`;
      }
    ),
    'END-OF-LOG:'
  ].join('\n');
  const parsed = core.parseLogFile(log, 'test.log');
  const derived = core.buildDerived(
    parsed.qsos,
    { logFile: { name: 'test.log', path }, events: parsed.events },
    env
  );
  return { ...derived.scoring, qsos: parsed.qsos, hours: derived.hourPointSeries };
}

for (const year of [2024, 2025, 2026, 2027]) {
  test('9A DX multiplier perspectives for ' + year, () => {
    const rows = [
      ['9A5M', 'ZG'],
      ['9A2AA', 'NA'],
      ['DL1ABC', '28'],
      ['K1ABC', '06']
    ];
    for (const station of ['S53M', '9A1AA']) {
      const result = score(rows, { year, station });
      const home = station === '9A1AA';
      assert.ok(buildScoreHistory({ scoring: result, scoringEvents: result.qsos }).supported);
      assert.equal(result.ruleId, 'croatian_dx');
      assert.deepEqual(result.computedPointsByIndex, home ? [1, 1, 2, 6] : [6, 6, 1, 3]);
      assert.equal(result.qsos[3].ituZone, 6);
      const groups = result.multiplierPerspective.groups;
      assert.deepEqual(
        groups,
        year >= 2026
          ? ['dxcc_country', 'itu_zone', 'croatian_license_plate']
          : home
            ? ['dxcc_country', 'itu_zone']
            : ['itu_zone', 'croatian_license_plate']
      );
      assert.equal(result.computedScore, (home ? 10 : 16) * (year >= 2026 ? 7 : home ? 5 : 4));
      assert.ok(result.multiplierCredits.every((c) => c.scopeKey === '20M|CW'));
    }
  });
}

test('9A DX points, band and mode resets, duplicate and UTC bonus boundaries', () => {
  const rows = [
    ['K1ABC', '08', 3505],
    ['K1ABC', '08', 7010],
    ['K1ABC', '08', 7010],
    ['K1ABC', '08', 7150, 'PH'],
    ['DL1ABC', '28', 1820],
    ['9A5M', 'ZG', 3505],
    ...['1359', '1400', '2259', '2300', '0459', '0500', '1359', '1400'].map((t, i) => [
      'S5' + i + 'ABC',
      '28',
      14020,
      'CW',
      t,
      i >= 4 ? 1 : 0
    ])
  ];
  const dx = score(rows);
  assert.deepEqual(dx.computedPointsByIndex, [6, 6, 0, 6, 2, 10, 0, 1, 1, 3, 3, 1, 1, 0]);
  assert.deepEqual(
    score(rows, { station: '9A1AA' }).computedPointsByIndex,
    [10, 8, 0, 8, 4, 1, 0, 2, 2, 4, 4, 2, 2, 0]
  );
  assert.deepEqual(
    dx.multiplierCredits.filter((c) => c.entityKey === '8').map((c) => c.scopeKey),
    ['80M|CW', '40M|CW', '40M|SSB']
  );
});

test('9A DX rejects invalid exchanges and band/mode without consuming the call', () => {
  const rows = [
    ['9A5M', 'XX'],
    ['9A5M', 'ZG'],
    ['K1ABC', '91'],
    ['K1ABC', '59'],
    ['DL1ABC', '00'],
    ['DL1ABC', '28', 10110],
    ['K2ABC', '08', 14080, 'RY'],
    ['DL1ABC', '28', 14020, 'CW', '1500', 0, 'ZG']
  ];
  assert.deepEqual(score(rows).computedPointsByIndex, [0, 6, 0, 3, 0, 0, 0, 0]);
  const mixed = [
    ['9A5M', 'ZG'],
    ['9A5M', 'ZG', 14250, 'PH'],
    ['9A5M', 'ZG', 7010]
  ];
  assert.deepEqual(score(mixed, { band: '20M', mode: 'SSB' }).computedPointsByIndex, [0, 6, 0]);
  assert.equal(
    score(mixed, { contest: 'UNKNOWN', path: '9A_HRS_Contest/Croatian_DX_Contest/2025/test.log', year: 2025 })
      .computedMultiplierTotal,
    6
  );
  assert.notEqual(score(mixed, { contest: '9A-CW' }).ruleId, 'croatian_dx');
});

test('9A DX spot projections follow the edition and never infer a license plate', () => {
  const map = createSpotMultiplierMapper(core, () => ({ country: 'Croatia', ituZone: 28 }));
  for (const year of [2025, 2026]) {
    const scoring = score([['K1ABC', '08']], { year });
    const project = (comment) =>
      map({ dxCall: '9A5M', band: '20M', comment }, { derived: { scoring } }).map((c) => c.group);
    assert.deepEqual(project('CW'), year === 2025 ? ['itu_zone'] : ['dxcc_country', 'itu_zone']);
    assert.deepEqual(project('RTTY'), []);
    assert.deepEqual(project('FM'), []);
    const restricted = score([['K1ABC', '08', 7010]], { year, band: '40M', mode: 'CW' });
    assert.deepEqual(
      map({ dxCall: '9A5M', band: '20M', mode: 'CW' }, { derived: { scoring: restricted } }),
      []
    );
    assert.deepEqual(
      map({ dxCall: '9A5M', band: '40M', mode: 'PH' }, { derived: { scoring: restricted } }),
      []
    );
  }
});

test('a corrected 9A exchange counts in the hourly report and phone variants share one duplicate key', () => {
  const result = score([
    ['9A5M', 'XX', 14250, 'PH'],
    ['9A5M', 'ZG', 14250, 'PH'],
    ['9A5M', 'ZG', 14250, 'USB']
  ]);
  assert.deepEqual(result.computedPointsByIndex, [0, 6, 0]);
  assert.deepEqual(
    result.qsos.map((q) => q.isDupe),
    [false, false, true]
  );
  assert.equal(result.hours[0].points, 6);
});

test('HRS Robot serial-prefixed exchanges match original 9A DX contacts in rates and multipliers', () => {
  const rows = [
    ['EA8BW', '36', 28032, 'CW', '1402'],
    ['XR1D', '14', 28032, 'CW', '1406'],
    ['9A1AA', 'OS', 14035, 'CW', '1407'],
    ['HG4W', '28', 14035, 'CW', '1508']
  ];
  for (const year of [2025, 2026]) {
    for (const station of ['S53M', '9A5M']) {
      const original = score(rows, { year, station });
      const archive = score(
        rows.map(([call, exchange, freq, mode, time], i) => [
          call,
          '0000 ' + exchange,
          freq,
          mode,
          time,
          0,
          '000' + (i + 1) + (station === 'S53M' ? ' 28' : ' ZG')
        ]),
        { year, station }
      );
      assert.deepEqual(archive.computedPointsByIndex, station === 'S53M' ? [3, 3, 6, 1] : [6, 6, 1, 2]);
      assert.deepEqual(archive.hours, original.hours);
      assert.deepEqual(archive.multiplierCredits, original.multiplierCredits);
      assert.equal(archive.computedScore, original.computedScore);
      assert.equal(archive.qsos[0].ituZone, 36);
      assert.ok(archive.computedMultiplierTotal > 0);
    }
  }
});

// Offline snapshots from https://github.com/s53zo/Hamradio-Contest-logs-Archives/tree/main/9A_HRS_Contest/Croatian_DX_Contest/2025
// Expected raw scores and UTC hours cross-checked against the original Cabrillo files
// at https://9adx-contest.com/public_logs_2025/2025-12-20_<call>.log before adjudication.
const archiveComparison = {
  S53M: {
    contacts: 1870,
    points: 6418,
    peakMinute: 32,
    zones: 224,
    plates: 120,
    score: 2207792,
    hours: [
      228, 300, 261, 177, 373, 328, 336, 330, 306, 600, 628, 208, 0, 356, 512, 154, 95, 245, 201, 181, 161,
      125, 200, 113
    ]
  },
  RG9A: {
    contacts: 1856,
    points: 8422,
    peakMinute: 24,
    zones: 172,
    plates: 121,
    score: 2467646,
    hours: [
      548, 541, 318, 446, 458, 354, 632, 480, 318, 440, 304, 0, 0, 238, 387, 217, 222, 320, 376, 351, 350,
      417, 375, 330
    ]
  }
};

for (const [call, expected] of Object.entries(archiveComparison)) {
  test(
    '2025 9A DX archive comparison preserves hourly points, minute rates and multipliers for ' + call,
    () => {
      const name = call + '.log';
      const path = '9A_HRS_Contest/Croatian_DX_Contest/2025/' + name;
      const fixture = new URL('./fixtures/9a-dx/' + name + '.gz', import.meta.url);
      const parsed = core.parseLogFile(gunzipSync(readFileSync(fixture)).toString('utf8'), name);
      assert.equal(parsed.qsos.length, expected.contacts);
      const { scoring, hourPointSeries, minutePointSeries } = core.buildDerived(
        parsed.qsos,
        { logFile: { name, path }, events: parsed.events },
        env
      );
      const startHour = Date.UTC(2025, 11, 20, 14) / 3600000;
      const hourly = new Map(hourPointSeries.map((row) => [row.hour, row.points]));
      assert.deepEqual(
        Array.from({ length: 24 }, (_, i) => hourly.get(startHour + i) ?? 0),
        expected.hours
      );
      assert.equal(Math.max(...minutePointSeries.map((row) => row.points)), expected.peakMinute);
      assert.equal(
        minutePointSeries.reduce((sum, row) => sum + row.points, 0),
        expected.points
      );
      assert.equal(scoring.computedQsoPointsTotal, expected.points);
      const credits = (group) => scoring.multiplierCredits.filter((row) => row.group === group).length;
      assert.equal(credits('itu_zone'), expected.zones);
      assert.equal(credits('croatian_license_plate'), expected.plates);
      assert.equal(scoring.computedMultiplierTotal, expected.zones + expected.plates);
      assert.equal(scoring.computedScore, expected.score);
    }
  );
}

test('9A DX ADIF serials cannot supply zones or override complete exchanges', () => {
  function adif(exchange) {
    const p = core.parseLogFile(
      '<EOH><STATION_CALLSIGN:4>S53M<CONTEST_ID:5>9A-DX<QSO_DATE:8>20251220<TIME_ON:6>150000<MODE:2>CW<BAND:3>20M<CALL:5>K1ABC<STX:1>1<SRX:1>2' +
        exchange +
        '<EOR>',
      'test.adi'
    );
    const d = core.buildDerived(p.qsos, { logFile: { name: 'test.adi' } }, env);
    return [d.scoring.computedQsoPointsTotal, p.qsos[0].ituZone];
  }
  assert.equal(adif('')[0], 0);
  assert.equal(adif('<STX_STRING:2>28')[0], 0);
  assert.equal(adif('<SRX_STRING:2>08')[0], 0);
  assert.deepEqual(adif('<STX_STRING:2>28<APP_N1MM_EXCHANGE1:2>08'), [3, 8]);
});

test('9A DX uses the contest window and HRS entry band despite stray dates and check QSOs', () => {
  function points(notes, path = '') {
    const raw = [
      'START-OF-LOG: 3.0',
      'CONTEST: 9A-DX',
      'CALLSIGN: S53M',
      'CATEGORY-BAND: ALL',
      ...notes,
      'QSO: 14020 CW 2024-12-20 1500 S53M 599 28 K1AAA 599 08',
      'QSO: 14020 CW 2025-12-20 1501 S53M 599 28 K1BBB 599 08',
      'QSO: 14020 CW 2025-12-20 1502 S53M 599 28 K1CCC 599 08',
      'QSO: 7020 CW 2025-12-20 1503 S53M 599 28 K1DDD 599 08',
      'END-OF-LOG:'
    ].join('\n');
    const p = core.parseLogFile(raw, 'local.log');
    return core.buildDerived(p.qsos, { logFile: { name: 'local.log', path } }, env).scoring
      .computedQsoPointsTotal;
  }
  const label = 'SOAPBOX: Source category label: 20M.';
  const total = points([]);
  assert.ok(total > 6);
  assert.equal(points([label]), total);
  assert.equal(
    points([label, 'SOAPBOX: Recreated from 9A HRS HF Robot public QSO table for Croatian DX Contest 2025.']),
    6
  );
  assert.equal(points([], '9A_HRS_Contest/Croatian_DX_Contest/2024/local.log'), 0);
});
