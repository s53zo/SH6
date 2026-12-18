import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReport } from '../modules/ubn/parser.js';
import { analyse, publicReportQuery } from '../modules/ubn/model.js';
import '../modules/analysis/core.js';

const cq = `Contest: CQ-WW-CW
Call: N0TEST
*** Summary ***
2 Raw QSO before checking
1 Final QSO after checking
10 Raw score
0 Final score
1 (50%) not in log
*** Not In Log ***
14001 CW 2025-11-29 1200 N0TEST 04 DX1A 27
*** Lost Multipliers ***
14001 CW 2025-11-29 1200 N0TEST 04 DX1A 27 NIL C
*** Stations Receiving Not In Log From N0TEST ***
14001 CW 2025-11-29 1200 DX1A 27 N0TEST 04`;
const q = {
  ts: Date.UTC(2025, 10, 29, 12, 0, 45),
  band: '20M',
  mode: 'CW',
  call: 'DX1A',
  raw: { STATION_CALLSIGN: 'N0TEST' }
};
test('CQ preserves zero scores, lost multipliers and reverse NIL as separate findings', () => {
  const r = parseReport(cq);
  assert.equal(r.finalscore, 0);
  assert.deepEqual(r.checks, [['NIL', 1, 1]]);
  assert.deepEqual(
    r.rows.map((x) => x.group),
    ['Error', 'Multiplier', 'Reverse']
  );
  assert.equal(r.rows[2].call, 'DX1A');
});
test('ADIF enriches a submitted log by minute without changing the source', () => {
  const adi =
    '<CALL:4>DX1A<BAND:3>20M<MODE:2>CW<QSO_DATE:8>20251129<TIME_ON:6>120009<OPERATOR:4>OP1A<APP_N1MM_ISRUNQSO:1>1<APP_N1MM_RADIO_NR:1>2<EOR>';
  const log = SH6AnalysisCore.parseLogFile(adi, 'a.adi');
  const result = analyse(parseReport(cq), [q], log.qsos);
  assert.equal(result.rows[0].operator, 'OP1A');
  assert.equal(result.rows[0].radio, '2');
  assert.equal(result.totals.find((t) => t.name === 'Run').matched, 1);
  assert.equal(result.totals.find((t) => t.dimension === 'operator').errors, 1);
  assert.equal(q.operator, undefined);
});
test('no silent cross-band, cross-mode, ambiguous or distant matches', () => {
  const status = (...a) => analyse(parseReport(cq), a).rows[0].status;
  assert.equal(status(q, q), 'Ambiguous');
  assert.equal(status({ ...q, band: '40M' }), 'Unmatched');
  assert.equal(status({ ...q, ts: q.ts + 120000 }), 'Probable');
  assert.equal(status({ ...q, ts: q.ts + 180000 }), 'Unmatched');
  assert.throws(() => status({ ...q, mode: 'SSB' }), /mode/);
  assert.throws(() => status({ ...q, raw: { STATION_CALLSIGN: 'K1BAD' } }), /Station/);
  assert.throws(() => status({ ...q, raw: { CONTEST_ID: 'CQ-WPX-CW' } }), /Contest/);
  assert.throws(() => status({ ...q, ts: 0 }), /dates/);
});
test('RRTC handles multiple checking codes on one row', () => {
  const r = parseReport(
    'CONTEST: RRTC\nTotal 1 0\nQSO: 14000 CW 2025-07-12 0800 N0TEST 599 04 DX1A 599 27 0 0 WYC;WTE Received call'
  );
  assert.deepEqual(r.checks, [['QSO rows', 1, 1]]);
  assert.deepEqual(
    r.rows.map((x) => x.group),
    ['Reverse', 'Reverse']
  );
});
test('WAE separates QTCs and lost multipliers from QSO errors', () => {
  const r = parseReport(
    '3. Your final score\n20 m 1 1 2 Lost: XX\nTotal 1 1 2 ==> 1.234\n4c) Not in Log\n1200Z: 20 #1 DX1A Not in log\n5) QTC Errors\n1201Z: 20 DX1A 1/5 1200-N0AA-1 time was bad'
  );
  assert.equal(r.finalscore, 1234);
  assert.equal(r.finalqtcs, 1);
  assert.deepEqual(
    r.rows.map((x) => x.type),
    ['Lost multiplier', 'NIL', 'QTC time']
  );
});
test('WAG identifies exchange errors and duplicate rows', () => {
  const r = parseReport(
    'Worked All Germany Contest\n3a) Errors\n1212z: 40 C #7 DL0XX C A12 != A13\n3f) Duplicate\n1300z: 40 S #9 DL0XX D - Dupe'
  );
  assert.deepEqual(
    r.rows.map((x) => x.type),
    ['Exchange', 'Duplicate']
  );
});
test('UKEICC uses dated all-QSO records and keeps valid rows out of errors', () => {
  const r = parseReport(
    'Contest: UKEICC SSB DX Contest\nDate: 31/10/2026\nTotal QSOs: 2\n1 DX1A DX 31-10 1200 20m 59 01 1 Y Valid QSO\n2 DX1B DX 01-11 0300 80m 59 02 -4 Bust Serial by entrant'
  );
  assert.equal(r.records, 2);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].date, '2026-11-01');
});
test('UBA joins corrections and preserves multiline rejection headings', () => {
  const row = 'QSO: 7100 PH 2025-02-01 1510 N0TEST 59 01 DX1A 59 02';
  const r = parseReport(
    'UBA DX Contest\n*** BAD CALL ***\nIn your log: ' +
      row +
      '\n Correct: ' +
      row.replace('DX1A', 'DX1B') +
      '\n*** BAD QSO ***\n*** - Other ***\n' +
      row
  );
  assert.match(r.rows[0].detail, /DX1B/);
  assert.equal(r.rows[1].type, 'Invalid');
});
test('UA9QCQ reads HTML as data including nested callsign cells', () => {
  const row = [
    '14000',
    'CW',
    '2020-03-21',
    '12:00',
    'N0TEST',
    '599 001',
    '<table><tr><td>DX1A</td><td></td></tr></table>',
    '599 003',
    '5',
    '0',
    '',
    'NL',
    'not in log'
  ];
  const r = parseReport(
    'Decoding the color scheme<tr bgcolor="red">' + row.map((x) => '<td>' + x + '</td>').join('') + '</tr>'
  );
  assert.equal(r.rows[0].call, 'DX1A');
  assert.equal(r.rows[0].type, 'NIL');
});
test('URL importer accepts only known public identifiers, dropping extra fields', () => {
  const url = 'https://ua9qcq.com/en/ubnlog.php?testid=1&db_yr=2020&db_dt=0&callsign=N0TEST';
  assert.equal(publicReportQuery(url + '&secret=abc'), 'testid=1&db_yr=2020&db_dt=0&callsign=N0TEST');
  assert.throws(() => publicReportQuery(url.replace('.com', '.com.fake')));
  assert.throws(() => publicReportQuery(url + '%26url=bad'));
  assert.throws(() => parseReport('random text'));
});
test('full annotated reports provide their own band and hourly denominators', () => {
  const r = analyse(
    parseReport(
      'CONTEST: RRTC\nTotal 2 1\nQSO: 14000 CW 2025-07-12 0800 N0TEST 599 04 DX1A 599 27 0 0 NL\nQSO: 14000 CW 2025-07-12 0801 N0TEST 599 04 DX1B 599 27 3 0'
    )
  );
  const band = r.totals.find((t) => t.dimension === 'band');
  assert.equal(band.qsos, 2);
  assert.equal(band.matched, 1);
  assert.equal(r.embedded, true);
});

test('inline UBN keeps QSO and QTC errors only and preserves unmatched errors', () => {
  const report = parseReport(cq);
  report.rows.push(
    { group: 'Error', type: 'Exchange', call: 'DX2B', band: '20m', time: '1201' },
    { group: 'QTC', type: 'QTC time' },
    ...['Credit', 'Duplicate', 'Review', 'Unconfirmed'].map((group) => ({ group, type: group }))
  );
  const result = analyse(report, [{ ...q, qsoNumber: 42 }], [], { errorsOnly: true });
  assert.deepEqual(
    result.rows.map((row) => row.type),
    ['NIL', 'Exchange', 'QTC time']
  );
  assert.equal(result.rows[0].q.qsoNumber, 42);
  assert.equal(result.rows[1].status, 'Unmatched');
  assert.equal(result.totals, undefined);
});
