import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchArchiveText, looksLikeLog } from '../modules/archive/fetch-text.js';
import { createArchiveClient } from '../modules/archive/client.js';

const path = 'CQWW/ph/2026/s53mm.log';
const urls = ['https://primary.invalid/', 'https://mirror.invalid/'].map((base) => base + path);
const text =
  'START-OF-LOG: 3.0\nCALLSIGN: S53MM\nQSO: 14000 PH 2026-10-24 0010 S53MM 59 15 K1ABC 59 05\nEND-OF-LOG:';
for (const reason of ['timeout', 'html', 'unavailable']) {
  test('archive mirror recovers from ' + reason, async (t) => {
    const seen = [];
    t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
      seen.push(url);
      if (url === urls[1]) return new Response(text);
      if (reason === 'timeout')
        return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
      if (reason === 'html') return new Response('<html>unavailable</html>');
      return new Response('', { status: 503 });
    });
    const data = await fetchArchiveText(urls, (body) => looksLikeLog(path, body), 20);
    assert.deepEqual(seen, urls);
    assert.deepEqual(data, { text, url: urls[1] });
  });
}
test('exhausted worker downloads do not repeat and respect cache refresh', async (t) => {
  const pageFetch = t.mock.method(globalThis, 'fetch', async () => new Response(text));
  const client = createArchiveClient({
    archiveBaseUrl: 'https://primary.invalid',
    archiveFallbackBaseUrls: ['https://mirror.invalid'],
    runEngineTask: async (task, payload) => {
      assert.equal(task, 'archiveText');
      assert.deepEqual(payload, { urls, path });
      return { exhausted: true };
    },
    ensureDurableStorageReady: async () => ({
      loadArchiveLog: async () => ({ text, meta: { archiveCacheVersion: 2, fetchedAt: 0 } })
    })
  });
  assert.equal((await client.fetchArchiveLogText(path)).text, text);
  assert.equal(await client.fetchArchiveLogText(path, { refresh: true }), null);
  assert.equal(pageFetch.mock.callCount(), 0);
});
