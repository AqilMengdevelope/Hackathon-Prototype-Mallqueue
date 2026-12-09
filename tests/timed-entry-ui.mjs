// Real multi-client timed-entry UI regression on an isolated Vercel deployment.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const exec = promisify(execFile);
const BASE = process.env.TEST_VERCEL_DEPLOYMENT || process.env.TEST_BASE_URL;
const KEY = process.env.TEST_STATE_KEY;
const STAFF = process.env.STAFF_TOKEN || "demo-staff-2026";
assert.ok(BASE && KEY?.startsWith("test-"), "An isolated test deployment and state key are required");
let bypass;
if (process.env.TEST_VERCEL_DEPLOYMENT) {
  const { stdout, stderr } = await exec("vercel", ["curl", "/api/state", "--deployment", BASE, "--scope", "aqilmengdevelopes-projects", "--", "-sS", "-v"], { cwd: new URL("..", import.meta.url), maxBuffer: 1024 * 1024 });
  bypass = (stderr + "\n" + stdout).match(/^> x-vercel-protection-bypass:\s*(.+)$/im)?.[1].trim();
  assert.ok(bypass, "Authenticated preview access is required");
}
async function api(endpoint, body, staff = true) {
  const response = await fetch(BASE + endpoint, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(bypass ? { "x-vercel-protection-bypass": bypass } : {}), ...(staff ? { Authorization: `Bearer ${STAFF}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  assert.equal(response.status, 200, `API failed: ${endpoint}`);
  return response.json();
}
const initial = await api("/api/state");
assert.equal(initial.testStateKey, KEY, "Refusing to mutate a non-test backend");
assert.equal(initial.window.reserved, 0, "Run API regressions first to leave a clean test state");
const browser = await chromium.launch();
try {
  const staffContext = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  const visitorContext = await browser.newContext({ viewport: { width: 390, height: 900 } });
  for (const context of [staffContext, visitorContext]) {
    if (bypass) await context.route(BASE + "/**", route => route.continue({ headers: { ...route.request().headers(), "x-vercel-protection-bypass": bypass } }));
  }
  const staff = await staffContext.newPage();
  const visitor = await visitorContext.newPage();
  const errors = [];
  for (const page of [staff, visitor]) page.on("pageerror", error => errors.push(error.message));
  await visitor.goto(BASE + "/timed-entry");
  await visitor.getByText("The supervisor has not opened timed entry yet. Please wait for approval.").waitFor({ timeout: 30000 });
  await staff.goto(BASE + "/#decide");
  await staff.getByText("Timed tickets", { exact: true }).first().waitFor();
  assert.equal(await staff.getByRole("region", { name: "Timed-entry controls", exact: true }).count(), 0);
  await staff.getByText("Timed tickets", { exact: true }).first().click();
  await staff.getByRole("button", { name: "Use timed entry", exact: true }).click();
  assert.equal((await api("/api/state")).approved, false, "Choosing the UI must not approve shared booking state");
  await staff.getByRole("button", { name: "Approve timed entry", exact: true }).click();
  await visitor.getByRole("button", { name: "Confirm booking for 4", exact: true }).waitFor({ timeout: 30000 });
  await visitor.getByRole("button", { name: "3", exact: true }).click();
  await visitor.getByRole("button", { name: "Confirm booking for 3", exact: true }).click();
  await visitor.getByText("Booking confirmed", { exact: true }).waitFor({ timeout: 30000 });
  const shared = await api("/api/state");
  assert.equal(shared.window.reserved, 3);
  const booking = shared.bookings[0];
  await staff.getByText(booking.code, { exact: true }).first().waitFor({ timeout: 30000 });
  await visitor.reload();
  await visitor.getByText(booking.code, { exact: true }).first().waitFor({ timeout: 30000 });
  assert.equal((await api("/api/state")).window.reserved, 3);
  console.log("PASS independent staff/visitor contexts, approval, party booking, shared capacity and refresh recovery");
  await staff.getByPlaceholder("TIQ-XXXXXXXX", { exact: true }).fill(booking.code);
  await staff.getByRole("button", { name: "Look up", exact: true }).click();
  await staff.getByRole("button", { name: "Confirm party left queue", exact: true }).click();
  await staff.getByText(`Departure confirmed for ${booking.code}. Party counted as having left the queue.`).waitFor();
  await staff.getByRole("button", { name: "3:20 PM (in window)", exact: true }).click();
  await staff.getByRole("button", { name: "Check in all 3", exact: true }).click();
  await visitor.getByText("Your party has been checked in. Enjoy the launch!").waitFor({ timeout: 30000 });
  const checked = await api("/api/state");
  assert.equal(checked.window.checkedIn, 3);
  assert.equal(checked.window.remaining, 9);
  assert.deepEqual(checked.departuresConfirmed, [booking.code]);
  console.log("PASS staff lookup, departure confirmation, clock preset and group check-in shared with visitor");
  const iframe = staff.locator('iframe[title="JAFlow 40-booth hall with Jafaluan queue"]');
  await iframe.waitFor();
  const frame = await (await iframe.elementHandle()).contentFrame();
  await frame.waitForURL("**/vision/booth-map/hall");
  await frame.waitForFunction(() => typeof FLOW_B !== "undefined" && FLOW_B.length === 40);
  await frame.locator("canvas").waitFor();
  await staff.getByRole("button", { name: "Zoom in", exact: true }).click();
  console.log("PASS rewritten extensionless booth-map route, 40-booth assets and live canvas");
  const stock = await api("/api/stock?minutes=600", undefined, false);
  assert.equal(stock.stock.left, 597);
  assert.equal(stock.label, "SIMULATED");
  await visitor.getByText(/shelves/i).first().waitFor();
  assert.equal(await visitor.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  console.log("PASS restored simulated stock API, embedded shelf and mobile layout");
  // Browser-only failure injection: no database mutation or production change.
  const failure = await visitorContext.newPage();
  await failure.route("**/api/state", route => route.fulfill({ status: 404, contentType: "text/html", body: "Missing API" }));
  await failure.goto(BASE + "/timed-entry");
  await failure.getByText("Cannot reach the booking service", { exact: true }).waitFor();
  assert.equal(await failure.getByText("The supervisor has not opened timed entry yet. Please wait for approval.").count(), 0);
  await failure.unroute("**/api/state");
  await failure.route("**/api/state", route => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Database temporarily unavailable" }) }));
  await failure.getByRole("button", { name: "Retry connection", exact: true }).click();
  await failure.getByText("Database temporarily unavailable", { exact: true }).waitFor();
  console.log("PASS HTML 404 and JSON 503 shown as service failures, not missing supervisor approval");
  assert.deepEqual(errors, []);
  console.log("PASS no JavaScript page errors; persisted test booking retained for cross-deployment checks");
} finally {
  await browser.close();
}
