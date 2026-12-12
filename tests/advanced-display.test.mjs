import test from 'node:test';
import assert from 'node:assert/strict';
import { contactCells, contactHeaders, createDisplay, utc, pageSize } from '../modules/advanced/display.js';
import { daylight, mountReplay } from '../modules/advanced/replay.js';

function setup() {
  const ui = createDisplay();
  let focus;
  const target = {
    dataset: { advTable: '0' },
    querySelector: (selector) => ({
      focus() {
        focus = selector;
      }
    }),
    scrollIntoView() {}
  };
  const root = { querySelectorAll: () => [target] };
  return {
    ui,
    root,
    target,
    click: (dataset) => {
      target.onclick({ target: { closest: () => ({ dataset }) } });
      return focus;
    }
  };
}

test('recompute prediction ordering on completion and keep missing values last', () => {
  const { ui, root, target, click } = setup();
  const data = [{ value: 'Details' }, { value: '90%' }, { value: '8%' }];
  ui.table(['Reception', 'Call'], data, (r) => [ui.link(r.value, []), '<script>']);
  ui.mount(root);
  click({ sort: '0' });
  assert.deepEqual(ui.visibleRows(), [data[2], data[1], data[0]]);
  data[0].value = '35%';
  ui.refreshTables(root);
  assert.deepEqual(ui.visibleRows(), [data[2], data[0], data[1]]);
  assert.equal(target.innerHTML.match(/aria-sort=/g).length, 1);
  assert.doesNotMatch(target.innerHTML, /<script>/);
  click({ sort: '0' });
  assert.deepEqual(ui.visibleRows(), [data[1], data[0], data[2]]);
});

test('across New Year, UTC sorting covers all pages and paging restores keyboard focus', () => {
  const { ui, root, click } = setup();
  const dates = Array.from({ length: pageSize + 1 }, (_, i) => Date.UTC(2026, 0, 1, 0, -i));
  ui.table(['UTC'], dates, (t) => [utc(t)]);
  ui.mount(root);
  click({ sort: '0' });
  assert.equal(ui.visibleRows()[0], dates.at(-1));
  assert.match(click({ step: '1' }), /data-step/);
  assert.deepEqual(ui.visibleRows(), [dates[0]]);
});

test('replay shades the Greenwich midnight side as night at model equinox', () => {
  const time = Date.UTC(2025, 0, 80);
  const polygon = daylight(time).split('"')[1].split(' ');
  const cap = Number(polygon[0].split(',')[1]);
  const greenwich = Number(polygon[91].split(',')[1]);
  assert.ok((greenwich - 170) * (cap - 170) > 0);
});

test('replay excludes out-of-range locations and exposes the UTC slider value', () => {
  const ts = Date.UTC(2025, 0, 1);
  const log = {
    call: '<img>',
    start: ts,
    end: ts,
    rows: [{ ts, qso: {} }],
    spots: [{ ts, spotter: 'TEST' }]
  };
  const canvas = {},
    play = {},
    slider = {
      setAttribute(k, v) {
        this[k] = v;
      }
    };
  const root = {
    querySelector: (s) =>
      ({ '[data-replay]': canvas, '[data-replay-time]': slider, '[data-replay-play]': play })[s]
  };
  const invalid = () => ({ lat: 91, lon: 183 });
  const stop = mountReplay(
    root,
    [log],
    { minutes: 5 },
    { origin: invalid, receiver: invalid, remote: invalid }
  );
  assert.match(canvas.innerHTML, /0\/1 QSOs mapped · 0 spotters · unknown origin/);
  assert.doesNotMatch(canvas.innerHTML, /<img>/);
  assert.equal(slider['aria-valuetext'], '2025-01-01 00:00 UTC');
  stop();
});

test('drilldown respects the operator assignment even when a station call appears in the source field', () => {
  const event = { operator: '', qso: { op: 'S53M' }, credits: [] };
  const i = contactHeaders.indexOf('Operator');
  assert.equal(contactCells(event)[i], '');
  assert.equal(contactCells({ ...event, operator: 'S51A' })[i], 'S51A');
});
