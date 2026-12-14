import assert from 'node:assert/strict';
import test from 'node:test';
import { createArchiveClient } from '../modules/archive/client.js';
import { createSessionCodec } from '../modules/session/codec.js';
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

test('session and storage preserve unpadded URL-safe raw bytes with both encoders', async () => {
  const saved = [];
  const runtime = createStorageRuntime({ createStorage: async () => ({
    saveRawLog: async (_, text, meta) => saved.push(meta.rawBytesBase64)
  }) });
  const slot = { qsoData: {}, logFile: {}, rawLogBytes: new Uint8Array([0xfb, 0xff]) };
  const codec = createSessionCodec({
    getState: () => ({ compareCount: 1 }), sessionVersion: 1, cloneTsRange: () => null,
    getSlotById: id => id === 'A' ? slot : null
  });
  let calls = 0;
  for (const native of [false, true]) {
    slot.rawLogBytes.toBase64 = native ? function (options) {
      calls++;
      assert.deepEqual(options, { alphabet: 'base64url', omitPadding: true });
      return Buffer.from(this).toString('base64url');
    } : undefined;
    await runtime.persistDurableSlotLog('A', slot, 'text');
    assert.equal(codec.buildSessionPayload(true).slots[0].rawBytesBase64, '-_8');
  }
  assert.equal(calls, 2);
  assert.deepEqual(saved, ['-_8', '-_8']);
});

test('invalid worker and primary HTML fall through to a validated mirror log', async t => {
  const calls = [];
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async url => {
    calls.push(url);
    return new Response(url.includes('mirror') ? 'QSO: current' : '<html>Unavailable</html>');
  };
  const client = createArchiveClient({
    archiveBaseUrl: 'https://primary.invalid',
    archiveFallbackBaseUrls: ['https://mirror.invalid'],
    ensureDurableStorageReady: async () => null,
    runEngineTask: async () => ({ text: '<html>Unavailable</html>' })
  });
  assert.deepEqual(await client.fetchArchiveLogText('example.log'), {
    text: 'QSO: current', source: 'https://mirror.invalid/example.log'
  });
  assert.deepEqual(calls, ['https://primary.invalid/example.log', 'https://mirror.invalid/example.log']);
});
