import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readCatalog,
  suggestedEdition,
  editionModel,
  filterEdition
} from '../modules/archive/edition-model.js';

const entry = {
  edition: '9A-DX/2025',
  path: '9A_HRS_Contest/Croatian_DX_Contest/2025',
  tree: 'tree',
  logs: 6,
  sha256: 'a'.repeat(64)
};
const other = { ...entry, edition: 'CQ-WW-CW/2026', path: 'CQWW/cw/2026' };
const catalog = readCatalog({ schema: 1, editions: [entry, other] });
const data = {
  ...entry,
  version: 1,
  columns: ['call', 'category_id', 'claimed', 'file', 'published_qsos', 'status'],
  categories: [
    { group: ['B01'], fields: { CATEGORY: 'B01', 'CATEGORY-POWER': 'HIGH', 'CATEGORY-TIME': '24H' } },
    {
      group: ['B01'],
      fields: {
        CATEGORY: 'B01',
        'CATEGORY-POWER': 'high',
        'CATEGORY-TIME': '12H',
        'CATEGORY-OVERLAY': 'ROOKIE'
      }
    },
    {
      group: ['B08', '20M'],
      fields: { CATEGORY: 'B08', 'CATEGORY-BAND': 'ALL', 'CATEGORY-POWER': 'LOW', source_label: '20M' }
    },
    { group: null, fields: { 'CATEGORY-OPERATOR': 'CHECKLOG' } }
  ],
  rows: [
    ['S53M', 0, 400, 'S53M.log', 50, 'ranked'],
    ['K1ABC', 1, 400, 'K1ABC.log', 45, 'ranked'],
    ['G1ABC', 0, 300, 'G1ABC.log', 80, 'ranked'],
    ['F1AAA/P', 2, 100, 'F1AAA_P.log', 25, 'ranked'],
    ['K1ZZ', 1, 0, 'K1ZZ.log', 18, 'zero_score'],
    ['S51A', 3, null, 'S51A.log', 10, 'checklog']
  ]
};
const lookup = (call) => ({
  continent: call.startsWith('K') ? 'NA' : 'EU',
  country: call.startsWith('S') ? 'Slovenia' : 'Other'
});
const model = editionModel(data, entry, lookup);
const calls = (opts) => filterEdition(model, opts).rows.map((r) => r.call);

test('contest and year follow archive path or local log metadata, without guessing unrelated editions', () => {
  assert.equal(
    suggestedEdition(catalog, { path: entry.path + '/S53M.log', contest: '9A', year: 2026 }).edition,
    entry.edition
  );
  assert.equal(
    suggestedEdition(catalog, { contest: 'Croatian DX Contest', year: 2025 }).edition,
    entry.edition
  );
  assert.equal(suggestedEdition(catalog, { contest: 'CQ-WW-cw', year: 2026 }).edition, other.edition);
  assert.equal(suggestedEdition(catalog, { contest: '9A-CW', year: 2025 }), undefined);
});

test('native groups preserve ties across overlay records, with stable category place and exact file path', () => {
  assert.deepEqual(
    model.rows.map((r) => r.place),
    [1, 1, 3, 1, undefined, undefined]
  );
  assert.equal(model.rows[3].path, entry.path + '/F1AAA_P.log');
  assert.equal(model.rows[3].values.entryBand, '20M');
  assert.equal(model.rows[3].values['CATEGORY-BAND'], 'ALL');
  assert.equal(model.rows[1].fields['CATEGORY-POWER'], 'high');
  const keys = model.facets.map((f) => f.key);
  assert.ok(keys.includes('CATEGORY-TIME') && keys.includes('CATEGORY-OVERLAY'));
  assert.ok(!keys.includes('CATEGORY-TRANSMITTER'));
  assert.equal(
    editionModel({ ...data, rows: data.rows.map((r) => r.with(4, null)) }, entry, () => null).hasQsos,
    false
  );
});

test('multi-select filters combine within and across dimensions, counts exclude their own filter', () => {
  const selected = new Map([
    ['CATEGORY-POWER', new Set(['HIGH', 'LOW'])],
    ['continent', new Set(['EU'])]
  ]);
  assert.deepEqual(calls({ selected }), ['S53M', 'G1ABC', 'F1AAA/P']);
  const { counts } = filterEdition(model, { selected });
  assert.equal(counts.get('continent').get('NA'), 1);
  assert.equal(counts.get('CATEGORY-POWER').get('HIGH'), 2);
  assert.equal(counts.get('CATEGORY-POWER').get('LOW'), 1);
  selected.set('CATEGORY-OVERLAY', new Set(['ROOKIE']));
  assert.deepEqual(calls({ selected }), []);
  assert.equal(filterEdition(model, { selected }).counts.get('continent').get('NA'), 1);
});

