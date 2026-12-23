// Run from the checkout to measure. This script may live in another checkout.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { crc32, gzipSync } from 'node:zlib';

const { createArchiveClient } = await import(pathToFileURL(resolve('modules/archive/client.js')));
const { createSpotsDataRuntime } = await import(pathToFileURL(resolve('modules/spots/data-runtime.js')));
const origin = 'https://history.invalid';
const normalizeCall = call => call.trim().toUpperCase();
const calls = Array.from({length: 64}, (_, i) => 'K' + i + 'TEST');
const days = ['20251129', '20251130'];
const perDay = 1000;
const cluster = Array.from({length: 10000}, (_, i) =>
  `14020^${calls[i % calls.length]}^${1764374400 + i}^CQ^RX1^x\n`).join('');
const compressed = gzipSync(cluster);
const log = 'START-OF-LOG: 3.0\nCALLSIGN: K0TEST\nQSO: 14020 CW 2025-11-29 0000 K0TEST 599 05 DL1AA 599 14\nEND-OF-LOG:\n';

function rbnPayload(query) {
  const dates = query.get('days').split(',');
  const results = query.get('calls').split(',').map(call => {
    const ofUsSpots = dates.flatMap(day => Array.from({length: perDay}, (_, i) => ({
      ts: Date.UTC(2025, 10, Number(day.slice(-2))) + i * 1000,
      dxCall: call, spotter: 'RX' + i % 20, freqKHz: 14020, txMode: 'CW', snr: 12
    })));
    return {call, days: dates, ofUsSpots, byUsSpots: [], errors: [],
      totalOfUs: ofUsSpots.length, totalByUs: 0, total: ofUsSpots.length,
      truncatedOfUs: false, truncatedByUs: false};
  });
  return JSON.stringify({batchVersion: 1, results});
}

// Materialize actual SQLite files, adapting just the sql.js interface used by the client.
const directory = mkdtempSync(resolve(tmpdir(), 'sh6-history-'));
const databases = [];
const shards = new Map();
const shardPath = call => '/logs_' + (crc32(call) & 255).toString(16).padStart(2, '0') + '.sqlite';
const archiveCalls = Array.from({length: 256}, (_, i) => 'N' + i + 'TEST');
function prepareShards() {
  const groups = Map.groupBy(archiveCalls, shardPath);
  for (const [path, names] of groups) {
    const file = directory + path;
    const db = new DatabaseSync(file);
    try {
      db.exec('CREATE TABLE logs(callsign TEXT, path TEXT, contest TEXT, year INTEGER, mode TEXT, season TEXT, subcontest TEXT, detail TEXT)');
      const insert = db.prepare("INSERT INTO logs VALUES (?, ?, 'CQWW', 2025, 'CW', 'fall', '', '')");
      for (const name of names) insert.run(name, name + '.log');
    } finally { db.close(); }
    shards.set(path, readFileSync(file));
  }
}
class Database {
  constructor(bytes) {
    const file = resolve(directory, 'read-' + databases.length);
    writeFileSync(file, bytes);
    this.db = new DatabaseSync(file, {readOnly: true});
    databases.push(this.db);
  }
  exec(sql) {
    return [{values: this.db.prepare(sql).all().map(row => Object.values(row))}];
  }
  prepare(sql) {
    const statement = this.db.prepare(sql);
    let rows, i = -1;
    return {
      bind(params) { rows = statement.all(...params); },
      step() { return ++i < rows.length; },
      getAsObject() { return rows[i]; },
      free() { rows = null; }
    };
  }
}

let requests, bytes, active, peak, fault;
async function fixtureFetch(url, options = {}) {
  const {origin: host, pathname, searchParams} = new URL(url);
  assert.equal(host, origin);
  requests++;
  peak = Math.max(peak, ++active);
  try {
    await sleep(fault === 'slow' ? 150 : 5, undefined, {signal: options.signal});
    if (fault === 'offline') throw new TypeError('Service unavailable');
    if (fault === 'cut') {
      bytes += 16;
      return new Response(new ReadableStream({
        start(controller) { controller.enqueue(new Uint8Array(16)); },
        pull(controller) { controller.error(new Error('Interrupted body')); }
      }));
    }
    const body = fault === 'html' ? '<html>Unavailable</html>'
      : pathname === '/rbn' ? rbnPayload(searchParams)
      : pathname === '/2025/333.dat.gz' ? compressed
      : pathname === '/K0TEST.log' ? log
      : pathname.endsWith('.sqlite.gz') ? gzipSync(shards.get(pathname.slice(0, -3)))
      : shards.get(pathname);
    assert.ok(body, url);
    bytes += Buffer.byteLength(body);
    return new Response(body);
  } finally { active--; }
}

async function measure(label, expected, run, failure = '') {
  requests = bytes = active = peak = 0;
  fault = failure;
  const start = performance.now();
  const result = await run();
  console.log(JSON.stringify({label, requests, bytes, peak, ms: +(performance.now() - start).toFixed(1), result}));
  if (expected !== null) assert.equal(requests, expected, label);
  if (!requests) assert.equal(bytes, 0);
  return result;
}

