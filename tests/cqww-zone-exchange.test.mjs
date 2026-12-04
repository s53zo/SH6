import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../modules/analysis/core.js';

const core = globalThis.SH6AnalysisCore;
const resources = {
  scoringSpec: JSON.parse(readFileSync(new URL('../data/contest_scoring_spec.json', import.meta.url))),
  ctyTable: core.parseCtyDat(readFileSync(new URL('../cty.dat', import.meta.url), 'utf8'))
};

function analyze(contest, exchange) {
  const log = core.parseLogFile([
    'START-OF-LOG: 3.0', 'CALLSIGN: TK0C', 'CONTEST: ' + contest,
    'CATEGORY-OPERATOR: MULTI-OP', 'CATEGORY-TRANSMITTER: ONE',
    `QSO: 14070 CW 2026-11-28 0000 TK0C 599 15 RW0LD 599 ${exchange} 0`,
    'END-OF-LOG:'
  ].join('\n'), 'test.log');
  return core.buildDerived(log.qsos, { events: log.events, logFile: { name: 'test.log' } }, resources);
}

test('CQ WW uses the received zone in both the zone report and per-band multiplier credits', () => {
  const result = analyze('CQ-WW-CW', '19');
  assert.deepEqual(result.cqZoneSummary.map(row => row.cqZone), [19]);
  assert.ok(result.scoring.multiplierCredits.some(row => row.group === 'cq_zone' && row.entityKey === '19' && row.band === '20M'));
});

test('serials and malformed CQ WW exchanges retain prefix-based zone lookup', () => {
  const fallback = analyze('CQ-WPX-CW', '19').cqZoneSummary[0].cqZone;
  assert.notEqual(fallback, 19);
  for (const exchange of ['00', '41', '19X']) {
    assert.equal(analyze('CQ-WW-CW', exchange).cqZoneSummary[0].cqZone, fallback);
  }
  assert.equal(analyze('CQ-WW-SSB', '05').cqZoneSummary[0].cqZone, 5);
});

test('logged exchange wins over ADIF CQZ, and Possible errors records both zone values', () => {
  const adif = '<EOH><CALL:5>RW0LD<STATION_CALLSIGN:4>TK0C<CONTEST_ID:8>CQ-WW-CW<QSO_DATE:8>20261128<TIME_ON:4>0535<BAND:3>20M<MODE:2>CW<SRX_STRING:2>19<CQZ:2>17<EOR>';
  const { qsos } = core.parseLogFile(adif, 'test.adi');
  const build = ctyTable => core.buildDerived(qsos, {}, { ...resources, ctyTable });
  const result = build(resources.ctyTable);
  const mismatch = result.possibleErrors.find(e => e.kind === 'cq_zone_mismatch');
  assert.equal(qsos[0].cqZone, 19);
  assert.deepEqual([mismatch.loggedZone, mismatch.ctyZone], [19, 17]);

  qsos[0].exchRcvd = '';
  qsos[0].raw.SRX_STRING = '';
  assert.equal(build(resources.ctyTable).possibleErrors.some(e => e.kind === 'cq_zone_mismatch'), false);
  assert.equal(qsos[0].cqZone, 17);
  qsos[0].raw.CQZ = '17X';
  const bigCty = [{ prefix: 'RW0L', country: 'Asiatic Russia', cqZone: 19 }];
  assert.equal(build(bigCty).possibleErrors.some(e => e.kind === 'cq_zone_mismatch'), false);
  assert.equal(qsos[0].cqZone, 19);
  build([]);
  assert.equal(qsos[0].cqZone, null);
});

test('single-op Cabrillo radio tails preserve the received CQ WW zone', () => {
  const text = [
    'START-OF-LOG: 3.0', 'CALLSIGN: CQ9A', 'CONTEST: CQ-WW-CW',
    'CATEGORY-OPERATOR: SINGLE-OP', 'CATEGORY-TRANSMITTER: ONE',
    'QSO: 14027 CW 2025-11-29 0000 CQ9A 599 33 K9PG 599 04 0',
    'QSO:  7055 CW 2025-11-29 0000 CQ9A 599 33 N3RTW 599 05 1',
    'END-OF-LOG:'
  ].join('\n');
  const log = core.parseLogFile(text, 'cq9a.log');
  const derived = core.buildDerived(log.qsos, { events: log.events }, { ...resources, ctyTable: [] });
  assert.deepEqual(log.qsos.map(q => q.cqZone), [4, 5]);
  assert.deepEqual(derived.scoring.multiplierCredits.filter(row => row.group === 'cq_zone').map(row => row.entityKey), ['4', '5']);
});

test('ADIF serial numbers do not override the received CQ zone', () => {
  const record = '<EOH><CALL:5>RW0LD<CONTEST_ID:8>CQ-WW-CW<SRX:1>2<CQZ:2>17';
  for (const [extra, expected] of [['', 17], ['<APP_N1MM_EXCHANGE1:2>19', 19]]) {
    const { qsos } = core.parseLogFile(record + extra + '<EOR>', 'serial.adi');
    core.buildDerived(qsos, {}, resources);
    assert.equal(qsos[0].cqZone, expected);
  }
  assert.equal(analyze('CQ-WW-RTTY', '19 AK').cqZoneSummary[0].cqZone, 19);
});

test('archive or log-level contest identity supplies missing QSO context and explicit row contests take precedence', () => {
  const q = '<CALL:5>RW0LD<SRX_STRING:2>19<CQZ:2>17';
  const analyzeAdif = (text, path) => {
    const { qsos } = core.parseLogFile('<EOH>' + text, 'test.adi');
    core.buildDerived(qsos, { logFile: { path } }, resources);
    return qsos.map(row => row.cqZone);
  };
  assert.deepEqual(analyzeAdif(q + '<EOR>', 'CQWW/cw/2026/test.adi'), [19]);
  assert.deepEqual(analyzeAdif(q + '<CONTEST_ID:8>CQ-WW-CW<EOR>' + q + '<EOR>'), [19, 19]);
  assert.deepEqual(analyzeAdif(q + '<CONTEST_ID:9>CQ-WPX-CW<EOR>', 'CQWW/cw/2026/test.adi'), [17]);
});

test('CBF exchange takes precedence over its zone field in a CQ WW archive', () => {
  const { qsos } = core.parseLogFile('20261128;0535;RW0LD;20M;CW;599;599;15;19;TK0C;PN62;17;34;0', 'test.cbf');
  core.buildDerived(qsos, { logFile: { path: 'CQWW/cw/2026/test.cbf' } }, resources);
  assert.equal(qsos[0].cqZone, 19);
});
