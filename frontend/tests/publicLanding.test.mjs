import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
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

test('landing page handles loading, partial failure and retry without inventing content', async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  page.on('pageerror', error => console.error('Browser error:', error.message));
  let failNotices = true;
  let releaseInitial;
  const initialResponseGate = new Promise(resolveGate => { releaseInitial = resolveGate; });
  let holdInitial = true;
  await page.route('http://127.0.0.1:5099/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (holdInitial) await initialResponseGate;
    if (path === '/api/public/announcements' && failNotices) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    const data = path === '/api/public' ? { school: { schoolName: 'Test School' }, classes: [{ name: 'Class 10' }], session: null } : path === '/api/public/announcements' ? [{ title: 'School notice' }] : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
  });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  try { await page.getByRole('status', { name: 'Loading school information' }).waitFor({ timeout: 30000 }); }
  catch (error) { console.error('Page text:', (await page.locator('body').innerText()).slice(0, 1000)); throw error; }
  holdInitial = false;
  releaseInitial();
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByText('Announcements could not be loaded.').count(), 1);
  assert.equal(await page.getByRole('link', { name: 'Privacy Policy' }).count(), 1);
  assert.equal(await page.getByRole('link', { name: 'Terms & Conditions' }).count(), 1);
  failNotices = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByText(/Latest: School notice/).waitFor();
  assert.equal(await page.getByRole('alert').count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.getByRole('button', { name: 'Open menu' }).click();
  assert.equal(await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('link', { name: 'Admissions' }).count(), 1);
  await page.getByRole('button', { name: 'Close menu' }).click();
  assert.equal(await page.getByRole('link', { name: /Admission enquiry/ }).first().getAttribute('href'), '/admissions');
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 812 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `horizontal overflow at ${width}px`);
    if (width === 320) {
      const mobileLinks = await page.locator('.landing-actions a, .landing-shortcuts a, .landing-highlight-link').evaluateAll(elements => elements.map(element => ({ height: element.getBoundingClientRect().height, left: element.getBoundingClientRect().left, right: element.getBoundingClientRect().right })));
      assert.ok(mobileLinks.length > 0 && mobileLinks.every(link => link.height >= 44 && link.left >= 0 && link.right <= width), 'mobile links should fit the screen and remain easy to tap');
    }
  }
  if (process.env.UI_AUDIT_SCREENSHOTS) {
    const dir = resolve(process.env.UI_AUDIT_SCREENSHOTS); mkdirSync(dir, { recursive: true });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: resolve(dir, 'landing-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: resolve(dir, 'landing-desktop.png'), fullPage: true });
  }
  await page.close();
});

test('landing hero shows only published school gallery images and handles a broken image', async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const data = path === '/api/public' ? { school: { schoolName: 'Test School' }, classes: [] } : path === '/api/public-content' ? [{ type: 'gallery', published: true, imageUrl: 'https://example.test/school.png', title: 'School courtyard' }] : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
  });
  await page.route('https://example.test/school.png', route => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64') }));
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.getByRole('img', { name: 'School courtyard' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'View school gallery' }).getAttribute('href'), '/gallery');
  await page.unroute('https://example.test/school.png');
  await page.route('https://example.test/school.png', route => route.abort());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('The school office has not published profile details yet.').waitFor();
  await page.waitForFunction(() => !document.querySelector('.landing-photo'));
  assert.equal(await page.getByRole('link', { name: 'View school gallery' }).count(), 0);
  await page.close();
});

