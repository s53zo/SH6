import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateOpportunityPropagation, coordinatesToGrid } from '../modules/multipliers/opportunity-propagation.js';
import { createPropagationClient } from '../modules/propagation.js';

const station = { stationCall:'TK0C', stationGrid:'JN42JO' };
const ts = Date.UTC(2026, 10, 28, 6, 26);
const alaska = { prefix:'KL', lat:61.40, lon:-148.87 };
const observation = { call:'KL5DX', ts, frequencyKHz:14012, mode:'CW', band:'20M', source:'Log B', grid:'BP51BE' };
const candidate = { key:'country|20|KL', entityKey:'Alaska', group:'country', mode:'CW', band:'20M', observations:[] };

function fixture(resolve) {
  const batches = [];
  const client = createPropagationClient({ fetchImpl: async (url, options) => {
    const { pairs } = JSON.parse(options.body);
    batches.push(pairs);
    return Response.json({ results:pairs.map((pair, i) => {
      const value = resolve(pair);
      if (typeof value === 'string') return { id:String(i), error:value };
      return { id:String(i), tx:{grid:pair.tx_grid || 'BP51BE'}, predictions:[{ mode_assessment:{probability:value} }] };
    }) });
  } });
  return { client, batches };
}

test('Maidenhead conversion uses east-positive coordinates, including bounds', () => {
  assert.equal(coordinatesToGrid(alaska.lat, alaska.lon), 'BP51NJ');
  assert.equal(coordinatesToGrid(0, 0), 'JJ00AA');
  assert.equal(coordinatesToGrid(90, 180), 'RR99XX');
  assert.equal(coordinatesToGrid(-90, -180), 'AA00AA');
  assert.equal(coordinatesToGrid(91, 0), '');
  assert.equal(coordinatesToGrid(null, -20), '');
});

test('summarizes the maximum incoming reception at an observed instant and excludes zone rows', async () => {
  const {client, batches} = fixture(pair => pair.tx === 'KL5DX' ? 0.042 : 0.3);
  const a = {...candidate, observations:[observation,{...observation, call:'KL7ABC',grid:'',source:'RBN',ts:ts+60000,frequencyKHz:14026}]};
  const noTime = {...candidate, key:'missingTime', observations:[{...observation, ts:null}]};
  const lowBand = {...candidate, key:'lowBand', band:'160M', observations:[{...observation, band:'160M', frequencyKHz:1820}]};
  const zone = {...a, key:'zone',group:'cq_zone'};
  const progress = [];
  const rows = await calculateOpportunityPropagation([a, noTime, lowBand, zone, {...lowBand, key:'noTime160', observations:[]}],{client,station,onProgress:p=>progress.push(p)});
  assert.equal(batches.length,1);
  assert.deepEqual(batches[0].map(p=>[p.tx,p.tx_grid,p.rx,p.rx_grid,p.at,p.frequency_khz]),[
    ['KL5DX','BP51BE','TK0C','JN42JO','28/11/2026 06:26',14012],
    ['KL7ABC',undefined,'TK0C','JN42JO','28/11/2026 06:27',14026]
  ]);
  assert.equal(rows.get(a.key).best.source,'RBN');
  assert.equal(rows.get(a.key).best.locationSource,'Callsign lookup');
  assert.equal(rows.get(a.key).probability,0.3);
  assert.equal(rows.get(a.key).evaluated,2);
  assert.equal(rows.get(noTime.key).reason,'No timestamped observation');
  assert.equal(rows.get(lowBand.key).reason,'Model unavailable');
  assert.equal(rows.get('noTime160').reason,'Model unavailable');
  assert.equal(rows.has(zone.key),false);
  assert.deepEqual(progress.at(-1),{done:4,total:4});
});

test('a spot with unknown mode cannot use a different QSO’s mode to set the peak', async () => {
  const {client, batches} = fixture(() => 0.4);
  const unknownModeSpot = {...observation, call:'KL7ABC', mode:'', source:'Cluster'};
  const row = {...candidate, observations:[observation, unknownModeSpot]};
  const result = await calculateOpportunityPropagation([row], {station, client});
  assert.equal(result.get(row.key).evaluated, 1);
  assert.equal(result.get(row.key).count, 2);
  assert.deepEqual(batches.flat().map(pair => pair.tx), ['KL5DX']);
});

test('uses the entity grid for missing calls and for unresolved transmitters only', async () => {
  const {client,batches} = fixture(p => {
    if (p.tx === 'KL') return 0;
    if (p.tx === 'KL5DX') return 'KL5DX: invalid Maidenhead grid';
    if (p.tx === 'KL6A') return 'KL6A: no SH6 location';
    if (p.tx === 'KL9A') return 'TK0C: no SH6 location';
    return 'SH6 lookup unavailable';
  });
  const calls = ['', 'KL5DX', 'KL6A', 'KL9A','KL4A'];
  const candidates = calls.map((call,i)=>({...candidate,key:'row'+i,observations:[{...observation,call,grid:'',frequencyKHz:null,ts:ts+i*60000}]}));
  const result = await calculateOpportunityPropagation(candidates, {station, client,resolveDxcc:()=>alaska});
  assert.equal(batches.length,2);
  assert.equal(batches[1].length,2);
  assert.ok(batches[1].every(p=>p.tx==='KL' && p.tx_grid==='BP51NJ' && p.band==='20m'));
  for (const i of [0,1,2]) {
    const rec = result.get('row'+i); assert.equal(rec.evaluated,1);assert.equal(rec.probability,0);
    assert.equal(rec.best.grid,'BP51NJ');assert.equal(rec.best.locationSource,'DXCC location estimate');
  }
  assert.equal(result.get('row1').best.call,'KL5DX');
  assert.equal(result.get('row3').evaluated,0);
  assert.equal(result.get('row4').reason,'SH6 lookup unavailable');
  assert.equal(result.get('row4').retryError,'SH6 lookup unavailable');
  assert.equal(result.get('row3').retryError,null);
});

test('cancellation skips calls and cached results remain tied to the reference receiver', async () => {
  const {client,batches} = fixture(p=>p.rx==='TK0C'?0.04:0.05);
  const rows=[{...candidate,observations:[observation]}];
  await assert.rejects(calculateOpportunityPropagation(rows,{station,client,signal:AbortSignal.abort()}),{name:'AbortError'});
  const [a,b]=[await calculateOpportunityPropagation(rows,{station,client}),await calculateOpportunityPropagation(rows,{station:{stationCall:'4O3A',stationGrid:'JN92HJ'},client})];
  assert.equal(batches.length,2);
  assert.equal(a.get(candidate.key).best.locationSource,'Logged grid');
  assert.equal(a.get(candidate.key).probability,0.04);
  assert.equal(b.get(candidate.key).probability,0.05);
  assert.equal(batches[1][0].rx_grid,'JN92HJ');
});
