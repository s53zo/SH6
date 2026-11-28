import assert from 'node:assert/strict';
import { contestDayOrigins } from '../modules/compare/contest-days.js';
import { overviewChart, renderMultiplierOverview, renderWorkedMultiplierComparison } from '../modules/multipliers/overview-view.js';
import { buildMultiplierOverviewSource, selectMultiplierOverview } from '../modules/multipliers/overview-model.js';
import { normalizeMultiplierSettings } from '../modules/multipliers/settings.js';

const start = Date.UTC(2026, 6, 11, 12);
const points = [0, 1, 2, 3].map((i) => ({ ts: start + (i + 1) * 1800000, start: start + i * 1800000, end: start + (i + 1) * 1800000, value: i * 10 }));
const bars = overviewChart([{ label: 'Credits/hour', points }], 'Rate');
assert.equal((bars.match(/class="multiplier-bar"/g) || []).length, 4);
assert.ok(bars.includes('width="180"'), '30-minute bar is one quarter of two-hour axis');
const zoom = overviewChart([{ label: 'Credits/hour', points }], 'Rate', {}, { xZoom: 2, xPosition: 100, yScale: 0.5 });
assert.equal((zoom.match(/class="multiplier-bar"/g) || []).length, 4, 'retired X settings cannot crop the time range');
assert.ok(zoom.includes('width="180"'));
assert.ok(zoom.includes('above displayed Y maximum'));
assert.ok(!zoom.includes('NaN'));
assert.deepEqual(normalizeMultiplierSettings({ xZoom: 2, xPosition: 0, yScale: 0.5 }), { yScale: 0.5 });
assert.deepEqual(normalizeMultiplierSettings({ xZoom: 0, xPosition: 101, yScale: -1 }), {});
function slot(id, minutes, base = start) {
  const qsos = minutes.map((minute) => ({ ts: base + minute * 60000, band: '20M', mode: 'CW' }));
  const scoring = { ruleId: 'fixture', multiplierModelSupported: true, computedPointsByIndex: qsos.map(() => 2), multiplierPerspective: { compatibilityKey: 'fixture' },
    multiplierCredits: qsos.map((qso, qsoIndex) => ({ qsoIndex, group: 'country', countingScope: 'per_band', scopeKey: '20M', entityKey: String(qsoIndex), rawCredit: 1, weightedCredit: 1, weight: 1 })) };
  return { id, label: id, selection: selectMultiplierOverview(buildMultiplierOverviewSource(qsos, scoring)) };
}
const slots = [slot('A', [0, 20]), slot('B', [20, 100])];
for (const view of ['hourly', 'rate', 'cumulative']) {
  const html = renderMultiplierOverview(slots, { view, windowMinutes: 30 });
  assert.ok(html.includes('<details class="report-more"><summary>More</summary>'), `${view}: secondary methodology is disclosed at the bottom`);
  assert.ok(!html.includes('<details class="report-more" open'), `${view}: More starts collapsed`);
  assert.ok(html.lastIndexOf('class="report-more"') > html.lastIndexOf('class="multiplier-chart"'), `${view}: More follows the charts`);
  const axes = [...html.matchAll(/<text x="55" y="202">([^<]+).*?<text x="775" y="218" text-anchor="end">([^<]+)/g)].map((match) => match.slice(1));
  assert.equal(axes.length, view === 'rate' ? 6 : view === 'hourly' ? 1 : 2);
  assert.ok(axes.every((axis) => JSON.stringify(axis) === JSON.stringify(axes[0])), `${view}: compatible logs share the full UTC bar extent`);
  if (view === 'rate') {
    for (const match of html.matchAll(/class="multiplier-bar" data-start="(\d+)" data-end="(\d+)"/g)) assert.equal(Number(match[2]) - Number(match[1]), 1800000, 'shared bounds preserve full rolling-window bars');
  }
}

const historical = [slot('A', [0, 60, 1440], Date.UTC(2023, 10, 25)), slot('B', [0, 60, 1440], Date.UTC(2026, 10, 28))];
for (const view of ['hourly', 'rate', 'cumulative']) {
  const html = renderMultiplierOverview(historical, { view });
  if (view === 'hourly') {
    assert.equal((html.match(/class="multiplier-chart"/g) || []).length, 1);
    for (const { selection } of historical) assert.ok(html.includes(`data-start="${selection.start}"`));
    const sheets = html.split('<section').slice(1);
    for (const sheet of sheets) assert.match(sheet, /New multiplier credits by hour/);
    assert.ok(html.includes('Day 2') && html.includes('Day 1'));
    continue;
  }
  const panels = html.split('<section').slice(1);
  const geometry = panel => [...panel.matchAll(/class="multiplier-bar" data-start="\d+" data-end="\d+" x="([^"]+)" y="[^"]+" width="([^"]+)"/g)].map(m => m.slice(1));
  assert.deepEqual(geometry(panels[0]), geometry(panels[1]), view);
  for (const [i, panel] of panels.entries()) {
    assert.ok(panel.includes('Day 1') && panel.includes('Day 2'), view);
    assert.ok(geometry(panel).some(([, width]) => Number(width) > 1), view);
    assert.ok(panel.includes(`data-start="${historical[i].selection.start}`) || view === 'rate', view);
  }
}
const emptySlot = slot('C', []);
const emptyPanel = renderMultiplierOverview([...historical, emptySlot], { view: 'hourly' }).split('class="multiplier-overview-panel" data-slot="C"')[1];
assert.ok(emptyPanel.includes('No matching records.') && !emptyPanel.includes('1970-01-01'));
console.log('Multiplier bar geometry, UTC and contest-day axes: PASS');

const matrixA = slot('A', [0, 5]);
const matrixB = slot('B', [0]);
const matrixC = slot('C', [0]);
matrixC.selection.source.scoring.ruleId = 'other';
const matrixHtml = renderWorkedMultiplierComparison([matrixA, matrixB, matrixC]);
assert.match(matrixHtml, /data-slot="B" data-qso-index="0">✓ Worked/);
const matrix = matrixHtml.replace(/<\/?button[^>]*>/g, '');
assert.match(matrix, /0<\/td><td>country<\/td><td>20M<\/td><td>✓ Worked<\/td><td>✓ Worked<\/td><td>N\/A/);
assert.match(matrix, /1<\/td><td>country<\/td><td>20M<\/td><td>✓ Worked<\/td><td>No credit<\/td><td>N\/A/);
assert.equal(renderWorkedMultiplierComparison([matrixA]), '');
const many = slot('A', Array.from({ length: 210 }, (_, i) => i));
const rowCount = html => (html.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0].match(/<tr>/g) || []).length;
assert.equal(rowCount(renderWorkedMultiplierComparison([many, matrixB])), 200);
assert.equal(rowCount(renderWorkedMultiplierComparison([many, matrixB], { tablePages: { comparison: 1 } })), 10);
assert.equal(rowCount(renderWorkedMultiplierComparison([many, matrixB], { exportAll: true })), 210);

const dayOne = Date.UTC(2023, 10, 25);
const days = [dayOne, dayOne + 86400000, Date.UTC(2026, 10, 28)];
const origins = contestDayOrigins(days.map((start, id) => ({ id, start, end: start + 3600000, contestId: 'CQ-WW-CW' })));
assert.deepEqual([...origins.values()], [dayOne, dayOne, days[2]], 'Saturday-only and Sunday-only entrants share an edition');
