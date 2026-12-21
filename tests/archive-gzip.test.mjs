import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { createArchiveClient } from '../modules/archive/client.js';

const url = 'https://test/SH6/logs_83.sqlite?v=1';
const gz = 'https://test/SH6/logs_83.sqlite.gz?v=1';

for (const scenario of ['gzip', 'decoded', 'unsupported', 'missing', 'truncated', 'invalid', 'both missing']) {
  test('archive shard ' + scenario, async t => {
    const saved = {fetch, DecompressionStream};
    t.after(() => { Object.assign(globalThis, saved); delete globalThis.window; });
    if (scenario === 'unsupported') globalThis.DecompressionStream = undefined;
    const calls = [];
    globalThis.fetch = async path => {
      calls.push(path);
      if (scenario === 'both missing' || (path === gz && scenario === 'missing')) {
        return new Response(null, {status:404});
      }
      if (path === url || scenario === 'decoded') return new Response('sqlite');
      const body = gzipSync(scenario === 'invalid' ? 'bad' : 'sqlite');
      return new Response(scenario === 'truncated' ? body.subarray(0, -4) : body);
    };
    globalThis.window = {initSqlJs:async () => ({Database:class {
      constructor(bytes) { this.valid = new TextDecoder().decode(bytes) === 'sqlite'; }
      exec(sql) {
        if (sql.includes('quick_check')) return [{values:[[this.valid ? 'ok' : 'corrupt']]}];
        return [];
      }
      close() {}
      prepare() {
        assert.ok(this.valid);
        return {bind() {}, step:() => false, free() {}};
      }
    }})};
    const client = createArchiveClient({
      normalizeCall:s => s, getArchiveShardUrlsForCallsign:() => [url],
      withTimeoutPromise:p => p, sqlJsBaseUrls:['https://test/']
    });
    if (scenario === 'both missing') {
      await assert.rejects(client.queryRowsByCallsign('S53ZO'), /404/);
    } else {
      await Promise.all([client.queryRowsByCallsign('S53ZO'),client.queryRowsByCallsigns(['S53ZO'])]);
      await client.queryRowsByCallsign('S53ZO');
    }
    assert.deepEqual(calls, scenario === 'unsupported' ? [url]
      : ['gzip', 'decoded'].includes(scenario) ? [gz] : [gz, url]);
  });
}
