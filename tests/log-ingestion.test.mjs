import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../modules/analysis/core.js';

const core = globalThis.SH6AnalysisCore;
const parse = text => core.parseLogFile(text, 'input.adi').qsos;
const field = (tag, value) => `<${tag}:${value.length}>${value}`;
const row = (date, time) => '<CALL:5>K1ABC<BAND:3>20M<MODE:2>CW' + field('QSO_DATE', date) + field('TIME_ON', time) + '<EOR>';

test('ADIF control tags inside length-delimited values survive as data', () => {
  const header = '<ADIF_VER:5>3.1.4<EOH>';
  assert.deepEqual(parse(header), []);
  const rows = parse(header + '<CALL:5>K1ABC<COMMENT:13:S>A<eOr>B<EOH>C<TIME_ON:4>1500<eor><CALL:5>K2ABC');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].comment, 'A<eOr>B<EOH>C');
  assert.equal(rows[0].raw.ADIF_VER, '3.1.4');
  assert.equal(rows[0].raw.TIME_ON, '1500');
  assert.equal(rows[1].call, 'K2ABC');
  assert.equal(rows[1].raw.ADIF_VER, undefined);
  assert.equal(parse('<CALL:5>K1ABC<COMMENT:9>abc')[0].comment, 'abc');
});

test('invalid UTC dates and clocks stay untimed while the input record remains accessible', () => {
  for (const [date, time] of [['20260229', '0900'], ['20260230', '2561'], ['20260001', '1200'],
    ...['', '9', '120', '2400', '1060', '105960', '1234567', 'ab1200'].map(time => ['20260101', time])]) {
    const { qsoData, derived } = core.analyzeLogText(row(date, time), 'test.adi');
    assert.equal(qsoData.qsos[0].ts, null);
    assert.equal(qsoData.qsos[0].call, 'K1ABC');
    assert.equal(derived.minuteSeries.length, 0);
  }
  assert.equal(parse(row('2024-02-29', '23:59:59'))[0].ts, Date.UTC(2024, 1, 29, 23, 59, 59));
  assert.equal(parse(row('20240101', '0000'))[0].ts, Date.UTC(2024, 0, 1));
});

test('time-limited scoring excludes missing times instead of treating them as the Unix epoch', () => {
  const scoringSpec = JSON.parse(readFileSync(new URL('../data/contest_scoring_spec.json', import.meta.url)));
  const text = 'START-OF-LOG: 3.0\nCALLSIGN: K1ABC\nCONTEST: NAQP-CW\nQSO: 14020 CW 2026-01-10 2561 K1ABC BOB PA K2ABC AL NY\nEND-OF-LOG:';
  const { derived } = core.analyzeLogText(text, 'a.log', {}, { scoringSpec });
  assert.equal(derived.scoring.ruleId, 'naqp_cw_2026');
  assert.deepEqual(derived.scoring.computedPointsByIndex, [0]);
  assert.ok(derived.scoring.assumptions.some(note => note.includes('Missing QSO timestamp')));
});

test('DXer rolling duplicates are independent of file order and leave source indexes unchanged', () => {
  const analyze = (times, mode = 'dxer') => core.analyzeLogText(times.map(t => row('20260101', t)).join(''), 'x.adi', { analysisMode: mode });
  const result = analyze(['003001', '001500', '', '000000']);
  assert.deepEqual(result.qsoData.qsos.map(q => [q.id, q.isDupe]), [[0, false], [1, true], [2, false], [3, false]]);
  assert.equal(result.derived.minuteSeries.reduce((sum, item) => sum + item.qsos, 0), 2);
  assert.deepEqual(analyze(['0005', '0000', '0000']).qsoData.qsos.map(q => q.isDupe), [true, false, true]);
  assert.deepEqual(analyze(['0005', '0000'], 'contester').qsoData.qsos.map(q => q.isDupe), [false, true]);
});

test('claimed scores distinguish missing or malformed values from genuine zero', () => {
  for (const raw of [null, '', 'N/A', '12abc34', '1,2', '1,234 567']) assert.equal(core.parseClaimedScoreNumber(raw), null);
  for (const raw of ['1234567', '1,234,567', '1 234 567']) assert.equal(core.parseClaimedScoreNumber(raw), 1234567);
  assert.equal(core.parseClaimedScoreNumber('0'), 0);
  assert.equal(core.parseClaimedScoreNumber('125.5'), 126);
});

test('a truncated ADIF field cannot swallow the following contact', () => {
  for (const length of [4, 5, 6, 7, 9999]) {
    const rows = parse(`<CALL:5>K1ABC<COMMENT:${length}>abc<eor><CALL:5>K2XYZ<EOR>`);
    assert.deepEqual(rows.map(row => row.call), ['K1ABC', 'K2XYZ']);
    assert.equal(rows[0].comment, 'abc');
  }
});
