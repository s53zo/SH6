import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { planOpportunityRbnRequests } from '../modules/multipliers/opportunities-model.js';

const main = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
const start = main.indexOf('  function clearOpportunityRbn(');
const end = main.indexOf('  function exportMultiplierOpportunities(', start);
assert.ok(start !== -1 && end > start);

test('one RBN action covers every distinct candidate, and retries only incomplete calls', async () => {
  const calls = Array.from({ length: 75 }, (_, i) => 'S5' + (10 + i) + 'AA');
  const days = ['20261128', '20261129'];
  const candidates = calls.map((call, i) => ({
    countingScope: 'per_band', band: '20M', mode: 'CW',
    representativeCallsigns: [call, call.toLowerCase(), calls[(i + 1) % calls.length]]
  }));
  candidates[0].representativeCallsigns.unshift('W1BAD?', '-99');
  let finishClusterLoad;
  const inflightPromise = new Promise(resolve => { finishClusterLoad = resolve; });
  const reference = {
    fullDerived: { timeRange: { minTs: 1795824000000, maxTs: 1795996799000 } },
    spotsState: { inflightPromise }
  };
  let availableCandidates = candidates.slice(0, 3);
  const partialCall = calls[37];
  let simulatePartial = true;
  const rbnSelection = {startTs: reference.fullDerived.timeRange.minTs, endTs: reference.fullDerived.timeRange.maxTs, mode: 'CW', eligibleBands: ['40M','20M']};
  const batches = [];
  const runtime = {
    buildRbnDayList: () => days,
    normalizeRbnSpot: spot => spot,
    async fetchRbnSpotsBatch(group, requestDays, options) {
      assert.deepEqual([...requestDays], days);
      assert.equal(options.ofUsOnly, true);
      assert.equal(options.filters.mode, 'CW');
      assert.equal(options.filters.startTs, rbnSelection.startTs);
      assert.equal(options.filters.endTs, rbnSelection.endTs);
      assert.ok(group.every(call => options.filters.bandsByCall[call].includes('20M')));
      assert.ok(group.length <= 32);
      batches.push([...group]);
      return new Map(group.map(call => [call, {
        call, days, ofUsSpots: [{ dxCall: call, spotter: 'EU1RX', ts: 1795824000000, freqKHz: 14025 }],
        errors: [], truncatedOfUs: call === partialCall && simulatePartial
      }]));
    }
  };
  const state = {
    multiplierOpportunitiesRbnStatus: 'idle', multiplierOpportunitiesRbnCalls: new Map(),
    multiplierOpportunitiesRbnSpots: [], activeIndex: 0
  };
  const context = {
    state, AbortController, planOpportunityRbnRequests, formatNumberSh6: String, dom: { viewContainer: { querySelector: () => null } },
    getMultiplierOpportunitiesModel: () => ({ supported: true, referenceSlotId: 'A', candidates: availableCandidates, rbnSelection }),
    normalizeCall: s => String(s || '').trim().toUpperCase(),
    getSlotById: () => reference,
    getSpotsDataRuntime: () => runtime, refreshOpportunityReport() {}, multiplierOpportunitiesModelCache: null
  };
  runInNewContext(main.slice(start, end), context);

  const checking = context.loadMultiplierOpportunityRbnEvidence();
  await context.loadMultiplierOpportunityRbnEvidence();
  assert.equal(batches.length, 0, 'wait for candidates from the pending cluster load');
  availableCandidates = candidates;
  finishClusterLoad();
  await checking;
  assert.equal(batches.flat().length, calls.length, state.multiplierOpportunitiesRbnError);
  assert.deepEqual(new Set(batches.flat()), new Set(calls));
  assert.equal(state.multiplierOpportunitiesRbnCalls.size, calls.length - 1);
  assert.equal(state.multiplierOpportunitiesRbnSkipped, 'W1BAD?, -99');
  assert.ok(!state.multiplierOpportunitiesRbnCalls.has(partialCall));

  batches.length = 0;
  simulatePartial = false;
  await context.loadMultiplierOpportunityRbnEvidence();
  assert.deepEqual(batches.flat(), [partialCall]);
  assert.equal(state.multiplierOpportunitiesRbnCalls.size, calls.length);
  assert.equal(state.multiplierOpportunitiesRbnSpots.length, calls.length);

  batches.length = 0;
  const cachedModel = {};
  context.multiplierOpportunitiesModelCache = cachedModel;
  const spots = state.multiplierOpportunitiesRbnSpots;
  await context.loadMultiplierOpportunityRbnEvidence();
  assert.equal(batches.length, 0);
  assert.equal(context.multiplierOpportunitiesModelCache, cachedModel);
  assert.equal(state.multiplierOpportunitiesRbnSpots, spots);
  // A wider request cannot be satisfied by the previous 20m result.
  availableCandidates = [...candidates, {countingScope:'per_band',band:'40M',mode:'CW',representativeCallsigns:[partialCall]}];
  await context.loadMultiplierOpportunityRbnEvidence();
  assert.deepEqual(batches.flat(), [partialCall]);
  assert.equal(state.multiplierOpportunitiesRbnSpots.length, calls.length, 'replace old subset when more bands become eligible');
  batches.length = 0;
  availableCandidates = candidates;
  await context.loadMultiplierOpportunityRbnEvidence();
  assert.equal(batches.length, 0, 'completed wider coverage satisfies the narrower request');
});