test('separate zero and missing scores, score bounds, substring search, proximity and activity order', () => {
  assert.deepEqual(calls({ status: 'zero_score' }), ['K1ZZ']);
  assert.deepEqual(calls({ status: '', max: 0 }), ['K1ZZ']);
  assert.deepEqual(calls({ query: 'abc', min: 301 }), ['K1ABC']);
  assert.deepEqual(calls({ sort: 'closest', reference: 295 }), ['G1ABC', 'S53M', 'K1ABC', 'F1AAA/P']);
  assert.equal(calls({ sort: 'qsos' })[0], 'G1ABC');
});

test('reject mismatched snapshots and unsafe log paths', () => {
  assert.throws(() => readCatalog({ schema: 1, editions: [{ ...entry, path: '../bad' }] }));
  assert.throws(() => editionModel({ ...data, tree: 'old' }, entry, lookup));
  for (const file of ['../test.log', 'bad%2fcall.log', 'a.log?url', '/a.log', 'test.html']) {
    const bad = structuredClone(data);
    bad.rows[0][3] = file;
    assert.throws(() => editionModel(bad, entry, lookup));
  }
});

test('rounds retain their unique ID and ambiguous local logs do not guess a round', () => {
  const events = readCatalog({
    schema: 1,
    editions: [
      { ...entry, edition: 'Weekly--2025-01-02/2025', path: 'Weekly/2025/2025-01-02' },
      { ...entry, edition: 'Weekly--2025-01-09/2025', path: 'Weekly/2025/2025-01-09' },
      {
        ...entry,
        edition: 'VHF-Event_130--144MHz/0000',
        path: 'EU_VHF_CONTESTS/Event_130/144MHz',
        eventYear: '2014',
        series: 'VHF-Event'
      }
    ]
  });
  assert.equal(suggestedEdition(events, { contest: 'Weekly', year: 2025 }), undefined);
  assert.equal(suggestedEdition(events, { path: 'Weekly/2025/2025-01-09/A.log' }).round, '2025-01-09');
  assert.equal(events.at(-1).contest, 'VHF-Event');
  assert.equal(events.at(-1).year, '2014');
  assert.equal(events.at(-1).round, '144MHz');
});

test('unranked editions show all calls alphabetically and allow only the WRTC text exception', () => {
  const wrtc = { ...entry, path: 'WRTC/2022', edition: 'WRTC/2022', logs: 2 };
  const source = {
    ...data,
    ...wrtc,
    rows: [
      ['S53M', 0, null, 'S53M.txt', null, 'no_score'],
      ['', 0, null, 'G1ABC.txt', null, 'review']
    ]
  };
  const m = editionModel(source, wrtc, lookup);
  assert.equal(m.hasRanks, false);
  assert.equal(m.hasScores, false);
  assert.deepEqual(
    filterEdition(m).rows.map((r) => r.call),
    ['G1ABC', 'S53M']
  );
  assert.throws(() => editionModel({ ...source, path: 'other' }, { ...wrtc, path: 'other' }, lookup));
});

test('local Cabrillo aliases identify archive series only in the same year', () => {
  for (const [contest, series] of Object.entries({
    'ARRL-DX-CW': 'ARRL-arrl_international_dx_cw_contest',
    'ARRL-DX-SSB': 'ARRL-arrl_international_dx_phone_contest',
    'IARU-HF': 'ARRL-iaru_hf_world_championship',
    'WAE-DX-CW': 'WAE-CW'
  })) {
    const editions = readCatalog({ schema: 1, editions: [other, { ...entry, edition: series + '/2025' }] });
    assert.equal(suggestedEdition(editions, { contest, year: 2025 }).contest, series);
    assert.equal(suggestedEdition(editions, { contest, year: 2026 }), undefined);
  }
});

test('published scores default to descending order with zero before absent results', () => {
  const m = editionModel(
    {
      ...data,
      scoreSource: 'vhfmanager',
      rows: [data.rows[3], data.rows[5], data.rows[1], data.rows[0], data.rows[2], data.rows[4]]
    },
    entry,
    lookup
  );
  assert.equal(m.published, true);
  assert.deepEqual(
    filterEdition(m, { status: '' }).rows.map((row) => row.score),
    [400, 400, 300, 100, 0, null]
  );
});
