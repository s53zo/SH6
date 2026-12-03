import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSpotsDataRuntime} from '../modules/spots/data-runtime.js';

const start = Date.UTC(2025, 10, 29);
const proxy = 'https://proxy.example/';

function station() {
  return {
    qsoData: {qsos: []},
    derived: {contestMeta: {stationCallsign: 'TEST'}, timeRange: {minTs: start, maxTs: start + 60000}}
  };
}

function reply(call, days) {
  return Response.json({call, days, ofUsSpots: [], byUsSpots: [], errors: []});
}

test('replacing a log during a retry never overwrites or rederives the replacement', async t => {
  const slot = station();
  let release, started;
  const gate = new Promise(resolve => { release = resolve; });
  const firstStarted = new Promise(resolve => { started = resolve; });
  t.mock.method(globalThis, 'fetch', async url => {
    const query = new URL(url).searchParams;
    if (query.get('call') === 'TEST') {
      started();
      await gate;
    }
    return reply(query.get('call'), query.get('days').split(','));
  });
  const anchors = [];
  const runtime = createSpotsDataRuntime({rbnProxyUrl: proxy,
    refreshOperatingStyleSpotAnchors: current => anchors.push(current.rbnState.lastCall)});
  const first = runtime.loadRbnForCurrentLog(slot, true);
  await firstStarted;
  slot.rbnState = null;
  slot.derived.contestMeta.stationCallsign = 'NEXT';
  await runtime.loadRbnForCurrentLog(slot, true);
  release();
  await first;
  assert.equal(slot.rbnState.lastCall, 'NEXT');
  assert.deepEqual(anchors, ['NEXT']);
});

test('both station loaders observe Retry-After even when integrity requests an immediate retry', async t => {
  const calls = t.mock.method(globalThis, 'fetch', async () => new Response(null,
    {status: 429, headers: {'Retry-After': '120'}}));
  const runtime = createSpotsDataRuntime({spotsBaseUrl: proxy, rbnProxyUrl: proxy});
  const slot = station();
  for (const [source, load] of [['spots', runtime.loadSpotsForCurrentLog], ['rbn', runtime.loadRbnForCurrentLog]]) {
    const before = calls.mock.callCount();
    await load(slot);
    const data = slot[source + 'State'];
    try {
      assert.equal(data.status, 'qrx');
      data.lastErrorAt -= 65000;
      await load(slot, true);
      assert.equal(calls.mock.callCount(), before + 1);
    } finally {
      clearTimeout(data.retryTimer);
    }
  }
});

test('changing selected UTC dates uses only evidence from those dates when reusing the cache', async t => {
  const calls = t.mock.method(globalThis, 'fetch', () => Response.json({
    call: 'TEST', days: ['20251129', '20251130'], errors: [], byUsSpots: [],
    ofUsSpots: [{dxCall: 'TEST', ts: start}, {dxCall: 'TEST', ts: start + 86400000}]
  }));
  const runtime = createSpotsDataRuntime({rbnProxyUrl: proxy});
  await runtime.fetchRbnSpots('TEST', ['20251129', '20251130']);
  const day = await runtime.fetchRbnSpots('TEST', ['20251130']);
  assert.deepEqual(day.days, ['20251130']);
  assert.equal(day.ofUsSpots.length, 1);
  assert.equal(day.ofUsSpots[0].ts, start + 86400000);
  assert.equal(day.total, 1);
  assert.equal(calls.mock.callCount(), 1);
});
