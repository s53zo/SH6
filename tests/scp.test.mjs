import test from 'node:test';
import assert from 'node:assert/strict';
import '../modules/analysis/core.js';
import { parse, lookup, describe, rank, distribution, review, dimensions } from '../modules/scp/model.js';
import { analyse } from '../modules/ubn/model.js';
const snapshot = {
  generated: '2027-01-01T00:03:48Z',
  sha256: 'f'.repeat(64),
  rows: [
    ['FR/G3TXF', 69, 0, 0, 64],
    ['G3TXF', 4521, 1, 1, 1],
    ['S53F', 9979, 1, 1, 15],
    ['C4A', 1, 1, 1, 1],
    ['S53M', 29154, 1, 1, 12],
    ['K1ABC', 0, 2, 2, 0]
  ]
};
const db = parse(snapshot);
const find = (call) => lookup(db, call, globalThis.SH6AnalysisCore.radio.baseCall);
test('SCP preserves exact portable identity, distinguishes suffix, prefix, nested and missing calls', () => {
  assert.equal(find('FR/G3TXF').rate, 69);
  assert.equal(find('G3TXF').rate, 4521);
  for (const call of ['TK/S53F', 'S53F/P', 'TK/S53F/P']) {
    const info = find(call);
    assert.equal(info.match, 'Base only');
    assert.equal(info.rate, undefined);
    assert.equal(info.key, 'S53F');
  }
  assert.equal(find('EA8/C4A').key, 'C4A');
  assert.equal(describe(find('EA8/C4A')), 'Base only · C4A');
  assert.equal(describe(find('C4A')), 'About 1 appearance per year in submitted contest logs');
  assert.equal(describe(find('K1ABC')), 'About 0 appearances per year in submitted contest logs');
  assert.equal(find('G3TKX').match, 'Unknown');
  assert.equal(lookup(null, 'S53F/P').match, 'Unknown');
});
test('SCP rejects corrupt records and duplicate identities', () => {
  for (const bad of [
    { rows: [] },
    { rows: [...snapshot.rows, snapshot.rows[0]] },
    { rows: [['<X>', 0, 0, 0, 0]] },
    { rows: [['S53F', -1, 0, 0, 0]] },
    { generated: null },
    { sha256: [snapshot.sha256] }
  ])
    assert.throws(() => parse({ ...snapshot, ...bad }));
});
test('SCP distinguishes missing evidence and zero activity from mismatch', () => {
  const q = [{ mode: 'CW' }];
  assert.deepEqual(review(find('K1ABC'), q, 'CQ-WW-CW').tags, [
    'Exact',
    'Low activity',
    'Mode absent',
    'Family absent'
  ]);
  assert.ok(!review(find('K1ABC'), q, 'CQ-WW-VHF').tags.includes('Family absent'));
  assert.deepEqual(review(find('FR/G3TXF'), q, 'CQ-WW-CW').tags, ['Exact', 'Source listed', 'Low activity']);
  assert.deepEqual(rank(db, 'S53X', 'CW', 'CQ-WW-CW', new Set(['S53F'])), ['S53F', 'S53M']);
  assert.deepEqual(rank(db, 'TK/S53X', 'CW', 'CQ-WW-CW', new Set()), []);
});
test('activity shares preserve contact identities in all dimensions', () => {
  const rows = ['S53M', 'S53M', 'S53F/P', 'K1ABC', 'XY9ZZ'].map((call, i) => ({
    call,
    ts: i * 3600000,
    txId: i % 2,
    op: 'TEST',
    operatingStyleRole: 'RUN'
  }));
  for (const name of Object.keys(dimensions)) {
    const groups = distribution(rows, find, name, 'CABRILLO');
    assert.equal(
      groups.reduce((a, g) => a + g.total, 0),
      rows.length
    );
    assert.deepEqual(new Set(groups.flatMap((g) => g.bins.flat())), new Set(rows));
  }
  assert.deepEqual(
    distribution(rows, find, 'Total')[0].bins.map((b) => b.length),
    [2, 0, 0, 0, 0, 1, 1, 1]
  );
  assert.equal(dimensions.Operator(rows[0], 'CABRILLO'), '');
  assert.equal(dimensions.Radio(rows[0]), '0');
});
test('UBN keeps NIL identity and hourly volume separate from operator and SCP', () => {
  const q = {
    call: 'S53M',
    band: '20M',
    mode: 'CW',
    ts: Date.UTC(2026, 10, 28, 12),
    raw: { OPERATOR: 'TK0C' }
  };
  const report = { rows: [{ ...q, group: 'Error', type: 'NIL', date: '2026-11-28', time: '1200' }] };
  const log = [q, { ...q, ts: q.ts + 60000 }, { ...q, ts: q.ts + 3600000 }];
  const options = { errorsOnly: true, cabrillo: true };
  const row = analyse(report, log, [], options).rows[0];
  assert.equal(row.hourCount, 2);
  assert.equal(row.operator, '');
  assert.equal(row.type, 'NIL');
  assert.equal(
    analyse(report, log, [{ ...q, raw: { OPERATOR: 'S53ZO' } }], options).rows[0].operator,
    'S53ZO'
  );
});
