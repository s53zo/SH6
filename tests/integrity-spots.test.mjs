import assert from 'node:assert/strict';
import {multiplierContacts,correlateMultiplierSpots,loadMultiplierSpotHistory} from '../modules/integrity/spots.js';
import {renderMultiplierSpotReview} from '../modules/integrity/spot-view.js';
const ts=Date.UTC(2025,10,29,0,2),q={call:'DL1AA',ts,band:'20M',mode:'CW',freq:14.02,qsoNumber:7};
const credit={callsign:q.call,timestamp:ts,band:q.band,qsoNumber:7,group:'country',entityKey:'DL'};
const targets=multiplierContacts([q],{multiplierModelSupported:true,multiplierCredits:[credit,{...credit,group:'zone',entityKey:'14'}]});
assert.equal(targets.length,1);assert.equal(targets[0].credits.length,2);
assert.equal(multiplierContacts([q],{multiplierModelSupported:false}).length,0);
const spot={source:'Cluster',dxCall:'DL1AA',ts:ts-120000,band:'20M',freqKHz:14020,spotter:'K1AA'};
let rows=correlateMultiplierSpots(targets,[spot]);assert.equal(rows[0].minDelay,2);assert.equal(rows[0].maxDelay,3);assert.ok(!Object.hasOwn(rows[0],'frequencyDeltaKHz'));
rows=correlateMultiplierSpots(targets,[{...spot,ts:ts+30000}]);assert.ok(rows[0].minDelay<0);assert.match(rows[0].label,/order unknown/);
assert.equal(correlateMultiplierSpots(targets,[{...spot,ts:ts+60000}])[0].spot,null);
assert.equal(correlateMultiplierSpots(targets,[{...spot,ts:ts-660000}],10)[0].spot,null);
assert.equal(correlateMultiplierSpots(targets,[{...spot,dxCall:'DL2AA'}])[0].spot,null);
assert.equal(correlateMultiplierSpots(targets,[{...spot,band:'40M'}])[0].spot,null);
assert.equal(correlateMultiplierSpots(targets,[{...spot,source:'RBN',txMode:'SSB'}])[0].spot,null);
assert.ok(!Object.hasOwn(correlateMultiplierSpots([{...targets[0],freq:14}],[spot])[0],'frequencyDeltaKHz'));
const urls=[];
const fetchImpl=async url=>{
 urls.push(String(url));
 if(String(url).includes('/rbn?'))return {ok:true,json:async()=>({call:'DL1AA',ofUsSpots:[{...spot,ts:ts-60000,txMode:'CW'}],truncatedOfUs:true,errors:[]})};
 return {ok:true,text:async()=>`14020^DL1AA^${(ts-120000)/1000}^CQ^K1AA^x`};
};
const history=await loadMultiplierSpotHistory({targets,clusterBaseUrl:'https://test/spots',rbnUrl:'https://test/rbn',parseBand:()=> '20M',fetchImpl});
assert.equal(history.status,'partial');assert.ok(urls.some(u=>u.includes('2025/332.dat')),'prior-day spots included for midnight lookback');
assert.ok(history.spots.some(s=>s.source==='RBN'));assert.ok(history.spots.some(s=>s.source==='Cluster'));
const unavailable=await loadMultiplierSpotHistory({targets,clusterBaseUrl:'https://test/spots',rbnUrl:'https://test/rbn',parseBand:()=> '20M',fetchImpl:async()=>({ok:false,status:404})});
assert.equal(unavailable.status,'partial');assert.ok(unavailable.coverage.every(c=>c.status==='unavailable'));
const html=renderMultiplierSpotReview({multiplierSpots:{windowMinutes:10,history,rows:correlateMultiplierSpots(targets,[{...spot,spotter:'<b>unsafe</b>'}]),status:'Done'}},'A');
assert.ok(!html.includes('<b>unsafe</b>'));assert.ok(html.includes('&lt;b&gt;unsafe&lt;/b&gt;'));assert.ok(html.includes('data-index="0"'));
console.log('Multiplier spot correlation, minute uncertainty, mode/call/band filtering, cross-midnight history, partial/error coverage and safe rendering: PASS');
let callsRequested=0;
const limited=await loadMultiplierSpotHistory({targets:[...targets,{...targets[0],call:'DL2AA'},{...targets[0],call:'DL3AA'}],clusterBaseUrl:'https://test/spots',rbnUrl:'https://test/rbn',parseBand:()=> '20M',fetchImpl:async url=>{
 if(String(url).includes('/rbn?')) {callsRequested++;return {ok:false,status:429};}
 return {ok:true,text:async()=>''};
}});
assert.equal(limited.status,'partial');assert.ok(callsRequested<=2);assert.equal(limited.coverage.filter(c=>c.source==='RBN').length,3);
const controller=new AbortController();controller.abort();
await assert.rejects(()=>loadMultiplierSpotHistory({targets,clusterBaseUrl:'https://test/spots',rbnUrl:'https://test/rbn',parseBand:()=> '20M',signal:controller.signal,fetchImpl:async()=>{throw Error('Aborted');}}));
console.log('RBN rate limiting halts further requests; cancellation is explicit: PASS');
const both=correlateMultiplierSpots(targets,[spot,{...spot,source:'RBN',ts:ts+30000,txMode:'CW'}])[0];
assert.equal(both.spot.source,'Cluster');assert.equal(both.definiteWithinWindow,true);assert.ok(both.sameMinuteSpot);
const boundary=correlateMultiplierSpots(targets,[{...spot,ts:ts-600000}],10)[0];
assert.equal(boundary.definiteWithinWindow,false);assert.equal(boundary.maxDelay,11);assert.match(boundary.label,/boundary/);
assert.equal(correlateMultiplierSpots(targets,[{...spot,tx_mode:'SSB'}])[0].spot,null);
console.log('Definite prior spots survive same-minute observations; cutoff overlaps remain uncertain; RBN mode aliases respected: PASS');
const {gzipSync}=await import('node:zlib');
const zipped=await loadMultiplierSpotHistory({targets,clusterBaseUrl:'https://test/spots',rbnUrl:'https://test/rbn',parseBand:()=> '20M',fetchImpl:async url=>{
 if(String(url).includes('/rbn?')) return {ok:true,json:async()=>({call:'DL1AA',days:new URL(url).searchParams.get('days').split(','),ofUsSpots:[],errors:[]})};
 if(String(url).endsWith('.gz'))return new Response(gzipSync(`14020^DL1AA^${(ts-60000)/1000}^CQ^K1AA^x`));
 return {ok:false,status:404};
}});
assert.ok(zipped.coverage.filter(c=>c.source==='Cluster').every(c=>c.url.endsWith('.gz')));assert.ok(zipped.spots.filter(s=>s.source==='Cluster').every(s=>s.sourceUrl.endsWith('.gz')));
console.log('Gzip fallback preserves the actual source URL: PASS');

