import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

let vite, browser, baseUrl;
before(async () => {
  process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5099/api';
  vite = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await vite.listen();
  baseUrl = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
});
after(async () => { await browser?.close(); await vite?.close(); });

test('portal uses the viewport without a second document scrollbar', async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const user = { uid: 'test', fullName: 'Test Owner', role: 'super_admin', isOwner: true, portalAccess: ['admin', 'teacher', 'student', 'accounts'] };
  await page.addInitScript(user => {
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('user', JSON.stringify(user));
    localStorage.setItem('active_portal', 'admin');
  }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const url = new URL(route.request().url());
    let data = {};
    if (url.pathname.endsWith('/activity/summary')) data = { enabled: false, totals: {}, blocked: [], events: [], byIp: [], byUser: [], byAction: [] };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
      await page.setViewportSize(viewport);
      await page.goto(`${baseUrl}/admin/activity`);
      await page.getByRole('heading', { name: 'Activity & IP controls' }).waitFor();
      const metrics = await page.evaluate(() => ({
        documentHeight: document.documentElement.scrollHeight,
        viewportHeight: innerHeight,
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
        shellHeight: document.querySelector('.erp-admin-shell').getBoundingClientRect().height,
        nodes: [...document.querySelectorAll('body, #root, .erp-admin-shell, .erp-admin-body, .erp-main')].map(el => ({ name: el.className || el.tagName, rect: el.getBoundingClientRect().toJSON(), scrollHeight: el.scrollHeight, overflow: getComputedStyle(el).overflow, display: getComputedStyle(el).display })),
        outliers: [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().bottom > innerHeight + 1 && getComputedStyle(el).position === 'fixed').map(el => ({ tag: el.tagName, className: String(el.className), rect: el.getBoundingClientRect().toJSON() })).slice(0, 10),
      }));
      assert.ok(metrics.documentHeight <= metrics.viewportHeight + 1, JSON.stringify(metrics));
      assert.ok(metrics.documentWidth <= metrics.viewportWidth + 1, JSON.stringify(metrics));
      assert.ok(Math.abs(metrics.shellHeight - metrics.viewportHeight) <= 1, JSON.stringify(metrics));
    }
  } finally { await page.close(); }
});
