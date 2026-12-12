import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeSlot,
  eligibleRepeats,
  minute,
  operatorMatrix,
  planHours,
  scorePeriods
} from '../modules/advanced/model.js';

function log(id, qsos, scoring = {}, type = 'ADIF') {
  return analyzeSlot({ id, slot: { qsoData: { type, qsos }, derived: { scoring } } });
}

function scored(id, offsets, points) {
  const qsos = offsets.map((m) => ({ ts: m * minute, band: '20M' }));
  return log(id, qsos, {
    ruleId: 'cqww',
    multiplierModelSupported: true,
    multiplierPerspective: { compatibilityKey: 'cqww' },
    multiplierCredits: [{ qsoIndex: 0 }, { qsoIndex: 2 }],
    computedPointsByIndex: points,
    computedScore: points.reduce((a, b) => a + b, 0) * 2,
    analyticalMetadata: { rule: { id: 'cqww' }, contributions: qsos.map(() => ({})) }
  });
}

test('score gap accumulates every timestamp and reconciles to the two final scores', () => {
  const a = scored('A', [0, 1, 1, 15, 17], [3, 1, 2, 1, 3]);
  const b = scored('B', [1, 2, 30], [2, 1, 3]);
  for (const size of [15, 30, 60]) {
    const result = scorePeriods(a, b, size);
    assert.equal(result.scored, true);
    assert.equal(result.rows.at(-1).balance, 20 - 12);
    if (size === 15) {
      assert.deepEqual(
        result.rows.map((r) => r.change),
        [12 - 3, 8, -9]
      );
    }
  }
});

test('unsupported and partial scoring retain logged points and computed zero stays zero', () => {
  const rows = [
    { ts: 0, points: 3 },
    { ts: minute, points: 1 }
  ];
  for (const computedPointsByIndex of [[], [0]]) {
    const a = log('A', rows, { computedPointsByIndex });
    assert.equal(a.hasPoints, false);
    assert.deepEqual(
      a.rows.map((e) => e.points),
      [3, 1]
    );
  }
  assert.equal(log('A', rows, { computedPointsByIndex: [0, 1] }).rows[0].points, 0);
});

test('simultaneous operators contribute separate peer minutes and station fallbacks are excluded', () => {
  const contacts = ['OP1', 'OP2', 'OP3'].map((op) => ({
    ts: 0,
    band: '20M',
    mode: 'CW',
    op,
    raw: { OPERATOR: op }
  }));
  contacts.push({ ts: 0, band: '20M', mode: 'CW', op: 'CLUB', raw: { STATION_CALLSIGN: 'CLUB' } });
  const matrix = operatorMatrix(log('A', contacts).rows);
  assert.deepEqual(
    matrix.map((r) => [r.op, r.index]),
    [
      ['OP1', 100],
      ['OP2', 100],
      ['OP3', 100],
      ['Unassigned', null]
    ]
  );
  assert.equal(operatorMatrix(log('A', contacts, {}, 'CABRILLO').rows)[0].op, 'Unassigned');
});

test('later multiplier activity requires valid nonduplicate dated repeats', () => {
  const repeat = { reason: 'already_credited', timestamp: minute };
  assert.deepEqual(
    eligibleRepeats({
      multiplierRejections: [
        repeat,
        { ...repeat, validQso: false },
        { ...repeat, duplicate: true },
        { ...repeat, timestamp: null }
      ]
    }),
    [repeat]
  );
});

test('the strategy planner cannot recommend an absent band', () => {
  const a = log('A', [{ ts: 0 }, { ts: minute }, { ts: minute, band: '20M' }]);
  assert.equal(planHours([a], 1)[0].best.band, '20M');
});