const spots = () => createSpotsDataRuntime({normalizeCall, rbnProxyUrl: origin + '/rbn'});
const saved = new Map();
const archive = () => createArchiveClient({
  normalizeCall, sqlJsBaseUrls: [origin], archiveBaseUrl: origin,
  getArchiveShardUrlsForCallsign: call => [origin + shardPath(call)],
  withTimeoutPromise: promise => promise,
  ensureDurableStorageReady: async () => ({
    loadArchiveLog: async path => saved.get(path),
    saveArchiveLog: async (path, text, meta) => saved.set(path, {text, meta})
  })
});

async function benchmark() {
  const client = spots();
  const scan = async () => {
    const rows = await client.fetchRbnSpotsBatch(calls, days);
    assert.equal(rows.size, calls.length);
    for (const call of calls) {
      const row = rows.get(call);
      assert.deepEqual(row.errors, []);
      assert.equal(row.ofUsSpots.length, perDay * days.length);
      assert.equal(row.ofUsSpots[0].dxCall, call);
    }
    return rows.size * perDay * days.length;
  };
  await measure('RBN cold', 2, scan);
  await measure('RBN warm', 0, scan);
  const isolated = await measure('RBN nested spot isolated', 1, async () => {
    const shared = spots();
    const read = async () => (await shared.fetchRbnSpotsBatch([calls[0]], days)).get(calls[0]).ofUsSpots[0];
    (await read()).spotter = 'MUTATED';
    return (await read()).spotter === 'RX0';
  });
  const readCluster = () => client.fetchSpotFile(origin + '/2025/333.dat.gz');
  await measure('cluster concurrent cold', 1, async () => {
    assert.deepEqual(await Promise.all([readCluster(), readCluster()]), [cluster, cluster]);
  });
  await measure('cluster warm', 0, async () => assert.equal(await readCluster(), cluster));

  await measure('RBN slow overlapping readers', 1, async () => {
    const shared = spots();
    const read = () => shared.fetchRbnSpotsBatch(calls.slice(0, 2), days);
    const [first, second] = await Promise.all([read(), read()]);
    for (const rows of [first, second]) assert.equal(rows.get(calls[0]).ofUsSpots.length, 2000);
  }, 'slow');
  await measure('archive slow overlapping readers', 1, async () => {
    const shared = archive();
    const read = () => shared.queryRowsByCallsign(archiveCalls[0]);
    const [first, second] = await Promise.all([read(), read()]);
    assert.equal(first.length, 1);
    assert.deepEqual(first, second);
  }, 'slow');

  for (const failure of ['cut', 'offline']) {
    const retry = spots();
    const read = () => retry.fetchRbnSpotsBatch(calls.slice(0, 2), days);
    await measure('RBN ' + failure, 1, () => assert.rejects(read,
      failure === 'cut' ? /Interrupted body/ : /Service unavailable/), failure);
    await measure('RBN recovery ' + failure, 1, async () => assert.equal((await read()).size, 2));
  }

  const index = archive();
  const lookup = async () => {
    const result = await index.queryRowsByCallsigns([...archiveCalls, ...archiveCalls]);
    assert.equal(result.size, archiveCalls.length);
    for (const call of archiveCalls) {
      assert.equal(result.get(call).partial, false);
      assert.deepEqual(result.get(call).rows.map(row => row.path), [call + '.log']);
    }
    return result.size;
  };
  await measure('archive cold', shards.size, lookup);
  assert.equal(peak, 4);
  await measure('archive warm', 0, lookup);
  for (const failure of ['cut', 'offline']) {
    const retry = archive();
    const read = async () => (await retry.queryRowsByCallsigns([archiveCalls[0]])).get(archiveCalls[0]);
    // When gzip is supported, a failed read also tries the uncompressed shard.
    const attempts = typeof DecompressionStream === 'function' ? 2 : 1;
    await measure('archive ' + failure, attempts, async () => assert.equal((await read()).partial, true), failure);
    await measure('archive recovery ' + failure, 1, async () => assert.equal((await read()).rows.length, 1));
  }

  const load = () => index.fetchArchiveLogText('K0TEST.log');
  const valid = async () => assert.equal((await load()).text, log);
  await measure('log cold', 1, valid);
  await measure('log warm', 0, valid);
  saved.clear();
  const rejected = await measure('log HTML rejected', 1, async () => (await load()) === null, 'html');
  const recovered = await measure('log recovery', null, async () => (await load())?.text === log);

  const retry = archive();
  const init = window.initSqlJs;
  window.initSqlJs = async () => { throw new Error('WASM unavailable'); };
  await assert.rejects(retry.queryRowsByCallsign(archiveCalls[0]), /WASM unavailable/);
  window.initSqlJs = init;
  const restored = await measure('SQL loader recovery', null, async () =>
    (await retry.queryRowsByCallsign(archiveCalls[0]).catch(() => [])).length === 1);
  if (!process.argv.includes('--observe')) {
    assert.ok(isolated, 'Cold RBN batch exposed cached spot');
    assert.ok(rejected && recovered, 'HTML accepted or cached');
    assert.ok(restored, 'SQL loader retained a rejected promise');
  }
}

const original = globalThis.fetch;
try {
  globalThis.fetch = fixtureFetch;
  globalThis.window = {initSqlJs: async () => ({Database})};
  prepareShards();
  await benchmark();
} finally {
  globalThis.fetch = original;
  delete globalThis.window;
  for (const db of databases) db.close();
  rmSync(directory, {recursive: true, force: true});
}
