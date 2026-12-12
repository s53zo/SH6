import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdvancedReports } from '../modules/advanced/runtime.js';

function entry(id, stationCallsign) {
  return {
    id,
    label: 'Log ' + id,
    slot: {
      logFile: { name: 'PrivateFilename' },
      logVersion: 1,
      derived: { contestMeta: { stationCallsign, contestId: 'CQ-WW-CW' } },
      qsoData: {
        qsos: [{ ts: Date.UTC(2025, 10, 29, 1), band: '20M', country: 'Japan', mode: 'CW', call: 'JA1ABC' }]
      }
    }
  };
}

function fixture() {
  const runtime = createAdvancedReports({
    deriveStation: () => null,
    getCallsignGrid: () => null,
    getSpotStateBySource: () => ({ status: 'idle' }),
    sortBands: (bands) => bands,
    refresh: () => {}
  });
  return (entries) => {
    const table = { dataset: { advTable: '0' } };
    const status = {};
    const root = {
      isConnected: true,
      querySelector: (q) => (q === '[data-adv-predictions]' ? status : null),
      querySelectorAll: (q) => (q === '[data-adv-table]' ? [table] : [])
    };
    const html = runtime.render('advanced_openings', entries);
    runtime.bind({ querySelector: () => root }, 'advanced_openings');
    return {
      html,
      table,
      status,
      select: (name, value) => root.onchange({ target: { dataset: { advSetting: name }, value } }),
      predict: () => root.onclick({ target: { closest: () => ({ dataset: { advAction: 'predict' } }) } })
    };
  };
}

test('changing primary keeps the displayed reference and swaps when needed', () => {
  const show = fixture();
  const logs = [entry('A', 'S53M'), entry('B', 'S51A'), entry('C', 'S50A')];
  const selection = (view) => [...view.html.matchAll(/<option value="([ABC])" selected/g)].map((m) => m[1]);
  const first = show(logs);
  assert.deepEqual(selection(first), ['A', 'B']);
  first.select('primary', 'C');
  const second = show(logs);
  assert.deepEqual(selection(second), ['C', 'B']);
  second.select('primary', 'B');
  assert.deepEqual(selection(show(logs)), ['B', 'C']);
});

test('missing station cannot submit a filename as a callsign', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ results: [] }));
  const view = fixture()([entry('A', null)]);
  view.predict();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(fetch.mock.callCount(), 0);
  assert.match(view.status.textContent, /station callsign/i);
});

test('reloading different contacts with the same file cancels outstanding predictions', async (t) => {
  let signal;
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    signal = init.signal;
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  });
  const show = fixture();
  const log = entry('A', 'S53M');
  show([log]).predict();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(signal.aborted, false);
  log.slot.qsoData = entry('A', 'S51A').slot.qsoData;
  log.slot.logVersion++;
  show([log]);
  assert.equal(signal.aborted, true);
});
