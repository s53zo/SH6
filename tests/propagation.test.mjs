import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPropagationPair, createPropagationClient } from '../modules/propagation.js';

const qso = {
  call: 'N2WQ', grid: 'FN21re', ts: Date.UTC(2025, 10, 29, 3, 13), band: '40M', freq: 7.055,
  mode: 'CW', raw: { STATION_CALLSIGN: 'S53ZO', MY_GRIDSQUARE: 'JN86cq' }
};
const { pair } = buildPropagationPair(qso);

test('incoming/reverse use the historical QSO minute, logged grids, exact kHz and known mode', () => {
  assert.deepEqual(pair, {
    tx: 'N2WQ', rx: 'S53ZO', at: '29/11/2025 03:13', tx_grid: 'FN21RE', rx_grid: 'JN86CQ',
    frequency_khz: 7055, mode: 'CW'
  });
  const reverse = buildPropagationPair(qso, {}, true).pair;
  assert.equal(reverse.rx, pair.tx);
  assert.equal(reverse.tx_grid, pair.rx_grid);
  const generic = buildPropagationPair({ ...qso, mode: 'SSB', freq: null }).pair;
  assert.equal(generic.mode, undefined);
  assert.equal(generic.band, '40m');
  assert.equal(generic.frequency_khz, undefined);
  assert.equal(buildPropagationPair({ ...qso, raw: { SUBMODE: 'USB' }, mode: 'SSB' }, { stationCall:'A1AA' }).pair.mode, 'USB');
  for (const invalid of [{band:'160M'}, {ts:null}, {ts:Date.now()+86400000}, {call:'<N2WQ>'}]) {
    assert.ok(buildPropagationPair({...qso,...invalid}).error);
  }
});

test('batch constraints, shared weather, zero probability, partial results and caching', async () => {
  let failed = true;
  const batches = [];
  const client = createPropagationClient({ fetchImpl: async (url, options) => {
    const { pairs } = JSON.parse(options.body);
    batches.push(pairs);
    const results = pairs.map(p => p.tx === 'W1FAIL' && failed
      ? { id: p.id, error: 'locator unavailable' }
      : { id: p.id, predictions:[{weather_id:'w1',mode_assessment:{probability:0}}] });
    return Response.json({ model:'SondaML', upstream_revision:'demo', weather:{w1:{test:1},w2:{}}, results });
  } });
  const items = Array.from({length:1002}, (_, i) => ({...pair, tx:'W'+i+'TEST'}));
  items.push({...pair, at:'30/11/2025 00:01'}, {...pair, at:'01/12/2025 00:01',tx:'W1FAIL'},items[0]);
  const seen = new Set();
  const values = await client.predict(items,{onResult:i=>seen.add(i)});
  assert.equal(seen.size, items.length);
  assert.deepEqual(batches.map(batch => batch.length), [1000, 3, 1]);
  assert.ok(batches.every(b=> b.length <= 1000 && new Set(b.map(p=>p.at.slice(0,10))).size <= 2));
  assert.equal(values[0].probability,0);
  assert.deepEqual(values[0].weather, {w1:{test:1}});
  assert.equal(values.at(-2).error,'locator unavailable');
  assert.equal(values.at(-1),values[0]);
  failed = false;
  const prior = batches.length;
  assert.equal((await client.predict(items)).at(-2).probability,0);
  assert.equal(batches.length, prior + 1);
  assert.equal(batches.at(-1).length, 1);
});

test('rate-limit retries and cancellation leave unresolved predictions retryable', async () => {
  let tries = 0;
  const client = createPropagationClient({fetchImpl: async () => {
    if (!tries++) return new Response(null,{status:429,headers:{'Retry-After':'0'}});
    return Response.json({results:[{id:'0', predictions:[{snr_total_db:-3}]}]});
  }});
  const controller = new AbortController();
  const initial = client.predict([pair], {signal:controller.signal});
  setTimeout(()=>controller.abort(), 20);
  await assert.rejects(initial, {name:'AbortError'});
  const [result] = await client.predict([pair]);
  assert.equal(result.probability,null);
  assert.equal(result.result.predictions[0].snr_total_db,-3);
  assert.equal(tries,2);
});

test('automatically repeats the same 1,000 pairs after a 429 before sending the next batch', async () => {
  const bodies = [];
  const client = createPropagationClient({ fetchImpl: async (_url, { body }) => {
    bodies.push(body);
    if (bodies.length === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '1' } });
    return Response.json({ results: JSON.parse(body).pairs.map(({ id }) => ({
      id, predictions: [{ mode_assessment: { probability: 0.87 } }]
    })) });
  } });
  const pairs = Array.from({ length: 1001 }, (_, index) => ({ ...pair, tx: 'W' + index + 'TEST' }));
  const results = await client.predict(pairs);
  assert.deepEqual(bodies.map(body => JSON.parse(body).pairs.length), [1000, 1000, 1]);
  assert.equal(bodies[1], bodies[0]);
  assert.equal(results.length, pairs.length);
  assert.ok(results.every(result => result.probability === 0.87));
});
