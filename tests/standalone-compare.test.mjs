import assert from 'node:assert/strict';
import test from 'node:test';
import '../modules/compare/compare-core.js';

test('standalone comparison and worker.js resolve radio-scoped Rates without loading analysis', async t => {
  const rows = [
    ['PZ5DX', '15M', 'CW', '0', false],
    ['PZ5DX', '15M', 'CW', '1', true],
    ['PZ5DX', '15M', 'CW', '1', true],
    ['PZ5DX', '15M', 'SSB', '1', false],
    ['PZ5DX', '20M', 'CW', '1', false]
  ].map(([call, band, mode, txId, isDupe], i) => Object.freeze({
    call, band, mode, txId, isDupe, i, qsoNumber: i + 1, ts: i * 60000
  }));
  const filters = { radioFilter: '1', rangeFilter: { start: 2, end: 5, excludeDupes: true } };
  const ids = result => result.buckets.flatMap(bucket => bucket.lists[0]);
  assert.equal(globalThis.SH6AnalysisCore, undefined);
  assert.deepEqual(ids(SH6CompareCore.buildCompareBucketPayload([rows], filters)), [1, 3, 4]);
  let reply;
  const previous = globalThis.self;
  globalThis.self = { postMessage: value => { reply = value; } };
  t.after(() => {
    if (previous === undefined) delete globalThis.self;
    else globalThis.self = previous;
  });
  await import('../worker.js');
  self.onmessage({ data: { type: 'compareBuckets', logs: [rows], filters } });
  assert.deepEqual(ids(reply.data), [1, 3, 4]);
});
