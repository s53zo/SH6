import assert from 'node:assert/strict';
import test from 'node:test';
import { createArchiveClient } from '../modules/archive/client.js';
import { createStorageRuntime } from '../modules/storage/runtime.js';

test('archive refresh ignores legacy snapshots and slot persistence leaves the downloaded entry intact', async t => {
  const path = 'example.log';
  let entry = { text: 'QSO: old', meta: { source: 'Session' } };
  const storage = {
    loadComparePerspectives: async () => [],
    saveArchiveLog: async (_, text, meta) => { entry = { text, meta }; },
    loadArchiveLog: async () => entry,
    saveRawLog: async () => {}
  };
  const runtime = createStorageRuntime({ createStorage: async () => storage });
  let calls = 0;
  let body = 'QSO: current';
  const client = createArchiveClient({
    archiveBaseUrl: 'https://example.invalid',
    ensureDurableStorageReady: runtime.ensureDurableStorageReady,
    runEngineTask: async () => { calls++; return { text: body }; }
  });
  assert.equal((await client.fetchArchiveLogText(path)).text, body);
  await runtime.persistDurableSlotLog('A', { logFile: { source: 'Session', path } }, 'QSO: old');
  assert.equal((await client.fetchArchiveLogText(path)).text, body);
  assert.equal(calls, 1);
  entry.meta.fetchedAt = 0;
  body = 'QSO: updated';
  assert.equal((await client.fetchArchiveLogText(path)).text, body);
  assert.equal(calls, 2);
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => new Response('<html>error</html>');
  body = 'invalid';
  assert.equal(await client.fetchArchiveLogText(path, { refresh: true }), null);
  assert.equal(entry.text, 'QSO: updated');
});

test('same-slot durable writes complete in order without blocking other slots', async () => {
  const writes = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const runtime = createStorageRuntime({ createStorage: async () => ({
    loadComparePerspectives: async () => [],
    saveRawLog: async (id, text) => {
      if (text === 'first') await gate;
      writes.push([id, text]);
    }
  }) });
  const first = runtime.persistDurableSlotLog('A', {}, 'first');
  const second = runtime.persistDurableSlotLog('A', {}, 'second');
  await runtime.persistDurableSlotLog('B', {}, 'independent');
  assert.deepEqual(writes, [['B', 'independent']]);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(writes.slice(1), [['A', 'first'], ['A', 'second']]);
});
