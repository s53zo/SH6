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
  assert.equal((await run('discardCompareLog', { stageId: 1 })).discarded, false);
  await run('commitCompareLog', { slotLogVersion: 2, stageId: 1 }, 'taskError');
  assert.deepEqual(await compare(1), globalThis.SH6CompareCore.buildCompareBucketPayload([large]));
  await run('commitCompareLog', { slotLogVersion: 2, stageId: 2 });
  await run('deriveSlots', { slots: [{ slotId: 'A', slotLogVersion: 1, qsoData: { qsos: [] } }] });
  assert.deepEqual((await compare(2)).counts, [3]);
  await stage(3);
  assert.equal((await run('discardCompareLog', { stageId: 3 })).discarded, true);
  await run('commitCompareLog', { slotLogVersion: 3, stageId: 3 }, 'taskError');
  assert.deepEqual((await compare(2)).counts, [3]);
  await stage(3);
  await run('clearCompareSlots', { slotIds: ['A'] });
  await run('commitCompareLog', { slotLogVersion: 3, stageId: 3 }, 'taskError');
});

test('large analysis sends ordered independent series while preserving QSO aliases', async t => {
  const prior = globalThis.self;
  const messages = [];
  globalThis.self = { postMessage: message => messages.push(structuredClone(message)) };
  t.after(() => {
    if (prior === undefined) delete globalThis.self;
    else globalThis.self = prior;
  });
  // An isolated module instance binds the handler on this test's worker scope.
  await import('../modules/engine/task-worker.js?series');
  assert.equal(messages.shift().type, 'workerReady');
  const core = globalThis.SH6AnalysisCore;
  t.after(() => { globalThis.SH6AnalysisCore = core; });
  const call = { call: 'K1ABC' };
  const expected = Array.from({ length: 50001 }, (_, i) => ({ hour: i, bands: { CW: i % 2 } }));
  globalThis.SH6AnalysisCore = {
    ...core,
    analyzeLogText: () => ({
      qsoData: { type: 'ADIF', qsos: Array(50001).fill(call), events: [call] },
      derived: { hourSeries: expected, dupes: [call], possibleErrors: [{ q: call }] }
    })
  };
  await self.onmessage({ data: { type: 'analyzeLog', key: 'example', splitSeries: true } });
  const final = messages.pop();
  assert.equal(final.type, 'taskResult', final.error);
  assert.deepEqual(messages.map(m => m.values.length), [20000, 20000, 10001]);
  assert.ok(messages.every(m => m.type === 'analysisSeries' && m.field === 'hourSeries' && m.key === final.key));
  assert.deepEqual(messages.flatMap(m => m.values), expected);
  const { derived, qsoData } = final.data;
  assert.deepEqual(derived.hourSeries, []);
  assert.equal(qsoData.qsos[0], qsoData.events[0]);
  assert.equal(qsoData.qsos[0], derived.dupes[0]);
  assert.equal(qsoData.qsos[0], derived.possibleErrors[0].q);
});
