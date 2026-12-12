import test from 'node:test';
import assert from 'node:assert/strict';
import { createArchiveClient } from '../modules/archive/client.js';

test('SQL script, WASM and initialization failures allow mirror fallback and a fresh search', async t => {
  const bases = ['https://first.test/', 'https://second.test/'];
  const client = createArchiveClient({
    sqlJsBaseUrls: bases,
    normalizeCall: value => value,
    getArchiveShardUrlsForCallsign: call => [call + '.sqlite'],
    withTimeoutPromise: promise => promise
  });
  const scripts = [];
  const failures = ['script', 'download', 'init'];
  let downloads = 0;
  let initialized = 0;
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.document;
  });
  globalThis.window = {};
  globalThis.document = {
    createElement: () => ({remove() { this.removed = true; }}),
    head: {
      appendChild(script) {
        scripts.push(script);
        if (failures[0] === 'script') {
          failures.shift();
          return script.onerror();
        }
        window.initSqlJs = async ({wasmBinary}) => {
          initialized++;
          assert.deepEqual(wasmBinary, new Uint8Array([5]));
          if (failures[0] === 'init') {
            failures.shift();
            throw new Error('Rejected WASM');
          }
          return {Database: class {
            exec() { return []; }
            prepare() { return {bind() {}, step: () => false, free() {}}; }
          }};
        };
        script.onload();
      }
    }
  };
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('.wasm')) {
      downloads++;
      assert.match(options.integrity, /^sha384-[A-Za-z0-9+/]{64}$/);
      assert.equal(url, scripts.at(-1).src.replace(/\.js$/, '.wasm'));
      if (failures[0] === 'download') {
        failures.shift();
        throw new Error('WASM integrity failure');
      }
    }
    return new Response(new Uint8Array([5]));
  };
  const lookup = call => client.queryRowsByCallsign(call);
  await assert.rejects(lookup('K1A'), /WASM integrity failure/);
  assert.deepEqual(await Promise.all([lookup('K1A'), lookup('K1B')]), [[], []]);
  assert.deepEqual(await lookup('K1C'), []);
  assert.deepEqual(scripts.map(s => s.src), [...bases, ...bases].map(base => base + 'sql-wasm.js'));
  assert.ok(scripts.every(s => s.crossOrigin === 'anonymous' && /^sha384-[A-Za-z0-9+/]{64}$/.test(s.integrity)));
  assert.ok(scripts.slice(0, 3).every(s => s.removed));
  assert.equal(downloads, 3);
  assert.equal(initialized, 2);
});
