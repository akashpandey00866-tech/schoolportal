process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test_attendance_safety';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Attendance = require('../src/models/Attendance');
const { connectMongoDB, isMongoConnected } = require('../src/config/database');

test('test mode refuses remote MongoDB before connecting', async () => {
  assert.equal(await connectMongoDB('mongodb://example.com:27017/schoolportal_test_attendance_safety'), false);
  assert.equal(isMongoConnected(), false);
});

test('attendance model accepts all supported statuses', async () => {
  const studentId = new mongoose.Types.ObjectId();
  const document = new Attendance({ classId: new mongoose.Types.ObjectId(), date: '2026-12-01', markedBy: new mongoose.Types.ObjectId(), records: ['PRESENT', 'ABSENT', 'LATE', 'LEAVE', 'HALF_DAY', 'EXCUSED'].map(status => ({ studentId, status })) });
  await document.validate();
});

test('attendance percentages use the same policy as summary counts', async () => {
  const { calculateAttendancePercentage, calculateAttendanceStats } = await import('../../frontend/src/attendance/constants/attendanceStatuses.js');
  const records = ['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'LEAVE', 'EXCUSED'].map(status => ({ status }));
  assert.equal(calculateAttendancePercentage(records), '50.0');
  assert.equal(calculateAttendanceStats(records).percentage, '50.0');
});
