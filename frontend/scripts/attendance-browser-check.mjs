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
  await Section.create({ name: 'B', classId: classDoc._id });
  const sessionDoc = await AcademicSession.create({ name: 'Browser Test Session', isActive: true });
  const passwordHash = await bcrypt.hash('password123', 10);
  const admin = await User.create({ email: 'akashpandey00866@gmail.com', fullName: 'Test Admin', role: 'super_admin', isOwner: true, isActive: true, passwordHash, portalAccess: ['admin', 'teacher', 'student'] });
  const teacherUser = await User.create({ email: 'ramesh.gupta@school.edu', fullName: 'Test Teacher', role: 'teacher', isActive: true, passwordHash, portalAccess: ['teacher'] });
  const teacher = await Teacher.create({ userId: teacherUser._id, employeeCode: 'TEST-TEACHER', fullName: teacherUser.fullName, email: teacherUser.email, assignedClasses: [{ classId: classDoc._id, sectionId: section._id }] });
  teacherUser.teacherId = teacher._id; await teacherUser.save();
  const student = await Student.create({ enrollmentNumber: 'TEST-001', rollNumber: '1', fullName: 'Test Student', email: 'aarav.verma@student.internal', classId: classDoc._id, sectionId: section._id, sessionId: sessionDoc._id });
  await User.create({ email: student.email, fullName: student.fullName, role: 'student', isActive: true, studentId: student._id, passwordHash, portalAccess: ['student'] });
  await Attendance.create({ classId: classDoc._id, sectionId: section._id, sessionId: sessionDoc._id, date: new Date().toLocaleDateString('en-CA'), markedBy: admin._id, records: [{ studentId: student._id, status: 'PRESENT' }] });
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
  for (const role of (process.argv.includes('--admin-only') ? roles.slice(0, 1) : roles)) {
    console.log(`Testing ${role.role} login`);
    const response = await fetch(`${apiBase}/auth/login`, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: role.identifier, password: 'password123' }) });
    const session = await response.json();
    if (!response.ok || !session.token) throw new Error(`${role.role} fixture login failed`);
    console.log(`${role.role} fixture login passed`);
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
        console.log(`Checked ${role.role} dashboard at ${width}px`);
        if (screenshotDir && role.role !== 'teacher' && [375, 1440].includes(width)) await page.screenshot({ path: join(screenshotDir, `${role.role}-${width}.png`), fullPage: true });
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
          if (screenshotDir && [375, 1440].includes(width)) await page.screenshot({ path: join(screenshotDir, `teacher-${width}.png`), fullPage: true });
          if (width === 1440) {
          const search = page.getByPlaceholder('Search name or roll...');
          await search.fill('not-a-student');
          if (await studentRow.count()) throw new Error('Student search failed to filter an unrelated query');
          await search.fill('1');
          await studentRow.waitFor({ timeout: 5000 });
          await search.clear();
          await studentRow.getByRole('button', { name: 'Absent', exact: true }).click();
          await page.getByRole('button', { name: /Update Attendance|Save Attendance/ }).click();
          await page.getByText(/Attendance (saved|updated) successfully/).first().waitFor({ timeout: 15000 });
          const stored = await Attendance.findOne({ classId: classDoc._id, sectionId: section._id });
          if (stored?.records?.[0]?.status !== 'ABSENT') throw new Error('Attendance save did not persist the selected status');
          console.log('Checked teacher attendance editing and database save');
          }
        }
        if (width === 1440 && role.role === 'student') {
          await page.getByText('Your attendance is below 75% for the selected period.').waitFor({ timeout: 15000 });
          await page.getByRole('button', { name: 'LastMonth' }).click();
          await page.getByText('No attendance records found for the selected filters.').waitFor({ timeout: 15000 });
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
