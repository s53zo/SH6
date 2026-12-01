import assert from 'node:assert/strict';
import '../modules/analysis/core.js';

const core = globalThis.SH6AnalysisCore;
function record(fields) {
  const values = { CALL: 'K1AA', QSO_DATE: '20261128', TIME_ON: '120000', BAND: '20M',
    FREQ: '14.03', MODE: 'CW', STATION_CALLSIGN: 'S53M', CONTEST_ID: 'CQ-WW-CW', ...fields };
  return Object.entries(values).map(([field, value]) => `<${field}:${value.length}>${value}`).join(' ') + ' <EOR>';
}
const parse = (...records) => core.parseLogFile('<EOH>\n' + records.map(record).join('\n'), 'entry.adi');
const derive = (log, entryCategory) => core.deriveLog(log, { logFile: { entryCategory } }).derived.contestMeta;
const ids = meta => core.missingCategoryOptions(meta).map(option => option.id);

const partial = parse({ CATEGORY_OPERATOR: 'MULTI-OP', CATEGORY_TRANSMITTER: 'N/A' });
assert.deepEqual(ids(derive(partial)), ['M/S', 'M/2', 'M/M', 'M/L']);
assert.deepEqual(derive(partial, 'none'), derive(partial));
assert.deepEqual(derive(partial, 'SO'), derive(partial));
const selected = derive(partial, 'M/2');
assert.equal(selected.categoryOperator, 'MULTI-OP');
assert.equal(selected.categoryTransmitter, 'TWO');
assert.deepEqual(selected, derive(parse({ CATEGORY_OPERATOR: 'MULTI-OP', CATEGORY_TRANSMITTER: 'TWO' })));
assert.equal(partial.qsos[0].raw.CATEGORY_TRANSMITTER, 'N/A');

const sparse = parse({ CATEGORY_OPERATOR: 'UNKNOWN', CATEGORY_OVERLAY: 'CLASSIC' },
  { CATEGORY_OPERATOR: 'MULTI-OP', CATEGORY_TRANSMITTER: 'NONE' }, { CATEGORY_TRANSMITTER: 'ONE' });
assert.equal(derive(sparse, 'M/2').categoryTransmitter, 'ONE');
assert.equal(derive(sparse).category, 'MULTI-OP');
assert.deepEqual(ids(derive(sparse)), []);

const cab = core.parseLogFile('START-OF-LOG: 2.0\nCALLSIGN: S53M\nCONTEST: CQ-WW-CW\nCATEGORY: MULTI-TWO ALL HIGH CW\nCATEGORY-OPERATOR: UNKNOWN\nQSO: 14030 CW 2026-11-28 1200 S53M 599 15 K1AA 599 05 0\nEND-OF-LOG:', 'entry.log');
assert.equal(derive(cab, 'SO').categoryOperator, 'MULTI-TWO ALL HIGH CW');
assert.deepEqual(ids(derive(cab)), []);
console.log('Entry category selection and declaration precedence: PASS');
