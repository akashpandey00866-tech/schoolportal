import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

let vite, browser, base;
const slip = { id: 'slip-1', slipNumber: 'SAL-TEST', employeeName: 'Test Teacher', month: 5, year: 2026, basicSalary: 20000, allowances: 1000, deductions: 500, netSalary: 20500, paymentDate: '2026-05-31', paymentMethod: 'bank_transfer', status: 'PAID' };
before(async () => {
  process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5099/api';
  process.env.VITE_ACTIVITY_TRACKING_ENABLED = 'false';
  vite = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await vite.listen();
  base = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
});
after(async () => { await browser?.close(); await vite?.close(); });

async function setup(page, role) {
  const user = { uid: 'test', role, fullName: 'Test User', portalAccess: [role === 'teacher' ? 'teacher' : 'admin'], ...(role === 'super_admin' ? { isOwner: true } : {}) };
  await page.addInitScript(user => { localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', user.role === 'teacher' ? 'teacher' : 'admin'); }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let data = {};
    if (path === '/api/accounts/salaries' || path === '/api/teachers/my-salary-slips') data = [slip];
    if (path === '/api/accounts/salaries/teachers') data = [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
}

test('admin can open and close salary preview without a render error', async () => {
  const page = await browser.newPage();
  try {
    await setup(page, 'super_admin');
    await page.goto(`${base}/admin/accounts/salaries`);
    await page.getByTitle('View Details').click();
    const dialog = page.getByRole('dialog', { name: 'Salary Slip - SAL-TEST' });
    await dialog.getByTitle('Salary slip PDF preview').waitFor();
    await dialog.getByRole('button', { name: 'Close details' }).click();
    assert.equal(await dialog.count(), 0);
  } finally { await page.close(); }
});

test('teacher can view and download their salary slip on mobile', async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, acceptDownloads: true });
  try {
    await setup(page, 'teacher');
    await page.goto(`${base}/teacher`);
    const actions = page.getByRole('region', { name: 'Quick actions' });
    const card = actions.getByRole('link', { name: /My salary slips/i });
    await card.waitFor();
    assert.equal(await actions.getByRole('link').count(), 4);
    assert.equal(await page.getByRole('complementary', { name: 'Portal navigation' }).count(), 0);
    await card.click();
    await page.waitForURL('**/teacher/salary-slips');
    await page.getByText('SAL-TEST').waitFor();
    await page.getByRole('button', { name: 'View slip' }).click();
    await page.getByTitle('Salary slip PDF preview').waitFor();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    assert.equal((await download).suggestedFilename(), 'SalarySlip-SAL-TEST.pdf');
    await page.getByRole('button', { name: 'Close preview' }).click();
    assert.equal(await page.getByTitle('Salary slip PDF preview').count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.getByRole('link', { name: /Teacher dashboard/ }).click();
    await page.waitForURL('**/teacher');
  } finally { await page.close(); }
});
