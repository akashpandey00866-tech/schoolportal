import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

let vite, browser, baseUrl;
before(async () => {
  process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5099/api';
  process.env.VITE_ENABLE_RAZORPAY = 'true';
  process.env.VITE_ACTIVITY_TRACKING_ENABLED = 'false';
  vite = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await vite.listen();
  baseUrl = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
});

test('academic history shows unavailable and error states without invented classes', async () => {
  const page = await browser.newPage();
  const user = { id: 'student-user', studentId: 'student-1', role: 'student', fullName: 'Test Student', portalAccess: ['student'] };
  await page.addInitScript(user => {
    localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'student');
  }, user);
  let failResults = false;
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/api/results' && failResults) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false }) });
    let data = {};
    if (pathname === '/api/students/me') data = { id: 'student-1', academicHistory: [] };
    else if (pathname === '/api/results') data = [{ id: 'unresolved', classId: '507f1f77bcf86cd799439011', sessionId: '507f1f77bcf86cd799439012', percentage: 80 }];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
  try {
    await page.goto(`${baseUrl}/student/history`);
    await page.getByText('No academic progression records are available.').waitFor();
    await page.getByText('Class unavailable Marksheet (Session unavailable)').waitFor();
    assert.equal(await page.getByText(/507f1f77/).count(), 0);
    assert.equal(await page.getByText(/Class 9|Class 10/).count(), 0);
    failResults = true;
    await page.reload();
    await page.getByText('Could not load marksheets.').waitFor();
    assert.equal(await page.getByText('No archived marksheets available.').count(), 0);
  } finally { await page.close(); }
});

