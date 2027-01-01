// Run the repository's self-checking browser pages in isolated contexts.
// Serve the checkout on loopback. Set SH6_TEST_URL for a different port.
const { loadFixtures } = require('./prepare-browser-fixtures.cjs');
const reference = 'operating-time-reference-ui-smoke.html';
const fs = require('node:fs');
const path = require('node:path');
const baseUrl = process.env.SH6_TEST_URL || 'http://127.0.0.1:18879/';
const tests = process.argv.slice(2);
const viewports = {
  desktop: { width: 1440, height: 1000 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 375, height: 812 }
};
const profile = process.env.SH6_VIEWPORT || 'desktop';
if (tests.length === 1 && tests[0] === '--critical') {
  tests.splice(
    0,
    1,
    'design-switcher-smoke.html',
    'log-selection-guide-smoke.html',
    'slot-replacement-smoke.html',
    'navigation-runtime-smoke.html',
    'report-log-drilldown-smoke.html',
    'session-roundtrip-smoke.html',
    'export-runtime-smoke.html'
  );
}
if (!tests.length) {
  tests.push(
    ...fs.readdirSync(path.join(__dirname, '../tests')).filter((name) => name.endsWith('-smoke.html'))
  );
}

async function checkFirstDesign(page, base) {
  const pattern = '**/preview/workspace.js*';
  await page.addInitScript(() => {
    window.firstDesign = null;
    requestAnimationFrame(function inspect() {
      const layout = document.querySelector('.app-layout-shell');
      if (!layout || getComputedStyle(layout).visibility !== 'visible') {
        requestAnimationFrame(inspect);
        return;
      }
      window.firstDesign = document.querySelector('[data-design][aria-pressed=true]')?.dataset.design || 'unstyled';
    });
  });
  await page.route(pattern, async route => {
    await new Promise(resolve => setTimeout(resolve, 300));
    await route.continue();
  });
  for (const [query, expected] of [['', 'analytics'], ['?design=classic', 'classic'], ['?design=minimalistic', 'minimalistic']]) {
    await page.goto(new URL(query, base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.firstDesign, null, { timeout: 10000 });
    const first = await page.evaluate(() => window.firstDesign);
    if (first !== expected) throw Error('Expected first design ' + expected + ', saw ' + first);
  }
  await page.unroute(pattern);
  console.log('PASS first visible design with slow workspace');
}

async function checkStartupRecovery(page, base) {
  await checkFirstDesign(page, base);
  const core = '**/modules/analysis/core.js*';
  const qtc = '**/modules/qtc/interactions.js*';
  const load = '**/modules/ui/load-interactions.js*';
  for (const [fault, pattern] of [
    ['missing core', core], ['stale core', core], ['missing QTC', qtc], ['missing load shortcuts', load]
  ]) {
    let intercepted = false;
    await page.route(pattern, async route => {
      intercepted = true;
      if (fault !== 'stale core') return route.abort();
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()) + '\ndelete globalThis.SH6AnalysisCore.radio;' });
    });
    await page.goto(base.href, { waitUntil: 'domcontentloaded' });
    if (!intercepted) throw new Error('Failed to simulate ' + fault);
    if (pattern === core) {
      await page.getByText('Startup partially failed', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    } else {
      await page.locator('.landing-start-link').first().click({ timeout: 10000 });
      await page.locator('#loadPanel').waitFor({ state: 'visible', timeout: 10000 });
    }
    await page.unroute(pattern);
    console.log('PASS startup recovery:', fault);
  }
}

// Keep failure diagnostics free of fixture contents and personal paths.
async function failureDetail(page, name) {
  const data = await page.evaluate(() => ({ ...document.querySelector('#status')?.dataset })).catch(() => null);
  if (!data) return '';
  const stages = [
    'startup', 'upload-A', 'upload-B', 'enrichment', 'open-log', 'loading',
    'prediction', 'comparison', 'warning', 'hide', 'peak-unsorted', 'peak-descending',
    'country-band', 'continent-mode', 'country-month', 'unique-call', 'virtual-sort',
    'exact-call', 'compare-country', 'band-filter', 'hour-sheet', 'hour-alignment',
    'station-single', 'station-sort', 'station-pair', 'callsign-sort'
  ];
  let detail = stages.includes(data.stage) ? ' at ' + data.stage : '';
  if (name === 'report-log-drilldown-smoke.html') {
    if (data.timeout === 'true') detail += ' (wait timed out)';
    if (/^\d{1,5}$/.test(data.line)) detail += ' line ' + data.line;
  }
  return detail;
}

