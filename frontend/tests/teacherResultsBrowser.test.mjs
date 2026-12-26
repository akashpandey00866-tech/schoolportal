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

test('changing class loads that class subject, students and marks', async () => {
  const page = await browser.newPage();
  const user = { uid: 'teacher', role: 'teacher', fullName: 'Test Teacher', portalAccess: ['teacher'] };
  await page.addInitScript(user => { localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'teacher'); }, user);
  const requests = [];
  await page.route('http://127.0.0.1:5099/api/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let data = [];
    if (path === '/api/classes') data = [{ id: 'c1', name: 'Class One', sectionsList: [] }, { id: 'c2', name: 'Class Two', sectionsList: [] }];
    else if (path === '/api/subjects') data = [{ id: 's1', classId: 'c1', name: 'Math One' }, { id: 's2', classId: 'c2', name: 'Math Two' }];
    else if (path === '/api/sessions') data = [{ id: 'term', name: 'Current', isActive: true }];
    else if (path === '/api/attendance/assigned-classes') data = [{ classId: 'c1', subjectId: 's1' }, { classId: 'c2', subjectId: 's2' }];
    else if (path === '/api/students') data = url.searchParams.get('classId') === 'c1' ? [{ id: 'a', fullName: 'Student Alpha', enrollmentNumber: 'A' }] : [{ id: 'b', fullName: 'Student Beta', enrollmentNumber: 'B' }];
    else if (path === '/api/marks') { requests.push([url.searchParams.get('classId'), url.searchParams.get('subjectId')]); data = []; }
    else if (path === '/api/results') data = url.searchParams.get('classId') === 'c1'
      ? [{ id: 'r1', studentId: 'a', studentName: 'Student Alpha', workflowStatus: 'DRAFT', subjectRestricted: true, subjectResults: [{ subjectId: 's1', subjectName: 'Math One', obtainedTotal: 20, maxTotal: 100 }] }]
      : [{ id: 'r2', studentId: 'b', studentName: 'Student Beta', workflowStatus: 'DRAFT', subjectRestricted: true, subjectResults: [{ subjectId: 's2', subjectName: 'Math Two', obtainedTotal: 60, maxTotal: 100 }] }];
    else if (path === '/api/settings') data = {};
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
  try {
    await page.goto(`${baseUrl}/teacher/marks-entry`);
    await page.getByText('Student Alpha').waitFor();
    assert.equal(await page.locator('#marks-subject').inputValue(), 's1');
    await page.locator('#marks-class').selectOption('c2');
    await page.getByText('Student Beta').waitFor();
    assert.equal(await page.locator('#marks-subject').inputValue(), 's2');
    assert.equal(await page.getByText('Student Alpha').count(), 0);
    assert.ok(requests.some(([classId, subjectId]) => classId === 'c2' && subjectId === 's2'));
    assert.ok(!requests.some(([classId, subjectId]) => classId === 'c2' && subjectId === 's1'));
    await page.goto(`${baseUrl}/teacher/results`);
    await page.getByText('Student Alpha').waitFor();
    await page.getByText('Math One: 20 / 100').waitFor();
    assert.equal(await page.getByTitle('Preview Marksheet').isDisabled(), true);
    await page.locator('main select').first().selectOption('c2');
    await page.getByText('Student Beta').waitFor();
    assert.equal(await page.getByText('Student Alpha').count(), 0);
  } finally { await page.close(); }
});
