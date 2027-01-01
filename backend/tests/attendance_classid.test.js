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
const Section = require('../src/models/Section');
const AuditLog = require('../src/models/AuditLog');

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
let studentToken;
let adminUser;
let teacherUser;
let assignedClass;
let unassignedClass;
let attendanceDocument;
let attendanceStudent;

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
      attendanceStudent = student;
      await User.create({ email: studentEmail, fullName: student.fullName, role: 'student', isActive: true, passwordHash, studentId: student._id, portalAccess: ['student'] });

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
      studentToken = await login(studentEmail);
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

  test('teacher history rows contain the saved student and marker details', mongoTestOptions, async () => {
    const response = await request('/api/attendance', { token: teacherToken, query: { format: 'rows', classId: assignedClass._id.toString(), date: attendanceDate } });
    assert.equal(response.status, 200);
    assert.equal(response.body.data.length, 1);
    assert.equal(response.body.data[0].studentName, attendanceStudent.fullName);
    assert.equal(response.body.data[0].enrollmentNumber, attendanceStudent.enrollmentNumber);
    assert.equal(response.body.data[0].markedByEmail, adminUser.email);
    assert.equal(response.body.data[0].remarks, '');
  });

  test('teacher cannot view attendance for an unassigned class', mongoTestOptions, async () => {
    assert.strictEqual(isMongoConnected(), true);
    const res = await request('/api/attendance', {
      token: teacherToken,
      query: { classId: unassignedClass._id.toString() },
    });
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.body.success, false);
    assert.ok(attendanceDocument);
  });

  test('attendance saves, edits remarks, rejects duplicate students, and restricts unassigned classes', mongoTestOptions, async () => {
    const post = async (body, token=adminToken) => {
      const res = await fetch(`${baseUrl}/api/attendance`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    };
    const body = { classId: assignedClass._id.toString(), date: '2026-12-02', records: [{ studentId: attendanceStudent._id.toString(), status: 'LEAVE', remarks: 'Initial' }] };
    assert.equal((await post(body,teacherToken)).status,403);
    const saved = await post(body);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const edited = await post({ ...body, records: [{ ...body.records[0], remarks: 'Updated' }] });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    const stored = await Attendance.find({ classId: body.classId, date: body.date });
    assert.equal(stored.length, 1);
    assert.equal(stored[0].records[0].remarks, 'Updated');
    const modification = await AuditLog.findOne({ module: 'attendance', entityId: stored[0]._id.toString(), 'previousValues.records': { $exists: true } }).sort({ createdAt: -1 });
    assert.equal(modification?.previousValues?.records?.[0]?.remarks, 'Initial');
    assert.equal(modification?.newValues?.records?.[0]?.remarks, 'Updated');
    const repeated = await post({ ...body, records: [{ ...body.records[0], remarks: 'Updated' }] });
    assert.equal(repeated.status, 409);
    const duplicate = await post({ ...body, records: [body.records[0], body.records[0]] });
    assert.equal(duplicate.status, 400);
    const forbidden = await post({ ...body, classId: unassignedClass._id.toString() });
    assert.equal(forbidden.status, 403);
  });

  test('students can only read their own attendance and cannot mark attendance', mongoTestOptions, async () => {
    const own = await request('/api/attendance', { token: studentToken, query: { studentId: new (require('mongoose').Types.ObjectId)() } });
    assert.equal(own.status, 200);
    assert.ok(own.body.data.length > 0);
    assert.ok(own.body.data.every(row => !row.records));
    const response = await fetch(`${baseUrl}/api/attendance`, { method: 'POST', headers: { Authorization: `Bearer ${studentToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ classId: assignedClass._id, date: '2026-12-03', records: [{ studentId: attendanceStudent._id, status: 'PRESENT' }] }) });
    assert.equal(response.status, 403);
    const roster = await request('/api/attendance/students', { token: studentToken, query: { classId: assignedClass._id.toString() } });
    assert.equal(roster.status, 403);
    const adminRoster = await request('/api/attendance/students', { token: adminToken, query: { classId: assignedClass._id.toString() } });
    assert.equal(adminRoster.status, 200);
  });

  test('monthly and yearly reports count real attendance records', mongoTestOptions, async () => {
    for (const [type, field] of [['monthly', 'monthly'], ['yearly', 'yearly']]) {
      const result = await request('/api/attendance/reports', { token: adminToken, query: { type, classId: assignedClass._id.toString(), fromDate: '2026-12-01', toDate: '2026-12-31' } });
      assert.equal(result.status, 200, JSON.stringify(result.body));
      assert.equal(result.body.data[field][0].total, 2);
      assert.equal(result.body.data[field][0].leave, 1);
    }
  });

  test('daily reads, exports and dashboard respect section ownership', mongoTestOptions, async () => {
    const allowedSection = await Section.create({ classId: assignedClass._id, name: 'A' });
    const otherSection = await Section.create({ classId: assignedClass._id, name: 'B' });
    const leaveStudent = await Student.create({ enrollmentNumber: `LEAVE-${suffix}`, fullName: 'Leave Student', email: `leave.${suffix}@schoolportal-verified.example`, classId: assignedClass._id, sectionId: allowedSection._id });
    await Teacher.findByIdAndUpdate(teacherUser.teacherId, { assignedClasses: [{ classId: assignedClass._id, sectionId: allowedSection._id }] });
    const today = new Date().toISOString().split('T')[0];
    await Attendance.create({ classId: assignedClass._id, sectionId: allowedSection._id, date: today, markedBy: adminUser._id, records: [{ studentId: attendanceStudent._id, status: 'PRESENT' }, { studentId: leaveStudent._id, status: 'LEAVE' }] });
    await Attendance.create({ classId: assignedClass._id, sectionId: otherSection._id, date: today, markedBy: adminUser._id, records: [{ studentId: attendanceStudent._id, status: 'ABSENT' }] });
    const allowed = await request('/api/attendance', { token: teacherToken, query: { classId: assignedClass._id.toString(), sectionId: allowedSection._id.toString(), date: today } });
    assert.equal(allowed.status, 200, JSON.stringify(allowed.body));
    assert.equal(allowed.body.data.length, 1);
    const forbidden = await request('/api/attendance', { token: teacherToken, query: { classId: assignedClass._id.toString(), sectionId: otherSection._id.toString(), date: today } });
    assert.equal(forbidden.status, 403);
    for (const endpoint of ['students','export/excel','reports']) {
      const response = await request('/api/attendance/'+endpoint, {token:teacherToken,
        query:{classId:String(assignedClass._id),sectionId:String(otherSection._id),type:'daily',fromDate:today,toDate:today}});
      assert.equal(response.status,403,endpoint);
    }
    const unscopedRoster = await request('/api/attendance/students', { token: teacherToken, query: { classId: assignedClass._id.toString() } });
    assert.equal(unscopedRoster.status, 403);
    const unscopedHistory = await request('/api/attendance/history', { token: teacherToken, query: { classId: assignedClass._id.toString(), date: today } });
    assert.equal(unscopedHistory.status, 403);
    const unscopedSave = await fetch(`${baseUrl}/api/attendance`, { method: 'POST', headers: { Authorization: `Bearer ${teacherToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ classId: assignedClass._id, date: today, records: [{ studentId: attendanceStudent._id, status: 'PRESENT' }] }) });
    assert.equal(unscopedSave.status, 403);
    assert.equal(await Attendance.countDocuments({classId:assignedClass._id,sectionId:null,date:today}),0);
    const dashboard = await request('/api/attendance/dashboard/stats', { token: teacherToken });
    assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body));
    assert.equal(dashboard.body.data.todayAttendance.length, 1);
    const [sheet] = dashboard.body.data.todayAttendance;
    assert.equal(sheet.className, assignedClass.name);
    assert.equal(sheet.sectionName, 'A');
    assert.deepEqual(sheet.records, [{status:'PRESENT'}, {status:'LEAVE'}]);
    assert.equal(dashboard.body.data.todayPresent, 1);
    assert.equal(dashboard.body.data.todayAbsent, 0);
    assert.equal(dashboard.body.data.attendancePercentage, 50);
    assert.equal(dashboard.body.data.assignedClasses[0].sectionName, 'A');
    const assignments = await request('/api/attendance/assigned-classes', { token: teacherToken });
    assert.equal(assignments.status, 200, JSON.stringify(assignments.body));
    assert.equal(assignments.body.data[0].classId, assignedClass._id.toString());
    assert.equal(assignments.body.data[0].sectionId, allowedSection._id.toString());
  });
});
