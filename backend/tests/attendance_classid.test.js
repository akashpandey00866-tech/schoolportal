const os = require('os');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test_attendance_classid';
const TEST_DB_FILE = path.join(
  os.tmpdir(),
  `schoolportal_attendance_classid_${process.pid}_${Date.now()}.json`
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
const Attendance = require('../src/models/Attendance');

const MONGO_AVAILABLE_FOR_TESTS = Boolean(config.mongodb.uri);
const mongoTestOptions = MONGO_AVAILABLE_FOR_TESTS
  ? {}
  : { skip: 'MONGODB_URI is not configured; Attendance classId integration tests require MongoDB' };

const suffix = `${process.pid}.${Date.now()}`;
const adminEmail = `attendance.admin.${suffix}@schoolportal-verified.example`;
const teacherEmail = `attendance.teacher.${suffix}@schoolportal-verified.example`;
const studentEmail = `attendance.student.${suffix}@schoolportal-verified.example`;
const password = 'AttendanceTestPass!42';
const attendanceDate = '2026-12-01';

let server;
let baseUrl;
let adminToken;
let teacherToken;
let adminUser;
let teacherUser;
let assignedClass;
let unassignedClass;
let attendanceDocument;

async function request(pathname, { token, query } = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  const url = `${baseUrl}${pathname}${params.toString() ? `?${params.toString()}` : ''}`;
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

async function login(identifier) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const body = await res.json();
  assert.strictEqual(res.status, 200, `login failed: ${JSON.stringify(body)}`);
  assert.ok(body.token);
  return body.token;
}

describe('Attendance classId normalization', () => {
  before(async () => {
    if (MONGO_AVAILABLE_FOR_TESTS) {
      assert.strictEqual(await connectMongoDB(), true, 'MongoDB test connection should succeed');
      await Promise.all([
        Attendance.deleteMany({}),
        Teacher.deleteMany({}),
        Student.deleteMany({}),
        User.deleteMany({}),
        ClassModel.deleteMany({}),
      ]);

      const passwordHash = await bcrypt.hash(password, 10);
      assignedClass = await ClassModel.create({ name: `Attendance Class ${suffix}`, gradeLevel: 10 });
      unassignedClass = await ClassModel.create({ name: `Other Class ${suffix}`, gradeLevel: 11 });

      adminUser = await User.create({
        email: adminEmail,
        fullName: 'Attendance Admin',
        role: 'super_admin',
        isOwner: true,
        isActive: true,
        passwordHash,
        portalAccess: ['admin', 'teacher', 'student', 'result_publication', 'accounts'],
      });

      teacherUser = await User.create({
        email: teacherEmail,
        fullName: 'Attendance Teacher',
        role: 'teacher',
        isActive: true,
        passwordHash,
        portalAccess: ['teacher'],
      });

      const teacherProfile = await Teacher.create({
        userId: teacherUser._id,
        employeeCode: `ATT-${suffix}`.toUpperCase(),
        fullName: teacherUser.fullName,
        email: teacherEmail,
        assignedClasses: [{ classId: assignedClass._id, sectionId: null, subjectId: null }],
      });
      teacherUser.teacherId = teacherProfile._id;
      await teacherUser.save();

      const student = await Student.create({
        enrollmentNumber: `ATT-ENR-${suffix}`.toUpperCase(),
        fullName: 'Attendance Student',
        email: studentEmail,
        classId: assignedClass._id,
      });

      attendanceDocument = await Attendance.create({
        classId: assignedClass._id,
        sectionId: null,
        date: attendanceDate,
        records: [{ studentId: student._id, status: 'PRESENT', remarks: '' }],
        markedBy: adminUser._id,
      });
    }

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    if (MONGO_AVAILABLE_FOR_TESTS) {
      adminToken = await login(adminEmail);
      teacherToken = await login(teacherEmail);
    }
  });

  after(async () => {
    if (isMongoConnected()) {
      await Promise.all([
        Attendance.deleteMany({}),
        Teacher.deleteMany({}),
        Student.deleteMany({}),
        User.deleteMany({}),
        ClassModel.deleteMany({}),
      ]).catch(() => {});
      await disconnectMongoDB().catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    if (fs.existsSync(TEST_DB_FILE)) fs.unlinkSync(TEST_DB_FILE);
  });

  test(
    'teacher history works with populated class assignments and stringified class objects',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);
      const classId = assignedClass._id.toString();

      const plain = await request('/api/attendance', {
        token: teacherToken,
        query: { classId },
      });
      assert.strictEqual(plain.status, 200, `plain classId failed: ${JSON.stringify(plain.body)}`);
      assert.strictEqual(plain.body.success, true);
      assert.strictEqual(plain.body.data.length, 1);
      assert.strictEqual(String(plain.body.data[0].classId), classId);
      assert.strictEqual(plain.body.data[0].className, assignedClass.name);

      const stringified = JSON.stringify({ _id: classId });
      const objectResult = await request('/api/attendance', {
        token: teacherToken,
        query: { classId: stringified },
      });
      assert.strictEqual(objectResult.status, 200, `stringified classId failed: ${JSON.stringify(objectResult.body)}`);
      assert.strictEqual(objectResult.body.data.length, 1);
      assert.strictEqual(String(objectResult.body.data[0].classId), classId);

      const invalid = await request('/api/attendance', {
        token: teacherToken,
        query: { classId: JSON.stringify({ _id: 'not-an-object-id' }) },
      });
      assert.strictEqual(invalid.status, 400);
      assert.strictEqual(invalid.body.success, false);
      assert.strictEqual(invalid.body.errorCode, 'INVALID_CLASS_ID');
      assert.ok(!String(invalid.body.message).includes('Cast to ObjectId'));
    }
  );

  test('admin query normalizes stringified objects and rejects invalid class objects without a 500', mongoTestOptions, async () => {
    assert.strictEqual(isMongoConnected(), true);
    const classId = assignedClass._id.toString();

    const valid = await request('/api/attendance', {
      token: adminToken,
      query: { classId: JSON.stringify({ id: classId }) },
    });
    assert.strictEqual(valid.status, 200, `admin stringified classId failed: ${JSON.stringify(valid.body)}`);
    assert.strictEqual(valid.body.data.length, 1);
    assert.strictEqual(String(valid.body.data[0].classId), classId);

    const invalid = await request('/api/attendance', {
      token: adminToken,
      query: { classId: '[object Object]' },
    });
    assert.strictEqual(invalid.status, 400);
    assert.strictEqual(invalid.body.errorCode, 'INVALID_CLASS_ID');
    assert.ok(!String(invalid.body.message).includes('Cast to ObjectId'));
  });

  test('history and reports accept normalized classId and return clean 400 for invalid IDs', mongoTestOptions, async () => {
    assert.strictEqual(isMongoConnected(), true);
    const classId = assignedClass._id.toString();
    const stringified = JSON.stringify({ _id: classId });

    const history = await request('/api/attendance/history', {
      token: teacherToken,
      query: { classId: stringified, date: attendanceDate },
    });
    assert.strictEqual(history.status, 200, `history failed: ${JSON.stringify(history.body)}`);
    assert.strictEqual(String(history.body.data.classId), classId);
    assert.strictEqual(history.body.data.records.length, 1);

    const invalidHistory = await request('/api/attendance/history', {
      token: teacherToken,
      query: { classId: JSON.stringify({ _id: 'bad' }), date: attendanceDate },
    });
    assert.strictEqual(invalidHistory.status, 400);
    assert.strictEqual(invalidHistory.body.errorCode, 'INVALID_CLASS_ID');

    const report = await request('/api/attendance/reports', {
      token: teacherToken,
      query: {
        type: 'daily',
        classId: stringified,
        fromDate: attendanceDate,
        toDate: attendanceDate,
      },
    });
    assert.strictEqual(report.status, 200, `report failed: ${JSON.stringify(report.body)}`);
    assert.strictEqual(report.body.success, true);
    assert.strictEqual(report.body.data.dailyData.length, 1);

    const invalidReport = await request('/api/attendance/reports', {
      token: teacherToken,
      query: {
        type: 'daily',
        classId: '[object Object]',
        fromDate: attendanceDate,
        toDate: attendanceDate,
      },
    });
    assert.strictEqual(invalidReport.status, 400);
    assert.strictEqual(invalidReport.body.errorCode, 'INVALID_CLASS_ID');
  });

  test('teacher class assignment authorization remains enforced', mongoTestOptions, async () => {
    assert.strictEqual(isMongoConnected(), true);
    const res = await request('/api/attendance', {
      token: teacherToken,
      query: { classId: unassignedClass._id.toString() },
    });
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.body.success, false);
    assert.match(res.body.message, /Not assigned to this class/i);
    assert.ok(attendanceDocument);
  });
});