test('mobile portal navigation and profile use the shared theme', async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const user = { id: 'test-admin', role: 'super_admin', isOwner: true, fullName: 'Test Admin', email: 'admin@example.test' };
  await page.addInitScript(value => { localStorage.setItem('token', 'test-token'); localStorage.setItem('user', JSON.stringify(value)); localStorage.setItem('active_portal', 'admin'); }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const payload = path === '/api/auth/me' ? { success: true, user } : { success: true, data: path === '/api/dashboard/stats' ? {} : [] };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  await page.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' });
  const dock = page.getByRole('navigation', { name: 'Mobile navigation' });
  await dock.waitFor();
  assert.equal(await dock.evaluate(el => getComputedStyle(el).backgroundImage), 'none');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  if (process.env.UI_AUDIT_SCREENSHOTS) await page.screenshot({ path: resolve(process.env.UI_AUDIT_SCREENSHOTS, 'admin-mobile.png') });
  await dock.getByRole('button', { name: 'Profile' }).click();
  const dialog = page.getByRole('dialog', { name: 'User profile' });
  await dialog.waitFor();
  assert.equal(await dialog.getByText('Test Admin').count(), 1);
  await dialog.getByRole('button', { name: 'Close profile' }).click();
  assert.equal(await dialog.count(), 0);
  await page.close();
});

test('student dashboard separates overview and marksheets without losing existing details', async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const user = { id: 'student-user', studentId: 'student-1', role: 'student', fullName: 'Test Student' };
  await page.addInitScript(value => { localStorage.setItem('token', 'test-token'); localStorage.setItem('user', JSON.stringify(value)); localStorage.setItem('active_portal', 'student'); }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const data = path === '/api/dashboard/stats' ? { feeSummary: { totalPayable: 5000, totalPaid: 1000, pendingBalance: 4000 } }
      : path === '/api/students/me' ? { id: 'student-1', fullName: 'Test Student', className: '10' }
      : path === '/api/results' ? [
        { id: 'old', publishedAt: '2025-01-01', percentage: 40, overallStatus: 'PASS' },
        { id: 'new', publishedAt: '2026-01-01', percentage: 95, overallStatus: 'PASS' },
      ] : path === '/api/attendance' ? [{ status: 'HALF_DAY' }, { status: 'ABSENT' }] : [];
    const payload = path === '/api/auth/me' ? { success: true, user } : { success: true, data };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  await page.goto(`${baseUrl}/student`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: /Overview & Profile/ }).click();
  await page.getByText('₹4,000 due').waitFor();
  assert.equal(await page.getByText('₹4,000 due').count(), 1);
  assert.equal(await page.getByText('50.0%').count(), 1);
  assert.equal(await page.getByText('1 / 2 records present').count(), 1);
  assert.equal(await page.getByText('95%').count(), 0);
  await page.getByRole('link', { name: /Student dashboard/ }).click();
  await page.getByRole('link', { name: /My Marksheets/ }).click();
  await page.getByText('95%').waitFor();
  assert.equal(await page.getByText('₹4,000 due').count(), 0);
  assert.equal(await page.getByRole('button', { name: /Download marksheet/ }).count(), 1);
  await page.close();
});

test('admin dashboard applies filters only on request and reports invalid dates', async () => {
  const page = await browser.newPage();
  const user = { id: 'admin', role: 'super_admin', isOwner: true, fullName: 'Admin' };
  await page.addInitScript(value => { localStorage.setItem('token', 'test-token'); localStorage.setItem('user', JSON.stringify(value)); localStorage.setItem('active_portal', 'admin'); }, user);
  const calls = [];
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/dashboard/stats') calls.push(url.search);
    const data = url.pathname === '/api/dashboard/stats' ? { filterOptions: { sessions: [{ id: 's1', name: 'Session 1' }], classes: [], sections: [] } } : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(url.pathname === '/api/auth/me' ? { success: true, user } : { success: true, data }) });
  });
  await page.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'School at a glance' }).waitFor();
  await page.locator('select[name="sessionId"]').selectOption('s1');
  assert.equal(calls.length, 1);
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('select[name="sessionId"]')?.value === 's1');
  await page.waitForTimeout(300);
  assert.ok(calls.some((call) => call.includes('sessionId=s1')));
  await page.getByLabel('From date').fill('2026-12-31');
  await page.getByLabel('To date').fill('2026-01-01');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await page.getByRole('alert').getByText('From date must be on or before to date.').waitFor();
  await page.close();
});

