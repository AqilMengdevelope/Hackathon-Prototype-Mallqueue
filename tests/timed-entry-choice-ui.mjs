// Browser-only manager-choice regression. All booking API requests are mocked;
// this test never touches a database, approves live entry, or cancels tickets.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { freshState, bookingSummary, bookOrReturnExisting } from '../lib/timed-entry-state.ts';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:4390';
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) assert.ok(existsSync(screenshots));
const params = JSON.parse(readFileSync(new URL('../public/data/params.json', import.meta.url), 'utf8'));
const browser = await chromium.launch();
const region = page => page.getByRole('region', { name: 'Timed-entry controls', exact: true });
const pick = async page => {
  await page.getByRole('row').filter({ has: page.getByText('Timed tickets', { exact: true }) }).click();
  await page.getByRole('button', { name: 'Use timed entry', exact: true }).waitFor();
};
async function prepare(width, fixtureParams = params) {
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  const state = freshState();
  const mutations = [];
  let stateReads = 0;
  const errors = [];
  await context.route('**/data/params.json', route => route.fulfill({ json: fixtureParams }));
  await context.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== 'GET') mutations.push(path);
    if (path === '/api/approve') { state.approved = true; state.approvedAt = state.simMinutes; }
    if (path === '/api/state') stateReads++;
    if (path === '/api/state' || path === '/api/approve') {
      return route.fulfill({ json: { ...bookingSummary(state), ok: true } });
    }
    return route.fulfill({ status: 503, json: { error: 'Unexpected API request blocked by isolated UI test' } });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(BASE + '/#decide');
  await page.getByRole('heading', { name: /Intervention simulator/ }).waitFor();
  return { context, page, state, mutations, errors, reads: () => stateReads };
}
try {
  for (const width of [390, 1440]) {
    const fixture = await prepare(width);
    const { context, page, state, mutations, errors } = fixture;
    assert.equal(await region(page).count(), 0, 'Hidden by default');
    assert.equal(fixture.reads(), 0, 'Hidden controls do not poll the booking backend');
    const kpi = page.getByText('Queue growing', { exact: true }).locator('..').locator('..');
    assert.match(await kpi.innerText(), /\+2\s*people \/ min/);
    assert.match(await kpi.innerText(), /5 arrive · 3 served each minute/);
    if (screenshots) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: join(screenshots, `manager-flow-default-${width}.png`) }); }
    await page.getByRole('row').filter({ has: page.getByText('Open a second counter', { exact: true }) }).click();
    assert.equal(await region(page).count(), 0, 'Another option does not show timed entry');
    await pick(page);
    assert.equal(await region(page).count(), 0, 'Preview alone is not a manager choice');
    if (screenshots) { await page.getByRole('button', { name: 'Use timed entry', exact: true }).scrollIntoViewIfNeeded(); await page.screenshot({ path: join(screenshots, `manager-flow-choice-${width}.png`) }); }
    const choose = page.getByRole('button', { name: 'Use timed entry', exact: true });
    await choose.focus();
    await page.keyboard.press('Enter');
    await region(page).waitFor();
    await page.getByRole('button', { name: 'Approve timed entry', exact: true }).waitFor();
    assert.equal(state.approved, false);
    assert.deepEqual(mutations, [], 'Choosing does not mutate the backend');
    if (screenshots) { await region(page).scrollIntoViewIfNeeded(); await page.screenshot({ path: join(screenshots, `manager-flow-controls-${width}.png`) }); }
    await page.reload();
    await region(page).waitFor();
    await page.getByRole('button', { name: 'Approve timed entry', exact: true }).click();
    await page.getByTitle('Open visitor booking page', { exact: true }).waitFor();
    assert.equal(state.approved, true);
    assert.deepEqual(mutations, ['/api/approve'], 'Only separate approval opens booking');
    const booked = bookOrReturnExisting(state, 3, `choice-test-${width}`);
    assert.ok(booked.ok);
    const snapshot = JSON.stringify(state);
    await page.getByRole('row').filter({ has: page.getByText('Open a second counter', { exact: true }) }).click();
    await region(page).waitFor();
    await page.getByRole('button', { name: 'Hide timed-entry controls', exact: true }).click();
    assert.equal(await region(page).count(), 0);
    assert.equal(JSON.stringify(state), snapshot, 'Hide preserves approval and tickets');
    await page.reload();
    await page.getByRole('heading', { name: /Intervention simulator/ }).waitFor();
    assert.equal(await region(page).count(), 0, 'Explicit hide persists on refresh');
    await pick(page);
    await page.getByRole('button', { name: 'Use timed entry', exact: true }).click();
    await region(page).waitFor();
    await page.getByRole('button', { name: 'Reset scenario', exact: true }).click();
    assert.equal(await region(page).count(), 0);
    assert.equal(JSON.stringify(state), snapshot, 'Scenario reset must not reset shared tickets');
    assert.deepEqual(mutations, ['/api/approve']);
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: hidden default, preview, explicit/keyboard choice, separate approval, refresh, safe hide/reset, queue-growing text`);
    await context.close();
  }
  const setup = await prepare(390);
  await setup.page.getByText('Walkway clear now · at capacity by 2:45 pm').waitFor();
  await setup.page.getByRole('button', { name: 'Approve', exact: true }).click();
  await setup.page.getByText('Setup until 2:27 pm', { exact: true }).waitFor();
  await setup.page.getByText('Monitor approved plan', { exact: true }).waitFor();
  assert.equal(await setup.page.getByRole('button', { name: 'No spare counter' }).count(), 0);
  await setup.page.getByRole('button', { name: 'Advance 15 min' }).click();
  await setup.page.getByText('Queue steady', { exact: true }).waitFor();
  await setup.page.getByText('Active since', { exact: true }).waitFor();
  assert.deepEqual(setup.mutations, []);
  await setup.context.close();
  console.log('PASS setup and active counter states match the simulation clock');

  const unavailableParams = structuredClone(params);
  unavailableParams.availability.staff = false;
  const unavailable = await prepare(1440, unavailableParams);
  await pick(unavailable.page);
  assert.equal(await unavailable.page.getByRole('button', { name: 'Use timed entry', exact: true }).isDisabled(), true);
  assert.equal(await region(unavailable.page).count(), 0);
  assert.deepEqual(unavailable.mutations, []);
  assert.deepEqual(unavailable.errors, []);
  await unavailable.context.close();
  console.log('PASS unavailable timed entry cannot be chosen');
  // Make timed entry the cheapest safe recommendation in this browser-only fixture.
  const recommendedParams = structuredClone(params);
  recommendedParams.actions.timed_tickets.cost_rm = 0;
  const recommended = await prepare(1440, recommendedParams);
  assert.equal(await region(recommended.page).count(), 0, 'Even a recommendation alone stays hidden');
  const recommendation = recommended.page.locator('.heroAside');
  assert.match(await recommendation.innerText(), /Timed tickets/);
  await recommendation.getByRole('button', { name: 'Approve', exact: true }).click();
  await region(recommended.page).waitFor();
  await recommended.page.getByRole('button', { name: 'Approve timed entry', exact: true }).waitFor();
  assert.equal(recommended.state.approved, false, 'Simulation approval is not booking approval');
  assert.deepEqual(recommended.mutations, []);
  assert.deepEqual(recommended.errors, []);
  await recommended.context.close();
  console.log('PASS approving a timed-entry simulation recommendation reveals controls without opening shared booking');
} finally { await browser.close(); }
