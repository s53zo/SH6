import test from 'node:test';
import assert from 'node:assert/strict';
import '../modules/compare/compare-core.js';
import '../modules/analysis/core.js';
import '../modules/engine/compare-log.js';

const core = globalThis.SH6CompareCore;

test('Rates in Compare resolves duplicates within the selected radio before the peak window', () => {
  const source = [
    'START-OF-LOG: 3.0', 'CONTEST: CQ-WW-CW', 'CALLSIGN: TK0C', 'CATEGORY-OPERATOR: MULTI-OP',
    'QSO: 21015 CW 2026-11-28 0200 TK0C 599 15 PZ5DX 599 09 0',
    'QSO: 21015 CW 2026-11-28 0201 TK0C 599 15 PZ5DX 599 09 1',
    'QSO: 21015 CW 2026-11-28 0202 TK0C 599 15 PZ5DX 599 09 1',
    'QSO: 21015 CW 2026-11-28 0203 TK0C 599 15 PZ5TW 599 09 1',
    'END-OF-LOG:'
  ].join('\n');
  const rows = SH6AnalysisCore.analyzeLogText(source, 'radio.log').qsoData.qsos;
  assert.deepEqual(rows.map(q => q.isDupe), [false, true, true, false]);
  const filters = {
    radioFilter: '1', rangeFilter: { start: 2, end: 4, excludeDupes: true },
    timeRange: { startTs: rows[1].ts, endTs: rows[3].ts }
  };
  for (const list of [rows, SH6CompareProjection.buildCompareLog(rows)]) {
    list.forEach(Object.freeze);
    const ids = f => core.buildCompareBucketPayload([[], list], f).buckets.flatMap(b => b.lists[1]);
    assert.deepEqual(ids(filters), [1, 3]);
    assert.deepEqual(ids({ ...filters, timeRange: { startTs: rows[2].ts, endTs: rows[3].ts } }), [3]);
    assert.deepEqual(ids({ ...filters, radioFilter: '' }), [3]);
  }
});

test('UTC bucket keys match Date for a full week on either side of 1970', () => {
  for (const year of [1955, 2026]) {
    const start = Date.UTC(year, 10, 28, 23, 50);
    const rows = Array.from({length: 1008}, (_, i) => ({i, ts: start + i * 600000}));
    const expected = rows.map(({ts}) => {
      const date = new Date(ts);
      return `${date.getUTCDay()}-${date.getUTCHours() * 6 + Math.floor(date.getUTCMinutes() / 10)}`;
    });
    rows.push({i: rows.length, ts: null});
    const result = core.buildCompareBucketPayload([rows.reverse()]);
    assert.deepEqual(result.buckets.map(bucket => bucket.key), [...expected, 'unknown']);
    assert.deepEqual(result.buckets.map(bucket => bucket.lists[0][0]), Array.from({length: 1009}, (_, i) => i));
  }
});

test('station counts respect the report band and radio without changing stored counts', () => {
  const rows = ['15M','20M','20M'].map((band,i) => ({i, band, call:'PZ5DX', callCount:3, txId:i % 2}));
  const filters = {bandFilter:'20M', stationQsoRange:{min:2,max:2}};
  assert.deepEqual(core.applyLogFilters(rows, filters), rows.slice(1));
  assert.deepEqual(core.applyLogFilters(rows, {...filters,radioFilter:'1'}), []);
  assert.deepEqual(core.applyLogFilters(rows,{stationQsoRange:{min:3,max:3}}), rows);
});