test('student marksheet does not display unresolved class and session IDs as names', async () => {
  const page = await browser.newPage();
  const user = { id: 'student-user', studentId: 'student-1', role: 'student', fullName: 'Test Student', portalAccess: ['student'] };
  await page.addInitScript(user => {
    localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'student');
  }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    let data = {};
    if (path === '/api/students/me') data = { id: 'student-1', currentClassId: 'class_missing', currentSectionId: 'sec_missing' };
    if (path === '/api/results') data = [{ id: 'r1', studentName: 'Test Student', classId: 'class_missing', sectionId: 'sec_missing', sessionId: 'session_missing', subjectResults: [] }];
    if (path === '/api/attendance' || path === '/api/notifications') data = [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
  try {
    await page.goto(`${baseUrl}/student/marksheets`);
    const sheet = page.getByRole('article', { name: 'Academic marksheet' });
    await sheet.waitFor();
    for (const label of ['Class', 'Section', 'Session']) assert.match(await sheet.locator('div').filter({ has: page.getByText(label, { exact: true }) }).first().innerText(), /—/);
    assert.doesNotMatch(await sheet.innerText(), /class_missing|sec_missing|session_missing/);
  } finally { await page.close(); }
});
after(async () => { await browser?.close(); await vite?.close(); });

test('student cards open only their chosen page and preserve the existing actions', async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const user = { id: 'student-user', studentId: 'student-1', role: 'student', fullName: 'Test Student', portalAccess: ['student'] };
  let markedRead = false;
  await page.addInitScript(user => {
    localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'student');
  }, user);
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname === '/api/notifications/n1/read' && request.method() === 'PATCH') markedRead = true;
    let data = {};
    if (pathname === '/api/dashboard/stats') data = { feeSummary: { totalPayable: 100, totalPaid: 20, pendingBalance: 80 } };
    else if (pathname === '/api/students/me') data = { id: 'student-1', fullName: 'Test Student', className: '10', academicHistory: [{ classId: 'class-a', sessionId: 'session-a', className: 'Class 7', sectionName: 'B', sessionName: '2023-24', status: 'promoted' }] };
    else if (pathname === '/api/notifications') data = [{ id: 'n1', title: 'School notice', message: 'A new notice', isRead: markedRead }];
    else if (pathname === '/api/results') data = [{ id: 'r1', classId: 'class-a', sessionId: 'session-a', className: 'Class 7', sessionName: '2023-24', publishedAt: '2026-01-01', percentage: 95, overallStatus: 'PASS', subjectResults: [], grandTotalObtained: 95, grandTotalMax: 100 }];
    else if (pathname === '/api/attendance' || pathname === '/api/accounts/student-fees' || pathname === '/api/accounts/fee-payments') data = [];
    else if (pathname === '/api/accounts/razorpay/config') data = { configured: true, mode: 'test' };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
  try {
    await page.goto(`${baseUrl}/student`);
    const sections = ['Overview & Profile', 'Fee Details', 'Online Payments', 'My Attendance', 'My Marksheets', 'Academic History', 'Notifications'];
    await page.getByRole('navigation', { name: 'Student sections' }).waitFor();
    const links = page.getByRole('navigation', { name: 'Student sections' }).getByRole('link');
    assert.equal(await links.count(), sections.length);
    for (let i = 0; i < sections.length; i++) assert.match(await links.nth(i).innerText(), new RegExp(sections[i]));
    const boxes = await Promise.all(Array.from({ length: sections.length }, (_, i) => links.nth(i).boundingBox()));
    assert.equal(boxes[0].y, boxes[1].y);
    assert.equal(boxes[1].y, boxes[2].y);
    assert.ok(boxes[0].x < boxes[1].x && boxes[1].x < boxes[2].x);
    assert.ok(boxes[3].y > boxes[0].y);
    assert.equal(boxes[3].y, boxes[4].y);
    assert.equal(boxes[4].y, boxes[5].y);
    assert.equal(await page.getByText('95%').count(), 0);
    assert.equal(await page.getByText('School notice').count(), 0);
    for (const [name, path] of [['Fee Details', '/student/fees'], ['Online Payments', '/student/online-payments'], ['My Attendance', '/student/attendance'], ['Academic History', '/student/history']]) {
      await page.getByRole('navigation', { name: 'Student sections' }).getByRole('link', { name: new RegExp(name) }).click();
      await page.waitForURL(`**${path}`);
      assert.equal(await page.getByText('School notice').count(), 0);
      if (path === '/student/history') {
        await page.getByText(/Class 7.*Section B.*2023-24/).waitFor();
        assert.equal(await page.getByText(/Class 9/).count(), 0);
        assert.equal(await page.getByText(/Class 10/).count(), 0);
        assert.equal(await page.getByText(/Class 7 Marksheet \(2023-24\)/).count(), 1);
        assert.equal(await page.getByRole('button', { name: 'PDF' }).count(), 1);
      }
      await page.getByRole('link', { name: /Student dashboard/ }).click();
      await page.waitForURL('**/student');
    }
    await page.getByRole('link', { name: /Overview & Profile/ }).click();
    await page.getByText('₹80 due').waitFor();
    await page.getByRole('button', { name: 'Open student profile' }).click();
    assert.equal(await page.getByRole('button', { name: 'Close profile' }).count(), 1);
    await page.getByRole('button', { name: 'Close profile' }).click();
    assert.equal(await page.getByText('95%').count(), 0);
    await page.getByRole('link', { name: /Student dashboard/ }).click();
    await page.getByRole('link', { name: /My Marksheets/ }).click();
    await page.getByText('95%').waitFor();
    assert.equal(await page.getByRole('button', { name: /Download marksheet/ }).count(), 1);
    assert.equal(await page.getByRole('button', { name: 'Print', exact: true }).count(), 1);
    assert.equal(await page.getByRole('button', { name: /Open marksheet modal/ }).count(), 1);
    await page.getByRole('button', { name: /Open marksheet modal/ }).click();
    await page.getByRole('dialog', { name: 'Academic Marksheet Preview' }).waitFor();
    await page.getByRole('button', { name: 'Close dialog' }).click();
    assert.equal(await page.getByText('School notice').count(), 0);
    await page.getByRole('link', { name: /Student dashboard/ }).click();
    await page.getByRole('navigation', { name: 'Student sections' }).getByRole('link', { name: /Notifications/ }).click();
    await page.getByText('School notice').waitFor();
    await page.getByRole('button', { name: 'Mark read' }).click();
    assert.equal(markedRead, true);
    assert.equal(await page.getByText('95%').count(), 0);
    const dimensions = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth }));
    assert.ok(dimensions.width <= dimensions.viewport + 1, JSON.stringify(dimensions));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${baseUrl}/student`);
    await page.getByRole('navigation', { name: 'Student sections' }).waitFor();
    assert.equal(await page.getByRole('navigation', { name: 'Student sections' }).getByRole('link').count(), sections.length);
    assert.equal(await page.getByRole('complementary', { name: 'Portal navigation' }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  } finally { await page.close(); }
});
