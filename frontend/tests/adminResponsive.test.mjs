import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

let vite, browser, baseUrl;
before(async () => {
  process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5099/api';
  process.env.VITE_ACTIVITY_TRACKING_ENABLED = 'false';
  vite = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await vite.listen();
  baseUrl = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
});
after(async () => { await browser?.close(); await vite?.close(); });

test('admin dashboard keeps controls readable at narrow widths and allows zoom', async () => {
  const page = await browser.newPage();
  const user = { uid: 'test', fullName: 'Test Owner', role: 'super_admin', isOwner: true, portalAccess: ['admin'] };
  await page.addInitScript(user => { localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'admin'); }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data: {} }) }));
  try {
    for (const width of [320, 375, 768]) {
      await page.setViewportSize({ width, height: 812 });
      await page.goto(`${baseUrl}/admin`);
      await page.getByRole('heading', { name: 'School at a glance' }).waitFor();
      const metrics = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth, input: getComputedStyle(document.querySelector('[aria-label="Filter by session"]')).fontSize, viewportMeta: document.querySelector('meta[name=viewport]').content }));
      assert.ok(metrics.width <= width + 1, JSON.stringify(metrics));
      assert.ok(parseFloat(metrics.input) >= 16, JSON.stringify(metrics));
      assert.doesNotMatch(metrics.viewportMeta, /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:\D|$)/i);
      const select = page.getByLabel('Filter by session');
      const bounds = await select.boundingBox();
      assert.ok(bounds.width > 0 && bounds.x + bounds.width <= width + 1, JSON.stringify(bounds));
    }
    await page.setViewportSize({ width: 640, height: 900 });
    await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
    const zoomed = await page.getByLabel('Filter by session').boundingBox();
    assert.ok(zoomed.width > 0 && zoomed.x + zoomed.width <= 641, JSON.stringify(zoomed));
  } finally { await page.close(); }
});