test('request planner preserves multiplier scope and unions a station’s bands across awards', () => {
  const hf = ['160M','80M','40M','20M','15M','10M'];
  const row = (scope,band,call,group='country') => ({
    countingScope:scope,band,group,mode:'CW',representativeCallsigns:[call]
  });
  const candidates = [
    row('per_band','20M','A1AA'), row('per_band_per_mode','15M','A1AA'),
    row('per_hf_band_group','80M','B2BB'), row('per_hf_band_group','10M','C3CC'),
    row('per_mode','20M','D4DD'), row('once_total','20M','E5EE'),
    row('bartg_hf_mixed','20M','F6FF','bartg_continent'), row('bartg_hf_mixed','20M','F7FF','bartg_dxcc_country')
  ];
  const plan = planOpportunityRbnRequests({candidates,rbnSelection:{eligibleBands:hf,mode:'CW',startTs:55,endTs:66}});
  assert.equal(plan.calls.length,7);
  const bands = plan.filters.bandsByCall;
  assert.deepEqual(bands.A1AA,['15M','20M']);
  assert.deepEqual(bands.B2BB,['160M','40M','80M']);
  assert.deepEqual(bands.C3CC,['10M','15M','20M']);
  for (const call of ['D4DD','E5EE','F6FF']) assert.deepEqual(bands[call],[...hf].sort());
  assert.deepEqual(bands.F7FF,['20M']);
  const broad = planOpportunityRbnRequests({candidates:[row('per_band','20M','A1AA'),row('per_mode','20M','A1AA')]});
  assert.deepEqual(broad.calls,['A1AA']);
  assert.equal(broad.filters.bandsByCall.A1AA,undefined);
  assert.equal(broad.filters.mode,undefined);
  for (const [mode, expected] of [['PH','SSB'], ['RY','RTTY'], ['DIG',undefined], ['MIXED',undefined]]) {
    assert.equal(planOpportunityRbnRequests({candidates,rbnSelection:{mode}}).filters.mode,expected);
  }
});

test('replacing a log cancels its batch and discards late results', async () => {
  const state = {};
  const reference = { fullDerived: {timeRange:{minTs:1000,maxTs:2000}} };
  let release;
  let requestSignal;
  const batchStarted = new Promise(resolve => {
    release = resolve;
  });
  let finish;
  const runtime = {
    buildRbnDayList: () => ['20261128'],
    fetchRbnSpotsBatch: (_calls, _days, {signal}) => {
      requestSignal = signal;
      release();
      return new Promise(resolve => {finish = resolve;});
    }
  };
  const ctx = {
    state, AbortController, planOpportunityRbnRequests, formatNumberSh6: String,
    dom: {viewContainer: {querySelector: () => null}},
    getSlotById: () => reference, getSpotsDataRuntime: () => runtime,
    getMultiplierOpportunitiesModel: () => ({
      referenceSlotId:'A', rbnSelection:{startTs:1000,endTs:2000,mode:'CW',eligibleBands:['20M']},
      candidates:[{countingScope:'per_band',band:'20M',representativeCallsigns:['S21FIA']}]
    }),
    refreshOpportunityReport() {}, multiplierOpportunitiesModelCache: null
  };
  runInNewContext(main.slice(start,end),ctx);
  ctx.clearOpportunityRbn();
  const old = ctx.loadMultiplierOpportunityRbnEvidence();
  await batchStarted;
  ctx.clearOpportunityRbn();
  assert.ok(requestSignal.aborted);
  finish(new Map());
  await old;
  assert.equal(state.multiplierOpportunitiesRbnStatus,'idle');
  assert.equal(state.multiplierOpportunitiesRbnCalls.size,0);
  assert.equal(state.multiplierOpportunitiesRbnSpots.length,0);
});
