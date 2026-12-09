// Read-only production browser test. Requires Playwright; no booking/reset mutations.
// Example: PLAYWRIGHT_MODULE=/path/to/playwright node tests/shelf-ui.mjs
// TEST_BASE_URL defaults to the local server. Optional SCREENSHOT_DIR must already exist.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:4387";
const screenshots = process.env.SCREENSHOT_DIR;
const api = async (route) => {
  const response = await fetch(BASE + route);
  assert.ok(response.ok, `${route}: ${response.status}`);
  return response.json();
};
const before = await api("/api/state");
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  const failedAssets = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("response", (response) => { if (response.status() >= 400) failedAssets.push(`${response.status()} ${response.url()}`); });
  await page.goto(BASE + "/shelf");
  await page.locator(".sh-stall").nth(39).waitFor();
  await page.locator(".sh-forecast .sh-pill").waitFor();
  assert.equal(await page.locator(".sh-tile").count(), 120);
  assert.deepEqual(await page.locator(".sh-stats b").allTextContents(), ["119", "1", "0", "40"]);
  console.log("PASS 40 sample vendors, 120 products and accurate stock summary");

  const statuses = page.getByRole("group", { name: "Filter by stock status" });
  await statuses.getByRole("button", { name: /Running low/ }).click();
  assert.equal(await page.locator(".sh-tile.low").count(), 1);
  assert.equal(await page.locator(".sh-tile").count(), 1);
  await statuses.getByRole("button", { name: /Sold out/ }).click();
  await page.locator(".sh-empty").waitFor();
  await page.getByRole("button", { name: "Show all products" }).click();
  await statuses.getByRole("button", { name: /Available/ }).click();
  assert.equal(await page.locator(".sh-tile").count(), 120);
  await page.getByRole("button", { name: "Clear filters" }).click();
  console.log("PASS available / low / sold-out filters and empty-result recovery");

  await page.getByRole("group", { name: "Browse categories" }).getByRole("button", { name: "Beverages", exact: true }).click();
  assert.equal(await page.locator(".sh-stall").count(), 4);
  await page.getByLabel("Vendor", { exact: true }).selectOption("BV1");
  await page.getByRole("searchbox").fill("latte");
  assert.equal(await page.locator(".sh-tile").count(), 1);
  await page.getByLabel("Category", { exact: true }).selectOption("2");
  assert.equal(await page.getByLabel("Vendor", { exact: true }).inputValue(), "");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByLabel("Category", { exact: true }).selectOption("0");
  await page.getByLabel("Sort products", { exact: true }).selectOption("most");
  const counts = (await page.locator(".sh-stall").first().locator(".sh-count b").allTextContents()).map(Number);
  assert.deepEqual(counts, counts.slice().sort((a, b) => b - a));
  await page.getByLabel("Sort products", { exact: true }).selectOption("name");
  const names = await page.locator(".sh-stall").first().locator(".sh-name").allTextContents();
  assert.deepEqual(names, names.slice().sort((a, b) => a.localeCompare(b)));
  await page.getByRole("button", { name: "Clear filters" }).click();
  console.log("PASS category chips, vendor drill-down, search, reset and sorting");

  for (const width of [320, 390, 520, 800, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Overflow at ${width}px`);
  }
  assert.equal(await page.locator(".sh-stalls-grid").first().evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length), 2);
  await page.emulateMedia({ colorScheme: "dark" });
  assert.equal(await page.locator(".shelf-ui").evaluate((el) => getComputedStyle(el).getPropertyValue("--sh-bg").trim()), "#101c28");
  await page.emulateMedia({ colorScheme: "light" });
  if (screenshots) {
    assert.ok(fs.statSync(screenshots).isDirectory());
    await page.setViewportSize({ width: 1440, height: 1500 });
    await page.screenshot({ path: path.join(screenshots, "shelf-redesign-desktop.png") });
    await page.setViewportSize({ width: 390, height: 1480 });
    await page.screenshot({ path: path.join(screenshots, "shelf-redesign-mobile.png") });
  }
  console.log("PASS five responsive widths, two-column desktop layout, light/dark themes");

  for (const [minute, status] of [[600, "ok"], [915, "out"]]) {
    await page.goto(BASE + `/shelf?minutes=${minute}&source=launch`);
    await page.locator(`.sh-tile.${status}`).waitFor();
    const expected = await api(`/api/stock?minutes=${minute}`);
    assert.equal(Number(await page.locator(".sh-count b").textContent()), expected.stock.left);
    assert.equal(await page.locator(".sh-tile").count(), 1);
  }
  assert.match(await page.locator(".sh-warning").textContent(), /outside the forecast/);
  await page.locator(".sh-assumptions summary").click();
  assert.match(await page.locator(".sh-assumptions p").textContent(), /not reserved/);
  console.log("PASS data-backed launch stock, out-of-range warning and reservation disclaimer");

  const booking = before.bookings.find((b) => b.requestId && !b.checkedIn) || before.bookings.find((b) => b.requestId);
  if (booking) {
    await context.addInitScript((rid) => localStorage.setItem("tiq_request_id", rid), booking.requestId);
    await page.goto(BASE + "/timed-entry");
    await page.getByText("Your check-in code").waitFor();
    await page.locator(".sh-stall").nth(3).waitFor();
    assert.equal(await page.locator(".sh-stall").count(), 4);
    await page.getByRole("link", { name: "Browse all 40 vendors" }).click();
    await page.locator(".sh-stall").nth(39).waitFor();
    assert.ok(page.url().includes("minutes=" + booking.windowStart));
    await page.getByRole("link", { name: "My ticket" }).click();
    await page.getByText("Your check-in code").waitFor();
    assert.ok(await page.getByText(booking.code, { exact: true }).count());
    console.log("PASS existing ticket → embedded shelf → full shelf → same ticket");
  } else console.log("SKIP existing-ticket navigation: no existing booking; test did not create one");
  assert.deepEqual(await api("/api/state"), before);
  assert.deepEqual(errors, []);
  assert.deepEqual(failedAssets, []);
  console.log("PASS no browser errors or failed assets; live booking state unchanged");
} finally {
  await browser.close();
}
