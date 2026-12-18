// Run against a local SH6 server. No real contest data or remote services needed.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const base = new URL(process.env.SH6_TEST_URL || 'http://127.0.0.1:8765/');
const report = `Contest: CQ-WW-CW
Call: N0TEST
*** Summary ***
1 Raw QSO before checking
0 Final QSO after checking
1 (100%) not in log
*** Not In Log ***
14001 CW 2025-11-29 1200 N0TEST 04 DX1A 27 <img src=x onerror=alert(1)>
*** Unique Calls ***
14001 CW 2025-11-29 1201 N0TEST 04 DX2B 27
*** Stations copying your call incorrectly ***
14001 CW 2025-11-29 1202 N0TEST 04 DX3C 27`;
async function check(browser, design) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(7500);
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort()
  );
  const url = new URL(base);
  url.searchParams.set('design', design);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const quality = page.locator('.nav-section').filter({ hasText: 'Quality & Review' });

  await quality.locator('.nav-section-summary').click();
  const link = quality.locator('[data-index]').filter({ hasText: 'UBN - Log checking report' });
  assert.equal(await link.innerText(), 'UBN - Log checking report');
  const styles = await link.evaluate((item) => {
    const properties = ['font', 'padding', 'margin', 'color', 'borderRadius', 'cursor', 'minHeight'];
    const read = (el) => properties.map((key) => getComputedStyle(el)[key]);
    return [read(item), read(item.previousElementSibling)];
  });
  assert.deepEqual(styles[0], styles[1], design + ' UBN menu styling');
  await link.click();
  const ui = page.locator('#viewContainer #ubn');
  await ui.locator('[name=source]').selectOption('paste');
  await ui.locator('textarea').fill(report);
  await ui.locator('[type=submit]').click();
  await ui.getByText('NIL', { exact: true }).filter({ visible: true }).first().waitFor();
  assert.equal(await ui.locator('tbody tr').count(), 1);
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.doesNotMatch(await ui.innerText(), /Final score|Reconciliation|DX2B|DX3C/);
  await ui.locator('summary').click();
  await ui.locator('[name=adi]').setInputFiles({
    name: 'operator.adi',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      '<CALL:4>DX1A<BAND:3>20M<MODE:2>CW<QSO_DATE:8>20251129<TIME_ON:6>120009<OPERATOR:4>OP1A<EOR>'
    )
  });
  await ui.locator('[type=submit]').click();
  await ui.getByText('Exact', { exact: true }).waitFor();
  assert.match(await ui.locator('tbody').innerText(), /OP1A/);
  await ui.getByRole('button', { name: 'NIL', exact: true }).click();
  const operator = ui.getByRole('combobox', { name: 'Operator', exact: true });
  await operator.selectOption('OP1A');
  assert.equal(await ui.locator('img').count(), 0);
  const search = ui.locator('article input');
  await search.fill('DX1A');
  assert.equal(await ui.locator('tbody tr').count(), 1);
  await search.fill('not-found');
  assert.equal(await ui.locator('tbody tr').count(), 0);
  await search.fill('');
  await page.locator('#prevBtn').click();
  await ui.waitFor({ state: 'detached' });
  await page.locator('#nextBtn').click();
  await ui.getByText('Exact', { exact: true }).waitFor();
  await ui.locator('summary').click();
  await ui.locator('[type=reset]').click();
  assert.equal(await ui.locator('textarea').inputValue(), '');
  assert.equal(await ui.locator('article').innerText(), '');
  // The main upload supplies the contacts without a second file attachment.
  await page.locator('#fileInput').setInputFiles({
    name: 'station.adi',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      '<STATION_CALLSIGN:6>N0TEST<CALL:4>DX1A<BAND:3>20M<MODE:2>CW<QSO_DATE:8>20251129<TIME_ON:6>120009<OPERATOR:4>OP2B<EOR>'
    )
  });
  await page.waitForFunction(() => window.SH6.getSlotById('A')?.qsoData?.qsos?.length === 1);
  await page.locator('.log-category-dialog[open] button').first().click();
  await link.evaluate((el) => el.click());
  const slot = ui.locator('[name=slot]');
  await ui.locator('[name=slot] option[value=A]').waitFor({ state: 'attached' });
  assert.equal(await slot.inputValue(), 'A');
  assert.match(await slot.innerText(), /station\.adi/);
  assert.equal(await ui.locator('[name=adi]').inputValue(), '');
  await ui.locator('[name=source]').selectOption('paste');
  await ui.locator('textarea').fill(report);
  await ui.locator('[type=submit]').click();
  await ui.getByText('Exact', { exact: true }).waitFor();
  assert.match(await ui.locator('tbody').innerText(), /OP2B/);
  await ui.locator('summary').click();
  await slot.selectOption('');
  await page.locator('#prevBtn').click();
  await ui.waitFor({ state: 'detached' });
  await page.locator('#nextBtn').click();
  assert.equal(await slot.inputValue(), '');
  await ui.locator('[type=reset]').click();
  assert.equal(await slot.inputValue(), 'A');
  if (design === 'analytics') {
    // One matched error followed by 1,000 unmatched errors of a second type.
    const extra = Array.from(
      { length: 1000 },
      (_, i) => '14001 CW 2025-11-29 1201 N0TEST 04 K' + i + 'ZZ 27'
    ).join('\n');
    await ui.locator('[name=source]').selectOption('paste');
    await ui.locator('textarea').fill(report + '\n*** Incorrect Calls ***\n' + extra);
    await ui.locator('[type=submit]').click();
    const rows = ui.locator('tbody tr');
    assert.equal(await rows.count(), 1000);
    await ui.locator('[data-step="1"]').click();
    assert.equal(await rows.count(), 1);
    await operator.selectOption('OP2B');
    assert.equal(await rows.count(), 1);
    assert.match(await rows.innerText(), /DX1A/);
    await ui.getByRole('group', { name: 'Error type' }).getByText('Call', { exact: true }).click();
    assert.equal(await rows.count(), 0);
    await operator.selectOption('unassigned');
    assert.equal(await rows.count(), 1000);
    await search.fill('K999ZZ');
    assert.equal(await rows.count(), 1);
    await ui.getByRole('button', { name: 'All errors' }).click();
    assert.equal(await rows.count(), 1);
    await search.fill('');
    await operator.selectOption('');
    assert.equal(await rows.count(), 1000);
    assert.equal(await ui.locator('[data-step="1"]').count(), 1);
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(design, 'passed');
}
async function run() {
  const browser = await chromium.launch({
    channel: process.env.SH6_CHROME_CHANNEL || 'chrome',
    headless: true
  });
  try {
    for (const design of ['analytics', 'classic', 'minimalistic']) await check(browser, design);
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
