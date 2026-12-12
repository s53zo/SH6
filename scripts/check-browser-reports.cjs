// Run the repository's self-checking browser pages in isolated contexts.
// Serve the checkout on loopback. Set SH6_TEST_URL for a different port.
const { loadFixtures } = require('./prepare-browser-fixtures.cjs');
const reference = 'operating-time-reference-ui-smoke.html';
const fs = require('node:fs');
const path = require('node:path');
const baseUrl = process.env.SH6_TEST_URL || 'http://127.0.0.1:18879/';
const tests = process.argv.slice(2);
if (!tests.length) {
  tests.push(
    ...fs.readdirSync(path.join(__dirname, '../tests')).filter((name) => name.endsWith('-smoke.html'))
  );
}

async function run(browser, name, fixtures, base) {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started) + 'ms';
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  let pageError = false;
  page.on('pageerror', () => {
    pageError = true;
  });
  // Keep the fixture suite offline, including analytics.
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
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
    if (status !== 'PASS' || pageError) {
      console.error('FAIL', name, elapsed(), pageError ? 'page exception' : 'assertion failed');
      process.exitCode = 1;
    } else {
      console.log('PASS', name, elapsed());
    }
  } catch (error) {
    console.error('FAIL', name, elapsed(), error.name === 'TimeoutError' ? 'timeout' : 'browser error');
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
  const { chromium } = require('playwright-core');
  const channel = process.env.SH6_BROWSER || 'chrome';
  const browser = await chromium.launch(channel === 'chromium' ? {} : { channel });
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
