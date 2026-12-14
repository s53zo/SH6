import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('worker retains the WPX prefix for comparisons of a selected station', async t => {
  let reply;
  const previous = globalThis.self;
  globalThis.self = {postMessage: message => { reply = message; }};
  t.after(() => {
    if (previous === undefined) delete globalThis.self;
    else globalThis.self = previous;
  });
  await import('../modules/engine/task-worker.js');
  const text = await readFile(new URL('./fixtures/radio-m2.log', import.meta.url), 'utf8');
  const direct = globalThis.SH6AnalysisCore.analyzeLogText(text, 'radio-m2.log', {}, {});
  for (const slotId of ['A', 'B']) {
    await self.onmessage({data: {type:'analyzeLog', filename:'radio-m2.log', text, slotId, slotLogVersion:1}});
    assert.equal(reply.type, 'taskResult', reply.error);
    assert.deepEqual(structuredClone(reply.data), structuredClone(direct));
  }
  await self.onmessage({data: {
    type:'compareBuckets', slotIds:['A','B'], loadedSlotIds:['B'], slotVersions:{B:{slotLogVersion:1}},
    filters:{searchKind:'wpx', search:'HB2', monthOfYear:7}
  }});
  assert.equal(reply.type, 'taskResult', reply.error);
  assert.deepEqual(reply.data.counts, [0,1]);
  assert.deepEqual(reply.data.buckets[0].lists, [[],[0]]);
});
