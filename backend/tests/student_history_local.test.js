const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = '';
const testFile = path.join(os.tmpdir(), `student_history_${process.pid}_${Date.now()}.json`);
process.env.LOCAL_DB_FILE = testFile;
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const seed = require('../src/scripts/seed');
const { db, COLLECTIONS } = require('../src/config/firebase');
let server, base, token, studentId;

before(async () => {
  await seed();
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  const res = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: 'ENR-2025-001', password: 'password123' }) });
  const body = await res.json();
  token = body.token;
  studentId = body.user.studentId;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (fs.existsSync(testFile)) fs.unlinkSync(testFile);
});

test('local student history resolves real reference names without exposing other students', async () => {
  await db.collection(COLLECTIONS.CLASSES).doc('history-class').set({ name: 'Class 7' });
  await db.collection(COLLECTIONS.SECTIONS).doc('history-section').set({ name: 'B' });
  await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc('history-session').set({ name: '2023-24' });
  await db.collection(COLLECTIONS.STUDENTS).doc(studentId).update({ history: [{ classId: 'history-class', sectionId: 'history-section', sessionId: 'history-session', status: 'promoted' }] });
  await db.collection(COLLECTIONS.RESULTS).doc('history-result').set({ studentId, classId: 'history-class', sessionId: 'history-session', studentName: 'History owner', workflowStatus: 'PUBLISHED' });
  await db.collection(COLLECTIONS.RESULTS).doc('other-history-result').set({ studentId: 'other-student', classId: 'history-class', sessionId: 'history-session', studentName: 'Other student', workflowStatus: 'PUBLISHED' });
  const headers = { Authorization: `Bearer ${token}` };
  const profile = await (await fetch(`${base}/students/me`, { headers })).json();
  assert.equal(profile.data.academicHistory[0].className, 'Class 7');
  assert.equal(profile.data.academicHistory[0].sectionName, 'B');
  assert.equal(profile.data.academicHistory[0].sessionName, '2023-24');
  assert.equal(profile.data.history[0].classId, 'history-class');
  const results = await (await fetch(`${base}/results`, { headers })).json();
  const result = results.data.find(item => item.id === 'history-result');
  assert.equal(result.className, 'Class 7');
  assert.equal(result.sessionName, '2023-24');
  assert.equal(results.data.some(item => item.id === 'other-history-result'), false);
});

test('teacher result class names resolve without exposing unassigned subject marks', async () => {
  await db.collection(COLLECTIONS.RESULTS).doc('teacher-class-result').set({
    studentId, studentName: 'Test Student', classId: 'class_10', sectionId: 'sec_10_A', sessionId: 'session_2025_2026',
    subjectResults: [{ subjectId: 'sub_mth_10', subjectName: 'Math' }, { subjectId: 'sub_eng_10', subjectName: 'English' }],
  });
  const loginRes = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: 'ramesh.gupta@school.edu', password: 'password123' }) });
  assert.equal(loginRes.status, 200);
  const teacherToken = (await loginRes.json()).token;
  const headers = { Authorization: `Bearer ${teacherToken}` };
  const response = await fetch(`${base}/results?classId=class_10`, { headers });
  assert.equal(response.status, 200);
  const { data } = await response.json();
  const result = data.find(row => row.id === 'teacher-class-result');
  assert.equal(result.className, 'Class 10');
  assert.equal(result.sectionName, 'A');
  assert.deepEqual(result.subjectResults.map(subject => subject.subjectName), ['Math']);
  const single = await (await fetch(`${base}/results/teacher-class-result`, { headers })).json();
  assert.equal(single.data.className, 'Class 10');
  assert.deepEqual(single.data.subjectResults.map(subject => subject.subjectName), ['Math']);
});
