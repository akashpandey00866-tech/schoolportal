import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

let vite, browser, base;
before(async () => {
  process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5099/api';
  process.env.VITE_ACTIVITY_TRACKING_ENABLED = 'true';
  vite = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await vite.listen();
  base = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
});
after(async () => { await browser?.close(); await vite?.close(); });

test('activity sections filter loaded records and IP controls preserve block and unblock', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const user = { uid: 'owner', role: 'super_admin', isOwner: true, fullName: 'Test Owner', portalAccess: ['admin'] };
  const events = Array.from({ length: 25 }, (_, index) => ({ id: `e-${index}`, type: index === 0 ? 'click' : 'page_view', action: 'open', page: index === 0 ? '/teacher' : '/student', userName: index === 0 ? 'Sample Teacher' : '', role: index === 0 ? 'teacher' : 'visitor', device: index === 0 ? 'mobile' : 'desktop', ip: index === 0 ? '192.0.2.10' : '192.0.2.20', createdAt: '2026-12-26T12:30:00Z' }));
  const data = { enabled: true, retentionReady: true, totals: { views: 24, clicks: 1 }, events, byIp: [{ ip: '192.0.2.10', events: 1, lastSeen: events[0].createdAt }], blocked: [], byUser: [{ userId: 'teacher-1', userName: 'Sample Teacher', role: 'teacher', views: 0, clicks: 1, lastSeen: events[0].createdAt }, { userId: 'student-1', userName: 'Sample Student', role: 'student', studentClassName: 'Class 7', views: 2, clicks: 0 }], byAction: [{ page: '/teacher', action: 'open', count: 1 }] };
  const requests = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.addInitScript(user => { localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'admin'); }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path === '/api/activity/blocks') {
      const payload = route.request().postDataJSON();
      requests.push({ method, ...payload });
      data.blocked = method === 'POST' ? [{ ip: payload.ip, reason: payload.reason }] : data.blocked.filter(row => row.ip !== payload.ip);
    }
    const value = path === '/api/activity/summary' ? data : {};
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data: value }) });
  });
  try {
    await page.goto(`${base}/admin/activity`);
    await page.getByRole('navigation', { name: 'Activity sections' }).waitFor();
    await page.getByText('Showing 20 of 25 matching entries').waitFor();
    await page.getByRole('button', { name: 'Show more' }).click();
    await page.getByText('Showing 25 of 25 matching entries').waitFor();
    await page.getByLabel('Activity type').selectOption('click');
    await page.locator('#activity-role').selectOption('teacher');
    await page.getByLabel('Device').selectOption('mobile');
    await page.getByText('Showing 1 of 1 matching entries').waitFor();
    await page.getByLabel('IP, page ya account se search').fill('192.0.2.99');
    await page.getByText('Koi matching activity nahi mili').waitFor();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByText('Showing 20 of 25 matching entries').waitFor();
    await page.getByRole('button', { name: 'Accounts', exact: true }).click();
    await page.getByLabel('Account, role ya class se search').fill('Sample Teacher');
    await page.getByText('Sample Teacher').first().waitFor();
    await page.getByLabel('Account, role ya class se search').fill('Class 7');
    await page.getByRole('row').filter({ hasText: 'Sample Student' }).getByText('Class 7').waitFor();
    assert.equal(await page.getByRole('row').filter({ hasText: 'Sample Teacher' }).count(), 0);
    await page.getByRole('button', { name: 'Click summary' }).click();
    await page.getByLabel('Page ya action se search').fill('/teacher');
    await page.getByRole('cell', { name: '/teacher' }).waitFor();
    await page.getByRole('button', { name: 'IP controls' }).click();
    await page.getByLabel('IP address', { exact: true }).fill('192.0.2.55');
    await page.getByLabel('Reason, optional').fill('Review');
    await page.getByRole('button', { name: 'Block IP', exact: true }).click();
    await page.getByText('192.0.2.55', { exact: true }).waitFor();
    await page.getByRole('row').filter({ hasText: '192.0.2.55' }).getByRole('button', { name: 'Unblock' }).click();
    await page.getByText('Koi IP blocked nahi hai').waitFor();
    assert.deepEqual(requests, [{ method: 'POST', ip: '192.0.2.55', reason: 'Review' }, { method: 'DELETE', ip: '192.0.2.55' }]);
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  } finally { await page.close(); }
});

test('activity tracker sends only a coarse device hint from the current browser', async () => {
  for (const [mobile, touchPoints, expected] of [[true, 5, 'mobile'], [false, 5, 'touch']]) {
    const page = await browser.newPage();
    const user = { uid: 'student', role: 'student', fullName: 'Test Student', portalAccess: ['student'] };
    await page.addInitScript(({ user, mobile, touchPoints }) => {
      localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'student');
      Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { mobile } });
      Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: touchPoints });
    }, { user, mobile, touchPoints });
    await page.route('http://127.0.0.1:5099/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/activity/events') {
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data: {} }) });
    });
    try {
      const eventRequest = page.waitForRequest(request => request.url().endsWith('/api/activity/events'));
      await page.goto(`${base}/student`);
      const recorded = (await eventRequest).postDataJSON();
      assert.equal(recorded?.deviceHint, expected);
      assert.equal(recorded?.page, '/student');
      assert.deepEqual(Object.keys(recorded).sort(), ['deviceHint', 'page', 'type']);
    } finally { await page.close(); }
  }
});

test('user-controlled activity names render as text rather than HTML', async () => {
  const page = await browser.newPage();
  const user = { uid: 'owner', role: 'super_admin', isOwner: true, fullName: 'Test Owner', portalAccess: ['admin'] };
  const payload = '<img src=x onerror="window.auditXssExecuted=1">';
  await page.addInitScript(user => { localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'admin'); }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const data = path === '/api/activity/summary' ? { enabled: true, retentionReady: true, totals: {}, events: [{ id: 'xss-test', type: 'page_view', page: '/student', role: 'student', userName: payload, ip: '192.0.2.1' }], byUser: [], byIp: [], byAction: [], blocked: [] } : {};
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
  try {
    await page.goto(`${base}/admin/activity`);
    await page.getByText(payload, { exact: false }).waitFor();
    assert.equal(await page.locator('img[src="x"]').count(), 0);
    assert.equal(await page.evaluate(() => window.auditXssExecuted), undefined);
  } finally { await page.close(); }
});
