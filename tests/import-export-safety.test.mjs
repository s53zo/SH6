import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createSessionCodec } from '../modules/session/codec.js';
import { csvCell, quotedCsvCell } from '../modules/export/csv.js';
import { buildRadioCsv } from '../modules/radio/runtime.js';
import { buildQtcItemsCsv } from '../modules/qtc/runtime.js';
import { rowsToSafeCsv } from '../modules/multipliers/opportunities-model.js';
import '../operating-time.js';
import '../modules/analysis/core.js';

for (const value of ['=1', '+text', '-text', '@text', '  =1', '\ttext', '\ntext']) {
  assert.ok(quotedCsvCell(value).startsWith('"\''), value);
}
assert.equal(csvCell(-12.5), '-12.5');
assert.equal(csvCell('Č,"A"\r\n'), '"Č,""A""\r\n"');
assert.ok(buildRadioCsv('radio_timeline', { timeline: [{ start: 0, mode: '  =1' }] }).includes("'  =1"));
assert.ok(buildQtcItemsCsv([{ reportedCall: ' @text' }]).includes("' @text"));
assert.ok(rowsToSafeCsv(['band'], [{ band: '+text' }]).includes("'+text"));
const time = globalThis.SH6OperatingTime;
assert.ok(time.csv(time.build([{ ts: 60000, band: '=1' }])).includes("'=1"));

// Run the browser controller functions with fake I/O and an observable commit boundary.
const source = readFileSync(new URL('../main.js', import.meta.url), 'utf8');
function controller(name) {
  const match = source.match(new RegExp('^  (?:async )?function ' + name + '\\([^]*?^  }', 'm'));
  assert.ok(match, name);
  return match[0];
}
const initial = { analysisMode: 'dxer', logFile: { name: 'previous.log' } };
const commits = [], events = [];
const codec = createSessionCodec({
  getState: () => ({ compareCount: 1 }), sessionVersion: 1, cloneTsRange: () => null,
  getSlotById: id => id === 'A' ? { qsoData: {}, logFile: { name: 'saved.log' }, rawLogText: 'saved' } : null
});
const ctx = vm.createContext({
  state: structuredClone(initial), dom: {}, reports: [], SESSION_VERSION: 1, slotLoads: new Map(),
  TextDecoder, EDI_MAX_UPLOAD_BYTES: 100 * 1024 * 1024,
  sessionFileRead: 0, ANALYSIS_MODE_DEFAULT: 'contester', ANALYSIS_MODE_DXER: 'dxer',
  window: { SH6OperatingTime: time, gtag: (...args) => events.push(args) },
  getSessionCodec: () => codec, getSlotById: () => ({}), normalizeAnalysisMode: value => value,
  fetchArchiveLogText: async () => null,
  prepareSlotLog: async (id, text) => {
    if (text === 'bad') throw Error('parse failure');
    return { id, text };
  },
  refreshPreparedSlotLog: data => { if (data.text === 'stale') throw Error('refresh failure'); },
  commitPreparedSlotLog: data => commits.push(data),
  resetCompareSlot: id => commits.push(id), resetMainSlot: () => commits.push('A')
});
for (const name of [
  'clearAnalysisModeSuggestion', 'normalizeCompareScoreMode', 'cloneTsRange', 'setCompareCount',
  'syncLoadPanelFlowForAnalysisMode', 'normalizePeriodYears', 'normalizePeriodMonths',
  'normalizeWpxColumnMode', 'updateSlotStatus', 'setArchiveCompact', 'updateLoadSummary',
  'invalidateCompareLogData', 'updateBandRibbon', 'syncPeriodFiltersWithAvailableData',
  'rebuildReports', 'scheduleAutosaveSession', 'maybePromptWrtcScoringForLoadedSlots',
  'showNextPermalinkLogPrompt', 'decodeRawBytes', 'applySpotSettings',
  'showSessionRestoreOverlay', 'closeSessionRestoreOverlay'
]) ctx[name] = () => {};
for (const name of [
  'beginSlotLoad', 'isCurrentSlotLoad', 'checkTextCapacity', 'readSessionFile', 'migrateSessionPayload',
  'discardUncommittedProjection', 'prepareSessionSlots', 'applySessionPayload', 'applySessionFilters', 'trackEvent',
  'normalizeSortText', 'makeTablesSortable'
]) vm.runInContext(controller(name), ctx);

