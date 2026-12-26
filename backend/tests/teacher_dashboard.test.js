const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = '';
process.env.LOCAL_DB_FILE = path.join(os.tmpdir(), `teacher-dashboard-${process.pid}-${Date.now()}.json`);
const { db, COLLECTIONS } = require('../src/config/firebase');
const { getTeacherDashboard } = require('../src/services/teacherDashboardService');

after(() => { if (fs.existsSync(process.env.LOCAL_DB_FILE)) fs.unlinkSync(process.env.LOCAL_DB_FILE); });

test('teacher metrics respect assigned sections, active session, and duplicate assignments', async () => {
  const put = (collection, id, value) => db.collection(collection).doc(id).set(value);
  await put(COLLECTIONS.TEACHERS, 'teacher', { assignedSubjects: ['math'], assignedClasses: [
    { classId: 'class1', sectionId: 'A' }, { classId: 'class1', sectionId: 'A' },
    { classId: 'class2', sectionId: null },
  ] });
  await put(COLLECTIONS.ACADEMIC_SESSIONS, 'current', { name: 'Current', isActive: true });
  await put(COLLECTIONS.STUDENTS, 'one', { currentClassId: 'class1', currentSectionId: 'A', status: 'active' });
  await put(COLLECTIONS.STUDENTS, 'two', { currentClassId: 'class1', currentSectionId: 'B', status: 'active' });
  await put(COLLECTIONS.STUDENTS, 'three', { classId: 'class2', sectionId: 'B', status: 'active' });
  await put(COLLECTIONS.STUDENTS, 'inactive', { classId: 'class1', sectionId: 'A', status: 'inactive' });
  await put(COLLECTIONS.RESULTS, 'one', { classId: 'class1', sectionId: 'A', sessionId: 'current', workflowStatus: 'SUBMITTED' });
  await put(COLLECTIONS.RESULTS, 'other-section', { classId: 'class1', sectionId: 'B', sessionId: 'current', workflowStatus: 'REJECTED' });
  await put(COLLECTIONS.RESULTS, 'old-session', { classId: 'class1', sectionId: 'A', sessionId: 'previous', workflowStatus: 'REJECTED' });
  await put(COLLECTIONS.RESULTS, 'whole-class', { classId: 'class2', sectionId: 'B', sessionId: 'current', workflowStatus: 'REJECTED' });
  const data = await getTeacherDashboard({ teacherId: 'teacher' });
  assert.equal(data.assignedClassesCount, 2);
  assert.equal(data.assignedStudentsCount, 2);
  assert.equal(data.submittedResults, 1);
  assert.equal(data.rejectedResults, 1);
  assert.equal(data.activeSessionName, 'Current');
  await assert.rejects(() => getTeacherDashboard({}), { errorCode: 'TEACHER_PROFILE_MISSING' });
});

test('missing active session does not count older results', async () => {
  await db.collection(COLLECTIONS.ACADEMIC_SESSIONS).doc('current').set({ name: 'Current', isActive: false });
  const data = await getTeacherDashboard({ teacherId: 'teacher' });
  assert.equal(data.activeSessionName, null);
  assert.equal(data.submittedResults, 0);
  assert.equal(data.rejectedResults, 0);
});
