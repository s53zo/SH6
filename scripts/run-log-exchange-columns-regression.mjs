import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as scpModule from '../modules/scp/model.js';
import '../modules/analysis/core.js';

const source = fs.readFileSync(new URL('../main.js', import.meta.url), 'utf8');
const functions = source.slice(source.indexOf('  function getLogExchangeValue('), source.indexOf('  function renderRawLogPanel('));
const flags = source.slice(source.indexOf('  const scpFind ='), source.indexOf('  function refreshScpReport('));
let retained;
let renderedRows;
let filtered;
const identity = (value) => String(value ?? '');
const context = {
  scpModule, scpDb: null, scpReady: false, integrityStaticDepth: 0, baseCall: globalThis.SH6AnalysisCore.radio.baseCall,
  state: { qsoData: { qsos: [] }, logPage: 0, logPageSize: 1 },
  radioRuntime: null, propagationUI: null, propagationControls: () => '',
  getRadioRuntime: () => ({ RADIO_MISSING_FILTER: 'missing', formatRadioLabel: identity }),
  getLogFilters: () => ({}), applyLogFilters: (qsos) => filtered ?? qsos,
  setRetainedReportModel: (_id, model) => { retained = model; },
  renderLogCompareContent: () => 'comparison unchanged',
  renderPlaceholder: () => '',
  escapeCall: identity, escapeHtml: identity, escapeAttr: identity, escapeCountry: identity,
  formatBandLabel: identity, formatFrequency: identity, formatDateSh6: identity,
  formatNumberSh6: identity, formatNumberHtmlSh6: identity,
  bandClass: () => '', modeClass: () => '', continentClass: () => ''
};
vm.createContext(context);
vm.runInContext(flags + functions, context);
const qso = (stx, srx) => ({ call: '4L7T', rstSent: '-14', rstRcvd: '-12', stx, srx });
function render(qsos, sent, received) {
  context.state.fullQsoData = { qsos };
  context.state.qsoData = { qsos };
  const html = context.renderLogContent();
  assert.equal(html.includes('<th>Exch Sent</th>'), sent);
  assert.equal(html.includes('<th>Exch Rcvd</th>'), received);
  const count = (html.match(/<th(?:\s[^>]*)?>/g) || []).length;
  const geographyCount = ['CQ', 'ITU', 'Grid'].filter(label => html.includes(`<th>${label}</th>`)).length;
  assert.equal(count, 12 + geographyCount + Number(sent) + Number(received));
  assert.equal(retained.colspan, count);
  renderedRows = retained.rows.map(retained.renderRow);
  for (const row of renderedRows) assert.equal((row.match(/<td(?:\s|>)/g) || []).length, count);
  assert.ok(retained.emptyHtml.includes(`colspan="${count}"`));
  return html;
}
render([qso('', '-'), qso('  ', ' - ')], false, false);
assert.ok(renderedRows[0].includes('>-14</td>') && renderedRows[0].includes('>-12</td>'));
assert.match(renderedRows[0], /data-scp-call="4L7T"/);
context.scpDb = { calls: new Map([['4L7T', ['4L7T', 10, 1, 1, 1]]]) };
assert.doesNotMatch(retained.renderRow(retained.rows[0], 0), /data-scp-call|NOT-IN-SCP|SCP-BASE-ONLY/);
render([{ ...qso('', '-'), call: '4L7T/P' }], false, false);
assert.match(renderedRows[0], /SCP-BASE-ONLY/);
render([{ ...qso('', '-'), call: 'K1ABC' }], false, false);
assert.match(renderedRows[0], /NOT-IN-SCP/);
for (const value of ['0', 0, '001', 'JN76JG', '001 NV']) {
  render([qso(value, '-')], true, false);
  render([qso('-', value)], false, true);
}
render([{ exchSent: '001', exchRcvd: 'JO31AA' }], true, true);
render([{ stx: '-', exchSent: '0', srx: ' ', exchRcvd: '001 NV' }], true, true);
assert.ok(renderedRows[0].includes('>0</td>') && renderedRows[0].includes('>001 NV</td>'));
const wholeLog = [qso('-', '-'), qso('001', 'JN76')];
filtered = [wholeLog[0]];
render(wholeLog, true, true);
context.state.logPage = 1;
filtered = undefined;
render(wholeLog, true, true);
filtered = [];
render(wholeLog, true, true);
filtered = undefined;
// Generated CTY/lookup fields alone must never expose an exchange column.
const enriched = { ...qso('15', '19'), grid: 'JN76AA', cqZone: 17, ituZone: 28 };
function geoHeaders(ruleId, row) {
  context.state.derived = { scoring: { ruleId } };
  const html = render([row], true, true);
  return ['CQ', 'ITU', 'Grid'].filter(label => html.includes(`<th>${label}</th>`));
}
assert.deepEqual(geoHeaders('cqwpx', enriched), []);
assert.deepEqual(geoHeaders('cqww', enriched), ['CQ']);
assert.match(renderedRows[0], /<td>19<\/td>/); // Logged zone overrides CTY.
assert.deepEqual(geoHeaders('iaru_hf', { ...enriched, srx: 'ARRL' }), ['ITU']);
assert.doesNotMatch(renderedRows[0], /<td>28<\/td>/); // HQ abbreviation.
assert.deepEqual(geoHeaders('ww_digi', { ...enriched, srx: 'FN21' }), ['Grid']);
assert.ok(renderedRows[0].includes('>FN21</td>'));
assert.deepEqual(geoHeaders('eudx', { ...enriched, srx: 'FR01' }), ['ITU']);
assert.deepEqual(geoHeaders('ham_spirit', { ...enriched, srx: '28JN' }), ['ITU', 'Grid']);
assert.ok(renderedRows[0].includes('>JN</td>'));
delete context.state.derived;
const cellRenderer = source.slice(source.indexOf('  function renderLogCellById('), source.indexOf('  function renderSessionControls('));
const compareRenderer = source.slice(source.indexOf('  function renderCompareLogRows('), source.indexOf('  function renderLogCompareContent('));
vm.runInContext(cellRenderer + compareRenderer, context);
const compareSlots = [
  { id: 'A', slot: { derived: { scoring: { ruleId: 'cqww' } }, qsoData: { qsos: [enriched] } } },
  { id: 'B', slot: { derived: { scoring: { ruleId: 'cqwpx' } }, qsoData: { qsos: [enriched] } } }
];
const cols = compareSlots.map(({ slot }) => ['call', ...context.logGeographyColumns(slot)]);
const compared = context.renderCompareLogRows([{ key: 'unknown', lists: [[0], [0]] }], 0, 1, compareSlots, cols, {});
assert.ok(compared.includes('colspan="3"'));
assert.equal((compared.match(/<td(?:\s|>)/g) || []).length, 4); // One bucket cell and three data cells.
assert.match(compared, /<td>19<\/td>/);
context.state.compareEnabled = true;
assert.equal(context.renderLogContent(), 'comparison unchanged');
context.state.compareEnabled = false;
context.state.logPage = 0;
const sample = 'START-OF-LOG: 3.0\nQSO: 14000 RY 2026-04-11 1204 4Z4UO -14 - 4L7T -12 -\n';
const parsed = globalThis.SH6AnalysisCore.parseLogFile(sample, '4Z4UO.log');
render(parsed.qsos, false, false);
assert.equal(parsed.qsos[0].mode, 'RTTY');
assert.equal(parsed.qsos[0].rstSent, '-14');
assert.equal(parsed.qsos[0].rstRcvd, '-12');
assert.equal(parsed.qsos[0].exchSent, '-');
if (process.argv[2]) {
  const real = globalThis.SH6AnalysisCore.parseLogFile(fs.readFileSync(process.argv[2], 'utf8'), '4Z4UO.log');
  render(real.qsos, false, false);
  console.log(`Real archive log: ${real.qsos.length} contacts; both exchange columns hidden`);
}
console.log('Log exchange columns PASS: independent visibility, zero, serials, locators, full-log stability, row/virtual colspan alignment, compare routing, RST and mode preservation');
