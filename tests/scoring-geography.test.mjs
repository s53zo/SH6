import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../modules/analysis/core.js';

const core = globalThis.SH6AnalysisCore;
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const ctyTable = core.parseCtyDat(read('cty.dat'));
const resources = { ctyTable, scoringSpec: JSON.parse(read('data/contest_scoring_spec.json')) };
function log(contest, exchanges, station = 'S53M', sent = []) {
  return ['START-OF-LOG: 3.0', 'CALLSIGN: ' + station, 'CONTEST: ' + contest,
    ...exchanges.map((exchange, i) => `QSO: 14070 CW 2026-07-11 120${i} ${station} 599 ${sent[i] ?? '28'} K1AB${'CDEFG'[i]} 599 ${exchange} 0`),
    'END-OF-LOG:'].join('\n');
}

test('repeated analysis across CTY changes agrees with fresh imports, including worker clones', () => {
  const fresh = () => core.parseLogFile(log('CQ-WW-CW', ['05']), 'a.log');
  const snapshot = (data, table) => {
    const { derived } = core.deriveLog(data, {}, { ...resources, ctyTable: table });
    const [q] = data.qsos;
    return [q.country, q.continent, q.prefix, q.ituZone, derived.ituZoneSummary, derived.countrySummary,
      derived.scoring.computedScore, derived.scoring.multiplierCredits];
  };
  let data = fresh();
  const changed = ctyTable.map(t => t.country === 'United States' ? { ...t, ituZone: 7 } : t);
  const missing = ctyTable.filter(t => t.country !== 'United States');
  for (const table of [ctyTable, changed, missing, ctyTable]) {
    data = structuredClone(data);
    assert.deepEqual(snapshot(data, table), snapshot(fresh(), table));
  }
  const supplied = fresh();
  Object.assign(supplied.qsos[0], { country: 'Source', ituZone: 6 });
  snapshot(supplied, ctyTable);
  assert.deepEqual(snapshot(supplied, missing).slice(0, 4), ['Source', undefined, undefined, 6]);
});

test('IARU HF scores received ITU zones separately from HQ and official abbreviations', () => {
  const analyze = exchanges => core.analyzeLogText(log('IARU-HF', exchanges), 'a.log', {}, resources).derived.scoring;
  const score = analyze(['08', '07']);
  assert.equal(score.computedScore, 20);
  assert.deepEqual(score.multiplierCredits.map(c => c.entityKey), ['8', '7']);
  assert.equal(analyze(['28']).computedQsoPointsTotal, 1);
  assert.deepEqual(analyze(['08', '07', 'ARRL', 'R1']).multiplierCredits.map(c => c.entityKey), ['8', '7', 'ARRL', 'R1']);
  for (const token of ['00', '91', '007', '07 11']) {
    assert.equal(analyze([token]).multiplierCredits[0].entityKey, '8');
  }
});

test('IARU ADIF uses SRX_STRING while ambiguous serials keep geographic fallback', () => {
  const adif = '<EOH><STATION_CALLSIGN:4>S53M<CONTEST_ID:7>IARU-HF<CALL:5>K1ABC<QSO_DATE:8>20260711<TIME_ON:4>1200<BAND:3>20M<MODE:2>CW<ITUZ:1>6';
  for (const [field, expected] of [['SRX_STRING', '7'], ['SRX', '6']]) {
    const { derived } = core.analyzeLogText(adif + '<' + field + ':2>07<EOR>', 'a.adi', {}, resources);
    assert.equal(derived.scoring.multiplierCredits[0].entityKey, expected);
  }
});

test('IARU HF compares both exchanged zones per contact unless the station zone is explicit', () => {
  const text = log('IARU-HF', ['07', '08', '08', '07', '07'], 'K1XYZ', ['07', '07', '08', 'ARRL', '91']);
  const { derived, qsoData } = core.analyzeLogText(text, 'a.log', {}, resources);
  assert.deepEqual(derived.scoring.computedPointsByIndex, [1, 3, 1, 3, 3]);
  assert.deepEqual(derived.scoring.multiplierCredits.map(c => c.entityKey), ['7', '8']);
  const override = { ...derived.contestMeta, stationItuZone: 8 };
  const score = core.computeContestScoringSummary(qsoData.qsos, override, {}, resources);
  assert.deepEqual(score.computedPointsByIndex, [3, 1, 1, 3, 3]);
});

test('IARU HF reads an ADIF sent exchange without interpreting STX serials as zones', () => {
  const adif = '<EOH><STATION_CALLSIGN:5>K1XYZ<CONTEST_ID:7>IARU-HF<CALL:5>K1ABC<QSO_DATE:8>20260711<TIME_ON:4>1200<BAND:3>20M<MODE:2>CW<SRX_STRING:2>07';
  for (const [field, expected] of [['STX_STRING', 1], ['STX', 3]]) {
    const { derived } = core.analyzeLogText(adif + '<' + field + ':2>07<EOR>', 'a.adi', {}, resources);
    assert.equal(derived.scoring.computedQsoPointsTotal, expected);
  }
});
