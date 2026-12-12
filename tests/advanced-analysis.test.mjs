import assert from 'node:assert/strict';
import test from 'node:test';
import {
  minute,
  overlap,
  bandChanges,
  runSegments,
  operatorMatrix,
  survival,
  planHours,
  scorePeriods
} from '../modules/advanced/model.js';
import {
  matchSignals,
  predictionSamples,
  openingWindows,
  spotImpact,
  validSpots
} from '../modules/advanced/evidence.js';
import { reports } from '../modules/advanced/reports.js';
import { arc, daylight } from '../modules/advanced/replay.js';

const start = Date.UTC(2025, 10, 29);
function contact(offset, call, band = '20M', op = 'S51AA', radio = '0') {
  return {
    ts: start + offset * minute,
    call,
    mode: 'CW',
    style: 'RUN',
    band,
    radio,
    slot: 'A',
    points: 3,
    credits: [],
    qso: { country: 'Japan', op, freq: 14.025 }
  };
}
const a = [contact(0, 'JA1ABC'), contact(1, 'JA1ABC'), contact(5, 'JA1ABC/P'), contact(15, 'JA1ABC', '15M')];
const b = [contact(10, 'JA1ABC'), contact(17, 'JA1ABC', '10M')];

test('overlap partitions first call-band contacts while retaining repeated and portable calls', () => {
  const results = overlap(a, b);
  assert.deepEqual(
    results.map((r) => r.side),
    ['Both', 'Primary only', 'Primary only', 'Reference only']
  );
  assert.deepEqual(results[0].own, a.slice(0, 2));
  assert.equal(results[0].delta, 10);
  assert.equal(overlap(a, b, false).length, 2);
});
test('band transitions and RUN detection stay on the same radio and respect gaps', () => {
  const rows = [a[0], contact(0, 'DL1AA', '40M', 'S53F', '1'), ...a.slice(1)];
  assert.deepEqual(
    bandChanges(rows, 15).map((m) => [m.from, m.to, m.before.length, m.after.length]),
    [['20M', '15M', 3, 1]]
  );
  assert.equal(bandChanges(rows, 5).length, 0);
  assert.deepEqual(runSegments(rows)[0].rows, a.slice(0, 3));
  assert.equal(runSegments([a[0], a[1], contact(7, 'JA1ABC')]).length, 0);
});
test('operator comparison uses the same mode/band/hour and leaves absent peers unknown', () => {
  const model = operatorMatrix([
    a[0],
    contact(0, 'JA2A'),
    contact(1, 'JA2B', '20M', 'S52AA'),
    contact(1, 'JA2C', '15M', '')
  ]);
  assert.equal(model[0].index, 200);
  assert.equal(model.find((r) => r.op === 'Unassigned').index, null);
});
test('survival respects full multiplier identity and timing', () => {
  const c = { group: 'country', countingScope: 'per_band', scopeKey: '20M', entityKey: 'JA' };
  const credit = { ...c, identity: JSON.stringify(Object.values(c)) };
  const rejection = { ...c, timestamp: start + minute, reason: 'already_credited' };
  const log = {
    rows: [{ ...a[0], credits: [credit] }],
    source: {
      scoring: {
        multiplierRejections: [
          rejection,
          { ...rejection, scopeKey: '40M' },
          { ...rejection, duplicate: true },
          { ...rejection, timestamp: start }
        ]
      }
    }
  };
  assert.deepEqual(survival(log)[0].later, [rejection]);
});
test('the planner ranks hours, provides alternatives and respects the operating budget', () => {
  const plan = planHours([{ rows: [...a, contact(65, 'JA1CC')], start }], 1);
  assert.deepEqual(
    plan.map((r) => r.active),
    [true, false]
  );
  assert.equal(plan[0].alternative.band, '15M');
});
test('unsupported scoring falls back to signed contact changes with a reconciled total', () => {
  const model = scorePeriods({ source: {}, rows: a }, { source: {}, rows: b }, 15);
  assert.equal(model.scored, false);
  assert.equal(model.rows.at(-1).balance, 2);
});
test('RBN comparisons keep exact calls and pair receivers at most once', () => {
  const spot = {
    ts: start,
    spotter: 'JA1RX',
    spotterRaw: 'JA1RX-1',
    dxCall: 'TK/S53F',
    band: '20M',
    mode: 'CW',
    snr: 12
  };
  const observed = validSpots(
    { status: 'ready', raw: { ofUsSpots: [spot, { ...spot, dxCall: 'S53F' }] } },
    { start, end: start, call: 'TK/S53F' }
  );
  assert.deepEqual(observed, [spot]);
  const pairs = matchSignals(
    [spot, spot],
    [
      { ...spot, spotterRaw: 'JA1RX-2' },
      { ...spot, snr: 10 }
    ],
    () => ({ direction: 'NE' })
  );
  assert.deepEqual(
    pairs.map((p) => p.delta),
    [2]
  );
});
test('openings keep country/band gaps distinct and model the path to the primary only', () => {
  const windows = openingWindows(
    [contact(20, 'JA1ABC'), contact(55, 'JA1ABC')],
    [contact(0, 'JA2ABC')],
    [],
    [],
    () => null
  );
  assert.equal(windows.length, 2);
  assert.equal(windows[0].start, start);
  const samples = predictionSamples(
    windows[0],
    { stationCall: 'FR/G3TXF', stationGrid: 'LG79QC' },
    () => null
  );
  assert.equal(samples.length, 7);
  assert.equal(samples[4].pair.rx, 'FR/G3TXF');
  assert.equal(samples[4].pair.tx, 'JA1ABC');
  assert.equal(samples[4].pair.at, '29/11/2025 00:00');
});
test('cluster burst windows exclude other bands and end at five minutes', () => {
  const events = [
    contact(1, 'A'),
    contact(5, 'B'),
    contact(6, 'B'),
    contact(7, 'C', '40M'),
    contact(10, 'D')
  ];
  const rows = spotImpact({ start, end: start + 30 * minute, rows: events }, [
    { ts: start + 5 * minute, band: '20M' },
    { ts: start + 7 * minute, band: '20M' }
  ]);
  assert.equal(rows.length, 1);
  assert.deepEqual(
    rows[0].after.map((e) => e.call),
    ['B', 'B']
  );
  assert.equal(rows[0].newCalls, 1);
  assert.equal(rows[0].spots.length, 2);
});
test('great circle paths take opposite routes across the antimeridian', () => {
  const from = { lat: 5, lon: 175 },
    to = { lat: 5, lon: -175 };
  assert.notEqual(arc(from, to, false), arc(from, to, true));
  assert.doesNotMatch(arc(from, to, true), /NaN|Infinity/);
});

test('daylight shading includes the summer pole at each solstice', () => {
  assert.match(daylight(Date.UTC(2025, 5, 21)), /points="0,-10 /);
  assert.match(daylight(Date.UTC(2025, 11, 21)), /points="0,350 /);
});

test('a band selection cannot turn interrupted contacts into a continuous run', () => {
  const dated = [contact(0, 'A'), contact(1, 'B', '40M'), contact(2, 'C'), contact(3, 'D')];
  const ui = {
    table(headers, rows) {
      assert.equal(rows.length, 0);
      return '';
    }
  };
  reports.runs({
    a: { source: { dated }, rows: dated.filter((e) => e.band === '20M') },
    settings: { band: '20M' },
    ui
  });
});
