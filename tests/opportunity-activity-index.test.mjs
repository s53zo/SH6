import test from 'node:test';
import assert from 'node:assert/strict';
import { multiplierOpportunityInternals as model } from '../modules/multipliers/opportunities-model.js';

function scan(qsos, ts, band, windowMs) {
  let before = null, after = null, anyBand = false, sameBand = false;
  for (const q of qsos) {
    const raw = q.ts ?? q.timestamp;
    if (raw == null || raw === '' || !Number.isFinite(Number(raw))) continue;
    const at = Number(raw), qBand = String(q.band || '').toUpperCase();
    const item = { ts: at, band: qBand, call: q.call || '' };
    if (at <= ts && (!before || at > before.ts)) before = item;
    if (at >= ts && (!after || at < after.ts)) after = item;
    if (Math.abs(at - ts) <= windowMs) {
      anyBand = true;
      if (!band || band === qBand) sameBand = true;
    }
  }
  const distances = [before, after].filter(Boolean).map(q => Math.abs(q.ts - ts));
  return { before, after, closestMs: distances.length ? Math.min(...distances) : null, anyBand, sameBand, inBreak: !anyBand };
}

test('activity index matches chronological neighbors and inclusive windows across bands', () => {
  const fixtures = [[], [
    { ts: 240000, band: '20M', call: 'LATE' },
    { ts: 60000, band: '15m', call: 'FIRST' },
    { ts: null, band: '10M' },
    { timestamp: 60000, band: '40M', call: 'OTHER' },
    { ts: 'bad' },
    { ts: 120000, call: 'MIDDLE' },
    { ts: '', band: '80M' },
    { ts: '60000', band: '15M', call: 'ALSO' }
  ]];
  for (const qsos of fixtures) {
    const index = model.buildActivityIndex(qsos);
    for (const at of [-60001, 0, 59999, 60000, 60001, 119999, 120000, 180000, 300000, 300001]) {
      for (const band of ['', '15M', '20M', '40M', '80M']) {
        for (const windowMs of [0, 1, 60000]) {
          assert.deepEqual(model.nearestActivity(index, at, band, windowMs), scan(qsos, at, band, windowMs));
        }
      }
    }
  }
});
