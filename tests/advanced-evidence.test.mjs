import assert from 'node:assert/strict';
import test from 'node:test';
import { matchSignals, openingWindows, predictionSamples, spotImpact } from '../modules/advanced/evidence.js';
import { minute } from '../modules/advanced/model.js';

const start = Date.UTC(2025, 10, 29);
const spot = (time, snr = 10) => ({
  ts: start + time * minute,
  spotter: 'JA1RX',
  band: '20M',
  mode: 'CQ',
  txMode: 'CW',
  snr
});
const qso = (time) => ({ ...spot(time), qso: { country: 'Japan' }, call: 'JA1ABC', credits: [], points: 3 });

test('same-receiver RBN comparison keeps both eligible pairs and is symmetric when swapping logs', () => {
  const primary = [spot(4, 9), spot(9, 14)];
  const reference = [spot(0), spot(5)];
  const compare = (a, b) => matchSignals(a, b, () => ({}), 5).map((p) => p.delta);
  assert.deepEqual(compare(primary, reference), [-1, 4]);
  assert.deepEqual(compare(reference, primary), [1, -4]);
});

test('CQ and missing mode cannot establish a same-mode signal comparison', () => {
  for (const mode of ['CQ', '']) {
    const entry = { ...spot(1), mode, txMode: '' };
    assert.deepEqual(
      matchSignals([entry], [entry], () => ({})),
      []
    );
  }
  assert.equal(matchSignals([spot(1)], [{ ...spot(1), txMode: 'cw' }], () => ({})).length, 1);
});

test('exactly 30 minutes of silence separates two openings', () => {
  const windows = openingWindows([qso(0), qso(29), qso(59)], [], [], [], () => null);
  assert.deepEqual(
    windows.map((w) => w.own.length),
    [2, 1]
  );
});

test('SondaML uses digital submode and remote locator without borrowing a reference station grid', () => {
  const contact = qso(10);
  contact.mode = 'DIG';
  contact.qso.raw = {
    MODE: 'MFSK',
    SUBMODE: 'FT4',
    GRIDSQUARE: 'PM95AA',
    STATION_CALLSIGN: 'S51A',
    MY_GRIDSQUARE: 'JN75AB'
  };
  const window = openingWindows([], [contact], [], [], () => null)[0];
  const { pair } = predictionSamples(
    window,
    { stationCall: 'FR/G3TXF', stationGrid: 'LG79QC' },
    () => null
  )[4];
  assert.equal(pair.tx_grid, 'PM95AA');
  assert.equal(pair.rx_grid, 'LG79QC');
  assert.equal(pair.rx, 'FR/G3TXF');
  assert.equal(pair.mode, 'FT4');
});

test('spot decay requires an increase and an observed return to baseline', () => {
  const analyze = (times, end = 25) =>
    spotImpact({ rows: times.map(qso), start, end: start + end * minute }, [spot(10)])[0];
  assert.equal(analyze([]).decay, null);
  assert.equal(analyze([5, 6, 7, 8, 9, 10]).decay, null);
  assert.equal(analyze([10, 10], 10).decay, null);
  assert.equal(analyze([10, 10, 12]).decay, 1);
});
