import assert from 'node:assert/strict';
import test from 'node:test';
import { createSpotsDataRuntime } from '../modules/spots/data-runtime.js';

const days = ['20261128', '20261129'];
const start = Date.UTC(2026, 10, 28, 12);
const end = start + 60000;
const makeClient = () => createSpotsDataRuntime({rbnProxyUrl:'https://test.invalid/rbn'});
const scope = (bandsByCall, extra = {}) => ({ofUsOnly:true, filters:{bandsByCall, startTs:start, endTs:end, mode:'CW', ...extra}});

function reply(call, dates, spots, extra = {}) {
  const ofUsSpots = spots.map((s, i) => ({dxCall:call, spotter:'RX'+i, freqKHz:14020, ...s}));
  return {call, days:dates, errors:[], byUsSpots:[], ofUsSpots, totalOfUs:ofUsSpots.length,
    total:ofUsSpots.length, totalByUs:0, truncatedOfUs:false, truncatedByUs:false, ...extra};
}

test('filtered RBN URL includes per-call bands and bounds; only a complete covering selection can be reused', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const q = new URL(url).searchParams;
    requests.push(q);
    const dated = q.get('days').split(',');
    const calls = q.get('calls')?.split(',') ?? [q.get('call')];
    const bands = new Map((q.get('bands') || '').split(';').filter(Boolean).map(s => s.split(':')));
    const results = calls.map(call => reply(call, dated, (bands.get(call) || '20M,40M').split(',')
      .map(band => ({band, ts:start, txMode:'CW'}))));
    return Response.json(q.has('calls') ? {batchVersion:1, exactCallsigns:true, filterVersion:q.has('filterVersion') ? 1 : undefined, results} : results[0]);
  });
  const api = makeClient(), calls = ['S21FIA','S53ZO/P'];
  const options = scope({S21FIA:['40m','20M','40M'], 'S53ZO/P':['15M']});
  const first = await api.fetchRbnSpotsBatch(calls,days,options);
  assert.equal(first.get('S21FIA').ofUsSpots.length,2);
  assert.deepEqual(Object.fromEntries(requests[0]), {
    calls:'S21FIA,S53ZO/P', days:days.join(','), ofUsOnly:'1', filterVersion:'1',
    from:String(start), to:String(end), txMode:'CW', bands:'S21FIA:20M,40M;S53ZO/P:15M'
  });
  await api.fetchRbnSpotsBatch(calls,days,options);
  const narrow = await api.fetchRbnSpotsBatch(['S21FIA'],[days[0]],scope({S21FIA:['20M']}));
  assert.deepEqual(narrow.get('S21FIA').ofUsSpots.map(s=>s.band),['20M']);
  assert.equal(narrow.get('S21FIA').totalOfUs,1);
  assert.equal(requests.length,1);
  await api.fetchRbnSpotsBatch(['S21FIA'],days,scope({S21FIA:['20M']},{startTs:start-1}));
  await api.fetchRbnSpotsBatch(['S21FIA'],days,scope({S21FIA:['20M']},{mode:'SSB'}));
  await api.fetchRbnSpotsBatch(['S21FIA'],days,{ofUsOnly:true});
  await api.fetchRbnSpots('S21FIA',days);
  assert.equal(requests.length,5,'wider times, changed mode, all bands, and full-history report each need coverage');
  assert.equal(requests[3].has('filterVersion'),false);
  assert.equal(requests[4].get('call'),'S21FIA');
  const absent = await api.fetchRbnSpotsBatch(['S21FIA'],days,scope({S21FIA:['10M']}));
  assert.equal(absent.get('S21FIA').ofUsSpots.length,0);
  assert.equal(requests.length,5,'complete unfiltered coverage can satisfy a filtered empty selection');
});

test('legacy batch and single-call fallback apply time, transmit mode and bands locally; ambiguous metadata survives', async t => {
  const spots = [
    {ts:start-1,band:'20m',txMode:'CW'}, {ts:start,band:'20m',txMode:'CW'},
    {ts:end,band:'20m',mode:'CQ',txMode:'CW'}, {ts:end+1,band:'20m',txMode:'CW'},
    {ts:start,band:'40m',txMode:'CW'}, {ts:start,band:'20m',txMode:'USB'},
    {ts:start,band:'',mode:'CQ'}, {ts:start,band:'14000',txMode:'unknown'},
    {ts:start,band:'20.0m',txMode:'CW'}, {ts:start,band:'20 meters',txMode:'CW'}, {ts:start,band:'020m',txMode:'CW'}
  ];
  let single = false;
  t.mock.method(globalThis,'fetch',async url=>{
    const params = new URL(url).searchParams;
    if(single && params.has('calls'))return new Response('',{status:404});
    const result = reply('S21FIA',days,spots);
    return Response.json(params.has('calls') ? {batchVersion:1,results:[result]} : result);
  });
  for (single of [false,true]) {
    const result=(await makeClient().fetchRbnSpotsBatch(['S21FIA'],days,scope({S21FIA:['20M']}))).get('S21FIA');
    assert.deepEqual(result.ofUsSpots.map(s=>s.spotter),['RX1','RX2','RX6','RX7','RX8','RX9','RX10']);
    assert.equal(result.total,7);
    assert.deepEqual(result.byUsSpots,[]);
  }
});

