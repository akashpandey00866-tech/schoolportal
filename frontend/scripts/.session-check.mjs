import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';

// Fixtures are created only in an isolated in-memory MongoDB instance.
const tempDir = mkdtempSync(join(process.cwd(), '.attendance-browser-test-'));
process.env.TMP = tempDir;
process.env.TEMP = tempDir;
process.env.TMPDIR = tempDir;
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = '';
process.env.LOCAL_DB_FILE = join(tempDir, 'test-data.json');
process.env.FIREBASE_ALLOW_LIVE_IN_TESTS = 'false';
process.env.CORS_ORIGIN = 'http://127.0.0.1:5198';
process.env.MONGODB_DB_NAME = 'schoolportal_test_browser';
process.env.MONGOMS_DOWNLOAD_DIR = resolve('../backend/node_modules/.cache/mongodb-memory-server');
const require = createRequire(import.meta.url);
let server, vite, browser, mongo, disconnectMongoDB;

async function main() {
  const apiPlaceholder = 'http://127.0.0.1:5099/api';
  const buildDir = join(tempDir, 'dist');
  const build = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', '--outDir', buildDir], {
    cwd: process.cwd(), env: { ...process.env, VITE_API_BASE_URL: apiPlaceholder }, stdio: 'inherit',
  });
  const buildCode = await new Promise((resolveBuild, reject) => { build.once('error', reject); build.once('exit', code => resolveBuild(code)); });
  if (buildCode !== 0) throw new Error('Isolated frontend build failed');
  console.log('Isolated frontend build completed');
  const { MongoMemoryServer } = require('../../backend/node_modules/mongodb-memory-server');
  mkdirSync(join(tempDir, 'database'));
  mongo = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1', dbPath: join(tempDir, 'database') } });
  process.env.MONGODB_URI = mongo.getUri();
  const app = require('../../backend/src/server');
  const database = require('../../backend/src/config/database');
  disconnectMongoDB = database.disconnectMongoDB;
  if (!await database.connectMongoDB()) throw new Error('Isolated browser database could not connect');
  const bcrypt = require('../../backend/node_modules/bcryptjs');
  const { User } = require('../../backend/src/models/User');
  const Teacher = require('../../backend/src/models/Teacher');
  const Student = require('../../backend/src/models/Student');
  const ClassModel = require('../../backend/src/models/Class');
  const Section = require('../../backend/src/models/Section');
  const AcademicSession = require('../../backend/src/models/AcademicSession');
  const Attendance = require('../../backend/src/models/Attendance');
  const classDoc = await ClassModel.create({ name: 'Test Class', gradeLevel: 10 });
  await ClassModel.create({ name: 'Unassigned Class', gradeLevel: 11 });
  const section = await Section.create({ name: 'A', classId: classDoc._id });
  const otherSection = await Section.create({ name: 'B', classId: classDoc._id });
  const sessionDoc = await AcademicSession.create({ name: 'Browser Test Session', isActive: true });
  const otherSession = await AcademicSession.create({ name: 'Previous Test Session', isActive: false });
  const passwordHash = await bcrypt.hash('password123', 10);
  const admin = await User.create({ email: 'akashpandey00866@gmail.com', fullName: 'Test Admin', role: 'super_admin', isOwner: true, isActive: true, passwordHash, portalAccess: ['admin', 'teacher', 'student'] });
  const teacherUser = await User.create({ email: 'ramesh.gupta@school.edu', fullName: 'Test Teacher', role: 'teacher', isActive: true, passwordHash, portalAccess: ['teacher'] });
  const teacher = await Teacher.create({ userId: teacherUser._id, employeeCode: 'TEST-TEACHER', fullName: teacherUser.fullName, email: teacherUser.email, assignedClasses: [{ classId: classDoc._id, sectionId: section._id }] });
  teacherUser.teacherId = teacher._id; await teacherUser.save();
  const student = await Student.create({ enrollmentNumber: 'TEST-001', rollNumber: '1', fullName: 'Test Student', email: 'aarav.verma@student.internal', classId: classDoc._id, sectionId: section._id, sessionId: sessionDoc._id });
  const otherSessionStudent = await Student.create({ enrollmentNumber: 'OTHER-SESSION', rollNumber: '2', fullName: 'Other Session Student', email: 'other-session@example.test', classId: classDoc._id, sectionId: section._id, sessionId: otherSession._id });
  await Student.create({ enrollmentNumber: 'OTHER-SECTION', rollNumber: '3', fullName: 'Other Section Student', email: 'other-section@example.test', classId: classDoc._id, sectionId: otherSection._id, sessionId: sessionDoc._id });
  await User.create({ email: student.email, fullName: student.fullName, role: 'student', isActive: true, studentId: student._id, passwordHash, portalAccess: ['student'] });
  const todayKey = new Date().toLocaleDateString('en-CA');
  await Attendance.create({ classId: classDoc._id, sectionId: section._id, sessionId: sessionDoc._id, date: todayKey, markedBy: admin._id, records: [{ studentId: student._id, status: 'PRESENT' }] });
  const AuditLog = require('../../backend/src/models/AuditLog');
  const savedAttendance = await Attendance.findOne({ classId: classDoc._id });
  await AuditLog.create({ auditId: 'audit-session-test', action: 'MARK_ATTENDANCE', module: 'attendance', entityId: String(savedAttendance._id), recordReference: String(classDoc._id) + ':' + todayKey, actorName: 'Test Admin', newValues: { classId: String(classDoc._id), sectionId: String(section._id), date: todayKey } });
  server = await new Promise(resolveServer => {
    const instance = app.listen(0, '127.0.0.1', () => resolveServer(instance));
  });
  console.log('Temporary backend started');
  const apiBase = `http://127.0.0.1:${server.address().port}/api`;
  const frontendPort = 5198;
  const frontendBase = `http://127.0.0.1:${frontendPort}`;
  vite = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'preview', '--outDir', buildDir, '--host', '127.0.0.1', '--port', String(frontendPort), '--strictPort'], {
    cwd: process.cwd(), env: { ...process.env, VITE_API_BASE_URL: apiBase }, stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(frontendBase, { signal: AbortSignal.timeout(2000) })).ok) break; } catch (_) {}
    if (vite.exitCode !== null) throw new Error('Vite server exited before startup');
    await new Promise(resolveWait => setTimeout(resolveWait, 200));
    if (attempt === 99) throw new Error('Vite server did not start');
  }
  console.log('Frontend server started');
  browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, timeout: 15000 });
  console.log('Headless Chrome started');
  const roles = [
    { role: 'admin', identifier: 'akashpandey00866@gmail.com', path: '/admin/attendance', heading: 'Admin Attendance Dashboard' },
    { role: 'teacher', identifier: 'ramesh.gupta@school.edu', path: '/teacher/attendance', heading: 'Attendance Dashboard' },
    { role: 'student', identifier: 'aarav.verma@student.internal', path: '/student/attendance', heading: 'My Attendance' },
  ];
  const errors = [];
  const screenshotPhase = process.env.ATTENDANCE_SCREENSHOT_PHASE;
  const screenshotDir = screenshotPhase ? resolve('attendance-screenshots', screenshotPhase) : null;
  if (screenshotDir) mkdirSync(screenshotDir, { recursive: true });
  const selectedRoles = process.argv.includes('--admin-only') ? roles.slice(0, 1) : process.argv.includes('--teacher-only') ? roles.filter(role => role.role === 'teacher') : roles;
  for (const role of selectedRoles) {
    console.log(`Testing ${role.role} login`);
    const response = await fetch(`${apiBase}/auth/login`, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: role.identifier, password: 'password123' }) });
    const session = await response.json();
    if (!response.ok || !session.token) throw new Error(`${role.role} fixture login failed`);
    console.log(`${role.role} fixture login passed`);
    if (role.role === 'teacher') {
      const rosterUrl = new URL(`${apiBase}/attendance/students`);
      rosterUrl.search = new URLSearchParams({ classId: String(classDoc._id), sectionId: String(section._id), sessionId: String(sessionDoc._id) }).toString();
      const rosterResponse = await fetch(rosterUrl, { headers: { Authorization: `Bearer ${session.token}` } });
      const roster = await rosterResponse.json();
      if (!rosterResponse.ok || roster.data?.length !== 1 || roster.data[0].enrollmentNumber !== 'TEST-001') throw new Error('Class/section/session roster did not return the expected enrollment number');
      rosterUrl.searchParams.set('sessionId', String(otherSession._id));
      const otherRosterResponse = await fetch(rosterUrl, { headers: { Authorization: `Bearer ${session.token}` } });
      const otherRoster = await otherRosterResponse.json();
      if (!otherRosterResponse.ok || otherRoster.data?.length !== 1 || otherRoster.data[0].enrollmentNumber !== 'OTHER-SESSION') throw new Error('Session-specific roster returned incorrect students');
      rosterUrl.searchParams.set('sectionId', String(otherSection._id));
      const denied = await fetch(rosterUrl, { headers: { Authorization: `Bearer ${session.token}` } });
      if (denied.status !== 403) throw new Error('Teacher could access an unassigned section');
      console.log('Verified class, section, session and enrollment against isolated MongoDB');
    }
    for (const width of (process.argv.includes('--admin-only') ? [375] : [375, 768, 1440])) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      console.log(`Opening ${role.role} at ${width}px`);
      await context.route('**/*', async route => {
        const url = route.request().url();
        try {
          if (url.startsWith(apiPlaceholder)) return await route.fulfill({ response: await route.fetch({ url: apiBase + url.slice(apiPlaceholder.length) }) });
          return await (url.startsWith(frontendBase) || url.startsWith('data:') ? route.continue() : route.abort());
        } catch (error) {
          if (!/disposed|closed/i.test(error.message)) errors.push(`Request routing failed: ${error.message}`);
        }
      });
      await context.addInitScript(({ token, user, portal }) => {
        localStorage.setItem('token', token);
        localStorage.setItem('user', JSON.stringify(user));
        localStorage.setItem('active_portal', portal);
      }, { token: session.token, user: session.user, portal: role.role });
      const page = await context.newPage();
      page.on('response', response => { if (response.url().startsWith(apiPlaceholder) && response.status() >= 400) console.error(`${response.status()} ${response.url()}`); });
      page.on('requestfailed', request => { if (request.url().startsWith(apiPlaceholder)) console.error(`API request failed: ${request.url()} ${request.failure()?.errorText}`); });
      page.on('pageerror', error => errors.push(`${role.role} ${width}px: ${error.message}`));
      await page.goto(`${frontendBase}${role.path}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      console.log(`Loaded ${role.role} at ${width}px`);
      try {
        await page.getByText(role.heading, { exact: false }).first().waitFor({ timeout: 30000 });
        await page.waitForTimeout(1200);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        if (overflow) errors.push(`${role.role} ${width}px: page overflows horizontally`);
        if (['after', 'mobile-reference'].includes(screenshotPhase) && role.role !== 'teacher') {
          const theme = await page.locator('.attendance-module').evaluate(element => ({ background: getComputedStyle(element).backgroundColor, font: getComputedStyle(element).fontFamily }));
          const expectedBackground = width <= 640 ? 'rgb(8, 13, 16)' : 'rgb(241, 245, 249)';
          if (theme.background !== expectedBackground || !theme.font.includes('Inter')) throw new Error(`Attendance theme not applied: ${JSON.stringify(theme)}`);
          const radius = await page.locator('.att-metric').first().evaluate(element => getComputedStyle(element).borderRadius);
          if (radius !== '16px') throw new Error(`Attendance card radius is ${radius}, expected 16px`);
        }
        if (role.role === 'admin') {
          const sessionSelect = page.locator('.att-filter-grid select').nth(2);
          await sessionSelect.locator('option').filter({ hasText: 'Browser Test Session' }).waitFor({ state: 'attached', timeout: 15000 });
          const labels = await sessionSelect.locator('option').allTextContents();
          if (!labels.includes('Browser Test Session') || !labels.includes('Previous Test Session')) throw Error('Database session names are missing');
          if (labels.some(label => /^[0-9a-f]{24}$/i.test(label))) throw Error('A raw session identifier is displayed');
          await sessionSelect.selectOption({ label: 'Previous Test Session' });
          await page.getByText('No attendance data available for these charts.').waitFor({ timeout: 15000 });
          await sessionSelect.selectOption({ label: 'Browser Test Session' });
          await page.getByRole('heading', { name: 'Attendance trend' }).waitFor({ timeout: 15000 });
          await sessionSelect.selectOption('');
          const auditRow = page.locator('tr').filter({ hasText: 'Attendance saved' });
          await auditRow.waitFor({ timeout: 15000 });
          const recordCell = await auditRow.locator('td').nth(3).innerText();
          if (!recordCell.includes('Test Class') || !recordCell.includes('A') || recordCell.includes(String(classDoc._id))) throw Error('Audit record is not readable: ' + recordCell);
          console.log('Verified readable attendance audit record');
          console.log('Verified session names and attendance filtering against isolated database');
        }
        if (role.role === 'student') await page.locator('.att-history [data-label="Status"]').first().waitFor({ timeout: 15000 });
        if (role.role === 'student') {
          const details = page.getByRole('region', { name: 'Student enrollment details' });
          await details.getByText('TEST-001', { exact: true }).waitFor({ timeout: 15000 });
          const text = await details.innerText();
          for (const expected of ['Test Class', 'A', 'Browser Test Session', 'TEST-001']) if (!text.includes(expected)) throw new Error(`Student profile is missing ${expected}`);
        }
        if (width <= 640 && !(await page.getByRole('navigation', { name: 'Attendance navigation' }).isVisible())) throw new Error('Mobile attendance navigation is not visible');
        console.log(`Checked ${role.role} dashboard at ${width}px`);
        if (screenshotDir && role.role !== 'teacher' && [375, 1440].includes(width)) await page.screenshot({ path: join(screenshotDir, `${role.role}-${width}.png`), fullPage: true, timeout: 90000 });
        if (role.role === 'student' && width <= 640) {
          await page.getByRole('navigation', { name: 'Attendance navigation' }).getByRole('link', { name: 'Calendar' }).click();
          if (!page.url().endsWith('#attendance-calendar')) throw new Error('Mobile calendar navigation did not open its target');
          await page.locator('#workspace').evaluate(element => { element.scrollTop = 0; });
        }
        if (role.role === 'admin') {
          await page.getByText('Recorded by another user', { exact: true }).waitFor({ timeout: 15000 });
          await page.goto(`${frontendBase}/admin/attendance/reports`, { waitUntil: 'domcontentloaded' });
          await page.getByText('Admin Attendance Reports', { exact: false }).first().waitFor({ timeout: 30000 });
          if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error('Admin reports page overflows horizontally');
          if (width === 1440) {
            await page.getByRole('button', { name: 'Generate', exact: true }).click();
            await page.getByRole('heading', { name: 'Report results' }).waitFor({ timeout: 15000 });
            for (const format of ['CSV', 'PDF']) {
              const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
              await page.getByRole('button', { name: `Download ${format}` }).click();
              const download = await downloadPromise;
              if (!download.suggestedFilename().toLowerCase().endsWith(`.${format.toLowerCase()}`)) throw new Error(`${format} download has the wrong extension`);
              const contents = readFileSync(await download.path());
              if (format === 'PDF' && contents.subarray(0, 5).toString() !== '%PDF-') throw new Error('PDF download does not contain a PDF document');
              if (format === 'CSV' && !contents.toString('utf8').toLowerCase().includes('date')) throw new Error('CSV download does not contain report data');
            }
            console.log('Checked admin report generation and CSV/PDF downloads');
          }
        }
        if (role.role === 'teacher') {
          await page.goto(`${frontendBase}/teacher/attendance/mark`, { waitUntil: 'domcontentloaded' });
          await page.getByText('Mark Attendance', { exact: false }).first().waitFor({ timeout: 30000 });
          if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error('Teacher marking page overflows horizontally');
          if (await page.locator('#attendance-form select').nth(1).locator('option').filter({ hasText: 'Unassigned Class' }).count()) throw new Error('Unassigned class appeared in teacher selector');
          await page.locator('#attendance-form select').nth(1).selectOption({ label: 'Test Class (Grade 10)' });
          await page.locator('#attendance-form select').nth(2).selectOption({ label: 'A' }, { timeout: 15000 });
          const studentRow = page.getByRole('row').filter({ hasText: 'Test Student' });
          await studentRow.waitFor({ timeout: 15000 });
          if (!(await studentRow.innerText()).includes('TEST-001')) throw new Error('Expected enrollment number was not displayed');
          if (await page.getByText('Other Session Student', { exact: true }).count() || await page.getByText('Other Section Student', { exact: true }).count()) throw new Error('Roster includes a student outside the selected session or section');
          if (['after', 'mobile-reference'].includes(screenshotPhase)) {
            const buttonColor = await page.locator('.att-savebar .att-btn-primary').evaluate(element => getComputedStyle(element).backgroundColor);
            const expectedButton = width <= 640 ? 'rgb(71, 235, 189)' : 'rgb(37, 99, 235)';
            if (buttonColor !== expectedButton) throw new Error(`Save button color is ${buttonColor}`);
          }
          if (screenshotDir && [375, 1440].includes(width)) await page.screenshot({ path: join(screenshotDir, `teacher-${width}.png`), fullPage: true, timeout: 90000 });
          if (width === 1440) {
          await page.locator('#attendance-form select').nth(0).selectOption({ label: 'Previous Test Session' });
          await page.getByText('Other Session Student', { exact: true }).waitFor({ timeout: 15000 });
          await page.getByText(/Students promoted since this session may not appear/).waitFor({ timeout: 15000 });
          await page.getByText(/different or unspecified session/).first().waitFor({ timeout: 15000 });
          if (await page.getByRole('button', { name: /Update Attendance|Save Attendance/ }).isEnabled()) throw new Error('Save remained enabled during a session conflict');
          if (await page.locator('.att-status[aria-pressed="true"]').count()) throw new Error('A status was shown as selected despite the session conflict');
          await page.locator('#attendance-form select').nth(0).selectOption({ label: 'Browser Test Session' });
          await studentRow.waitFor({ timeout: 15000 });
          const search = page.getByPlaceholder('Search name or roll...');
          await search.fill('not-a-student');
          if (await studentRow.count()) throw new Error('Student search failed to filter an unrelated query');
          await search.fill('1');
          await studentRow.waitFor({ timeout: 5000 });
          await search.clear();
          await studentRow.getByRole('button', { name: 'Absent', exact: true }).click();
          await page.getByRole('button', { name: /Update Attendance|Save Attendance/ }).click();
          await page.getByText(/Attendance (saved|updated) successfully/).first().waitFor({ timeout: 15000 });
          const stored = await Attendance.findOne({ classId: classDoc._id, sectionId: section._id, date: todayKey });
          if (stored?.records?.[0]?.status !== 'ABSENT') throw new Error('Attendance save did not persist the selected status');
          const duplicateRoute = `${apiPlaceholder}/attendance?*`;
          await page.route(duplicateRoute, async route => {
            const response = await route.fetch({ url: apiBase + route.request().url().slice(apiPlaceholder.length) });
            const body = await response.json();
            if (body.data?.length) { body.data = [body.data[0], body.data[0]]; body.pagination = { ...body.pagination, total: 2 }; }
            await route.fulfill({ response, json: body });
          });
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.locator('#attendance-form select').nth(1).selectOption({ label: 'Test Class (Grade 10)' });
          await page.locator('#attendance-form select').nth(2).selectOption({ label: 'A' }, { timeout: 15000 });
          await page.getByText(/Multiple attendance records exist/).first().waitFor({ timeout: 15000 });
          if (await page.getByRole('button', { name: /Update Attendance|Save Attendance/ }).isEnabled()) throw new Error('Save remained enabled for duplicate attendance records');
          if (await page.locator('.att-status[aria-pressed="true"]').count()) throw new Error('A status was shown as selected for duplicate attendance records');
          await page.unroute(duplicateRoute);
          console.log('Checked simulated duplicate attendance records cannot be overwritten');
          stored.records.push({ studentId: otherSessionStudent._id, status: 'PRESENT' });
          await stored.save();
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.locator('#attendance-form select').nth(1).selectOption({ label: 'Test Class (Grade 10)' });
          await page.locator('#attendance-form select').nth(2).selectOption({ label: 'A' }, { timeout: 15000 });
          await page.getByText(/existing attendance includes students missing from the current roster/).first().waitFor({ timeout: 15000 });
          if (await page.getByRole('button', { name: /Update Attendance|Save Attendance/ }).isEnabled()) throw new Error('Save remained enabled with recorded students missing from the roster');
          stored.records = stored.records.filter(record => String(record.studentId) !== String(otherSessionStudent._id));
          await stored.save();
          console.log('Checked existing attendance is protected when a recorded student is missing from the roster');
          await AcademicSession.updateMany({}, { $set: { isActive: false } });
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.locator('#attendance-form select').nth(0).locator('option').filter({ hasText: 'Browser Test Session' }).waitFor({ timeout: 15000, state: 'attached' });
          if (await page.locator('#attendance-form select').nth(0).inputValue()) throw new Error('A session was auto-selected when no session was active');
          await AcademicSession.updateMany({}, { $set: { isActive: true } });
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.locator('#attendance-form select').nth(0).locator('option').filter({ hasText: 'Previous Test Session' }).waitFor({ timeout: 15000, state: 'attached' });
          if (await page.locator('#attendance-form select').nth(0).inputValue()) throw new Error('A session was auto-selected when multiple sessions were active');
          await AcademicSession.updateMany({}, { $set: { isActive: false } });
          await AcademicSession.findByIdAndUpdate(sessionDoc._id, { isActive: true });
          console.log('Checked missing and ambiguous active sessions require an explicit selection');
          console.log('Checked teacher attendance editing and database save');
          }
        }
        if (width === 1440 && role.role === 'student') {
          await page.getByText('Your attendance is below 75% for the selected period.').waitFor({ timeout: 15000 });
          await page.getByRole('button', { name: 'Last month' }).click();
          await page.getByText('No attendance records found for the selected filters.').first().waitFor({ timeout: 15000 });
          await page.getByRole('button', { name: 'Month', exact: true }).click();
          await page.getByText('Your attendance is below 75% for the selected period.').waitFor({ timeout: 15000 });
          console.log('Checked student attendance update and low-attendance alert');
        }
      } catch (error) {
        const pageText = (await page.locator('body').innerText()).slice(0, 2500).replace(/\s+/g, ' ');
        const detail = `${role.role} ${width}px: ${error.message.split('\n')[0]}; URL ${page.url()}; page: ${pageText}`;
        console.error(detail);
        errors.push(detail);
      }
      await context.close();
    }
  }
  if (errors.length) throw new Error(errors.join('\n'));
}

try { await main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
finally {
  if (browser) await browser.close();
  if (vite && vite.exitCode === null) {
    const stopped = new Promise(resolveExit => vite.once('exit', resolveExit));
    vite.kill();
    await Promise.race([stopped, new Promise(resolveWait => setTimeout(resolveWait, 5000))]);
  }
  if (server) await new Promise(resolveClose => server.close(resolveClose));
  if (disconnectMongoDB) await disconnectMongoDB();
  if (mongo) await mongo.stop();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 500 });
  } catch (error) {
    if (error.code !== 'EPERM' && error.code !== 'EBUSY') throw error;
    // Windows can keep Node's temporary compile-cache files open until this
    // process exits. A hidden helper removes only this exact test directory.
    const cleanup = spawn(process.execPath, [resolve('scripts/cleanup-attendance-test.mjs'), tempDir, String(process.pid)], { cwd: process.cwd(), detached: true, stdio: 'ignore', windowsHide: true });
    cleanup.unref();
    console.log('Temporary test directory scheduled for cleanup after process exit.');
  }
}
