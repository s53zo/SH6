// The input order is also the source QSO number. Keep the handwritten
// expectations independent of parsing, summaries and link data attributes.
const logs = {
  A: [
    '21015 CW PZ5DX 09',
    '21020 CW PZ5TW 09',
    '14020 PH PZ5DX 09',
    '14025 RY PZ5DX/P 09',
    '21030 CW S51AA 15'
  ],
  B: ['14035 PH PZ5DX/P 09', '21040 CW PZ5DX 09', '21045 CW PZ5TW 09']
};

const suriname = {
  A: { CW: [1, 2], DIG: [4], SSB: [3], '20m': [3, 4], '15m': [1, 2], All: [1, 2, 3, 4] },
  B: { CW: [2, 3], DIG: [], SSB: [1], '20m': [1], '15m': [2, 3], All: [1, 2, 3] }
};
const slovenia = {
  A: { CW: [5], DIG: [], SSB: [], '20m': [], '15m': [5], All: [5] },
  B: { CW: [], DIG: [], SSB: [], '20m': [], '15m': [], All: [] }
};
const calls = {
  A: { Suriname: { PZ5DX: [1, 3], PZ5TW: [2], 'PZ5DX/P': [4] }, Slovenia: { S51AA: [5] } },
  B: { Suriname: { PZ5DX: [2], PZ5TW: [3], 'PZ5DX/P': [1] }, Slovenia: {} }
};
const expected = { Suriname: suriname, Slovenia: slovenia };

function cabrillo(lines) {
  return [
    'START-OF-LOG: 3.0',
    'CONTEST: CQ-WW-CW',
    'CALLSIGN: TK0C',
    'CATEGORY-OPERATOR: SINGLE-OP',
    ...lines.map((line, i) => {
      const [freq, mode, call, zone] = line.split(' ');
      const time = String(1500 + Math.floor(i / 60) * 100 + (i % 60));
      return `QSO: ${freq} ${mode} 2026-11-28 ${time} TK0C 599 15 ${call} 599 ${zone}`;
    }),
    'END-OF-LOG:'
  ].join('\n');
}

const frame = document.querySelector('iframe');
const win = frame.contentWindow;
const one = (selector) => frame.contentDocument.querySelector(selector);
const all = (selector) => [...frame.contentDocument.querySelectorAll(selector)];
const result = document.querySelector('#result');
const slot = (id) => win.SH6.getSlotById(id);
let step;

function equal(actual, wanted) {
  if (JSON.stringify(actual) !== JSON.stringify(wanted)) {
    throw Error(`Expected ${JSON.stringify(wanted)}, got ${JSON.stringify(actual)}`);
  }
}