test('bounded recovery keeps the call-specific selection through smaller calls and days and preserves partial results',async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async url=>{
    const params=new URL(url).searchParams;
    const calls=params.get('calls').split(','),dates=params.get('days').split(',');
    requests.push(params);
    const results=calls.map(call=>reply(call,dates,[],{truncatedOfUs:calls.length>1 || dates.length>1,
      errors:call==='S53ZO/P' && dates.length===1 ? [{error:'missing archive'}] : []}));
    return Response.json({batchVersion:1,exactCallsigns:true,filterVersion:1,maxSpots:1,results});
  });
  const api=makeClient(), options=scope({S21FIA:['20M'],'S53ZO/P':['40M']});
  const result=await api.fetchRbnSpotsBatch(['S21FIA','S53ZO/P'],days,options);
  assert.equal(result.get('S21FIA').truncatedOfUs,false);
  assert.equal(result.get('S53ZO/P').errors.length,2);
  for (const q of requests) {
    assert.equal(q.get('from'),String(start));assert.equal(q.get('to'),String(end));assert.equal(q.get('txMode'),'CW');
    const expected=q.get('calls').split(',').map(c=>c+':'+(c==='S21FIA'?'20M':'40M')).join(';');
    assert.equal(q.get('bands'),expected);
  }
  requests.length=0;
  await api.fetchRbnSpotsBatch(['S21FIA','S53ZO/P'],days,options);
  assert.ok(requests.length>0 && requests.every(q=>q.get('calls')==='S53ZO/P'));
});

test('concurrent filtered empty responses stay isolated from another scope and from independent cancellation', async t=>{
  const release=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const params=new URL(url).searchParams;
    await new Promise((resolve,reject)=>{
      release.push(resolve);
      options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true});
    });
    return Response.json({batchVersion:1,exactCallsigns:true,filterVersion:1,results:[reply(params.get('calls'),days,[])]});
  });
  const api=makeClient();
  const controller=new AbortController();
  const aborted=api.fetchRbnSpotsBatch(['S21FIA'],days,{...scope({S21FIA:['20M']}),signal:controller.signal});
  const complete=api.fetchRbnSpotsBatch(['S21FIA'],days,scope({S21FIA:['20M']}));
  const equivalent=api.fetchRbnSpotsBatch(['S21FIA'],days,scope({S21FIA:['20m']}));
  const other=api.fetchRbnSpotsBatch(['S21FIA'],days,scope({S21FIA:['40M']}));
  controller.abort();
  await assert.rejects(aborted,{name:'AbortError'});
  assert.equal(release.length,3);
  release.forEach(fn=>fn());
  await Promise.all([complete,equivalent,other]);
});

test('a legacy portable batch cannot cache another station or false empty coverage', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const params = new URL(url).searchParams;
    calls.push(params.has('calls') ? 'batch' : 'single');
    if (params.has('calls')) return Response.json({batchVersion:1, results:[reply(params.get('calls'), days, [])]});
    const call = params.get('call');
    return Response.json(reply(call === 'FR/G3TXF' ? 'G3TXF' : 'OK2', days, []));
  });
  const api = makeClient();
  for (const call of ['FR/G3TXF', 'OK2-31097']) {
    for (let attempt = 0; attempt < 2; attempt++) {
      await assert.rejects(api.fetchRbnSpotsBatch([call], days), /Unexpected RBN callsign/);
    }
  }
  assert.deepEqual(calls, ['batch', 'single', 'batch', 'single', 'batch', 'single', 'batch', 'single']);
});

test('single-call RBN fallback requires the response to identify the station', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const params = new URL(url).searchParams;
    if (params.has('calls')) return new Response(null, {status: 405});
    const result = reply('FR/G3TXF', days, []);
    delete result.call;
    return Response.json(result);
  });
  await assert.rejects(makeClient().fetchRbnSpotsBatch(['FR/G3TXF'], days), /Unexpected RBN callsign/);
});