async function run(browser, name, fixtures, base) {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started) + 'ms';
  const page = await browser.newPage({
    viewport: viewports[profile],
    hasTouch: profile !== 'desktop',
    serviceWorkers: 'block'
  });
  let pickerCount = 0;
  if (name === 'log-selection-guide-smoke.html') {
    // Enable interception before navigation. Chromium can process Enter before
    // Playwright finishes enabling file chooser events on the first listener.
    page.on('filechooser', () => {
      pickerCount++;
    });
  }
  let pageError = false;
  page.on('pageerror', () => {
    pageError = true;
  });
  let scpDownloads = 0;
  // Keep the fixture suite offline, including analytics.
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (name === 'scp-smoke.html') {
      if (/master\.dta$/i.test(url.pathname)) pageError = true;
      if (url.pathname.endsWith('/data/scp.json')) {
        scpDownloads++;
        return route.fulfill({ json: {
          generated: '2027-01-01T00:03:48Z', sha256: 'f'.repeat(64), rows: [['PZ5DX', 500, 1, 1, 1]]
        } });
      }
    }
    if (url.origin === base.origin) return route.continue();
    if (name === reference) {
      const file = url.pathname.match(/\/(CQWW\/cw\/2025\/(?:ef8r|cq9a)\.log)$/)?.[1];
      if (fixtures.has(file)) {
        return route.fulfill({
          body: fixtures.get(file),
          contentType: 'text/plain',
          headers: { 'Access-Control-Allow-Origin': '*' }
        });
      }
    }
    return route.abort();
  });
  try {
    if (name === 'init-navigation-resilience-smoke.html') await checkStartupRecovery(page, base);
    await page.goto(new URL('tests/' + name, base).href, { waitUntil: 'domcontentloaded' });
    if (name === 'compare-insights-view-smoke.html') {
      await page.waitForFunction(() => window.recordCompareInsightsViewport);
      for (const width of [375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate((w) => window.recordCompareInsightsViewport(w), width);
      }
      await page.evaluate(() => window.finishCompareInsightsViewSmoke());
    }
    await page.waitForFunction(
      () => /^(PASS|FAIL)$/.test(document.querySelector('#status')?.textContent.trim()),
      null,
      { timeout: 75000 }
    );
    const status = (await page.locator('#status').textContent()).trim();
    if (status === 'PASS' && name === 'log-selection-guide-smoke.html') {
      const app = page.frameLocator('iframe');
      const tab = (action) => app.locator('.log-a .slot-choice[data-action="' + action + '"]');
      await tab('archive').focus();
      for (const [key, action] of [['ArrowLeft', 'upload'], ['End', 'demo'], ['Home', 'upload'], ['ArrowRight', 'archive']]) {
        await page.keyboard.press(key);
        if (!await tab(action).evaluate(el => el === el.ownerDocument.activeElement)) throw Error('Source tab navigation');
      }
      await page.keyboard.press('Home');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      if (!await app.locator('#dropZoneA').evaluate(el => el === el.ownerDocument.activeElement)) throw Error('File picker focus');
      if (pickerCount) throw Error('File picker opened before keyboard activation');
      const [picker] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 5000 }),
        page.keyboard.press('Enter')
      ]);
      if (await picker.element().getAttribute('id') !== 'fileInput') throw Error('Wrong file picker');
      await picker.setFiles([]);
    }
    if (status === 'PASS' && name === 'session-roundtrip-smoke.html') {
      // Exercise the real app's shortcut after restore with browser keyboard events.
      const app = page.frameLocator('iframe');
      // The narrow layout keeps Prev and Next inside the closed navigation drawer.
      const next = app.locator('#nextBtn:enabled');
      const trigger = (await next.isVisible()) ? next : app.locator('#drawer');
      await trigger.press('/', { timeout: 5000 });
      const search = app.locator('#navSearchInput');
      await page.keyboard.type('countries');
      if ((await search.inputValue()) !== 'countries') throw Error('Shortcut lost focus');
      await page.keyboard.press('Escape');
      if (await search.inputValue()) throw Error('Escape did not clear search');
    }
    if (name === 'scp-smoke.html' && scpDownloads !== 1) pageError = true;
    if (status !== 'PASS' || pageError) {
      const detail = await failureDetail(page, name);
      console.error('FAIL', name, elapsed(), (pageError ? 'page exception' : 'assertion failed') + detail);
      process.exitCode = 1;
    } else {
      console.log('PASS', name, elapsed());
    }
  } catch (error) {
    const detail = await failureDetail(page, name);
    console.error('FAIL', name, elapsed(), (error.name === 'TimeoutError' ? 'timeout' : 'browser error') + detail);
    process.exitCode = 1;
  } finally {
    await page.close();
  }
}

async function main() {
  if (tests.some((name) => !/^[a-zA-Z0-9._-]+\.html$/.test(name))) {
    console.error('FAIL expected HTML basenames');
    process.exitCode = 1;
    return;
  }
  let fixtures;
  if (tests.includes(reference)) {
    const result = await loadFixtures();
    if (result.problems.length) {
      console.error(
        'INCOMPLETE',
        reference,
        result.problems.join(', '),
        'Run node scripts/prepare-browser-fixtures.cjs'
      );
      process.exitCode = 2;
      return;
    }
    fixtures = result.fixtures;
  }
  if (!URL.canParse(baseUrl)) {
    console.error('FAIL invalid SH6_TEST_URL');
    process.exitCode = 1;
    return;
  }
  const base = new URL(baseUrl);
  if (!Object.hasOwn(viewports, profile)) {
    console.error('FAIL expected SH6_VIEWPORT=desktop, tablet or mobile');
    process.exitCode = 1;
    return;
  }
  const { chromium, firefox, webkit } = require('playwright-core');
  const channel = process.env.SH6_BROWSER || 'chrome';
  const engine = channel === 'firefox' ? firefox : channel === 'webkit' ? webkit : chromium;
  let browser;
  try {
    browser = await engine.launch(engine === chromium && channel !== 'chromium' ? { channel } : {});
  } catch {
    console.error('INCOMPLETE browser launch. Check SH6_BROWSER and browser installation.');
    process.exitCode = 2;
    return;
  }
  console.log('Browser', channel, browser.version(), profile);
  try {
    for (const name of tests) await run(browser, name, fixtures, base);
  } finally {
    await browser.close();
  }
}
main().catch(() => {
  console.error('FAIL browser runner. Check playwright-core, SH6_BROWSER and browser installation.');
  process.exitCode = 1;
});
