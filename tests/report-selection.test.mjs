import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../modules/reports/selection.js';
import '../modules/compare/compare-core.js';

const { filtersFor, sourceKey } = SH6ReportSelection;

test('a report selection identifies the same slot, source revision and projection', () => {
  const snapshot = {
    slot: 'B',
    revision: 42,
    filters: { band: '15M', radio: '0', years: [2026], months: [11] }
  };
  const key = sourceKey(snapshot);
  assert.equal(key, sourceKey(structuredClone(snapshot)));
  for (const change of [{ slot: 'A' }, { revision: 43 }, { filters: { ...snapshot.filters, band: '20M' } }]) {
    assert.notEqual(sourceKey({ ...snapshot, ...change }), key);
  }
  const filters = filtersFor({ country: 'SURINAME', mode: 'CW' }, 'log-country-filter', {
    slot: 'B',
    band: '15M'
  });
  assert.equal(filters.reportSlot, 'B');
  const contacts = ['15M', '20M', '15M'].map((band, id) => ({ id, band, country: 'Suriname', mode: 'CW' }));
  assert.deepEqual(
    SH6CompareCore.applyLogFilters(contacts, filters).map((q) => q.id),
    [0, 2]
  );
});

test('one-minute buckets, month boundaries and partial time locks use inclusive UTC intervals', () => {
  const context = { slot: 'B', band: '', lock: { startTs: 90000, endTs: 180000 } };
  assert.deepEqual(filtersFor({ minute: '1' }, 'log-minute', context).timeRange, {
    startTs: 90000,
    endTs: 119999
  });
  assert.deepEqual(filtersFor({ period: '2024-02' }, 'log-country', { slot: '', band: '' }).timeRange, {
    startTs: Date.UTC(2024, 1, 1),
    endTs: Date.UTC(2024, 2, 1) - 1
  });
  assert.deepEqual(
    filtersFor({ start: '1000', end: '2000' }, 'operating-time-drill', { slot: '', band: '' }).timeRange,
    { startTs: 1000, endTs: 1999 }
  );
});

test('every delegated Log count selects exact contributing contacts on page and worker', async () => {
  const { readFile } = await import('node:fs/promises');
  await import('../modules/engine/compare-log.js');
  const controller = await readFile(new URL('../main.js', import.meta.url), 'utf8');
  const links = controller.slice(
    controller.indexOf('const reportLogLinkClasses ='),
    controller.indexOf('const reportLogLinkSelector =')
  );
  const hour = Date.UTC(2026, 10, 28, 15) / 3600000;
  const minute = hour * 60 + 30;
  const first = {
    qsoNumber: 1,
    call: 'PZ5DX',
    callCount: 2,
    wpxPrefix: 'PZ5',
    grid: 'GJ25',
    band: '15M',
    mode: 'CW',
    country: 'SURINAME',
    continent: 'SA',
    cqZone: 9,
    ituZone: 12,
    distance: 7999.8,
    bearing: 259.7,
    operatingStyleRole: 'RUN',
    op: 'S53F',
    ts: minute * 60000
  };
  const rows = [
    first,
    { ...first, qsoNumber: 2, band: '20M', ts: first.ts + 60000, mode: 'SSB', operatingStyleRole: 'SEARCH' },
    {
      ...first,
      qsoNumber: 3,
      call: 'PZ5DX/P',
      callCount: 1,
      ts: first.ts + 3600000,
      bearing: 260,
      distance: 8000,
      op: 'S51AA'
    },
    {
      ...first,
      qsoNumber: 4,
      call: 'K1AA',
      callCount: 1,
      wpxPrefix: 'K1',
      grid: 'FN31',
      continent: 'NA',
      country: 'USA',
      cqZone: 5,
      ituZone: 8,
      distance: 6500,
      bearing: 300,
      op: 'S51AA',
      ts: first.ts + 1000,
      operatingStyleRole: 'INBAND'
    }
  ];
  const cases = [
    ['log-range', { start: '2', end: '3' }, [2, 3]],
    ['log-filter', { band: '15M', mode: 'CW' }, [1, 3, 4]],
    ['log-call', { call: 'PZ5DX' }, [1, 2]],
    ['log-call-band', { call: 'PZ5DX', band: '20M' }, [2]],
    ['log-op', { op: 'S53F' }, [1, 2]],
    ['log-call-len', { len: '5' }, [1, 2]],
    ['log-call-struct', { struct: 'other' }, [3]],
    ['log-station-qso', { min: '2', max: '2' }, [1, 2]],
    ['log-distance', { start: '7000', end: '7999' }, [1, 2]],
    ['log-country', { country: 'SURINAME' }, [1, 2, 3]],
    ['log-country-filter', { country: 'SURINAME', band: '15M' }, [1, 3]],
    ['log-continent', { continent: 'SA' }, [1, 2, 3]],
    ['log-continent-band', { continent: 'SA', band: '20M' }, [2]],
    ['log-heading', { heading: '250' }, [1, 2]],
    ['log-heading-band', { heading: '250', band: '15M' }, [1]],
    ['log-hour', { hour: String(hour) }, [1, 2, 4]],
    ['log-hour-band', { hour: String(hour), band: '15M' }, [1, 4]],
    ['log-hour-prefix', { hour: String(hour), prefix: 'PZ5' }, [1, 2]],
    ['log-hour-continent', { hour: String(hour), continent: 'NA' }, [4]],
    ['log-minute', { minute: String(minute) }, [1, 4]],
    ['log-cq', { cq: '9' }, [1, 2, 3]],
    ['log-itu', { itu: '8' }, [4]],
    ['field-cell', { field: 'GJ' }, [1, 2, 3]],
    ['operating-style-drilldown', { band: 'ALL', role: 'SP' }, [2, 4]],
    ['operating-time-drill', { start: String(first.ts), end: String(first.ts + 60000) }, [1, 4]]
  ];
  // Unique opens the callsign list, covered separately by countries-parity-smoke.
  const registered = [...links.matchAll(/'\.([a-z-]+)'/g)].map((match) => match[1]);
  assert.deepEqual(registered.sort(), [...cases.map(([kind]) => kind), 'log-country-unique'].sort());
  for (const [kind, data, expected] of cases) {
    const filters = filtersFor(data, kind, { slot: 'B', band: '' });
    assert.equal(filters.reportSlot, 'B');
    for (const list of [rows, SH6CompareProjection.buildCompareLog(rows)]) {
      const actual = SH6CompareCore.applyCompareLogFilters(list, filters);
      assert.deepEqual(
        actual.map((q) => q.qsoNumber),
        expected,
        kind
      );
    }
  }
});
