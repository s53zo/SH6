import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

test('only committed slot generations supply compare indexes, even with a late re-derive', async t => {
  const previous = globalThis.self;
  let reply;
  globalThis.self = { postMessage: value => { reply = value; } };
  t.after(() => {
    if (previous === undefined) delete globalThis.self;
    else globalThis.self = previous;
  });
  await import('../modules/engine/task-worker.js');
  const text = await readFile(new URL('./fixtures/radio-m2.log', import.meta.url), 'utf8');
  const run = async (type, options = {}, expected = 'taskResult') => {
    reply = undefined;
    await self.onmessage({ data: { type, slotId: 'A', ...options } });
    assert.equal(reply.type, expected, reply.error);
    return reply.data;
  };
  const compare = slotLogVersion => run('compareBuckets', {
    slotIds: ['A'], loadedSlotIds: ['A'], slotVersions: { A: { slotLogVersion } }
  });
  const stage = stageId => run('analyzeLog', { filename: 'radio-m2.log', text, context: { stageId } });
  const large = Array.from({ length: 20001 }, (_, i) => ({ i, ts: Date.UTC(2025, 0, 1) + i * 1000, call: 'W1AW' }));
  await run('setCompareLog', { slotLogVersion: 1, log: large });
  await stage(1);
  await stage(2);
  await run('commitCompareLog', { slotLogVersion: 2, stageId: 1 }, 'taskError');
  assert.deepEqual(await compare(1), globalThis.SH6CompareCore.buildCompareBucketPayload([large]));
  await run('commitCompareLog', { slotLogVersion: 2, stageId: 2 });
  await run('deriveSlots', { slots: [{ slotId: 'A', slotLogVersion: 1, qsoData: { qsos: [] } }] });
  assert.deepEqual((await compare(2)).counts, [3]);
  await stage(3);
  await run('clearCompareSlots', { slotIds: ['A'] });
  await run('commitCompareLog', { slotLogVersion: 3, stageId: 3 }, 'taskError');
});
