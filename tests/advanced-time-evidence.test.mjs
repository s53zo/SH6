import test from 'node:test';
import assert from 'node:assert/strict';
import { reports } from '../modules/advanced/reports.js';
import { runSegments } from '../modules/advanced/model.js';

const contact = (sec, mode = 'CW') => ({
  ts: sec * 1000,
  call: 'JA1RX',
  band: '20M',
  style: 'RUN',
  radio: '1',
  mode: mode === 'CW' ? 'CW' : 'DIG',
  qso: { freq: 14.025, mode, country: 'Japan' },
  credits: [],
  points: 2
});
const heard = (sec, snr, txMode = 'CW') => ({ ts: sec * 1000, band: '20M', freqKHz: 14025, snr, txMode });

function runRow(dated, rbn) {
  let row;
  reports.runs({
    a: { source: { dated }, rbn },
    settings: {},
    ui: {
      count: (rows) => rows.length,
      table(headers, rows, cells) {
        const values = cells(rows[0]);
        row = Object.fromEntries(headers.map((h, i) => [h, values[i]]));
        return '';
      }
    }
  });
  return row;
}

test('RUN uses inclusive UTC minutes across minute boundaries for both rates and RBN coverage', () => {
  const row = runRow([contact(58), contact(59), contact(61)], [heard(30, 10), heard(90, 20), heard(120, 50)]);
  assert.equal(row.Minutes, 2);
  assert.equal(row['QSOs/h'], 90);
  assert.equal(row['Median RBN dB'], 15);
});

test('RUN excludes unknown and mismatched RBN modes at the same frequency', () => {
  const row = runRow(
    [contact(0), contact(60), contact(120)],
    [heard(10, 10), heard(20, 50, 'RTTY'), heard(40, 40, 'CQ')]
  );
  assert.equal(row['Median RBN dB'], 10);
  assert.equal(runSegments([contact(0, 'RTTY'), contact(30, 'FT8'), contact(50, 'RTTY')]).length, 0);
});

test('an opening under ten minutes does not count as a ten-minute delay', () => {
  const render = (sec) =>
    reports.openings({
      a: { rows: [contact(sec)], rbn: [], cluster: [] },
      b: { rows: [contact(0)] },
      settings: { minimum: 1 },
      geo: {},
      ui: { table: () => '' }
    });
  assert.match(render(571), /First QSO ≥ 10 min later<\/dt><dd>0<\/dd>/);
  assert.match(render(600), /First QSO ≥ 10 min later<\/dt><dd>1<\/dd>/);
});
