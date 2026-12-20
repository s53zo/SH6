import test from 'node:test';
import assert from 'node:assert/strict';
import { compareCountries, callsFor } from '../modules/reports/country-calls.js';

function log(calls) {
  return {
    summaries: Object.keys(calls).map((country) => ({ country })),
    qsos: Object.entries(calls).flatMap(([country, list]) => list.map((call) => ({ country, call })))
  };
}

test('country comparison separates exclusive and shared calls while retaining QSO counts', () => {
  const a = log({ Croatia: ['9A1X', '9A1X', '9A1X/P', '9A/K1AA'], Slovenia: ['S53M'] });
  const b = log({ Croatia: ['9A1X', '9A2X', '9A2X'], Austria: ['OE1X'] });
  const [oe, hr, sl] = compareCountries(a, b);
  assert.deepEqual(callsFor(hr, 'first'), [
    ['9A/K1AA', 1, 0],
    ['9A1X', 2, 1],
    ['9A1X/P', 1, 0]
  ]);
  assert.deepEqual(callsFor(hr, 'second'), [
    ['9A1X', 2, 1],
    ['9A2X', 0, 2]
  ]);
  assert.deepEqual(callsFor(hr, 'onlyA'), [
    ['9A/K1AA', 1, 0],
    ['9A1X/P', 1, 0]
  ]);
  assert.deepEqual(callsFor(hr, 'onlyB'), [['9A2X', 0, 2]]);
  assert.deepEqual(callsFor(hr, 'both'), [['9A1X', 2, 1]]);
  assert.deepEqual([hr.onlyA, hr.both, hr.onlyB, hr.combined], [2, 1, 1, 4]);
  for (const row of [oe, hr, sl]) {
    for (const key of ['onlyA', 'both', 'onlyB', 'combined'])
      assert.equal(callsFor(row, key).length, row[key]);
  }
  assert.equal(oe.onlyB, 1);
  assert.equal(sl.onlyA, 1);
});
