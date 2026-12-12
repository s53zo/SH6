import test from 'node:test';
import assert from 'node:assert/strict';
import '../modules/compare/compare-core.js';

const core = globalThis.SH6CompareCore;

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
