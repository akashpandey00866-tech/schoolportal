const os = require('os');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
// Dedicated database for this file so bulk actions never see users created
// concurrently by other test files sharing schoolportal_test.
process.env.MONGODB_DB_NAME = 'schoolportal_test_admin_actions';
const TEST_DB_FILE = path.join(
  os.tmpdir(),
  `schoolportal_admin_reset_email_${process.pid}_${Date.now()}.json`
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
const { Otp, hashResetToken } = require('../src/models/Otp');
const Student = require('../src/models/Student');
const Teacher = require('../src/models/Teacher');
const AuditLog = require('../src/models/AuditLog');

// The backend reset-link flow stores single-use tokens in MongoDB. Skip the
// DB-backed integration assertions when no database is configured; the
// fail-closed 503 behaviour is covered by forgot_password.test.js.
const MONGO_AVAILABLE_FOR_TESTS = Boolean(config.mongodb.uri);
const mongoTestOptions = MONGO_AVAILABLE_FOR_TESTS
  ? {}
  : { skip: 'MONGODB_URI is not configured; admin reset emails require MongoDB' };

const suffix = `${process.pid}.${Date.now()}`;
const adminEmail = `admin.reset.${suffix}@schoolportal-verified.example`;
const teacherEmail = `teacher.reset.${suffix}@schoolportal-verified.example`;
const studentEmail = `student.reset.${suffix}@schoolportal-verified.example`;
const failureTeacherEmail = `teacher.failure.${suffix}@schoolportal-verified.example`;
const adminTargetEmail = `noteligible.reset.${suffix}@schoolportal-verified.example`;
const inactiveTeacherEmail = `teacher.inactive.${suffix}@schoolportal-verified.example`;
const initialPassword = 'InitialResetPass!42';
const teacherEmployeeCode = `TCH-${suffix}`.toUpperCase();
const studentEnrollmentNumber = `ENR-${suffix}`.toUpperCase();

let server;
let baseUrl;
let adminToken;
let teacherToken;
let adminUser;
let teacherUser;
let studentUser;
let failureTeacherUser;
let notEligibleUser;
let inactiveTeacherUser;
let noEmailUserId;

const createdEmails = [
  adminEmail,
  teacherEmail,
  studentEmail,
  failureTeacherEmail,
  adminTargetEmail,
  inactiveTeacherEmail,
];
const createdTargetIds = [];

async function request(pathname, { method = 'GET', body, token } = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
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

async function login(identifier, password) {
  return request('/api/auth/login', {
    method: 'POST',
    body: { identifier, password },
  });
}

function installMockEmailTransport(sentEmails, { reject = false, rejectRecipient = null } = {}) {
  global.__MOCK_EMAIL_TRANSPORT = {
    verify: async () => true,
    sendMail: async (opts) => {
      const recipient = String(opts.to || '').toLowerCase();
      const shouldReject =
        reject ||
        (rejectRecipient && recipient === String(rejectRecipient).toLowerCase());
      sentEmails.push(opts);
      if (shouldReject) {
        return { messageId: null, accepted: [], rejected: [opts.to] };
      }
      return { messageId: `admin-reset-${sentEmails.length}`, accepted: [opts.to], rejected: [] };
    },
  };
}

function extractResetLink(email) {
  const match = String(email?.text || '').match(/https?:\/\/[^\s]+\/reset-password\?[^\s]+/i);
  assert.ok(match, 'expected a /reset-password link in the email body');
  return match[0];
}

function extractUniquePassword(email) {
  const match = String(email?.text || '').match(/^Unique Password:\s*(\S+)\s*$/m);
  assert.ok(match, 'expected a Unique Password line in the email body');
  return match[1];
}

function assertStrongPassword(password) {
  assert.ok(typeof password === 'string' && password.length >= 12, 'password should be at least 12 chars');
  assert.match(password, /[A-Z]/, 'password should contain an uppercase letter');
  assert.match(password, /[a-z]/, 'password should contain a lowercase letter');
  assert.match(password, /[0-9]/, 'password should contain a digit');
  assert.match(password, /[^A-Za-z0-9]/, 'password should contain a symbol');
}

function maskedEmail(email) {
  const clean = String(email || '').toLowerCase();
  const at = clean.lastIndexOf('@');
  return `${clean.slice(0, 2)}***${clean.slice(at)}`;
}

describe('Admin password reset emails for Teacher and Student accounts', () => {
  before(async () => {
    if (MONGO_AVAILABLE_FOR_TESTS) {
      const connected = await connectMongoDB();
      assert.strictEqual(connected, true, 'MongoDB test connection should succeed');

      await Promise.all([
        User.deleteMany({}),
        Otp.deleteMany({}),
        Student.deleteMany({}),
        Teacher.deleteMany({}),
        AuditLog.collection.deleteMany({}),
      ]);

      const passwordHash = await bcrypt.hash(initialPassword, 10);

      adminUser = await User.create({
        email: adminEmail,
        fullName: 'Admin Reset Tester',
        role: 'super_admin',
        isOwner: true,
        isActive: true,
        passwordHash,
        portalAccess: ['admin', 'teacher', 'student', 'result_publication', 'accounts'],
      });
      createdTargetIds.push(adminUser._id.toString());

      notEligibleUser = await User.create({
        email: adminTargetEmail,
        fullName: 'Admin Role Target',
        role: 'admin',
        isActive: true,
        passwordHash,
        portalAccess: ['admin', 'result_publication', 'accounts'],
      });
      createdTargetIds.push(notEligibleUser._id.toString());

      teacherUser = await User.create({
        email: teacherEmail,
        fullName: 'Teacher Reset Tester',
        role: 'teacher',
        isActive: true,
        passwordHash,
        portalAccess: ['teacher'],
      });
      createdTargetIds.push(teacherUser._id.toString());

      const teacherProfile = await Teacher.create({
        userId: teacherUser._id,
        employeeCode: teacherEmployeeCode,
        fullName: teacherUser.fullName,
        email: teacherEmail,
      });
      teacherUser.teacherId = teacherProfile._id;
      await teacherUser.save();

      studentUser = await User.create({
        email: studentEmail,
        fullName: 'Student Reset Tester',
        role: 'student',
        isActive: true,
        passwordHash,
        portalAccess: ['student'],
      });
      createdTargetIds.push(studentUser._id.toString());

      const studentProfile = await Student.create({
        userId: studentUser._id,
        enrollmentNumber: studentEnrollmentNumber,
        fullName: studentUser.fullName,
        email: studentEmail,
        classId: new mongoose.Types.ObjectId(),
      });
      studentUser.studentId = studentProfile._id;
      await studentUser.save();

      failureTeacherUser = await User.create({
        email: failureTeacherEmail,
        fullName: 'Failure Path Teacher',
        role: 'teacher',
        isActive: true,
        passwordHash,
        portalAccess: ['teacher'],
      });
      createdTargetIds.push(failureTeacherUser._id.toString());

      inactiveTeacherUser = await User.create({
        email: inactiveTeacherEmail,
        fullName: 'Inactive Teacher',
        role: 'teacher',
        isActive: false,
        passwordHash,
        portalAccess: ['teacher'],
      });
      createdTargetIds.push(inactiveTeacherUser._id.toString());

      // Bypass the required-email schema validator to exercise a legacy/malformed
      // Teacher/Student user record that has no email address at all.
      const noEmailInsert = await User.collection.insertOne({
        fullName: 'No Email Student',
        role: 'student',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      noEmailUserId = String(noEmailInsert.insertedId);
      createdTargetIds.push(noEmailUserId);
    }

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    if (MONGO_AVAILABLE_FOR_TESTS) {
      const adminLogin = await login(adminEmail, initialPassword);
      assert.strictEqual(
        adminLogin.status,
        200,
        `admin login failed: ${JSON.stringify(adminLogin.body)}`
      );
      adminToken = adminLogin.body.token;
      assert.ok(adminToken, 'admin login should return a JWT');

      const teacherLogin = await login(teacherEmail, initialPassword);
      assert.strictEqual(teacherLogin.status, 200);
      teacherToken = teacherLogin.body.token;
    }
  });

  after(async () => {
    delete global.__MOCK_EMAIL_TRANSPORT;
    delete global.__MOCK_RESEND_CLIENT;

    if (isMongoConnected()) {
      await Otp.deleteMany({ email: { $in: createdEmails } }).catch(() => {});
      await Student.deleteMany({ email: { $in: createdEmails } }).catch(() => {});
      await Teacher.deleteMany({ email: { $in: createdEmails } }).catch(() => {});
      await User.deleteMany({ email: { $in: createdEmails } }).catch(() => {});
      if (noEmailUserId) {
        await User.collection.deleteOne({ _id: new mongoose.Types.ObjectId(noEmailUserId) }).catch(() => {});
      }
      if (createdTargetIds.length > 0) {
        // Audit logs are append-only through the Mongoose model; remove test
        // entries directly for cleanup of the shared test database.
        await AuditLog.collection
          .deleteMany({ 'details.targetUserId': { $in: createdTargetIds } })
          .catch(() => {});
      }
      await disconnectMongoDB().catch(() => {});
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (fs.existsSync(TEST_DB_FILE)) {
      fs.unlinkSync(TEST_DB_FILE);
    }
  });

  test(
    'unauthenticated/non-admin requests are blocked; non-teacher/student and missing-email targets are rejected',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);

      const endpoint = (id) => `/api/admin/users/${id}/send-password-reset-email`;

      const unauth = await request(endpoint(teacherUser._id.toString()), { method: 'POST' });
      assert.strictEqual(unauth.status, 401);
      assert.strictEqual(unauth.body.success, false);

      const nonAdmin = await request(endpoint(teacherUser._id.toString()), {
        method: 'POST',
        token: teacherToken,
      });
      assert.strictEqual(nonAdmin.status, 403);
      assert.strictEqual(nonAdmin.body.success, false);

      const notEligible = await request(endpoint(notEligibleUser._id.toString()), {
        method: 'POST',
        token: adminToken,
      });
      assert.strictEqual(notEligible.status, 400);
      assert.strictEqual(notEligible.body.success, false);
      assert.strictEqual(notEligible.body.errorCode, 'UNSUPPORTED_ROLE');

      const uniqueEndpoint = (id) => `/api/admin/users/${id}/send-unique-password`;
      const uniqueUnauth = await request(uniqueEndpoint(teacherUser._id.toString()), {
        method: 'POST',
      });
      assert.strictEqual(uniqueUnauth.status, 401);
      assert.strictEqual(uniqueUnauth.body.success, false);

      const uniqueNonAdmin = await request(uniqueEndpoint(teacherUser._id.toString()), {
        method: 'POST',
        token: teacherToken,
      });
      assert.strictEqual(uniqueNonAdmin.status, 403);
      assert.strictEqual(uniqueNonAdmin.body.success, false);

      const uniqueAdminTarget = await request(uniqueEndpoint(notEligibleUser._id.toString()), {
        method: 'POST',
        token: adminToken,
      });
      assert.strictEqual(uniqueAdminTarget.status, 400);
      assert.strictEqual(uniqueAdminTarget.body.success, false);
      assert.strictEqual(uniqueAdminTarget.body.errorCode, 'UNSUPPORTED_ROLE');

      const inactiveReset = await request(endpoint(inactiveTeacherUser._id.toString()), {
        method: 'POST',
        token: adminToken,
      });
      assert.strictEqual(inactiveReset.status, 400);
      assert.strictEqual(inactiveReset.body.errorCode, 'USER_INACTIVE');

      const inactiveUnique = await request(uniqueEndpoint(inactiveTeacherUser._id.toString()), {
        method: 'POST',
        token: adminToken,
      });
      assert.strictEqual(inactiveUnique.status, 400);
      assert.strictEqual(inactiveUnique.body.errorCode, 'USER_INACTIVE');

      for (const bulkPath of [
        '/api/admin/users/send-all-password-reset-emails',
        '/api/admin/users/send-all-unique-passwords',
      ]) {
        const bulkUnauth = await request(bulkPath, { method: 'POST' });
        assert.strictEqual(bulkUnauth.status, 401);
        const bulkNonAdmin = await request(bulkPath, { method: 'POST', token: teacherToken });
        assert.strictEqual(bulkNonAdmin.status, 403);
      }

      const missingEmail = await request(endpoint(noEmailUserId), {
        method: 'POST',
        token: adminToken,
      });
      assert.strictEqual(missingEmail.status, 400);
      assert.strictEqual(missingEmail.body.success, false);
      assert.strictEqual(missingEmail.body.errorCode, 'INVALID_EMAIL');

      const unknownUser = await request(endpoint('000000000000000000000000'), {
        method: 'POST',
        token: adminToken,
      });
      assert.strictEqual(unknownUser.status, 404);
      assert.strictEqual(unknownUser.body.success, false);
      assert.strictEqual(unknownUser.body.errorCode, 'USER_NOT_FOUND');
    }
  );

  test(
    'Admin can send a reset/setup email to a Teacher; the emailed link resets the password and allows login',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);
      const sentEmails = [];
      installMockEmailTransport(sentEmails);

      const res = await request(`/api/admin/users/${teacherUser._id.toString()}/send-password-reset-email`, {
        method: 'POST',
        token: adminToken,
      });

      assert.strictEqual(res.status, 200, `expected 200, got ${JSON.stringify(res.body)}`);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.email, maskedEmail(teacherEmail));
      assert.match(res.body.message, /Password reset \/ setup email sent/i);
      assert.strictEqual(res.body.resetLink, undefined);
      assert.strictEqual(res.body.token, undefined);
      assert.ok(!JSON.stringify(res.body).includes('/reset-password?token='));
      assert.ok(!JSON.stringify(res.body).includes(initialPassword));

      assert.strictEqual(sentEmails.length, 1);
      const email = sentEmails[0];
      assert.strictEqual(email.to, teacherEmail);
      assert.match(email.subject, /Set \/ Reset Your Password/);
      assert.ok(email.text.includes('Teacher Reset Tester'));
      assert.ok(email.text.includes(teacherEmail));
      assert.ok(email.text.includes(teacherEmployeeCode));
      assert.ok(!email.text.includes(initialPassword), 'email must never contain a plaintext password');
      assert.ok(!email.html.includes(initialPassword), 'HTML email must never contain a plaintext password');
      assert.ok(email.html.includes(teacherEmployeeCode));

      const resetLink = extractResetLink(email);
      const resetUrl = new URL(resetLink);
      assert.strictEqual(resetUrl.pathname, '/reset-password');
      assert.strictEqual(resetUrl.searchParams.get('email'), teacherEmail);
      const rawToken = resetUrl.searchParams.get('token');
      assert.ok(rawToken && rawToken.length === 64, 'reset link should carry a 64-char opaque token');

      const tokenRecord = await Otp.findOne({
        email: teacherEmail,
        purpose: 'password_reset_token',
        consumed: false,
      }).select('+resetToken');
      assert.ok(tokenRecord, 'a reset token record should be stored');
      assert.notStrictEqual(tokenRecord.resetToken, rawToken);
      assert.strictEqual(tokenRecord.resetToken, hashResetToken(rawToken));
      assert.ok(tokenRecord.expiresAt.getTime() > Date.now());
      assert.ok(tokenRecord.expiresAt.getTime() <= Date.now() + 61 * 60 * 1000);

      const auditLog = await AuditLog.findOne({
        action: 'ADMIN_PASSWORD_RESET_EMAIL_SENT',
        'details.targetUserId': teacherUser._id.toString(),
      }).lean();
      assert.ok(auditLog, 'expected an audit log for the admin reset email');
      assert.strictEqual(auditLog.status, 'SUCCESS');
      assert.strictEqual(auditLog.details.email, maskedEmail(teacherEmail));
      assert.ok(!JSON.stringify(auditLog).includes(teacherEmail));

      // The emailed link completes through the existing working backend reset flow.
      const newPassword = 'TeacherNewPass!77';
      const reset = await request('/api/auth/forgot-password/reset-with-link', {
        method: 'POST',
        body: {
          email: teacherEmail,
          token: rawToken,
          newPassword,
          confirmPassword: newPassword,
        },
      });
      assert.strictEqual(
        reset.status,
        200,
        `teacher reset via emailed link failed: ${JSON.stringify(reset.body)}`
      );
      assert.strictEqual(reset.body.success, true);

      const loginNew = await login(teacherEmail, newPassword);
      assert.strictEqual(loginNew.status, 200, 'teacher should log in with the new password');
      assert.strictEqual(loginNew.body.success, true);
      assert.strictEqual(loginNew.body.user?.role, 'teacher');
      assert.ok(loginNew.body.token);

      const loginOld = await login(teacherEmail, initialPassword);
      assert.strictEqual(loginOld.status, 401, 'old teacher password must stop working');

      const updatedTeacher = await User.findOne({ email: teacherEmail })
        .select('+passwordHash')
        .lean();
      assert.strictEqual(await bcrypt.compare(newPassword, updatedTeacher.passwordHash), true);
      assert.strictEqual(updatedTeacher.role, 'teacher');
      assert.ok(updatedTeacher.teacherId, 'teacher profile link must be preserved');

      // Replaying the same link is blocked.
      const replay = await request('/api/auth/forgot-password/reset-with-link', {
        method: 'POST',
        body: {
          email: teacherEmail,
          token: rawToken,
          newPassword: 'AnotherTeacherPass!88',
          confirmPassword: 'AnotherTeacherPass!88',
        },
      });
      assert.strictEqual(replay.status, 400);
      assert.strictEqual(replay.body.errorCode, 'INVALID_RESET_LINK');
    }
  );

  test(
    'Admin can send a reset/setup email to a Student and the emailed link sets a working password',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);
      const sentEmails = [];
      installMockEmailTransport(sentEmails);

      const res = await request(`/api/admin/users/${studentUser._id.toString()}/send-password-reset-email`, {
        method: 'POST',
        token: adminToken,
      });

      assert.strictEqual(res.status, 200, `expected 200, got ${JSON.stringify(res.body)}`);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.email, maskedEmail(studentEmail));
      assert.ok(!JSON.stringify(res.body).includes('/reset-password?token='));

      assert.strictEqual(sentEmails.length, 1);
      const email = sentEmails[0];
      assert.strictEqual(email.to, studentEmail);
      assert.ok(email.text.includes('Student Reset Tester'));
      assert.ok(email.text.includes(studentEmail));
      assert.ok(email.text.includes(studentEnrollmentNumber));
      assert.ok(email.html.includes(studentEnrollmentNumber));

      const resetLink = extractResetLink(email);
      const resetUrl = new URL(resetLink);
      assert.strictEqual(resetUrl.pathname, '/reset-password');
      assert.strictEqual(resetUrl.searchParams.get('email'), studentEmail);
      const rawToken = resetUrl.searchParams.get('token');
      assert.ok(rawToken && rawToken.length === 64);

      const tokenRecord = await Otp.findOne({
        email: studentEmail,
        purpose: 'password_reset_token',
        consumed: false,
      }).select('+resetToken');
      assert.ok(tokenRecord);
      assert.strictEqual(tokenRecord.resetToken, hashResetToken(rawToken));

      const newPassword = 'StudentNewPass!55';
      const reset = await request('/api/auth/forgot-password/reset-with-link', {
        method: 'POST',
        body: {
          email: studentEmail,
          token: rawToken,
          newPassword,
          confirmPassword: newPassword,
        },
      });
      assert.strictEqual(
        reset.status,
        200,
        `student reset via emailed link failed: ${JSON.stringify(reset.body)}`
      );
      assert.strictEqual(reset.body.success, true);

      const loginNew = await login(studentEmail, newPassword);
      assert.strictEqual(loginNew.status, 200, 'student should log in with the new password');
      assert.strictEqual(loginNew.body.user?.role, 'student');
      assert.ok(loginNew.body.token);

      const loginOld = await login(studentEmail, initialPassword);
      assert.strictEqual(loginOld.status, 401, 'old student password must stop working');

      const updatedStudent = await User.findOne({ email: studentEmail })
        .select('+passwordHash')
        .lean();
      assert.strictEqual(await bcrypt.compare(newPassword, updatedStudent.passwordHash), true);
      assert.strictEqual(updatedStudent.role, 'student');
      assert.ok(updatedStudent.studentId, 'student profile link must be preserved');
    }
  );

  test(
    'email delivery failure invalidates the new token, returns a clear error, and does not leak the link',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);
      const sentEmails = [];
      installMockEmailTransport(sentEmails, { reject: true });

      const beforeUnconsumed = await Otp.countDocuments({
        email: failureTeacherEmail,
        purpose: 'password_reset_token',
        consumed: false,
      });

      const res = await request(
        `/api/admin/users/${failureTeacherUser._id.toString()}/send-password-reset-email`,
        { method: 'POST', token: adminToken }
      );

      assert.strictEqual(res.status, 502);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.errorCode, 'EMAIL_DELIVERY_FAILED');
      assert.match(res.body.message, /Unable to send the password reset email/i);
      assert.ok(!JSON.stringify(res.body).includes('/reset-password?token='));
      assert.ok(!JSON.stringify(res.body).includes('InitialResetPass'));

      assert.strictEqual(sentEmails.length, 1);
      for (const field of ['text', 'html']) {
        assert.ok(!String(sentEmails[0][field]).includes('InitialResetPass'));
      }

      const afterUnconsumed = await Otp.countDocuments({
        email: failureTeacherEmail,
        purpose: 'password_reset_token',
        consumed: false,
      });
      assert.strictEqual(afterUnconsumed, beforeUnconsumed, 'failed delivery must not leave an active token');
      const failedToken = await Otp.findOne({
        email: failureTeacherEmail,
        purpose: 'password_reset_token',
      }).sort({ createdAt: -1 });
      assert.ok(failedToken);
      assert.strictEqual(failedToken.consumed, true);
      assert.ok(failedToken.consumedAt);

      const failedAudit = await AuditLog.findOne({
        action: 'ADMIN_PASSWORD_RESET_EMAIL_FAILED',
        'details.targetUserId': failureTeacherUser._id.toString(),
      }).lean();
      assert.ok(failedAudit, 'expected a failure audit log');
      assert.strictEqual(failedAudit.status, 'FAILURE');
      assert.strictEqual(failedAudit.details.email, maskedEmail(failureTeacherEmail));
    }
  );

  test(
    'single unique password failure leaves the existing password unchanged and never leaks the password',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);
      const sentEmails = [];
      installMockEmailTransport(sentEmails, { reject: true });

      const beforeUser = await User.findById(failureTeacherUser._id).select('+passwordHash').lean();
      assert.ok(beforeUser.passwordHash);

      const res = await request(
        `/api/admin/users/${failureTeacherUser._id.toString()}/send-unique-password`,
        { method: 'POST', token: adminToken }
      );

      assert.strictEqual(res.status, 502);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.errorCode, 'EMAIL_DELIVERY_FAILED');
      assert.match(res.body.message, /account password was not changed/i);
      assert.ok(!JSON.stringify(res.body).includes(initialPassword));

      assert.strictEqual(sentEmails.length, 1);
      const rejectedPassword = extractUniquePassword(sentEmails[0]);
      assertStrongPassword(rejectedPassword);
      assert.ok(
        !JSON.stringify(res.body).includes(rejectedPassword),
        'API response must never contain the generated password'
      );

      const afterUser = await User.findById(failureTeacherUser._id).select('+passwordHash').lean();
      assert.strictEqual(
        afterUser.passwordHash,
        beforeUser.passwordHash,
        'failed email delivery must restore the previous password hash'
      );

      const loginOld = await login(failureTeacherEmail, initialPassword);
      assert.strictEqual(loginOld.status, 200, 'existing password must keep working after email failure');
      assert.strictEqual(
        await bcrypt.compare(rejectedPassword, afterUser.passwordHash),
        false,
        'password from failed email must not match the stored hash'
      );

      const failedAudit = await AuditLog.findOne({
        action: 'ADMIN_UNIQUE_PASSWORD_EMAIL_FAILED',
        'details.targetUserId': failureTeacherUser._id.toString(),
      })
        .sort({ createdAt: -1 })
        .lean();
      assert.ok(failedAudit, 'expected a unique-password failure audit log');
      assert.strictEqual(failedAudit.status, 'FAILURE');
      const auditJson = JSON.stringify(failedAudit);
      assert.ok(!auditJson.includes(rejectedPassword));
      assert.ok(!auditJson.includes(failureTeacherEmail));
    }
  );

  test(
    'Admin can send unique passwords to an active Teacher and Student; passwords do not repeat, are never returned, and work for login',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);
      const targets = [
        { user: teacherUser, email: teacherEmail, previousPassword: 'TeacherNewPass!77', role: 'teacher' },
        { user: studentUser, email: studentEmail, previousPassword: 'StudentNewPass!55', role: 'student' },
      ];

      for (const target of targets) {
        const sentEmails = [];
        installMockEmailTransport(sentEmails);
        const beforeUser = await User.findById(target.user._id).select('+passwordHash').lean();
        assert.ok(beforeUser.passwordHash);

        const res = await request(
          `/api/admin/users/${target.user._id.toString()}/send-unique-password`,
          { method: 'POST', token: adminToken }
        );

        assert.strictEqual(res.status, 200, `expected 200, got ${JSON.stringify(res.body)}`);
        assert.strictEqual(res.body.success, true);
        assert.strictEqual(res.body.email, maskedEmail(target.email));
        assert.match(res.body.message, /unique password was generated and emailed/i);
        assert.strictEqual(res.body.password, undefined);
        assert.ok(!JSON.stringify(res.body).includes(target.previousPassword));
        assert.ok(!JSON.stringify(res.body).includes('Unique Password:'));

        assert.strictEqual(sentEmails.length, 1);
        const email = sentEmails[0];
        assert.strictEqual(email.to, target.email);
        assert.match(email.subject, /Your New Unique Password/);
        assert.ok(email.text.includes(target.email));
        assert.ok(email.text.includes('Teacher') || email.text.includes('Student'));
        assert.ok(!email.text.includes(target.previousPassword));
        assert.ok(!email.html.includes(target.previousPassword));
        const newPassword = extractUniquePassword(email);
        assertStrongPassword(newPassword);
        assert.notStrictEqual(newPassword, target.previousPassword);
        assert.ok(!JSON.stringify(res.body).includes(newPassword), 'API response must never contain the unique password');

        const updated = await User.findById(target.user._id).select('+passwordHash').lean();
        assert.ok(updated.passwordHash && updated.passwordHash !== newPassword, 'MongoDB must store only a hash');
        assert.strictEqual(await bcrypt.compare(newPassword, updated.passwordHash), true);
        assert.strictEqual(await bcrypt.compare(target.previousPassword, updated.passwordHash), false);
        assert.notStrictEqual(updated.passwordHash, beforeUser.passwordHash);

        const loginNew = await login(target.email, newPassword);
        assert.strictEqual(loginNew.status, 200, `login with unique password failed for ${target.email}`);
        assert.strictEqual(loginNew.body.success, true);
        assert.strictEqual(loginNew.body.user?.role, target.role);

        const auditLog = await AuditLog.findOne({
          action: 'ADMIN_UNIQUE_PASSWORD_EMAIL_SENT',
          'details.targetUserId': target.user._id.toString(),
        })
          .sort({ createdAt: -1 })
          .lean();
        assert.ok(auditLog, 'expected a unique-password success audit log');
        assert.strictEqual(auditLog.status, 'SUCCESS');
        assert.ok(!JSON.stringify(auditLog).includes(newPassword));
        assert.ok(!JSON.stringify(auditLog).includes(target.email));

        const activeResetTokens = await Otp.countDocuments({
          email: target.email,
          purpose: 'password_reset_token',
          consumed: false,
        });
        assert.strictEqual(activeResetTokens, 0, 'existing reset links should be invalidated after a unique password');
      }
    }
  );

  test(
    'bulk Send All Users Reset Link emails active Teacher/Student only, skips missing email, and reports summary',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);
      const expectedCandidates = await User.find({
        role: { $in: ['teacher', 'student'] },
        isActive: { $ne: false },
      }).lean();
      const expectedMissingEmail = expectedCandidates.filter((user) => !user.email).length;
      const expectedValid = expectedCandidates.length - expectedMissingEmail;

      const sentEmails = [];
      installMockEmailTransport(sentEmails);

      const res = await request('/api/admin/users/send-all-password-reset-emails', {
        method: 'POST',
        token: adminToken,
      });

      assert.strictEqual(res.status, 200, `expected 200, got ${JSON.stringify(res.body)}`);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.summary.totalEligible, expectedCandidates.length);
      assert.strictEqual(res.body.summary.sent, expectedValid);
      assert.strictEqual(res.body.summary.skipped, expectedMissingEmail);
      assert.strictEqual(res.body.summary.skippedMissingEmail, expectedMissingEmail);
      assert.strictEqual(res.body.summary.failed, 0);
      assert.ok(!JSON.stringify(res.body).includes('/reset-password?token='));
      assert.strictEqual(sentEmails.length, expectedValid);

      const recipients = sentEmails.map((email) => email.to).sort();
      const expectedRecipients = expectedCandidates
        .filter((user) => user.email)
        .map((user) => user.email)
        .sort();
      assert.deepStrictEqual(recipients, expectedRecipients);
      for (const forbidden of [adminEmail, adminTargetEmail, inactiveTeacherEmail]) {
        assert.ok(!recipients.includes(forbidden), `${forbidden} must not receive reset links`);
      }

      const tokens = sentEmails.map(
        (email) => new URL(extractResetLink(email)).searchParams.get('token')
      );
      assert.strictEqual(new Set(tokens).size, tokens.length, 'each reset link token should be unique');
      assert.ok(tokens.every((token) => token && token.length === 64));

      for (const token of tokens) {
        const record = await Otp.findOne({
          resetToken: hashResetToken(token),
          purpose: 'password_reset_token',
          consumed: false,
        }).select('+resetToken');
        assert.ok(record, 'each emailed token should be stored as a hashed single-use record');
      }

      const failureEmail = sentEmails.find((email) => email.to === failureTeacherEmail);
      assert.ok(failureEmail, 'expected a reset link for the failure-path teacher');
      const failureToken = new URL(extractResetLink(failureEmail)).searchParams.get('token');
      const newPassword = 'BulkResetPass!66';
      const reset = await request('/api/auth/forgot-password/reset-with-link', {
        method: 'POST',
        body: {
          email: failureTeacherEmail,
          token: failureToken,
          newPassword,
          confirmPassword: newPassword,
        },
      });
      assert.strictEqual(reset.status, 200, `bulk link reset failed: ${JSON.stringify(reset.body)}`);
      const loginNew = await login(failureTeacherEmail, newPassword);
      assert.strictEqual(loginNew.status, 200, 'bulk reset link password should allow login');

      // A provider rejection for one recipient must be counted as failed and leave no active token.
      const partialEmails = [];
      installMockEmailTransport(partialEmails, { rejectRecipient: failureTeacherEmail });
      const partialRes = await request('/api/admin/users/send-all-password-reset-emails', {
        method: 'POST',
        token: adminToken,
      });
      assert.strictEqual(partialRes.status, 200);
      assert.strictEqual(partialRes.body.summary.sent, expectedValid - 1);
      assert.strictEqual(partialRes.body.summary.failed, 1);
      assert.strictEqual(partialRes.body.summary.skipped, expectedMissingEmail);

      const unconsumedFailureTokens = await Otp.countDocuments({
        email: failureTeacherEmail,
        purpose: 'password_reset_token',
        consumed: false,
      });
      assert.strictEqual(unconsumedFailureTokens, 0, 'rejected recipient must not keep an active reset token');
      const partialAudit = await AuditLog.findOne({
        action: 'ADMIN_PASSWORD_RESET_EMAIL_FAILED',
        'details.targetUserId': failureTeacherUser._id.toString(),
        'details.reason': 'SMTP_SEND_FAILED',
      })
        .sort({ createdAt: -1 })
        .lean();
      assert.ok(partialAudit, 'expected a failure audit for the rejected recipient');
    }
  );

  test(
    'bulk Send All Users Unique Password generates distinct non-repeating passwords, never returns them, and all logins work',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);
      const activeCandidates = await User.find({
        role: { $in: ['teacher', 'student'] },
        isActive: { $ne: false },
      }).select('+passwordHash');
      const expectedCandidates = activeCandidates.length;
      const validTargets = activeCandidates.filter((user) => user.email);
      const expectedMissingEmail = expectedCandidates - validTargets.length;
      const beforeHashes = new Map(validTargets.map((user) => [user.email, user.passwordHash]));

      const sentEmails = [];
      installMockEmailTransport(sentEmails);

      const res = await request('/api/admin/users/send-all-unique-passwords', {
        method: 'POST',
        token: adminToken,
      });

      assert.strictEqual(res.status, 200, `expected 200, got ${JSON.stringify(res.body)}`);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.summary.totalEligible, expectedCandidates);
      assert.strictEqual(res.body.summary.sent, validTargets.length);
      assert.strictEqual(res.body.summary.skipped, expectedMissingEmail);
      assert.strictEqual(res.body.summary.skippedMissingEmail, expectedMissingEmail);
      assert.strictEqual(res.body.summary.failed, 0);
      assert.strictEqual(sentEmails.length, validTargets.length);

      const responseJson = JSON.stringify(res.body);
      const emailsByRecipient = new Map(sentEmails.map((email) => [email.to, email]));
      for (const forbidden of [adminEmail, adminTargetEmail, inactiveTeacherEmail]) {
        assert.ok(!emailsByRecipient.has(forbidden), `${forbidden} must not receive a unique password`);
      }

      const generatedPasswords = [];
      for (const targetUser of validTargets) {
        const email = emailsByRecipient.get(targetUser.email);
        assert.ok(email, `expected unique password email for ${targetUser.email}`);
        const newPassword = extractUniquePassword(email);
        assertStrongPassword(newPassword);
        assert.ok(!responseJson.includes(newPassword), 'bulk API response must never contain a password');
        const previousHash = beforeHashes.get(targetUser.email);
        assert.ok(previousHash);
        assert.strictEqual(
          await bcrypt.compare(newPassword, previousHash),
          false,
          'new password must not repeat the previous password'
        );
        generatedPasswords.push(newPassword);

        const updated = await User.findById(targetUser._id).select('+passwordHash').lean();
        assert.ok(updated.passwordHash && updated.passwordHash !== newPassword, 'MongoDB must store only a hash');
        assert.strictEqual(await bcrypt.compare(newPassword, updated.passwordHash), true);
        assert.strictEqual(await bcrypt.compare(previousHash, updated.passwordHash), false);

        const loginNew = await login(targetUser.email, newPassword);
        assert.strictEqual(loginNew.status, 200, `login with bulk unique password failed for ${targetUser.email}`);
        assert.strictEqual(loginNew.body.success, true);
        assert.strictEqual(loginNew.body.user?.role, targetUser.role);
      }

      assert.strictEqual(
        new Set(generatedPasswords).size,
        generatedPasswords.length,
        'all passwords generated in the bulk batch must be distinct'
      );

      const auditLogs = await AuditLog.find({ action: 'ADMIN_UNIQUE_PASSWORD_EMAIL_SENT' }).lean();
      const auditJson = JSON.stringify(auditLogs);
      for (const password of generatedPasswords) {
        assert.ok(!responseJson.includes(password));
        assert.ok(!auditJson.includes(password), 'audit logs must never contain plaintext passwords');
      }
    }
  );
});