const hidden=renderMultiplierSpotReview({multiplierSpots:{history,windowMinutes:10,rows:[...correlateMultiplierSpots(targets,[spot]),{...targets[0],call:'HIDE-ME',spot:null,label:'No matching spot in loaded data'}]}},'A');
assert.ok(!hidden.includes('HIDE-ME'));assert.ok(hidden.includes('/ 2 off-RUN multiplier contacts'));
console.log('Unmatched rows hidden while full denominator retained: PASS');
const {offRunMultiplierContacts}=await import('../modules/integrity/spots.js');
const qs=[{...q,qsoNumber:1},{...q,call:'DL2AA',qsoNumber:2},{...q,call:'DL3AA',qsoNumber:3},{...q,call:'DL4AA',qsoNumber:4,freq:14}];
const scoring={multiplierModelSupported:true,multiplierCredits:qs.map(q=>({...credit,callsign:q.call,qsoNumber:q.qsoNumber}))};
const beforeSelection=JSON.stringify(qs),selection=offRunMultiplierContacts(qs,scoring,()=>['RUN','INBAND','SEARCH','SEARCH']);
assert.equal(selection.excludedRun,1);assert.equal(selection.uncertain,1);assert.deepEqual(selection.targets.map(q=>q.call),['DL2AA','DL3AA']);assert.equal(JSON.stringify(qs),beforeSelection);
console.log('RUN callers and uncertain/generic frequencies excluded; INBAND and off-band S&P eligible; source untouched: PASS');
const {createRequire}=await import('node:module');createRequire(import.meta.url)('../modules/analysis/core.js');
const operating=Array.from({length:12},(_,i)=>({...q,call:'DL'+i+'AA',qsoNumber:i+1,ts:ts+i*60000,freq:i===6?14.08:14.02,operatingStyleRole:'SEARCH'}));
const credits=[0,6].map(i=>({...credit,callsign:operating[i].call,qsoNumber:i+1,timestamp:operating[i].ts}));
const inferred=offRunMultiplierContacts(operating,{multiplierModelSupported:true,multiplierCredits:credits},globalThis.SH6AnalysisCore.classifyHistoricalOperatingStyles);
assert.equal(inferred.excludedRun,1);assert.equal(inferred.targets.length,1);assert.equal(inferred.targets[0].call,'DL6AA');
console.log('Real log-only classifier excludes the RUN caller and retains the off-frequency multiplier excursion: PASS');

const sparse=Array.from({length:3},(_,i)=>({...q,call:'W'+i+'AA',freq:14.02+i*.02,ts:ts+i*60000}));
const sparseBefore=JSON.stringify(sparse),classify=globalThis.SH6AnalysisCore.classifyHistoricalOperatingStyles;
assert.deepEqual(classify(sparse,Infinity),['SEARCH','SEARCH','SEARCH']);
assert.deepEqual(classify(sparse,Infinity,{operatingStyleSpotAnchors:[{source:'spots',ts:sparse[0].ts,band:'20M',freqMHz:14.02}]}),['INBAND','INBAND','INBAND']);
assert.equal(JSON.stringify(sparse),sparseBefore);
assert.deepEqual(classify(sparse,Infinity),['SEARCH','SEARCH','SEARCH']);
console.log('Explicit entrant anchors inform integrity classification without mutating contacts or leaking into historical classification: PASS');

const comparisonAnchors = [{source:'spots', ts:sparse[0].ts, band:'20M', freqMHz:14.02}];
const sharedResources = {};
for (const anchors of [comparisonAnchors, []]) {
  const {derived} = globalThis.SH6AnalysisCore.deriveLog(
    {qsos: structuredClone(sparse)}, {operatingStyleSpotAnchors: anchors}, sharedResources);
  assert.equal(derived.operatingStyle.meta.spotAnchorCount, anchors.length);
}
assert.equal(sharedResources.operatingStyleSpotAnchors, undefined);
console.log('Reference-data recalculation preserves the independent spot anchors of each compared log: PASS');

const ordered=renderMultiplierSpotReview({multiplierSpots:{rows:[{...both,call:'LATER',ts:ts+60000,index:2},{...both,call:'EARLIER',ts,index:1}]}},'A');
assert.ok(ordered.indexOf('EARLIER')<ordered.indexOf('LATER'));
assert.ok(!ordered.includes('<th>Credits</th>'));assert.ok(!ordered.includes('difference 0.00'));
console.log('Spot table defaults to QSO time and shows spot frequency without credits or offset: PASS');
