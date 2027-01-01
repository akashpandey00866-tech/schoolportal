const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = '';
const testFile = path.join(os.tmpdir(), `salary_self_${process.pid}_${Date.now()}.json`);
process.env.LOCAL_DB_FILE = testFile;
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const config = require('../src/config/env');
const { db, COLLECTIONS } = require('../src/config/firebase');
const app = require('../src/server');
let server, base;
const token = uid => jwt.sign({ uid }, config.jwtSecret, {expiresIn:'5m'});
const headers = uid => ({ Authorization: `Bearer ${token(uid)}` });

before(async () => {
  await db.collection(COLLECTIONS.USERS).doc('teacher-one').set({ role: 'teacher', teacherId: 'teacher-1', isActive: true, portalAccess: ['teacher'] });
  await db.collection(COLLECTIONS.USERS).doc('teacher-two').set({ role: 'teacher', teacherId: 'teacher-2', isActive: true, portalAccess: ['teacher'] });
  await db.collection(COLLECTIONS.USERS).doc('teacher-unlinked').set({ role: 'teacher', isActive: true, portalAccess: ['teacher'] });
  await db.collection(COLLECTIONS.USERS).doc('student-one').set({ role: 'student', isActive: true, portalAccess: ['student'] });
  await db.collection(COLLECTIONS.STAFF_SALARIES).doc('slip-one').set({ teacherId: 'teacher-1', slipNumber: 'SAL-ONE', month: 5, year: 2026, netSalary: 100, bankAccountNumber: 'private-bank', processedBy: 'private-id' });
  await db.collection(COLLECTIONS.STAFF_SALARIES).doc('slip-two').set({ teacherId: 'teacher-2', slipNumber: 'SAL-TWO', month: 6, year: 2026, netSalary: 200 });
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); if (fs.existsSync(testFile)) fs.unlinkSync(testFile); });

test('teachers receive only their own slips and cannot select another teacher', async () => {
  const response = await fetch(`${base}/teachers/my-salary-slips?teacherId=teacher-2`, { headers: headers('teacher-one') });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const { data } = await response.json();
  assert.deepEqual(data.map(slip => slip.slipNumber), ['SAL-ONE']);
  assert.equal(data[0].bankAccountNumber, undefined);
  assert.equal(data[0].processedBy, undefined);
  const other = await (await fetch(`${base}/teachers/my-salary-slips`, { headers: headers('teacher-two') })).json();
  assert.deepEqual(other.data.map(slip => slip.slipNumber), ['SAL-TWO']);
  const unlinked = await (await fetch(`${base}/teachers/my-salary-slips`, { headers: headers('teacher-unlinked') })).json();
  assert.deepEqual(unlinked.data, []);
});

test('unauthenticated users and students cannot access teacher slips', async () => {
  assert.equal((await fetch(`${base}/teachers/my-salary-slips`)).status, 401);
  assert.equal((await fetch(`${base}/teachers/my-salary-slips`, { headers: headers('student-one') })).status, 403);
  assert.equal((await fetch(`${base}/accounts/salaries`, { headers: headers('teacher-one') })).status, 403);
});
