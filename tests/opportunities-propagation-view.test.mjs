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
