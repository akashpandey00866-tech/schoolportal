import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

let vite, browser, baseUrl;
before(async () => {
  process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5099/api';
  process.env.VITE_ACTIVITY_TRACKING_ENABLED = 'true';
  vite = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await vite.listen();
  baseUrl = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
});
after(async () => { await browser?.close(); await vite?.close(); });

test('visitor tracking records approved categories only and excludes reset URLs', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const events = [];
  await page.route('http://127.0.0.1:5099/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/activity/events') {
      events.push(route.request().postDataJSON());
      return route.fulfill({ status: 204, body: '' });
    }
    const data = url.pathname === '/api/public' ? { school: { schoolName: 'Test School' }, classes: [] } : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
  });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(document.querySelector('a[href="/about"]')));
  await page.locator('a[href="/about"]:visible').first().click();
  await page.waitForURL('**/about');
  await page.waitForTimeout(300);
  assert.ok(events.some((event) => event.type === 'page_view' && event.page === '/'));
  assert.ok(events.some((event) => event.type === 'click' && event.action === 'navigate'));
  assert.ok(events.every((event) => Object.keys(event).every((key) => ['type', 'page', 'action'].includes(key))));
  await page.goto(`${baseUrl}/reset-password?token=do-not-record`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(250);
  assert.ok(events.every((event) => !JSON.stringify(event).includes('do-not-record') && event.page !== '/reset-password'));
  await page.close();
});
