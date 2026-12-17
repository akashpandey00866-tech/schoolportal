const os = require('os');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test_sections_marks_rbac';
const TEST_DB_FILE = path.join(
  os.tmpdir(),
  `schoolportal_sections_marks_rbac_${process.pid}_${Date.now()}.json`
);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const config = require('../src/config/env');
const {
  connectMongoDB,
  disconnectMongoDB,
  isMongoConnected,
} = require('../src/config/database');
const { User } = require('../src/models/User');
const Teacher = require('../src/models/Teacher');
const Student = require('../src/models/Student');
const ClassModel = require('../src/models/Class');
const Section = require('../src/models/Section');
const Subject = require('../src/models/Subject');
const Marks = require('../src/models/Marks');
const AuditLog = require('../src/models/AuditLog');

const MONGO_AVAILABLE_FOR_TESTS = Boolean(config.mongodb.uri);
const mongoTestOptions = MONGO_AVAILABLE_FOR_TESTS
  ? {}
  : { skip: 'MONGODB_URI is not configured; sections/marks RBAC tests require MongoDB' };

const suffix = `${process.pid}.${Date.now()}`;
const teacherEmail = `sections.teacher.${suffix}@schoolportal-verified.example`;
const studentEmail = `sections.student.${suffix}@schoolportal-verified.example`;
const otherStudentEmail = `sections.other.${suffix}@schoolportal-verified.example`;
const password = 'SectionsMarksTestPass!42';

let server;
let baseUrl;
let teacherToken;
let studentToken;
let teacherUser;
let studentUser;
let teacherProfile;
let assignedClass;
let otherClass;
let assignedSection;
let otherSection;
let assignedSubject;
let otherSubject;
let ownStudent;
let otherStudent;
let sessionId;