const good = { id: 'A', rawText: 'saved' };
const local = { id: 'A', sourceType: 'local', file: { name: 'wanted.log' } };
for (const payload of [
  { slots: [{ ...good, spots: {windowMinutes: {toString:0}} }] },
  { slots: [good, { id:'B', rawText:'saved', rbn:{bandFilter:[{}]} }] },
  ...[-5, 0, 0.5, 61, 999].map(windowMinutes => ({ slots: [{ ...good, rbn: {windowMinutes} }] })),
  { slots: [good], logPageSize: 0 },
  { slots: [good], logFilters: { countryFilter: [] } },
  { slots: [good], logFilters: { headingRange: { start: 5, end: 'bad' } } },
  {}, null, [], { slots: [] }, { version: 99, slots: [good] },
  { slots: [local] }, { slots: [{ id: 'E', empty: true }] },
  { slots: [good, { id: 'a', empty: true }] },
  { slots: [good, { id: 'B', archivePath: 'missing.log' }] },
  { slots: [good, { id: 'B', rawText: 'bad' }] },
  { slots: [good, { id: 'B', rawText: 'stale' }] }
]) {
  await assert.rejects(ctx.applySessionPayload(payload));
  assert.deepEqual(ctx.state, initial);
  assert.deepEqual(commits, []);
}
// If B fails, release only the worker candidate prepared for A.
const prepare = ctx.prepareSlotLog;
const discarded = [];
ctx.engineTaskWorker = {};
ctx.runEngineTask = async (type, { slotId, stageId }) => discarded.push([type, slotId, stageId]);
ctx.prepareSlotLog = async (id, text) => ({
  ...await prepare(id, text), staged: true, stageId: 123, slotKey: id
});
await assert.rejects(ctx.applySessionPayload({ slots: [good, { id: 'B', rawText: 'bad' }] }), /parse failure/);
assert.deepEqual(discarded, [['discardCompareLog', 'A', 123]]);
assert.deepEqual(commits, []);
ctx.prepareSlotLog = prepare;
const block = new Uint8Array(4 * 1024 * 1024);
await assert.rejects(ctx.readSessionFile({
  size: 512 * 1024 * 1024,
  slice: () => ({arrayBuffer: async () => block.buffer}),
  text: () => assert.fail('oversize file read')
}), /browser text capacity/);
const saved = codec.buildSessionPayload(true);
const earlier = ctx.readSessionFile({ text: async () => JSON.stringify(saved) });
ctx.beginSlotLoad('B');
assert.equal(await earlier, false);
const pending = ctx.applySessionPayload(saved);
ctx.beginSlotLoad('D');
await assert.rejects(pending, /superseded/);
assert.deepEqual(commits, []);
// A second file can start reading while the first is still staging an archive.
// Committing the older file would reset B/C/D, invalidating the newer snapshot.
const staging = Promise.withResolvers();
const archive = Promise.withResolvers();
const newerText = Promise.withResolvers();
const originalFetch = ctx.fetchArchiveLogText;
const originalReset = ctx.resetCompareSlot;
ctx.fetchArchiveLogText = () => {
  staging.resolve();
  return archive.promise;
};
ctx.resetCompareSlot = id => { ctx.beginSlotLoad(id); originalReset(id); };
const olderRestore = ctx.readSessionFile({
  text: async () => JSON.stringify({ slots: [{ id: 'A', archivePath: 'old.log' }] })
});
await staging.promise;
const newerRestore = ctx.readSessionFile({ text: () => newerText.promise });
archive.resolve({ text: 'old' });
assert.equal(await olderRestore, false);
assert.deepEqual(commits, []);
newerText.resolve(JSON.stringify(saved));
assert.equal(await newerRestore, true);
ctx.fetchArchiveLogText = originalFetch;
ctx.resetCompareSlot = originalReset;
assert.deepEqual(commits.splice(0), [{ id: 'A', text: 'saved' }, 'B', 'C', 'D']);

