// Serve the desired checkout with python3 -m http.server 18832 --bind 127.0.0.1
// With playwright-core on NODE_PATH and Chrome installed, run
// node scripts/benchmark-browser.cjs [url] [archive root] > results.json
// Each case gets a fresh browser context. External traffic is blocked. Timings
// include two animation frames after report readiness, not a physical paint.
// Heap samples are live main renderer JS usage without forcing GC, excluding
// worker heaps. Transfer sizes use the document resource timing buffer only.
const { chromium } = require('playwright-core');
const path = require('node:path');
const assert = require('node:assert/strict');

const defaultArchive = path.join(__dirname, '../../Hamradio-Contest-logs-Archives');

function* dxerRows(count) {
  yield '<ADIF_VER:5>3.1.4<EOH>';
  const prefixes = ['K1', 'JA2', 'DL3', 'G4', 'PY5', 'VK6', 'EA7', 'VE8'];
  const modes = ['CW', 'SSB', 'FT8'];
  const bands = ['80M', '40M', '20M', '15M', '10M'];
  for (let i = 0; i < count; i++) {
    const date = new Date(Date.UTC(2014, 0, 1) + i * 3600000).toISOString();
    const suffix = Math.floor(i / 8) % 6250;
    const call = prefixes[i % 8] + String.fromCharCode(65 + Math.floor(suffix / 676),
      65 + Math.floor(suffix / 26) % 26, 65 + suffix % 26);
    const mode = modes[i % modes.length];
    yield `<CALL:${call.length}>${call}<QSO_DATE:8>${date.slice(0, 10).replaceAll('-', '')}<TIME_ON:6>${date.slice(11, 19).replaceAll(':', '')}<BAND:3>${bands[i % bands.length]}<MODE:${mode.length}>${mode}<EOR>`;
  }
}

function dxer(count = 100000) {
  const rows = [...dxerRows(count)];
  return { name: 'dxer.adi', mimeType: 'text/plain', buffer: Buffer.from(rows.join('\n')) };
}

const workloads = {
  CQWW: ['cn3a', 'cr3a', 'm6t', 'cr3w'], CQWPX: ['cn3a', 'yt5a', 'lz9w', '9a1a'], DXer: null
};

