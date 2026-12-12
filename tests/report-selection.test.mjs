import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../modules/reports/selection.js';
import '../modules/compare/compare-core.js';

const { filtersFor, sourceKey } = SH6ReportSelection;

test('a report selection identifies the same slot, source revision and projection', () => {
  const snapshot = {slot:'B', revision:42, filters:{band:'15M',radio:'0',years:[2026],months:[11]}};
  const key = sourceKey(snapshot);
  assert.equal(key, sourceKey(structuredClone(snapshot)));
  for (const change of [{slot:'A'},{revision:43},{filters:{...snapshot.filters,band:'20M'}}]) {
    assert.notEqual(sourceKey({...snapshot,...change}), key);
  }
  const filters = filtersFor({country:'SURINAME',mode:'CW'},'log-country-filter',{slot:'B',band:'15M'});
  assert.equal(filters.reportSlot, 'B');
  const contacts = ['15M','20M','15M'].map((band,id)=>({id,band,country:'Suriname',mode:'CW'}));
  assert.deepEqual(SH6CompareCore.applyLogFilters(contacts, filters).map(q=>q.id),[0,2]);
});

test('one-minute buckets, month boundaries and partial time locks use inclusive UTC intervals', () => {
  const context = { slot:'B',band:'',lock:{startTs:90000,endTs:180000} };
  assert.deepEqual(filtersFor({minute:'1'},'log-minute',context).timeRange,{startTs:90000,endTs:119999});
  assert.deepEqual(filtersFor({period:'2024-02'},'log-country',{slot:'',band:''}).timeRange,
    {startTs:Date.UTC(2024,1,1),endTs:Date.UTC(2024,2,1)-1});
  assert.deepEqual(filtersFor({start:'1000',end:'2000'},'operating-time-drill',{slot:'',band:''}).timeRange,
    {startTs:1000,endTs:1999});
});
