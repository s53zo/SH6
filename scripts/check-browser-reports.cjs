// Run the repository's self-checking browser pages in isolated contexts.
// Serve the checkout on loopback. Set SH6_TEST_URL for a different port.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const base = new URL(process.env.SH6_TEST_URL || 'http://127.0.0.1:18879/');
const tests = process.argv.slice(2);
if (!tests.length) {
  tests.push(...fs.readdirSync(path.join(__dirname, '../tests')).filter(name => name.endsWith('-smoke.html')));
}

async function run(browser, name) {
  const page = await browser.newPage({ viewport: {width: 1440, height: 1000} });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // Keep the fixture suite offline, including analytics.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === base.origin) return route.continue();
    if (name === 'operating-time-reference-ui-smoke.html') {
      const fixture = url.pathname.match(/\/CQWW\/cw\/2025\/(ef8r|cq9a)\.log$/);
      if (fixture) {
        const archive = process.env.SH6_ARCHIVE || path.join(__dirname, '../../Hamradio-Contest-logs-Archives');
        return route.fulfill({ path: path.join(archive, 'CQWW/cw/2025', fixture[1] + '.log'),
          headers: {'Access-Control-Allow-Origin': '*'} });
      }
    }
    return route.abort();
  });
  try {
    await page.goto(new URL('tests/' + name, base).href, { waitUntil: 'domcontentloaded' });
    if (name === 'compare-insights-view-smoke.html') {
      await page.waitForFunction(() => window.recordCompareInsightsViewport);
      for (const width of [375, 768, 1024, 1440]) {
        await page.setViewportSize({width, height: 900});
        await page.evaluate(w => window.recordCompareInsightsViewport(w), width);
      }
      await page.evaluate(() => window.finishCompareInsightsViewSmoke());
    }
    await page.waitForFunction(() => /^(PASS|FAIL)$/.test(document.querySelector('#status')?.textContent.trim()), null, {timeout: 75000});
    const status = (await page.locator('#status').textContent()).trim();
    if (status !== 'PASS' || errors.length) {
      const result = await page.locator('#result').allTextContents();
      throw Error(result.join(' ').slice(-1500));
    }
    console.log('PASS', name);
  } catch (error) {
    console.error('FAIL', name, errors, error.message);
    process.exitCode = 1;
  } finally {
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({channel: process.env.SH6_BROWSER || 'chrome'});
  try {
    for (const name of tests) await run(browser, name);
  } finally {
    await browser.close();
  }
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
