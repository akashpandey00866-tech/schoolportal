const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = '';
const TEST_DB_FILE = path.join(os.tmpdir(), `schoolportal_phase0_cache_${process.pid}_${Date.now()}.json`);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const app = require('../src/server');
const runSeed = require('../src/scripts/seed');
const { db, COLLECTIONS } = require('../src/config/firebase');
const { clearCache } = require('../src/middleware/responseCacheMiddleware');

let server;
let baseUrl;
let ownerToken;
let teacherToken;
let studentToken;

async function login(identifier) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password: 'password123' }),
  });
  const body = await res.json();
  assert.strictEqual(res.status, 200, `login failed for ${identifier}`);
  return body.token;
}

async function request(pathname, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return res;
}

describe('Phase 0 cache isolation and route authorization', () => {
  before(async () => {
    await runSeed();
    clearCache();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
    ownerToken = await login('akashpandey00866@gmail.com');
    teacherToken = await login('ramesh.gupta@school.edu');
    studentToken = await login('ENR-2025-002');

    // Two records in the teacher's assigned class, only one in the assigned
    // section, plus a record in a completely different class.
    const attendance = db.collection(COLLECTIONS.ATTENDANCE);
    await attendance.doc('phase0_allowed').set({
      classId: 'class_10', sectionId: 'sec_10_A', date: '2026-01-05',
      records: [{ studentId: 'std_001', status: 'PRESENT', remarks: '' }],
    });
    await attendance.doc('phase0_other_section').set({
      classId: 'class_10', sectionId: 'sec_10_B', date: '2026-01-05',
      records: [{ studentId: 'std_002', status: 'ABSENT', remarks: '' }],
    });
    await attendance.doc('phase0_other_class').set({
      classId: 'class_other', sectionId: 'sec_other', date: '2026-01-05',
      records: [{ studentId: 'std_003', status: 'PRESENT', remarks: '' }],
    });
  });

  after(async () => {
    clearCache();
    if (server) await new Promise((resolve) => server.close(resolve));
    if (fs.existsSync(TEST_DB_FILE)) fs.unlinkSync(TEST_DB_FILE);
  });

  test('private cached responses cannot bypass authentication or cross user isolation', async () => {
    clearCache();
    for (const endpoint of ['/api/settings', '/api/accounts/student-fees']) {
      const primed = await request(endpoint, { token: ownerToken });
      assert.strictEqual(primed.status, 200, `${endpoint} should be readable by the owner`);
      assert.strictEqual(primed.headers.get('cache-control'), 'no-store');
      assert.notStrictEqual(primed.headers.get('x-cache'), 'HIT');

      const anonymous = await request(endpoint);
      assert.strictEqual(anonymous.status, 401, `${endpoint} must require auth after a private 200`);
      assert.strictEqual(anonymous.headers.get('cache-control'), 'no-store');
      assert.notStrictEqual(anonymous.headers.get('x-cache'), 'HIT');
    }

    const ownerFees = await (await request('/api/accounts/student-fees', { token: ownerToken })).json();
    const studentRes = await request('/api/accounts/student-fees', { token: studentToken });
    assert.strictEqual(studentRes.status, 200);
    const studentFees = await studentRes.json();
    assert.ok(studentFees.data.length < ownerFees.data.length, 'student response must not reuse the owner response');
    assert.ok(studentFees.data.every((fee) => String(fee.studentId) === 'std_002'));
  });

  test('only curated public reads use shared caching', async () => {
    clearCache();
    const first = await request('/api/public');
    assert.strictEqual(first.status, 200);
    assert.match(first.headers.get('cache-control') || '', /^public, max-age=/);
    const second = await request('/api/public');
    assert.strictEqual(second.status, 200);
    assert.strictEqual(second.headers.get('x-cache'), 'HIT');

    const authMe = await request('/api/auth/me', { token: ownerToken });
    assert.strictEqual(authMe.status, 200);
    assert.strictEqual(authMe.headers.get('cache-control'), 'no-store');
  });

  test('teachers cannot use student financial aliases; students retain self access', async () => {
    const cases = [
      ['GET', '/api/students/me/fees'],
      ['GET', '/api/students/me/fees/fee_any'],
      ['GET', '/api/students/me/payments'],
      ['GET', '/api/students/me/payments/pay_any'],
      ['GET', '/api/students/me/receipts/REC-ANY'],
      ['GET', '/api/students/me/razorpay/config'],
      ['POST', '/api/students/me/razorpay/orders'],
      ['POST', '/api/students/me/razorpay/verify'],
    ];
    for (const [method, endpoint] of cases) {
      const res = await request(endpoint, { token: teacherToken, method, body: method === 'POST' ? {} : undefined });
      assert.strictEqual(res.status, 403, `${method} ${endpoint} must reject teachers`);
    }

    const studentRes = await request('/api/students/me/fees', { token: studentToken });
    assert.strictEqual(studentRes.status, 200);
    const body = await studentRes.json();
    assert.ok(body.data.every((fee) => String(fee.studentId) === 'std_002'));
  });

  test('teacher attendance list and history are limited to assigned class/section pairs', async () => {
    const listRes = await request('/api/attendance', { token: teacherToken });
    assert.strictEqual(listRes.status, 200);
    const list = await listRes.json();
    assert.ok(list.data.length > 0, 'assigned attendance should remain accessible');
    assert.ok(list.data.every((row) => row.classId === 'class_10' && row.sectionId === 'sec_10_A'));
    assert.ok(!list.data.some((row) => row.id === 'phase0_other_section' || row.id === 'phase0_other_class'));

    const wrongSection = await request('/api/attendance?classId=class_10&sectionId=sec_10_B', { token: teacherToken });
    assert.strictEqual(wrongSection.status, 403);
    const wrongClass = await request('/api/attendance?classId=class_other', { token: teacherToken });
    assert.strictEqual(wrongClass.status, 403);

    const history = await request('/api/attendance/history?classId=class_10&sectionId=sec_10_B&date=2026-01-05', { token: teacherToken });
    assert.strictEqual(history.status, 403);
    const report = await request('/api/attendance/reports?type=daily&classId=class_10&sectionId=sec_10_B&fromDate=2026-01-01&toDate=2026-01-31', { token: teacherToken });
    assert.strictEqual(report.status, 403);
    const write = await request('/api/attendance', {
      token: teacherToken,
      method: 'POST',
      body: { classId: 'class_10', sectionId: 'sec_10_B', date: '2026-01-06', records: [{ studentId: 'std_001', status: 'PRESENT' }] },
    });
    assert.strictEqual(write.status, 403);
  });

  test('teacher attendance export contains only assigned class/section records', async () => {
    const res = await request('/api/attendance/export/excel', { token: teacherToken });
    assert.strictEqual(res.status, 200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await res.arrayBuffer());
    const sheet = workbook.worksheets[0];
    const exported = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) exported.push({ classId: row.getCell(2).value, sectionId: row.getCell(3).value });
    });
    assert.ok(exported.length > 0);
    assert.ok(exported.every((row) => row.classId === 'class_10' && row.sectionId === 'sec_10_A'));
  });
});
