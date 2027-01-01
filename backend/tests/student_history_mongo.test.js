const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test_student_history';
const config = require('../src/config/env');
const { connectMongoDB, disconnectMongoDB } = require('../src/config/database');
const { User } = require('../src/models/User');
const Student = require('../src/models/Student');
const ClassModel = require('../src/models/Class');
const Section = require('../src/models/Section');
const AcademicSession = require('../src/models/AcademicSession');
const Result = require('../src/models/Result');
const app = require('../src/server');

let server, base, token, student, classDoc, session, section;
const opts = process.env.MONGODB_URI ? {} : { skip: 'Requires disposable local MongoDB' };
before(async () => {
  if (!process.env.MONGODB_URI) return;
  assert.equal(await connectMongoDB(), true);
  classDoc = await ClassModel.create({ name: 'Class 7', legacyId: 'legacy-class-seven' });
  section = await Section.create({ name: 'B', classId: classDoc._id });
  session = await AcademicSession.create({ name: '2023-24', legacyId: 'legacy-session-seven' });
  student = await Student.create({ fullName: 'Test Student', enrollmentNumber: 'TEST-HISTORY-01', email: 'student-history@example.test', classId: classDoc._id, sessionId: session._id, history: [{ classId: classDoc._id, sectionId: section._id, sessionId: session._id, status: 'promoted' }] });
  const other = await Student.create({ fullName: 'Other Student', enrollmentNumber: 'TEST-HISTORY-02', email: 'other-history@example.test', classId: classDoc._id });
  const user = await User.create({ firebaseUid: 'history-student', email: student.email, fullName: student.fullName, role: 'student', isActive: true, studentId: student._id, portalAccess: ['student'] });
  token = jwt.sign({ uid: user.firebaseUid, email: user.email }, config.jwtSecret, {expiresIn:'5m'});
  await Result.create([
    { studentId: student._id, classId: classDoc._id, sessionId: session._id, workflowStatus: 'PUBLISHED', studentName: student.fullName },
    { studentId: student._id, legacyClassId: 'legacy-class-seven', legacySessionId: 'legacy-session-seven', workflowStatus: 'PUBLISHED', studentName: student.fullName },
    { studentId: other._id, classId: classDoc._id, sessionId: session._id, workflowStatus: 'PUBLISHED', studentName: other.fullName },
  ]);
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (mongoose.connection.readyState === 1) await disconnectMongoDB();
});

test('student profile and published result resolve their own class and session names', opts, async () => {
  const headers = { Authorization: `Bearer ${token}` };
  const profileRes = await fetch(`${base}/students/me`, { headers });
  const profile = await profileRes.json();
  assert.equal(profileRes.status, 200, JSON.stringify(profile));
  assert.equal(profile.data.academicHistory[0].className, 'Class 7');
  assert.equal(profile.data.academicHistory[0].sectionName, 'B');
  assert.equal(profile.data.academicHistory[0].sessionName, '2023-24');
  assert.equal(String(profile.data.history[0].classId), String(classDoc._id));
  const resultsRes = await fetch(`${base}/results`, { headers });
  const results = await resultsRes.json();
  assert.equal(resultsRes.status, 200, JSON.stringify(results));
  assert.equal(results.data.length, 2);
  assert.ok(results.data.every(result => result.className === 'Class 7' && result.sessionName === '2023-24' && result.studentName === 'Test Student'));
});
