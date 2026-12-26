const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const Teacher = require('../models/Teacher');
const Student = require('../models/Student');
const Result = require('../models/Result');
const AcademicSession = require('../models/AcademicSession');

const idOf = (value) => value == null ? '' : String(value._id || value.id || value);

async function getTeacherDashboard(user) {
  const mongo = isMongoConnected();
  let teacher;
  let session;
  if (mongo) {
    [teacher, session] = await Promise.all([
      user.teacherId ? Teacher.findById(user.teacherId).lean() : null,
      AcademicSession.findOne({ isActive: true }).select('_id name').lean(),
    ]);
  } else {
    const [teacherDoc, sessions] = await Promise.all([
      user.teacherId ? db.collection(COLLECTIONS.TEACHERS).doc(user.teacherId).get() : null,
      db.collection(COLLECTIONS.ACADEMIC_SESSIONS).where('isActive', '==', true).get(),
    ]);
    teacher = teacherDoc?.exists ? teacherDoc.data() : null;
    session = sessions.empty ? null : { id: sessions.docs[0].id, ...sessions.docs[0].data() };
  }
  if (!teacher) {
    const error = new Error('Teacher profile is not linked to your account. Please contact the administrator.');
    error.statusCode = 404;
    error.errorCode = 'TEACHER_PROFILE_MISSING';
    throw error;
  }

  const assignments = (teacher.assignedClasses || []).map((item) => ({
    classId: idOf(item.classId), sectionId: idOf(item.sectionId),
  })).filter((item) => item.classId);
  const classIds = [...new Set(assignments.map((item) => item.classId))];
  const sectionIds = [...new Set(assignments.map((item) => item.sectionId).filter(Boolean))];
  const matches = (row) => assignments.some((item) =>
    item.classId === idOf(row.classId || row.currentClassId) &&
    (!item.sectionId || item.sectionId === idOf(row.sectionId || row.currentSectionId))
  );

  let students = [];
  let results = [];
  if (classIds.length && mongo) {
    const scopes = assignments.map(({ classId, sectionId }) => ({
      classId, ...(sectionId ? { sectionId } : {}),
    }));
    [students, results] = await Promise.all([
      Student.find({ status: 'active', $or: scopes }).select('_id').lean(),
      session ? Result.find({ sessionId: session._id, $or: scopes }).select('workflowStatus').lean() : [],
    ]);
  } else if (classIds.length) {
    const [studentDocs, resultDocs] = await Promise.all([
      db.collection(COLLECTIONS.STUDENTS).get(),
      session ? db.collection(COLLECTIONS.RESULTS).get() : null,
    ]);
    students = studentDocs.docs.map((doc) => doc.data()).filter((row) => row.status === 'active' && matches(row));
    results = (resultDocs?.docs || []).map((doc) => doc.data()).filter((row) =>
      matches(row) && idOf(row.sessionId || row.currentSessionId) === idOf(session.id)
    );
  }
  const count = (status) => results.filter((row) => row.workflowStatus === status).length;
  return {
    assignedClassesCount: classIds.length,
    assignedSectionsCount: sectionIds.length,
    assignedSubjectsCount: (teacher.assignedSubjects || []).length,
    assignedStudentsCount: students.length,
    activeSessionName: session?.name || null,
    pendingMarksEntry: count('DRAFT'), draftResults: count('DRAFT'),
    submittedResults: count('SUBMITTED'), verifiedResults: count('VERIFIED'),
    publishedResults: count('PUBLISHED'), rejectedResults: count('REJECTED'),
  };
}

module.exports = { getTeacherDashboard };
