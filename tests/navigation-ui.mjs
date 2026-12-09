// Read-only acceptance checks for replay/outcomes navigation on a production build.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { compare, energy } from '../lib/kaizen.ts';
import { clock } from '../lib/interventions.ts';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:4391';
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) assert.ok(existsSync(screenshots));
const read = name => JSON.parse(readFileSync(new URL('../public/data/' + name, import.meta.url), 'utf8'));
const summary = read('summary.json');
const index = read('index.json');
const labels = { ...index.policies, laluaniq_constant_rate: 'Jafaluan, simple forecast' };
for (const key of Object.keys(labels)) labels[key] = labels[key].replaceAll('LaluanIQ', 'Jafaluan');
async function changeRange(locator, value) {
  await locator.evaluate((input, next) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(next));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}
async function checkOutcomes(page, scenario) {
  const outcomes = page.locator(`[data-outcome-scenario="${scenario}"]`);
  await outcomes.waitFor();
  const order = ['do_nothing', 'reactive', 'fixed_cap_50', 'laluaniq', 'laluaniq_constant_rate'];
  for (const policy of order) {
    const row = summary.find(item => item.scenario === scenario && item.policy === policy);
    const expected = [labels[policy], String(row.walkway_blocked_min), row.warning_time_min === null ? '–' : row.warning_time_min < 0 ? `${row.warning_time_min} (late)` : String(row.warning_time_min), String(row.extra_counter_min), `RM${row.action_cost_rm}`, String(row.max_queue), `${row.avg_wait_min} min`, String(row.served), String(row.turned_away_by_cap + (row.told_no_slots_left || 0)), String(row.deferred), String(row.people_who_left_queue), String(row.entrance_congested_min), String(row.false_alerts), String(row.missed_spills)];
    const cells = await outcomes.locator(`tr[data-policy="${policy}"] td`).allTextContents();
    assert.deepEqual(cells, expected, `All original outcome figures match ${scenario}/${policy}`);
  }
}
const browser = await chromium.launch();
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1050 } });
    const errors = [];
    const mutations = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', route => {
      if (route.request().method() !== 'GET') mutations.push(route.request().url());
      return route.fulfill({ status: 503, json: { error: 'No booking service used in navigation test' } });
    });
    await page.goto(BASE + '/#replay');
    await page.getByRole('heading', { name: 'Replay a launch day', exact: true }).waitFor();
    const nav = page.getByRole('navigation', { name: 'Views', exact: true });
    const names = ['Decision Desk', 'AI Monitoring', 'Launch Replay & Outcomes', 'Layout & Kaizen'];
    assert.deepEqual(await nav.getByRole('button').evaluateAll(items => items.map(item => item.getAttribute('aria-label'))), names);
    for (const name of names) {
      const bounds = await nav.getByRole('button', { name, exact: true }).boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1, `Tab fits at ${width}: ${name}`);
      assert.ok(bounds.height >= 40, 'Tabs have usable touch targets');
    }
    assert.equal(await nav.getByRole('button', { name: names[2], exact: true }).getAttribute('aria-current'), 'page');
    await page.getByRole('combobox', { name: 'Scenario', exact: true }).selectOption('stale_feed');
    await page.getByRole('button', { name: labels.reactive, exact: true }).click();
    await page.getByRole('button', { name: 'Camera drop', exact: true }).click();
    const replayRun = read('run_stale_feed__reactive.json');
    const time = replayRun.meta.dropout.start + 6;
    await changeRange(page.getByLabel('Time', { exact: true }), time);
    await page.waitForFunction(t => document.querySelector('input[aria-label="Time"]')?.value === String(t), time);
    const savedTime = await page.getByLabel('Time', { exact: true }).inputValue();
    const savedClock = await page.getByLabel('Time', { exact: true }).getAttribute('aria-valuetext');
    assert.equal(savedClock, clock(420 + time));
    if (screenshots) await page.screenshot({ path: join(screenshots, `launch-replay-${width}.png`) });
    await page.getByRole('button', { name: 'View outcomes', exact: true }).click();
    await page.getByRole('heading', { name: 'Launch outcomes · Big launch, camera drops out', exact: true }).waitFor();
    await checkOutcomes(page, 'stale_feed');
    assert.equal(new URL(page.url()).hash, '#replay');
    if (screenshots) await page.screenshot({ path: join(screenshots, `launch-outcomes-${width}.png`) });
    await page.getByRole('button', { name: 'Back to replay', exact: true }).click();
    assert.equal(await page.getByRole('combobox', { name: 'Scenario', exact: true }).inputValue(), 'stale_feed');
    assert.equal(await page.getByLabel('Time', { exact: true }).inputValue(), savedTime);
    assert.equal(await page.getByLabel('Time', { exact: true }).getAttribute('aria-valuetext'), savedClock);
    assert.equal(await page.locator('[data-replay-policy="reactive"]').getAttribute('aria-pressed'), 'true');
    console.log(`PASS ${width}px: camera-dropout scenario, all saved outcome figures, and scenario/time/policy preserved on return`);
    // A playing replay must remain paused while outcomes are visible and on return.
    await page.getByRole('button', { name: /Play$/, exact: false }).first().click();
    await page.waitForFunction(t => Number(document.querySelector('input[aria-label="Time"]')?.value) > t, Number(savedTime));
    await page.getByRole('button', { name: 'View outcomes', exact: true }).click();
    const pausedText = await page.getByText(/Replay paused at/).textContent();
    await checkOutcomes(page, 'stale_feed');
    assert.equal(await page.getByText(/Replay paused at/).textContent(), pausedText);
    await page.getByRole('button', { name: 'Back to replay', exact: true }).click();
    const pausedTime = await page.getByLabel('Time', { exact: true }).inputValue();
    await page.getByRole('button', { name: /Play$/, exact: false }).first().waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.getByLabel('Time', { exact: true }).inputValue(), pausedTime);
    assert.equal(await page.locator('[data-replay-policy="reactive"]').getAttribute('aria-pressed'), 'true');
    // Outcomes scenario buttons update the same replay scenario.
    await page.getByRole('button', { name: 'View outcomes', exact: true }).click();
    await page.getByRole('button', { name: 'Small launch', exact: true }).click();
    await checkOutcomes(page, 'small_launch');
    await page.getByRole('button', { name: 'Back to replay', exact: true }).click();
    assert.equal(await page.getByRole('combobox', { name: 'Scenario', exact: true }).inputValue(), 'small_launch');
    assert.equal(await page.getByLabel('Time', { exact: true }).inputValue(), pausedTime);
    console.log(`PASS ${width}px: playing replay pauses for outcomes and outcomes scenario selection stays synchronized`);
    // The main tab and legacy hashes always open their requested default view.
    await page.getByRole('button', { name: 'View outcomes', exact: true }).click();
    await nav.getByRole('button', { name: names[2], exact: true }).click();
    await page.getByRole('heading', { name: 'Replay a launch day', exact: true }).waitFor();
    assert.equal(await page.getByLabel('Time', { exact: true }).inputValue(), pausedTime);
    await nav.getByRole('button', { name: 'Layout & Kaizen', exact: true }).click();
    await page.getByRole('heading', { name: 'Which layout keeps the walkway clear?', exact: true }).waitFor();
    assert.equal(new URL(page.url()).hash, '#results');
    assert.equal(await page.getByRole('button', { name: 'Launch outcomes', exact: true }).count(), 0);
    assert.equal(await page.getByRole('navigation', { name: 'Results view', exact: true }).count(), 0);
    await page.getByRole('heading', { name: 'Kaizen board', exact: false }).waitFor();
    const day = compare(read('run_big_launch__do_nothing.json').truth, 2, true);
    const score = page.locator('.k-score');
    assert.deepEqual(await score.getByRole('row').nth(1).locator('td').allTextContents(), ['Walkway blocked', `${day.base.blocked} min`, `${day.plan.blocked} min`]);
    assert.equal(await page.locator('.k-light .k-energy b').first().textContent(), `${energy(day.plan, 1.2, .45, 50).saved.toFixed(2)} kWh`);
    await page.getByRole('combobox', { name: 'Separate lines', exact: true }).selectOption('one');
    const randomDay = compare(read('run_big_launch__do_nothing.json').truth, 2, false);
    assert.deepEqual(await score.getByRole('row').nth(1).locator('td').allTextContents(), ['Walkway blocked', `${randomDay.base.blocked} min`, `${randomDay.plan.blocked} min`]);
    await page.getByRole('combobox', { name: 'Demand', exact: true }).selectOption('small_launch');
    await page.getByRole('combobox', { name: 'Service time', exact: true }).selectOption('3');
    const small = compare(read('run_small_launch__do_nothing.json').truth, 3, false);
    await page.waitForFunction(v => document.querySelector('.k-title p')?.textContent.startsWith(v.toLocaleString('en-US')), small.base.visitors);
    assert.deepEqual(await score.getByRole('row').nth(1).locator('td').allTextContents(), ['Walkway blocked', `${small.base.blocked} min`, `${small.plan.blocked} min`]);
    await changeRange(page.getByRole('slider', { name: 'Power reduction', exact: true }), 0);
    assert.equal(await page.locator('.k-light .k-energy b').first().textContent(), '0.00 kWh');
    await page.locator('.k-board').getByRole('button', { name: 'Food & drinks', exact: false }).click();
    assert.equal(await page.locator('.k-board .k-detail').count(), 1);
    if (screenshots) await page.screenshot({ path: join(screenshots, `layout-kaizen-${width}.png`) });
    await page.evaluate(() => { location.hash = '#replay'; });
    await page.getByRole('heading', { name: 'Replay a launch day', exact: true }).waitFor();
    assert.equal(await page.getByRole('combobox', { name: 'Scenario', exact: true }).inputValue(), 'small_launch');
    assert.equal(await page.getByLabel('Time', { exact: true }).inputValue(), pausedTime);
    assert.equal(await page.locator('[data-replay-policy="reactive"]').getAttribute('aria-pressed'), 'true');
    await page.evaluate(() => { location.hash = '#results'; });
    await page.getByRole('heading', { name: 'Which layout keeps the walkway clear?', exact: true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'No page-level horizontal overflow');
    assert.deepEqual(mutations, []);
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: four tabs, legacy hashes, layout queue/demand/service controls, Kaizen expansion and unchanged lighting metrics`);
    await page.close();
  }
} finally { await browser.close(); }
