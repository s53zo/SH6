import assert from 'node:assert/strict';
import {mergeDays} from '../modules/spots/rbn-batch.js';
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

test('busy station schedules recovery and recalculates only after successful RBN data', async t => {
  const slot = station();
  let attempts = 0, refreshed = 0, resume, delay;
  t.mock.method(globalThis, 'setTimeout', (callback, ms) => { resume = callback; delay = ms; return 123; });
  t.mock.method(globalThis, 'fetch', async () => ++attempts === 1
    ? new Response(null, {status:503})
    : reply('TEST', ['20251129']));
  const runtime = createSpotsDataRuntime({rbnProxyUrl:proxy, refreshOperatingStyleSpotAnchors: () => refreshed++});
  await runtime.loadRbnForCurrentLog(slot);
  assert.equal(slot.rbnState.status, 'qrx');
  assert.equal(delay, 15000);
  assert.equal(refreshed, 0);
  slot.rbnState.lastErrorAt -= delay;
  resume();
  await slot.rbnState.inflightPromise;
  assert.equal(attempts, 2);
  assert.equal(slot.rbnState.status, 'ready');
  assert.equal(refreshed, 1);
});

test('cancelling integrity during a busy batch wait prevents another query', async t => {
  const controller = new AbortController();
  const calls = t.mock.method(globalThis, 'fetch', () => Response.json({error:'Server busy'}));
  const runtime = createSpotsDataRuntime({rbnProxyUrl:proxy});
  await assert.rejects(runtime.fetchRbnSpotsBatch(['TEST'], ['20251129'], {
    signal: controller.signal, onProgress: progress => { if (progress.retryAt) controller.abort(); }
  }), {name:'AbortError'});
  assert.equal(calls.mock.callCount(), 1);
});

test('persistent station busy responses back off and leave manual retry available', async t => {
  const timers = [];
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => { timers.push({callback, delay}); return 123; });
  const calls = t.mock.method(globalThis, 'fetch', () => new Response(null, {status:503}));
  const slot = station();
  const runtime = createSpotsDataRuntime({rbnProxyUrl:proxy});
  await runtime.loadRbnForCurrentLog(slot);
  for (const delay of [15000, 30000, 60000]) {
    const timer = timers.shift();
    assert.equal(timer.delay, delay);
    slot.rbnState.lastErrorAt -= delay;
    timer.callback();
    await slot.rbnState.inflightPromise;
  }
  assert.equal(timers.length, 0);
  assert.equal(slot.rbnState.status, 'error');
  assert.equal(calls.mock.callCount(), 4);
});

test('station history replaces a capped response with complete daily results and caches it', async t => {
  const days = ['20251129', '20251130'];
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const dates = new URL(url).searchParams.get('days').split(',');
    requests.push(dates);
    const capped = dates.length > 1;
    return Response.json({
      call: 'TEST', days: dates, errors: [], capPerSide: 1,
      ofUsSpots: [], byUsSpots: [{day: dates[0]}], truncatedByUs: capped,
      total: dates.length, totalByUs: dates.length, totalOfUs: 0
    });
  });
  const runtime = createSpotsDataRuntime({normalizeCall: v => v, rbnProxyUrl: proxy});
  const result = await runtime.fetchRbnSpots('TEST', days);
  assert.deepEqual(result.byUsSpots, days.map(day => ({day})));
  assert.equal(result.totalByUs, 2);
  assert.equal(result.truncatedByUs, false);
  assert.equal(result.capPerSide, 1);
  await runtime.fetchRbnSpots('TEST', days);
  assert.deepEqual(requests, [days, [days[0]], [days[1]]]);
});

test('failed or still capped daily recovery preserves partial station data without caching it', async t => {
  const days = ['20251129', '20251130'];
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    requests++;
    const dates = new URL(url).searchParams.get('days').split(',');
    if (requests === 2) throw new Error('Offline');
    return Response.json({call: 'TEST', days: dates, errors: [], truncatedOfUs: true,
      ofUsSpots: [{original: dates.length === 2}], byUsSpots: []});
  });
  const runtime = createSpotsDataRuntime({normalizeCall: v => v, rbnProxyUrl: proxy});
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await runtime.fetchRbnSpots('TEST', days);
    assert.equal(result.truncatedOfUs, true);
    assert.deepEqual(result.ofUsSpots, [{original: true}]);
  }
  assert.equal(requests, 4);
});

test('daily busy retries only the failed date and retains uncached partial history on exhaustion', async t => {
  const days = ['20251129', '20251130'];
  const delays = [], requests = [];
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => { delays.push(delay); queueMicrotask(callback); });
  t.mock.method(globalThis, 'fetch', async url => {
    const dates = new URL(url).searchParams.get('days').split(',');
    requests.push(dates);
    if (dates[0] === days[1] && requests.length <= 6) {
      return new Response('busy', {status:503, headers:{'Retry-After':'2'}});
    }
    return Response.json({call:'TEST', days:dates, errors:[], truncatedOfUs:dates.length > 1,
      ofUsSpots:[{day:dates[0]}], byUsSpots:[{day:dates[0]}]});
  });
  const runtime = createSpotsDataRuntime({normalizeCall:v=>v, rbnProxyUrl:proxy});
  const partial = await runtime.fetchRbnSpots('TEST', days);
  assert.equal(partial.truncatedOfUs, true);
  assert.equal(partial.errors.length, 1);
  assert.equal(partial.ofUsSpots.length, 1);
  assert.deepEqual(requests, [days,[days[0]],...Array(4).fill([days[1]])]);
  assert.deepEqual(delays, [2000,2000,2000]);
  const complete = await runtime.fetchRbnSpots('TEST', days);
  assert.equal(complete.total, 4);
  assert.equal(complete.totalByUs, 2);
  assert.equal(complete.totalOfUs, 2);
});

test('daily totals honor explicit counts, missing counts and of-us-only requests', () => {
  const part = {days:['20251129'],ofUsSpots:[{}],byUsSpots:[{}],errors:[]};
  const pieces = [part, {...part,days:['20251130'],totalOfUs:4,totalByUs:3}];
  const both = mergeDays('TEST', pieces, false);
  assert.deepEqual([both.totalOfUs,both.totalByUs,both.total],[5,4,9]);
  const one = mergeDays('TEST', pieces, true);
  assert.deepEqual([one.totalOfUs,one.totalByUs,one.total,one.byUsSpots],[5,0,5,[]]);
});
