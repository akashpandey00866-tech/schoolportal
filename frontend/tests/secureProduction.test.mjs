import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preview } from 'vite';
import { chromium } from 'playwright-core';

test('production refuses to render sign-in forms in an insecure browser context', async () => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await page.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true }));
    await page.goto(`${base}/login`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Secure connection required' }).waitFor();
    assert.equal(await page.locator('input[type="password"]').count(), 0);
  } finally {
    await browser.close();
    await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
});
