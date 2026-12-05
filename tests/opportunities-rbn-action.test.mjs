import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const main = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
const start = main.indexOf('  async function loadMultiplierOpportunityRbnEvidence(');
const end = main.indexOf('  function exportMultiplierOpportunities(', start);
assert.ok(start !== -1 && end > start);

test('one RBN action covers every distinct candidate, and retries only incomplete calls', async () => {
  const calls = Array.from({ length: 75 }, (_, i) => 'S5' + (10 + i) + 'AA');
  const days = ['20261128', '20261129'];
  const candidates = calls.map((call, i) => ({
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
  const batches = [];
  const runtime = {
    buildRbnDayList: () => days,
    normalizeRbnSpot: spot => spot,
    async fetchRbnSpotsBatch(group, requestDays, options) {
      assert.deepEqual([...requestDays], days);
      assert.equal(options.ofUsOnly, true);
      assert.ok(group.length <= 32);
      batches.push([...group]);
      return new Map(group.map(call => [call, {
        call, days, ofUsSpots: [{ dxCall: call, spotter: 'EU1RX', ts: 1795824000000, freqKHz: 14025 }],
        errors: [], truncatedOfUs: call === partialCall && simulatePartial
      }]));
    }
  };
  const state = {
    multiplierOpportunitiesRbnStatus: 'idle', multiplierOpportunitiesRbnCalls: new Set(),
    multiplierOpportunitiesRbnSpots: [], activeIndex: 0
  };
  const context = {
    state, formatNumberSh6: String, dom: { viewContainer: { querySelector: () => null } },
    getMultiplierOpportunitiesModel: () => ({ supported: true, referenceSlotId: 'A', candidates: availableCandidates }),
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
  await context.loadMultiplierOpportunityRbnEvidence();
  assert.equal(batches.length, 0);
});