async function request(pathname, { method = 'GET', body, token, query } = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  const res = await fetch(`${baseUrl}${pathname}${params.toString() ? `?${params.toString()}` : ''}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, body: json };
}

async function login(identifier) {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: { identifier, password },
  });
  assert.strictEqual(res.status, 200, `login failed: ${JSON.stringify(res.body)}`);
  assert.ok(res.body.token);
  return res.body.token;
}

function marksQuery({ classId, sectionId, subjectId } = {}) {
  return {
    classId: (classId || assignedClass._id).toString(),
    sectionId: (sectionId || assignedSection._id).toString(),
    subjectId: (subjectId || assignedSubject._id).toString(),
    examType: 'FINAL',
    sessionId: sessionId.toString(),
  };
}

describe('Sections and Marks assigned-role RBAC', () => {
  before(async () => {
    if (MONGO_AVAILABLE_FOR_TESTS) {
      assert.strictEqual(await connectMongoDB(), true, 'MongoDB test connection should succeed');
      await Promise.all([
        Marks.deleteMany({}),
        Teacher.deleteMany({}),
        Student.deleteMany({}),
        User.deleteMany({}),
        ClassModel.deleteMany({}),
        Section.deleteMany({}),
        Subject.deleteMany({}),
        AuditLog.collection.deleteMany({}),
      ]);

      const passwordHash = await bcrypt.hash(password, 10);
      assignedClass = await ClassModel.create({ name: `Assigned Class ${suffix}`, gradeLevel: 10 });
      otherClass = await ClassModel.create({ name: `Other Class ${suffix}`, gradeLevel: 11 });
      assignedSection = await Section.create({ classId: assignedClass._id, name: 'A', isActive: true });
      otherSection = await Section.create({ classId: assignedClass._id, name: 'B', isActive: true });
      sessionId = new mongoose.Types.ObjectId();
      assignedSubject = await Subject.create({
        name: 'Mathematics',
        code: `MATH-${suffix}`.toUpperCase(),
        classId: assignedClass._id,
        sessionId,
      });
      otherSubject = await Subject.create({
        name: 'Science',
        code: `SCI-${suffix}`.toUpperCase(),
        classId: assignedClass._id,
        sessionId,
      });

      teacherUser = await User.create({
        email: teacherEmail,
        fullName: 'Assigned Teacher',
        role: 'teacher',
        isActive: true,
        passwordHash,
        portalAccess: ['teacher'],
      });
      teacherProfile = await Teacher.create({
        userId: teacherUser._id,
        employeeCode: `RBAC-${suffix}`.toUpperCase(),
        fullName: teacherUser.fullName,
        email: teacherEmail,
        assignedClasses: [
          {
            classId: assignedClass._id,
            sectionId: assignedSection._id,
            subjectId: assignedSubject._id,
          },
        ],
      });
      teacherUser.teacherId = teacherProfile._id;
      await teacherUser.save();

      studentUser = await User.create({
        email: studentEmail,
        fullName: 'Assigned Student',
        role: 'student',
        isActive: true,
        passwordHash,
        portalAccess: ['student'],
      });
      ownStudent = await Student.create({
        userId: studentUser._id,
        enrollmentNumber: `RBAC-ENR-${suffix}`.toUpperCase(),
        fullName: studentUser.fullName,
        email: studentEmail,
        classId: assignedClass._id,
        sectionId: assignedSection._id,
        sessionId,
      });
      studentUser.studentId = ownStudent._id;
      await studentUser.save();

      otherStudent = await Student.create({
        enrollmentNumber: `RBAC-OTHER-${suffix}`.toUpperCase(),
        fullName: 'Other Student',
        email: otherStudentEmail,
        classId: assignedClass._id,
        sectionId: assignedSection._id,
        sessionId,
      });

      await Marks.create([
        {
          studentId: ownStudent._id,
          enrollmentNumber: ownStudent.enrollmentNumber,
          classId: assignedClass._id,
          sectionId: assignedSection._id,
          sessionId,
          subjectId: assignedSubject._id,
          examType: 'FINAL',
          theoryMarks: 70,
          practicalMarks: 18,
        },
        {
          studentId: otherStudent._id,
          enrollmentNumber: otherStudent.enrollmentNumber,
          classId: assignedClass._id,
          sectionId: assignedSection._id,
          sessionId,
          subjectId: assignedSubject._id,
          examType: 'FINAL',
          theoryMarks: 65,
          practicalMarks: 17,
        },
      ]);
    }

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    if (MONGO_AVAILABLE_FOR_TESTS) {
      teacherToken = await login(teacherEmail);
      studentToken = await login(studentEmail);
    }
  });

  after(async () => {
    if (isMongoConnected()) {
      await Promise.all([
        Marks.deleteMany({}),
        Teacher.deleteMany({}),
        Student.deleteMany({}),
        User.deleteMany({}),
        ClassModel.deleteMany({}),
        Section.deleteMany({}),
        Subject.deleteMany({}),
        AuditLog.collection.deleteMany({}),
      ]).catch(() => {});
      await disconnectMongoDB().catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    if (fs.existsSync(TEST_DB_FILE)) fs.unlinkSync(TEST_DB_FILE);
  });

  test('assigned Teacher and Student can read sections; unassigned classes remain forbidden', mongoTestOptions, async () => {
    assert.strictEqual(isMongoConnected(), true);
    for (const token of [teacherToken, studentToken]) {
      const allowed = await request('/api/sections', {
        token,
        query: { classId: assignedClass._id.toString(), isActive: 'true' },
      });
      assert.strictEqual(allowed.status, 200, `sections failed: ${JSON.stringify(allowed.body)}`);
      assert.strictEqual(allowed.body.success, true);
      assert.strictEqual(allowed.body.data.length, 2);

      const forbidden = await request('/api/sections', {
        token,
        query: { classId: otherClass._id.toString(), isActive: 'true' },
      });
      assert.strictEqual(forbidden.status, 403);
      assert.strictEqual(forbidden.body.errorCode, 'UNASSIGNED_CLASS');
    }

    const missingClass = await request('/api/sections', {
      token: teacherToken,
      query: { isActive: 'true' },
    });
    assert.strictEqual(missingClass.status, 400);
    assert.strictEqual(missingClass.body.errorCode, 'CLASS_ID_REQUIRED');
  });

  test('assigned Teacher can read marks; wrong class, section, or subject remains forbidden', mongoTestOptions, async () => {
    assert.strictEqual(isMongoConnected(), true);
    const allowed = await request('/api/marks', {
      token: teacherToken,
      query: marksQuery(),
    });
    assert.strictEqual(allowed.status, 200, `teacher marks failed: ${JSON.stringify(allowed.body)}`);
    assert.strictEqual(allowed.body.success, true);
    assert.strictEqual(allowed.body.data.length, 2);

    for (const query of [
      marksQuery({ classId: otherClass._id }),
      marksQuery({ sectionId: otherSection._id }),
      marksQuery({ subjectId: otherSubject._id }),
    ]) {
      const forbidden = await request('/api/marks', { token: teacherToken, query });
      assert.strictEqual(forbidden.status, 403, `expected 403 for ${JSON.stringify(query)}`);
      assert.strictEqual(forbidden.body.success, false);
    }
  });

  test('assigned Student receives only their own marks; writes and other scopes stay forbidden', mongoTestOptions, async () => {
    assert.strictEqual(isMongoConnected(), true);
    const allowed = await request('/api/marks', {
      token: studentToken,
      query: marksQuery(),
    });
    assert.strictEqual(allowed.status, 200, `student marks failed: ${JSON.stringify(allowed.body)}`);
    assert.strictEqual(allowed.body.success, true);
    assert.strictEqual(allowed.body.data.length, 1);
    assert.strictEqual(String(allowed.body.data[0].studentId), ownStudent._id.toString());
    assert.ok(!allowed.body.data.some((doc) => String(doc.studentId) === otherStudent._id.toString()));

    for (const query of [
      marksQuery({ classId: otherClass._id }),
      marksQuery({ sectionId: otherSection._id }),
    ]) {
      const forbidden = await request('/api/marks', { token: studentToken, query });
      assert.strictEqual(forbidden.status, 403);
      assert.strictEqual(forbidden.body.success, false);
    }

    const writeAttempt = await request('/api/marks/bulk', {
      method: 'POST',
      token: studentToken,
      body: {
        classId: assignedClass._id.toString(),
        sectionId: assignedSection._id.toString(),
        sessionId: sessionId.toString(),
        subjectId: assignedSubject._id.toString(),
        examType: 'FINAL',
        entries: [],
      },
    });
    assert.strictEqual(writeAttempt.status, 403, 'Students must not write marks');
  });

  test('populated assignedClasses documents are normalized for both sections and marks', mongoTestOptions, async () => {
    assert.strictEqual(isMongoConnected(), true);
    const populatedTeacher = await Teacher.findById(teacherProfile._id).populate(
      'assignedClasses.classId assignedClasses.sectionId assignedClasses.subjectId'
    );
    assert.ok(populatedTeacher);

    const originalFindById = Teacher.findById;
    Teacher.findById = () => {
      const promise = Promise.resolve(populatedTeacher);
      return {
        select: () => promise,
        then: promise.then.bind(promise),
        catch: promise.catch.bind(promise),
        finally: promise.finally.bind(promise),
      };
    };

    try {
      const sections = await request('/api/sections', {
        token: teacherToken,
        query: { classId: assignedClass._id.toString(), isActive: 'true' },
      });
      assert.strictEqual(sections.status, 200, `populated sections failed: ${JSON.stringify(sections.body)}`);

      const marks = await request('/api/marks', {
        token: teacherToken,
        query: marksQuery(),
      });
      assert.strictEqual(marks.status, 200, `populated marks failed: ${JSON.stringify(marks.body)}`);
      assert.strictEqual(marks.body.data.length, 2);

      const forbidden = await request('/api/marks', {
        token: teacherToken,
        query: marksQuery({ sectionId: otherSection._id }),
      });
      assert.strictEqual(forbidden.status, 403, 'populated documents must not bypass section checks');
    } finally {
      Teacher.findById = originalFindById;
    }
  });
});
