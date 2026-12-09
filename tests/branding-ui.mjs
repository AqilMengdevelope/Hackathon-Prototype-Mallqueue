// Read-only visual rebrand checks. Never approves, books, checks in, or resets.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = process.env.PLAYWRIGHT_MODULE ? require(process.env.PLAYWRIGHT_MODULE) : require('playwright');
const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:4390';
const screenshotDir = process.env.SCREENSHOT_DIR;
if (screenshotDir) assert.ok(existsSync(screenshotDir), 'Create the screenshot directory before running tests');
const browser = await chromium.launch();
try {
  for (const width of [320, 390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const path of ['/#decide', '/timed-entry', '/shelf']) {
      await page.goto(BASE + path);
      const logo = page.locator('.brand-logo img').first();
      await logo.waitFor();
      await logo.evaluate(async image => { if (!image.complete) await image.decode(); });
      assert.ok((await page.title()).includes('Jafaluan'), `Rebranded title on ${path}`);
      assert.equal(await logo.getAttribute('alt'), 'Jafaluan');
      assert.equal(await logo.getAttribute('src'), '/brand/jafaluan-logo.png');
      for (const colorScheme of ['light', 'dark', 'light']) {
        await page.emulateMedia({ colorScheme });
        const result = await logo.evaluate(image => {
          const bounds = image.getBoundingClientRect();
          return { naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight, width: bounds.width, height: bounds.height, left: bounds.left, right: bounds.right, background: getComputedStyle(image.parentElement).backgroundColor };
        });
        assert.equal(result.naturalWidth, 2082);
        assert.equal(result.naturalHeight, 472);
        assert.ok(Math.abs(result.width / result.height - 2082 / 472) < 0.02, 'Undistorted artwork');
        assert.ok(result.left >= 0 && result.right <= width, 'Logo fits viewport');
        assert.equal(result.background, 'rgb(255, 255, 255)', 'Dark wordmark has a readable white backing');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${path} has no horizontal overflow at ${width}`);
      }
      if (path === '/shelf') {
        await page.getByRole('button', { name: 'Sample market · 120 products', exact: true }).waitFor();
        assert.equal(await page.getByRole('link', { name: 'Jafaluan shelf home', exact: true }).count(), 1);
      }
      if (screenshotDir && (width === 1440 || width === 390)) {
        const name = path.startsWith('/#') ? 'dashboard' : path.slice(1);
        await page.screenshot({ path: join(screenshotDir, `jafaluan-${name}-${width}.png`) });
      }
    }
    assert.deepEqual(errors, [], `No browser errors at ${width}`);
    await page.close();
    console.log(`PASS Jafaluan branding: dashboard, timed entry, shelf at ${width}px; light-dark-light and no overflow`);
  }
  const response = await fetch(BASE + '/favicon.ico');
  assert.equal(response.status, 200);
  const icon = Buffer.from(await response.arrayBuffer());
  assert.equal(icon.readUInt16LE(2), 1);
  assert.equal(icon[6], 64);
  console.log('PASS Jafaluan 64px favicon; all checks read-only');
} finally { await browser.close(); }
