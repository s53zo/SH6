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

test('overlap sums band counts and sorts the complete all-band calls list before paging', () => {
  const logs = [entry('A', 'S53M'), entry('B', 'S51A')];
  const base = logs[0].slot.qsoData.qsos[0];
  const primary = Array.from({ length: 1001 }, (_, i) => ({ ...base, call: 'JA' + i + 'ABC' }));
  const last = primary.at(-1);
  logs[0].slot.qsoData.qsos = [...primary, { ...last, band: '15M' }];
  logs[1].slot.qsoData.qsos = [{ ...last, band: '15M' }];
  const runtime = createAdvancedReports({
    deriveStation: () => null,
    getSpotStateBySource: () => ({ status: 'idle' }),
    sortBands: (bands) => bands,
    refresh() {}
  });
  const targets = ['0', '1'].map((advTable) => ({
    dataset: { advTable },
    querySelector: () => ({ focus() {} }),
    scrollIntoView() {}
  }));
  const [summary, calls] = targets;
  const root = {
    querySelector: () => null,
    querySelectorAll: (q) => (q === '[data-adv-table]' ? targets : [])
  };
  function render() {
    runtime.render('advanced_overlap', logs);
    runtime.bind({ querySelector: () => root }, 'advanced_overlap');
  }
  render();
  const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(plain(summary.innerHTML), /All bands 1,001 1 0 1/);
  assert.match(plain(calls.innerHTML), /1–1,000 of 1,001/);
  assert.equal((calls.innerHTML.match(/<tr class="td/g) || []).length, 1000);
  const sortByPrimaryCount = () => calls.onclick({ target: { closest: () => ({ dataset: { sort: '1' } }) } });
  sortByPrimaryCount();
  sortByPrimaryCount();
  assert.match(plain(calls.innerHTML.split('<tbody>')[1]), /^ JA1000ABC 2 1 /);
  root.onchange({ target: { dataset: { advSetting: 'band' }, value: '15M' } });
  render();
  assert.match(plain(calls.innerHTML), /1–1,000 of 1,001/);
});

test('overlap shows all-band extremes between the band overview and full calls list', () => {
  const logs = [entry('A', 'S50A'), entry('B', 'S50B')];
  const sample = logs[0].slot.qsoData.qsos[0];
  const contacts = (call, count) =>
    ['10M', '15M', '20M', '40M']
      .slice(0, count)
      .map((band, i) => ({ ...sample, call, band, ts: sample.ts + 60000 * i }));
  logs[0].slot.qsoData.qsos = [...contacts('JA1AAA', 3), ...contacts('JA2BBB', 2), ...contacts('JA3CCC', 4)];
  logs[1].slot.qsoData.qsos = [...contacts('JA4DDD', 4), ...contacts('JA3CCC', 1)];
  const runtime = createAdvancedReports({
    deriveStation: () => null,
    getCallsignGrid: () => null,
    getSpotStateBySource: () => ({ status: 'idle' }),
    sortBands: (bands) => bands,
    refresh() {}
  });
  const targets = ['0', '1', '2'].map((advTable) => ({ dataset: { advTable } }));
  const root = {
    querySelector: () => null,
    querySelectorAll: (q) => (q === '[data-adv-table]' ? targets : [])
  };
  const html = runtime.render('advanced_overlap', logs);
  runtime.bind({ querySelector: () => root }, 'advanced_overlap');
  assert.match(html, /data-adv-table="0".*Extremes.*data-adv-table="1"/s);
  const text = targets[1].innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(text, /JA4DDD 0 4 JA1AAA 3 0/);
  assert.doesNotMatch(text, /JA2BBB|JA3CCC/);
  assert.match(targets[2].innerHTML, /JA2BBB/);
});