await ctx.readSessionFile({ text: async () => JSON.stringify(saved) });
assert.deepEqual(commits.splice(0), [{ id: 'A', text: 'saved' }, 'B', 'C', 'D']);
await ctx.applySessionPayload({ compareSlots: [good], filters: { search: 'legacy' } });
assert.equal(ctx.state.logSearch, 'legacy');
assert.deepEqual(commits.splice(0), [{ id: 'A', text: 'saved' }, 'B', 'C', 'D']);
await ctx.applySessionPayload({ version: 1, slots: [{ id: 'A', empty: true }] });
assert.deepEqual(commits.splice(0), ['A', 'B', 'C', 'D']);
await ctx.applySessionPayload({ slots: [local] }, { fromPermalink: true });
assert.equal(ctx.permalinkLogPromptQueue[0].fileName, 'wanted.log');

ctx.trackEvent('upload_log', { file_name: 'name', path: 'path', callsign: 'call', source: 'other', message: 'error', log_slot: 'A', qso_count: 7 });
assert.deepEqual(JSON.parse(JSON.stringify(events)), [['event', 'upload_log', { log_slot: 'A', qso_count: 7 }]]);

class Cell {
  childNodes = [];
  classList = { add() {} };
  dataset = {};
  append(...children) { this.childNodes.push(...children); }
  setAttribute(key, value) { this[key] = value; }
}
const heading = Object.assign(new Cell(), { tagName: 'TH', textContent: 'A "quoted" & B' });
const child = {};
heading.childNodes.push(child);
Object.assign(ctx, {
  HTMLTableCellElement: Cell, document: { createElement: () => new Cell() },
  SORT_HEADER_BLACKLIST: new Set(), buildHeaderGrid: () => [], findHeaderColumnIndex: () => 0
});
ctx.makeTablesSortable({ querySelectorAll: () => [{ tBodies: [], rows: [{ cells: [heading] }], addEventListener() {} }] });
const button = heading.childNodes.at(-1);
assert.equal(button['aria-label'], 'Sort by ' + heading.textContent);
assert.equal(button.childNodes[0], child);
console.log('Session staging, analytics, sortable headings and CSV safety PASS');

// Compare batching to the serialized request, including escaped and skipped calls.
const partition = vm.runInNewContext(`
  const CALLSIGN_LOOKUP_BATCH = 5, CALLSIGN_LOOKUP_MAX_BATCH_BYTES = 30;
  ${controller('partitionLookupCalls')}
  partitionLookupCalls
`, { normalizeCall: globalThis.SH6AnalysisCore.radio.normalizeCall });
const calls = ['  ', 'a', 'b', 'c', 'd', 'e', 'f', 'K"1', 'A\\B', 'line\nbreak', 'x'.repeat(40), ' end '];
const expectedChunks = [];
for (const call of calls.map(s => s.trim().toUpperCase()).filter(Boolean)) {
  const prior = expectedChunks.at(-1);
  if (!prior || prior.length === 5 || JSON.stringify({ calls: [...prior, call] }).length > 30) {
    expectedChunks.push([call]);
  } else prior.push(call);
}
assert.deepEqual(structuredClone(partition(calls)), expectedChunks);

const periods = vm.runInNewContext(`
  const availablePeriods = new WeakMap();
  ${controller('getAvailablePeriods')}
  getAvailablePeriods
`);
const january = { ts: Date.UTC(2020, 0, 1) };
const october = { ts: Date.UTC(2022, 9, 1) };
const slot = { logVersion: 1, fullQsoData: { qsos: [january, { ts: null }] } };
const firstPeriods = periods(slot);
assert.deepEqual([...firstPeriods.months], [1]);
assert.equal(periods(slot), firstPeriods);
slot.fullQsoData.qsos[0] = october;
slot.logVersion++;
assert.deepEqual([...periods(slot).years], [2022]);
slot.fullQsoData = { qsos: [january] };
assert.deepEqual([...periods(slot).years], [2020]);
