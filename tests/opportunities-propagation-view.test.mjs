import test from 'node:test';
import assert from 'node:assert/strict';
import { createMultiplierOpportunitiesView } from '../modules/multipliers/opportunities-view.js';

const row = {
  key: 'country|20M|ALASKA', dxccPrefix: 'KL', entityLabel: 'Alaska', band: '20M',
  creditedSlots: ['B'], representativeCallsigns: [], strongestEvidenceSource: 'None',
  confidence: 'No evidence', factors: {}, comparisonCredits: [], rejectedCredits: []
};
const model = { supported: true, referenceCallsign: 'TK0C', candidates: [row], compatibility: [] };
const view = createMultiplierOpportunitiesView();
const best = {
  call: '', locationSource: 'DXCC location estimate', grid: 'BP51NJ',
  ts: Date.UTC(2026, 10, 28, 6, 26), frequencyKHz: 14012, band: '20M', mode: 'CW',
  source: 'Comparison QSO'
};

test('a zero reception estimate opens the peak observation including the DXCC proxy location', () => {
  const html = view.render(model, {
    propagation: { status: 'ready', results: new Map([[row.key, { probability: 0, evaluated: 2, count: 3, best }]]) }
  });
  assert.match(html, /<th>Confidence<\/th><th>Propagation %<\/th>/);
  assert.match(html, /<summary[^>]*>0%<\/summary>/);
  for (const field of ['KL → TK0C', '2026-11-28T06:26', '14012 kHz', 'Comparison QSO', 'DXCC location estimate (BP51NJ)', '2 of 3']) {
    assert.ok(html.includes(field), field);
  }
  assert.doesNotMatch(html, /Opportunity timeline|UTC hour|Multiplier drought|mult-op-timeline/);
  assert.match(html, /data-mult-op-export="evidence"/);
});

test('missing observations have an explicit reason, and static export cannot start a calculation', () => {
  const results = new Map([[row.key, { probability: null, reason: 'No timestamp', evaluated: 0, count: 0 }]]);
  const hidden = view.render(model, { staticExport: true, propagation: { status: 'idle', results } });
  assert.match(hidden, /— No timestamp/);
  assert.doesNotMatch(hidden, /data-mult-op-propagation|<summary[^>]*>0%/);
  const loading = view.render(model, { propagation: { status: 'loading', done: 2, total: 3 } });
  assert.match(loading, /data-mult-op-propagation disabled/);
  assert.match(loading, /data-mult-op-progress>Calculating propagation · 2\/3/);
});


test('filtering out the selected opportunity clears its drilldown', () => {
  const html = view.render(model, { filters: { search: 'unmatched callsign' }, selectedCandidateKey: row.key });
  assert.match(html, /No opportunities match the active filters/);
  assert.match(html, /Select an entity from the opportunity table/);
  assert.doesNotMatch(html, /class="mult-op-detail-facts"/);
});

test('band rows identify the credited leader and assign opportunities and spot matches once', () => {
  const gap = (band, mode, rawGap) => ({
    band, mode, rawGap, weightedGap: rawGap, referenceQsos: 12, operatingHours: 3,
    qsosBySlot: { A: 12, B: 21 }
  });
  const country = { ...row, confidence: 'Medium', mode: 'CW', weightedValue: 1,
    evidence: [{band:'40M', mode:'CW', referenceActivity:{sameBand:true}}] };
  const unknown = { ...row, key:'unknown', confidence:'High', mode:'UNKNOWN', weightedValue:1 };
  const html = view.render({ ...model, candidates: [country, unknown], comparisonLeaderCallsign:'4O3A',
    comparisonLeaderSlotId:'B', bandModeGaps:[gap('20M','CW',2),gap('20M','SSB',-1),gap('40M','CW',0)] });
  assert.match(html, /20M CW<\/td><td>4O3A by 2<\/td><td>12<\/td><td>21<\/td><td>3.0 h<\/td><td>0 \/ 1 \/ 0<\/td><td>0<\/td>/);
  assert.match(html, /20M SSB<\/td><td>TK0C by 1<\/td><td>12<\/td><td>21<\/td><td>3.0 h<\/td><td>0 \/ 0 \/ 0<\/td><td>0<\/td>/);
  assert.match(html, /40M CW<\/td><td>Tied<\/td><td>12<\/td><td>21<\/td><td>3.0 h<\/td><td>0 \/ 0 \/ 0<\/td><td>1<\/td>/);
});