async function run(browser, name, { url, archive = defaultArchive, profile, input }) {
  const calls = workloads[name];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  await context.route('**/*', route => new URL(route.request().url()).origin === url.origin
    ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  page.on('pageerror', error => errors.push(error.message));
  const cdp = await context.newCDPSession(page);
  await page.addInitScript(() => performance.setResourceTimingBufferSize(2000));
  if (profile) await profile.setup(context, page, url);
  const samples = [];
  async function sample(step, start = 0) {
    const info = await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const now = performance.now();
      const resources = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
        .filter(entry => new URL(entry.name).origin === location.origin);
      return { now, nodes: document.getElementsByTagName('*').length,
        rows: document.querySelectorAll('#viewContainer tr').length,
        requests: resources.length, transferBytes: resources.reduce((s, entry) => s + entry.transferSize, 0) };
    });
    const { usedSize } = await cdp.send('Runtime.getHeapUsage');
    const entry = { step, start, ...info, ms: info.now - start, heapBytes: usedSize };
    samples.push(entry);
    console.error(name, step, Math.round(entry.ms), 'ms', info.rows, 'rows');
  }

  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.SH6?.getPerformance().events.some(e => e.name === 'start_interactive'));
  await sample('startup');
  const files = calls ? calls.map(call => path.join(archive, name, 'cw/2024', call + '.log')) : [input || dxer()];
  await page.evaluate(selector => document.querySelector(selector).click(), calls
    ? 'input[name="compareCount"][value="4"]' : 'input[name="analysisModeLoad"][value="dxer"]');
  for (const [i, file] of files.entries()) {
    const slot = 'ABCD'[i];
    await page.setInputFiles('#fileInput' + (i ? slot : ''), file);
    await page.waitForFunction(id => window.SH6.getPerformance().events
      .some(e => e.name === 'log_ready' && e.slotId === id), slot);
    const start = await page.evaluate(id => window.SH6.getPerformance().events
      .find(e => e.name === 'file_load_start' && e.slotId === id).atMs, slot);
    await sample(slot, start);
  }
  async function report(step, id, label) {
    const start = await page.evaluate(action => {
      const now = performance.now();
      if (action === 'open') document.querySelector('#viewReportsBtn').click();
      else if (action.selector) document.querySelector(action.selector).click();
      else if (action === 'filter') {
        document.querySelector('#logSearchInput').value = 'K1';
        document.querySelector('#logSearchForm').requestSubmit();
      } else if (action === 'clear') document.querySelector('#logSearchClear').click();
      else [...document.querySelectorAll('#navList [data-index]')].find(e => e.textContent.trim() === action).click();
      return now;
    }, label);
    await page.waitForFunction(({ start, id }) =>
      window.SH6.getPerformance().events.some(e => e.atMs >= start && e.name === 'report_ready' && e.reportId === id)
      && document.querySelector('#viewContainer').getAttribute('aria-busy') === 'false'
      && (id !== 'log' || document.querySelector('.log-table tr.td1, .log-table tr.td0')), { start, id });
    if (calls && id === 'log') {
      // A worker redraw can replace the first ready table during the next
      // frame. Require the current search value and actual matching rows.
      await page.waitForFunction(filter => {
        const input = document.querySelector('#logSearchInput');
        const rows = document.querySelectorAll('.log-table tr.td1, .log-table tr.td0');
        return rows.length && input?.value === (filter ? 'K1' : '')
          && (!filter || [...rows].some(row => row.textContent.includes('K1')));
      }, step === 'filter');
    }
    await sample(step, start);
    assert.equal(await page.locator('#viewContainer .state-error').count(), 0);
    if (step === 'filter' && !calls && profile) {
      assert.ok(await page.evaluate(() => {
        const rows = [...document.querySelectorAll('.log-table tr.td1, .log-table tr.td0')];
        return rows.length && rows.every((row, i) =>
          row.cells[5].textContent.trim() === window.searchResults[i].call
          && Number(row.cells[0].textContent.replace(/\D/g, '')) === i * 8 + 1);
      }), 'Visible K1 rows do not match the selected contacts');
    }
    if (step === 'filter') {
      await page.waitForFunction(() => [...document.querySelectorAll('.log-table td.tl')]
        .some(cell => cell.textContent.includes('K1')));
      if (!samples.at(-1).rows) {
        samples.pop();
        await sample(step, start);
      }
    }
    if (id === 'all_callsigns') {
      const tables = await page.locator('#viewContainer table').evaluateAll(tables =>
        tables.map(table => table.querySelectorAll('a.log-call').length));
      assert.equal(tables.filter(Boolean).length, files.length);
    }
  }
  // DXer hides Main, so navigate directly to its Log report.
  if (calls) await report('main', 'main', 'open');
  await report('log', 'log', 'Log');
  await report('filter', 'log', 'filter');
  await report('clear', 'log', 'clear');
  await report('all_callsigns', 'all_callsigns', 'All callsigns');
  await report('revisit', 'log', 'Log');
  const summary = await page.evaluate(() => window.SH6.getPerformance());
  assert.equal(summary.events.filter(e => e.name === 'log_ready' && e.qsoCount > 0).length, files.length);
  const extra = profile ? await profile.finish({ page, cdp, files, report, samples, name }) : {};
  assert.deepEqual(errors, []);
  await context.close();
  return { name, calls, samples, ...summary, ...extra };
}

module.exports = { run, workloads, dxer, dxerRows };
if (require.main === module) (async () => {
  const url = new URL(process.argv[2] || 'http://127.0.0.1:18832/');
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const cases = [];
    for (const name of Object.keys(workloads)) {
      cases.push(await run(browser, name, { url, archive: process.argv[3] }));
    }
    console.log(JSON.stringify({ chrome: browser.version(), cases }, null, 2));
  } finally {
    await browser.close();
  }
})();