async function wait(read) {
  const end = Date.now() + 7000;
  while (Date.now() < end) {
    const value = read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw Error('Timed out waiting for ' + read);
}

async function report(title) {
  (await wait(() => all('#navList [data-index]').find((el) => el.textContent.trim() === title))).click();
  await wait(
    () => one('#viewTitle').textContent.trim() === title && one('#viewContainer[aria-busy="false"]')
  );
}

function upload(input, source, name) {
  const transfer = new win.DataTransfer();
  transfer.items.add(new win.File([source], name));
  input.files = transfer.files;
  input.dispatchEvent(new win.Event('change', { bubbles: true }));
}

async function load(id, lines = logs[id]) {
  step = 'load ' + id;
  upload(one(id === 'A' ? '#fileInput' : '#fileInputB'), cabrillo(lines), id + '.log');
  await wait(
    () => slot(id)?.qsoData?.qsos.length === lines.length && slot(id).derived?.countrySummary.length
  );
}

async function checkLog(id, numbers, compare) {
  await wait(
    () =>
      one('#viewTitle').textContent.trim() === 'Log' &&
      one('#viewContainer[aria-busy="false"]') &&
      one('#viewContainer .log-qso')
  );
  const columnsA = compare ? one('.compare-log-table th[colspan]').colSpan : Infinity;
  const found = all('#viewContainer .log-qso').map((cell) => [
    cell.cellIndex < columnsA ? 'A' : 'B',
    Number(cell.textContent),
    cell.parentNode.cells[cell.cellIndex + 5].textContent.trim()
  ]);
  equal(
    found,
    numbers.map((n) => [id, n, logs[id][n - 1].split(' ')[2]])
  );
}

function rowFor(id, name, compare) {
  const scope = compare ? `[data-report-slot="${id}"]` : '[data-virtual-body="countries"]';
  return all(scope + ' tr').find((row) => row.cells[3]?.textContent.trim() === name);
}

async function matrix(title, compare) {
  for (const id of compare ? ['A', 'B'] : ['A']) {
    for (const [name, bySlot] of Object.entries(expected)) {
      let index = 5;
      for (const [column, numbers] of Object.entries(bySlot[id])) {
        step = [title, compare, id, name, column].join(' ');
        await report(title);
        const row = await wait(() => rowFor(id, name, compare));
        equal(
          [...row.closest('table').rows[1].cells].slice(0, 6).map((th) => th.textContent.trim()),
          Object.keys(bySlot[id])
        );
        const cell = row.cells[index++];
        equal(cell.textContent.trim(), numbers.length ? String(numbers.length) : '');
        equal(cell.querySelectorAll('a').length, numbers.length ? 1 : 0);
        if (numbers.length) {
          cell.querySelector('a').click();
          await checkLog(id, numbers, compare);
        }
      }
      step = [title, compare, id, name, 'Unique'].join(' ');
      const unique = calls[id][name];
      await report(title);
      const cell = (await wait(() => rowFor(id, name, compare))).cells[index];
      equal(cell.textContent.trim(), Object.keys(unique).length ? String(Object.keys(unique).length) : '');
      equal(cell.querySelectorAll('a').length, Object.keys(unique).length ? 1 : 0);
      for (const [call, numbers] of Object.entries(unique)) {
        await report(title);
        (await wait(() => rowFor(id, name, compare))).cells[index].querySelector('a').click();
        const table = await wait(() => one(`a.log-call[data-call="${call}"]`)?.closest('table'));
        if (!compare && call === 'PZ5DX') {
          const sort = table.querySelector('[aria-label="Sort by All"]');
          sort.click();
          await wait(() => table.querySelector('a.log-call').dataset.call !== call);
          sort.click();
          await wait(() => table.querySelector('a.log-call').dataset.call === call);
        }
        const total = [...table.querySelectorAll('a.log-call')].find(
          (a) => a.dataset.call === call && !a.dataset.band
        );
        total.click();
        await checkLog(id, numbers, compare);
      }
    }
  }
}

async function download(type, trigger) {
  const create = win.URL.createObjectURL;
  let saved;
  try {
    win.URL.createObjectURL = (blob) => {
      if (blob.type === type) saved = blob;
      return create.call(win.URL, blob);
    };
    trigger();
    return await wait(() => saved);
  } finally {
    win.URL.createObjectURL = create;
  }
}

async function staticReport(id) {
  step = 'HTML export ' + id;
  await report('EXPORT PDF, HTML, CBR');
  one('[data-export="html"]').click();
  (await wait(() => one('#exportSelectNone'))).click();
  one(`input[data-report-id="${id}"]`).click();
  const file = await download('text/html', () => one('#exportDoIt').click());
  const doc = new DOMParser().parseFromString(await file.text(), 'text/html');
  equal(doc.querySelectorAll('.site-pages table a, .site-pages [data-virtual-body]').length, 0);
  return [...doc.querySelectorAll('.site-pages table tr')].filter((row) => row.querySelector('td'));
}

async function roundTrip() {
  step = 'restore two logs';
  await report('Save&Load session');
  const saved = await download('application/json', () => one('.session-save').click());
  one('[name="compareCount"][value="1"]').click();
  await load('A', ['21015 CW S51AA 15']);
  await report('Save&Load session');
  const input = one('#sessionFileInput');
  upload(input, saved, 'session.json');
  await wait(() => !input.value && slot('A').compareCount === 2 && slot('A').qsoData?.qsos.length === 5);
  await report('Countries');
  (await wait(() => rowFor('B', 'Suriname', true))).cells[9].querySelector('a').click();
  await checkLog('B', [2, 3], true);
}

async function rendererFailure() {
  step = 'recover after comparison rendering fails';
  const summary = slot('B').derived.countrySummary[0];
  const descriptor = Object.getOwnPropertyDescriptor(summary, 'bandCounts');
  try {
    Object.defineProperty(summary, 'bandCounts', {
      get() {
        throw Error('Injected render error');
      }
    });
    await report('Countries');
    await wait(() => one('.state-error')?.textContent.includes('Injected render error'));
  } finally {
    Object.defineProperty(summary, 'bandCounts', descriptor);
  }
  await report('Log');
  await report('Countries');
  (await wait(() => rowFor('A', 'Suriname', true))).cells[9].querySelector('a').click();
  await checkLog('A', [1, 2], true);
}

async function scroll() {
  step = 'scroll to last country';
  one('[name="compareCount"][value="1"]').click();
  const prefixes = (
    'DL F I ON EA S5 OE PA YU YO OK OM GM G GW EI OZ SM LA OH ES LY YL HA HB SP LZ ZA ' +
    'SV 9A T7 ZB T9 TF CT JA BY HL HS VU YB VK ZL ZS 5B 4X 9K A4 A6 A7 A9 LU PY CE CX YV ' +
    'HC HK CP PZ ZP OA XE VE K TI CU HI KP4 6Y CO CM 8P 9Y V2 J3 J6 J8 FG FM Z2'
  ).split(' ');
  const lines = prefixes.map((p) => '21015 CW ' + p + '1AA 15');
  await load('A', lines);
  await report('Countries');
  const shell = await wait(() => one('[data-virtual-table="countries"]'));
  equal(Boolean(rowFor('A', 'Zimbabwe', false)), false);
  shell.scrollTop = shell.scrollHeight;
  const row = await wait(() => rowFor('A', 'Zimbabwe', false));
  row.querySelector('[data-band="15M"]').click();
  await wait(() => one('.log-qso'));
  equal(
    all('.log-qso').map((cell) => Number(cell.textContent)),
    [lines.length]
  );
  const rows = await staticReport('countries');
  equal(
    rows.some((row) => row.cells[3]?.textContent.trim() === 'Zimbabwe'),
    true
  );
  equal(rows.filter((row) => row.cells[3]).length, slot('A').derived.countrySummary.length);
}

export async function run(title) {
  try {
    await wait(() => win.SH6 && one('#viewTitle')?.textContent.trim() === 'Start');
    await load('A');
    const original = JSON.stringify(slot('A').qsoData.qsos);
    await matrix(title, false);
    step = 'search after exact call selection';
    one('#logSearchInput').value = 'PZ5DX';
    one('#logSearchForm').requestSubmit();
    await wait(() => all('.log-qso').length === 3);
    await checkLog('A', [1, 3, 4], false);
    const rows = await staticReport('countries');
    equal(
      rows
        .filter((row) => row.cells[3])
        .map((row) => [...row.cells].slice(5, 12).map((cell) => cell.textContent.trim())),
      [
        ['2', '1', '1', '2', '2', '4', '3'],
        ['1', '', '', '', '1', '1', '1']
      ]
    );
    one('[name="compareCount"][value="2"]').click();
    await load('B');
    const other = JSON.stringify(slot('B').qsoData.qsos);
    await matrix(title, true);
    step = 'selected 20m band in B';
    one('.band-pill[data-band="20M"]').click();
    await report(title);
    const total = await wait(() =>
      rowFor('B', 'Suriname', true)?.querySelector('a.log-country-filter[data-mode=""][data-band=""]')
    );
    equal(total.textContent, '1');
    total.click();
    await checkLog('B', [1], true);
    one('#logClearFilters').click();
    await wait(() => all('.log-qso').length === 8);
    await rendererFailure();
    equal(JSON.stringify(slot('A').qsoData.qsos) === original, true);
    equal(JSON.stringify(slot('B').qsoData.qsos) === other, true);
    await roundTrip();
    await scroll();
    document.querySelector('#status').textContent = 'PASS';
  } catch (error) {
    result.textContent = step + '\n' + error.stack;
    document.querySelector('#status').textContent = 'FAIL';
  }
}
