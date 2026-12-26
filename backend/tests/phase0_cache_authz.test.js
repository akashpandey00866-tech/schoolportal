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
    const teacherDocs = await db.collection(COLLECTIONS.USERS).where('email', '==', 'ramesh.gupta@school.edu').get();
    const markerId = teacherDocs.docs[0].id;
    await attendance.doc('phase0_allowed').set({
      classId: 'class_10', sectionId: 'sec_10_A', date: '2026-01-05',
      markedBy: markerId,
      records: [{ studentId: 'std_001', status: 'PRESENT', remarks: 'Arrived on time' }],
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

  test('teacher dashboard returns assigned workload in local mode', async () => {
    const response = await request('/api/dashboard/stats', { token: teacherToken });
    assert.strictEqual(response.status, 200);
    const { data } = await response.json();
    assert.strictEqual(data.assignedClassesCount, 1);
    assert.strictEqual(data.assignedStudentsCount, 5);
    assert.strictEqual(data.submittedResults, 1);
    assert.strictEqual(data.rejectedResults, 1);
  });

  test('teacher result submission rejects other classes without partial writes and preserves published results', async () => {
    const results = db.collection(COLLECTIONS.RESULTS);
    await results.doc('scope_own').set({ classId: 'class_10', sectionId: 'sec_10_A', workflowStatus: 'DRAFT' });
    await results.doc('scope_other').set({ classId: 'class_other', workflowStatus: 'DRAFT' });
    await results.doc('scope_other_section').set({ classId: 'class_10', sectionId: 'sec_10_B', workflowStatus: 'DRAFT' });
    await results.doc('scope_published').set({ classId: 'class_10', sectionId: 'sec_10_A', workflowStatus: 'PUBLISHED' });
    const denied = await request('/api/results/submit', { token: teacherToken, method: 'POST', body: { resultIds: ['scope_own', 'scope_other'] } });
    assert.equal(denied.status, 403);
    assert.equal((await results.doc('scope_own').get()).data().workflowStatus, 'DRAFT');
    const deniedSection = await request('/api/results/submit', { token: teacherToken, method: 'POST', body: { resultIds: ['scope_own', 'scope_other_section'] } });
    assert.equal(deniedSection.status, 403);
    assert.equal((await results.doc('scope_own').get()).data().workflowStatus, 'DRAFT');
    assert.equal((await request('/api/results/scope_other_section', { token: teacherToken })).status, 403);
    const list = await (await request('/api/results?classId=class_10', { token: teacherToken })).json();
    assert.ok(!list.data.some((item) => item.id === 'scope_other_section'));
    const calc = await request('/api/results/calculate', { token: teacherToken, method: 'POST', body: { classId: 'class_10', sectionId: 'sec_10_B', sessionId: 'session_2025_2026' } });
    assert.equal(calc.status, 403);
    const forged = await request('/api/results/save-draft', { token: teacherToken, method: 'POST', body: { results: [{ studentId: 'missing', classId: 'class_10', sectionId: 'sec_10_A', sessionId: 'session_2025_2026' }] } });
    assert.equal(forged.status, 403);
    const accepted = await request('/api/results/submit', { token: teacherToken, method: 'POST', body: { resultIds: ['scope_own', 'scope_published'] } });
    assert.equal(accepted.status, 200);
    assert.equal((await results.doc('scope_own').get()).data().workflowStatus, 'SUBMITTED');
    assert.equal((await results.doc('scope_published').get()).data().workflowStatus, 'PUBLISHED');
  });

  test('different students retain their own marks through calculation, draft and submission', async () => {
    const sessionId = 'result_scope_session';
    const subjects = await db.collection(COLLECTIONS.SUBJECTS).where('classId', '==', 'class_10').get();
    assert.ok(subjects.docs.length > 0);
    const subjectId = subjects.docs[0].id;
    const teacherRef = db.collection(COLLECTIONS.TEACHERS).doc('tch_001');
    const originalAssignments = (await teacherRef.get()).data().assignedClasses;
    await teacherRef.update({ assignedClasses: originalAssignments.filter(a => a.subjectId === subjectId) });
    for (const [id, name] of [['result_student_a', 'Result Student A'], ['result_student_b', 'Result Student B']]) {
      await db.collection(COLLECTIONS.STUDENTS).doc(id).set({ fullName: name, enrollmentNumber: id, currentClassId: 'class_10', currentSectionId: 'sec_10_A', currentSessionId: sessionId, status: 'active' });
    }
    const marks = await request('/api/marks/bulk', { token: teacherToken, method: 'POST', body: { classId: 'class_10', sectionId: null, sessionId, subjectId, examType: 'FINAL', entries: [
      { studentId: 'result_student_a', theoryMarks: 20, practicalMarks: 5 },
      { studentId: 'result_student_b', theoryMarks: 60, practicalMarks: 5 },
    ] } });
    assert.equal(marks.status, 200, JSON.stringify(await marks.clone().json()));
    const savedMarks = (await marks.json()).data;
    assert.ok(savedMarks.every(mark => mark.sectionId === 'sec_10_A'));
    await db.collection(COLLECTIONS.MARKS).doc(savedMarks[0].id).update({ sectionId: null });
    const legacyMarks = await (await request(`/api/marks?classId=class_10&sectionId=sec_10_A&sessionId=${sessionId}&subjectId=${subjectId}&examType=FINAL`, { token: teacherToken })).json();
    assert.equal(legacyMarks.data.length, 2);
    await db.collection(COLLECTIONS.MARKS).doc('result_absent_periodic').set({ studentId: 'result_student_a', classId: 'class_10', sectionId: 'sec_10_A', sessionId, subjectId, examType: 'ST1', isAbsent: true, theoryMarks: 0 });
    await db.collection(COLLECTIONS.STUDENTS).doc('result_student_other_section').set({ fullName: 'Other Section', currentClassId: 'class_10', currentSectionId: 'sec_10_B', currentSessionId: sessionId, status: 'active' });
    const denied = await request('/api/marks/bulk', { token: teacherToken, method: 'POST', body: { classId: 'class_10', sessionId, subjectId, examType: 'FINAL', entries: [{ studentId: 'result_student_other_section', theoryMarks: 10, practicalMarks: 5 }] } });
    assert.equal(denied.status, 403);
    const calcRes = await request('/api/results/calculate', { token: teacherToken, method: 'POST', body: { classId: 'class_10', sessionId } });
    assert.equal(calcRes.status, 200);
    const calculated = (await calcRes.json()).data;
    assert.equal(calculated.length, 2);
    const first = calculated.find(r => r.studentId === 'result_student_a');
    const second = calculated.find(r => r.studentId === 'result_student_b');
    assert.ok(first && second);
    assert.equal(first.subjectResults.find(s => s.subjectId === subjectId).finalTheoryMarks, 20);
    assert.equal(first.subjectResults.find(s => s.subjectId === subjectId).isAbsent, false);
    assert.equal(second.subjectResults.find(s => s.subjectId === subjectId).finalTheoryMarks, 60);
    assert.ok(first.subjectResults.every(s => s.subjectId === subjectId));
    assert.equal(first.percentage, undefined);
    const deniedDraft = await request('/api/results/save-draft', { token: teacherToken, method: 'POST', body: { results: calculated } });
    assert.equal(deniedDraft.status, 403);
    const savedRes = await request('/api/results/calculate-save', { token: teacherToken, method: 'POST', body: { classId: 'class_10', sessionId } });
    assert.equal(savedRes.status, 200);
    const saved = (await (await request(`/api/results?classId=class_10&sessionId=${sessionId}`, { token: teacherToken })).json()).data;
    assert.ok(saved.every(row => row.subjectResults.every(subject => subject.subjectId === subjectId) && row.percentage === undefined));
    const detail = await (await request(`/api/results/${saved[0].id}`, { token: teacherToken })).json();
    assert.ok(detail.data.subjectResults.every(subject => subject.subjectId === subjectId));
    assert.equal(detail.data.grandTotalObtained, undefined);
    const otherSubject = subjects.docs.find(doc => doc.id !== subjectId);
    if (otherSubject) {
      const deniedOtherSubject = await request(`/api/marks?classId=class_10&subjectId=${otherSubject.id}`, { token: teacherToken });
      assert.equal(deniedOtherSubject.status, 403);
    }
    const submitted = await request('/api/results/submit', { token: teacherToken, method: 'POST', body: { resultIds: saved.map(r => r.id) } });
    assert.equal(submitted.status, 200);
    const adminList = await (await request(`/api/results?classId=class_10&sessionId=${sessionId}&workflowStatus=SUBMITTED`, { token: ownerToken })).json();
    assert.equal(adminList.data.length, 2);
    const locked = await request('/api/results/calculate-save', { token: teacherToken, method: 'POST', body: { classId: 'class_10', sessionId } });
    assert.equal(locked.status, 409);
    await teacherRef.update({ assignedClasses: originalAssignments });
  });

  test('teachers cannot access or promote students in another section', async () => {
    await db.collection(COLLECTIONS.STUDENTS).doc('other_section_student').set({ fullName: 'Other', currentClassId: 'class_10', currentSectionId: 'sec_10_B', status: 'active' });
    const profile = await request('/api/students/other_section_student', { token: teacherToken });
    assert.equal(profile.status, 403);
    const promotion = await request('/api/promotions', { token: teacherToken, method: 'POST', body: {
      currentClassId: 'class_10', targetClassId: 'class_10', targetSessionId: 'session_2025_2026', studentIds: ['other_section_student'],
    } });
    assert.equal(promotion.status, 403);
  });

  test('student dashboard fee totals include records beyond the first page', async () => {
    const profile = await request('/api/students/me', { token: studentToken });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).data.id, 'std_002');
    const before = await request('/api/dashboard/stats', { token: studentToken });
    const original = (await before.json()).data.feeSummary;
    for (let i = 0; i < 25; i++) {
      await db.collection(COLLECTIONS.STUDENT_FEES).doc(`dashboard_fee_${i}`).set({ studentId: 'std_002', netPayable: 100, paidAmount: 20, pendingBalance: 80 });
    }
    const response = await request('/api/dashboard/stats', { token: studentToken });
    assert.strictEqual(response.status, 200);
    const summary = (await response.json()).data.feeSummary;
    assert.equal(summary.totalPayable, original.totalPayable + 2500);
    assert.equal(summary.totalPaid, original.totalPaid + 500);
    assert.equal(summary.pendingBalance, original.pendingBalance + 2000);
  });

  test('notifications isolate direct recipients and broadcast read state', async () => {
    const otherToken = await login('ENR-2025-001');
    const userSnap = await db.collection(COLLECTIONS.USERS).where('studentId', '==', 'std_002').get();
    assert.ok(!userSnap.empty);
    await db.collection(COLLECTIONS.NOTIFICATIONS).doc('private_test').set({ recipientUserId: userSnap.docs[0].id, targetRole: 'student', title: 'Private', message: 'Private' });
    await db.collection(COLLECTIONS.NOTIFICATIONS).doc('broadcast_test').set({ targetRole: 'student', title: 'Broadcast', message: 'Everyone', isRead: false });
    const otherBefore = await (await request('/api/notifications', { token: otherToken })).json();
    assert.ok(!otherBefore.data.some((n) => n.id === 'private_test'));
    assert.equal(otherBefore.data.find((n) => n.id === 'broadcast_test').isRead, false);
    const marked = await request('/api/notifications/broadcast_test/read', { token: studentToken, method: 'PATCH' });
    assert.equal(marked.status, 200);
    const own = await (await request('/api/notifications', { token: studentToken })).json();
    const otherAfter = await (await request('/api/notifications', { token: otherToken })).json();
    assert.equal(own.data.find((n) => n.id === 'broadcast_test').isRead, true);
    assert.equal(otherAfter.data.find((n) => n.id === 'broadcast_test').isRead, false);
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

  test('teachers may access all attendance while student membership remains enforced', async () => {
    const listRes = await request('/api/attendance', { token: teacherToken });
    assert.strictEqual(listRes.status, 200);
    const list = await listRes.json();
    assert.ok(list.data.length > 0, 'assigned attendance should remain accessible');
    assert.ok(list.data.some((row) => row.id === 'phase0_other_section'));
    assert.ok(list.data.some((row) => row.id === 'phase0_other_class'));

    const wrongSection = await request('/api/attendance?classId=class_10&sectionId=sec_10_B', { token: teacherToken });
    assert.strictEqual(wrongSection.status, 200);
    const wrongClass = await request('/api/attendance?classId=class_other', { token: teacherToken });
    assert.strictEqual(wrongClass.status, 200);

    const history = await request('/api/attendance/history?classId=class_10&sectionId=sec_10_B&date=2026-01-05', { token: teacherToken });
    assert.strictEqual(history.status, 200);
    const report = await request('/api/attendance/reports?type=daily&classId=class_10&sectionId=sec_10_B&fromDate=2026-01-01&toDate=2026-01-31', { token: teacherToken });
    assert.strictEqual(report.status, 200);
    const write = await request('/api/attendance', {
      token: teacherToken,
      method: 'POST',
      body: { classId: 'class_10', sectionId: 'sec_10_B', date: '2026-01-06', records: [{ studentId: 'std_001', status: 'PRESENT' }] },
    });
    assert.strictEqual(write.status, 403);
    const valid = await request('/api/attendance', { token: teacherToken, method: 'POST', body: { classId: 'class_10', sectionId: 'sec_10_B', date: '2026-01-06', records: [{ studentId: 'other_section_student', status: 'PRESENT' }] } });
    assert.equal(valid.status, 200);
    const update = await request('/api/attendance', { token: teacherToken, method: 'POST', body: { classId: 'class_10', sectionId: 'sec_10_B', date: '2026-01-06', records: [{ studentId: 'other_section_student', status: 'ABSENT', remarks: 'Updated by teacher' }] } });
    assert.equal(update.status, 200);
    const studentWrite = await request('/api/attendance', { token: studentToken, method: 'POST', body: { classId: 'class_10', sectionId: 'sec_10_B', date: '2026-01-06', records: [{ studentId: 'other_section_student', status: 'PRESENT' }] } });
    assert.equal(studentWrite.status, 403);
  });

  test('teacher history rows show recorded student, remark and marker', async () => {
    const res = await request('/api/attendance?format=rows&date=2026-01-05', { token: teacherToken });
    assert.equal(res.status, 200);
    const body = await res.json();
    const student = (await db.collection(COLLECTIONS.STUDENTS).doc('std_001').get()).data();
    const row = body.data.find(entry => entry.studentName === student.fullName);
    assert.ok(row);
    assert.equal(row.enrollmentNumber, student.enrollmentNumber);
    assert.equal(row.remarks, 'Arrived on time');
    assert.equal(row.markedByEmail, 'ramesh.gupta@school.edu');
    const filtered = await (await request('/api/attendance?format=rows&date=2026-01-05&status=ABSENT', { token: teacherToken })).json();
    assert.ok(filtered.data.every(entry => entry.status === 'ABSENT'));
  });

  test('teacher attendance export includes other classes and sections', async () => {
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
    assert.ok(exported.some((row) => row.classId === 'class_10' && row.sectionId === 'sec_10_B'));
  });
});