test('owner can inspect activity and block or unblock an IP on mobile', async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const user = { id: 'owner', role: 'super_admin', isOwner: true, fullName: 'Owner' };
  await page.addInitScript(value => { localStorage.setItem('token', 'test-token'); localStorage.setItem('user', JSON.stringify(value)); localStorage.setItem('active_portal', 'admin'); }, user);
  let blocked = false;
  page.on('dialog', (dialog) => dialog.accept());
  await page.route('http://127.0.0.1:5099/api/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (url.pathname === '/api/activity/blocks') blocked = method === 'POST';
    const activity = { enabled: true, retentionDays: 7, totals: { views: 2, clicks: 3 }, byIp: [{ ip: '203.0.113.5', events: 5 }], byAction: [{ page: '/student', action: 'save', count: 3 }], events: [{ id: 'event-1', ip: '203.0.113.5', type: 'click', page: '/student', role: 'student', action: 'save', device: 'mobile' }], blocked: blocked ? [{ ip: '203.0.113.5', reason: 'test' }] : [] };
    const payload = url.pathname === '/api/auth/me' ? { success: true, user } : { success: true, data: url.pathname === '/api/activity/summary' ? activity : [] };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  await page.goto(`${baseUrl}/admin/activity`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Activity & IP controls' }).waitFor();
  await page.getByText('/student · save: 3').waitFor();
  await page.getByRole('button', { name: 'Block', exact: true }).click();
  await page.getByText('IP blocked for API requests.').waitFor();
  assert.equal(blocked, true);
  await page.getByRole('button', { name: 'Unblock', exact: true }).first().click();
  await page.getByText('IP unblocked for API requests.').waitFor();
  assert.equal(blocked, false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.close();
});

test('homepage controls save only edited fields and drive mobile and desktop content', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(15000);
  const user = { id: 'test-admin', role: 'super_admin', isOwner: true, fullName: 'Test Admin', email: 'admin@example.test' };
  await page.addInitScript(value => {
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('user', JSON.stringify(value));
    localStorage.setItem('active_portal', 'admin');
  }, user);
  const school = { schoolName: 'Green Valley International Senior Secondary School', publicProfilePublished: true };
  let changes;
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let data = [];
    if (path === '/api/settings') {
      if (route.request().method() === 'PUT') {
        changes = route.request().postDataJSON();
        Object.assign(school, changes);
      }
      data = school;
    }
    if (path === '/api/public') data = { school, classes: [] };
    if (path === '/api/public/announcements') data = [{ title: 'Science fair', summary: 'Visit the exhibition.', publishedAt: '2026-01-12' }];
    if (path === '/api/public-content') data = [
      { type: 'principal_message', title: 'Welcome', body: 'Our school community', published: true },
      { type: 'event', title: 'Draft event', published: false },
    ];
    return route.fulfill({ json: path === '/api/auth/me' ? { success: true, user } : { success: true, data } });
  });
  await page.goto(baseUrl + '/admin/public-website', { waitUntil: 'domcontentloaded' });
  await page.getByText('Edit homepage and visibility').click();
  await page.getByLabel('Headline, first line').fill('Explore together.');
  await page.getByLabel('Latest notice strip').uncheck();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await page.getByText(/Saved. Open the website/).waitFor();
  assert.deepEqual(changes, { homeTitle: 'Explore together.', homeHidden: ['banner'] });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: /Explore together/ }).waitFor();
  await page.getByText('Our school community').waitFor();
  assert.equal(await page.getByText('Draft event').count(), 0);
  assert.equal(await page.locator('.home-banner').count(), 0);
  await page.getByText('Science fair').click();
  await page.getByText('Visit the exhibition.').waitFor();
  await page.getByLabel('Open menu').click();
  await page.keyboard.press('Escape');
  await page.getByLabel('Open menu').waitFor();
  await page.mouse.move(1, 1);
  await page.locator('header button').blur();
  for (const width of [320,390,768,1051,1366]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'overflow at ' + width);
    assert.ok(await page.locator('.home-top nav a:visible, .home-top .home-button').evaluateAll(links =>
      links.every(link => link.offsetHeight <= 56)), 'single-line navigation at ' + width);
    if (process.env.UI_AUDIT_SCREENSHOTS && [390,1366].includes(width)) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({path: resolve(process.env.UI_AUDIT_SCREENSHOTS, 'school-' + width + '.png')});
    }
  }
  await page.close();
});
