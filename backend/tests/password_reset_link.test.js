const os = require('os');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test';
const TEST_DB_FILE = path.join(
  os.tmpdir(),
  `schoolportal_reset_link_${process.pid}_${Date.now()}.json`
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

// The reset-link flow needs MongoDB to store token records. Skip the whole
// suite when no database is configured; the fail-closed 503 path is covered by
// forgot_password.test.js and auth_flow.test.js.
const MONGO_AVAILABLE_FOR_TESTS = Boolean(config.mongodb.uri);
const mongoTestOptions = MONGO_AVAILABLE_FOR_TESTS
  ? {}
  : { skip: 'MONGODB_URI is not configured; website password reset requires MongoDB' };

const testEmail = `reset.link.${process.pid}@schoolportal-verified.example`;
const noHashEmail = `reset.link.nohash.${process.pid}@schoolportal-verified.example`;
const originalPassword = 'InitialPass123!';

let server;
let baseUrl;

async function post(pathname, body) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, body: json };
}

describe('Website password reset (reset link, MongoDB)', () => {
  before(async () => {
    if (MONGO_AVAILABLE_FOR_TESTS) {
      const ok = await connectMongoDB();
      assert.strictEqual(ok, true, 'MongoDB test connection should succeed');
      await User.deleteMany({ email: testEmail });
      await Otp.deleteMany({ email: testEmail });
      await User.create({
        email: testEmail,
        fullName: 'Reset Link Test User',
        role: 'student',
        isActive: true,
        passwordHash: await bcrypt.hash(originalPassword, 10),
      });
    }

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    delete global.__MOCK_EMAIL_TRANSPORT;
    delete global.__MOCK_RESEND_CLIENT;
    if (isMongoConnected()) {
      await Otp.deleteMany({ email: { $in: [testEmail, noHashEmail] } }).catch(() => {});
      await User.deleteMany({ email: { $in: [testEmail, noHashEmail] } }).catch(() => {});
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
    'non-production unconfigured email never returns a reset link; a delivered link is hashed, single-use, invalidates older tokens, and revokes existing sessions',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);

      const beforeUser = await User.findOne({ email: testEmail })
        .select('+passwordHash')
        .lean();
      assert.ok(beforeUser, 'seed user should exist');

      // Establish a local JWT session before the reset. A successful password
      // change must revoke this session even though the old JWT has not expired.
      const loginBeforeReset = await post('/api/auth/login', {
        identifier: testEmail,
        password: originalPassword,
      });
      assert.strictEqual(loginBeforeReset.status, 200);
      const preResetToken = loginBeforeReset.body.token;
      assert.ok(preResetToken, 'pre-reset login should return a JWT');

      const staleToken = await Otp.create({
        email: testEmail,
        purpose: 'password_reset_token',
        resetToken: hashResetToken('older-unused-reset-token'),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        lastSentAt: new Date(Date.now() - 120000),
        maxAttempts: 1,
      });

      // Email is unconfigured in this environment (no RESEND_API_KEY/SMTP).
      // The API must return a status message only, never a reset link.
      const savedEmailConfig = { ...config.email };
      const savedSmtpConfig = { ...config.smtp };
      delete global.__MOCK_EMAIL_TRANSPORT;
      delete global.__MOCK_RESEND_CLIENT;
      try {
        config.email.provider = '';
        config.email.resendApiKey = '';
        config.email.from = '';
        config.smtp.host = '';
        config.smtp.user = '';
        config.smtp.pass = '';

        const unconfigured = await post('/api/auth/forgot-password/send-link', {
          email: testEmail,
        });
        assert.strictEqual(unconfigured.status, 200);
        assert.strictEqual(unconfigured.body.success, true);
        assert.strictEqual(unconfigured.body.emailDelivered, false);
        assert.strictEqual(unconfigured.body.emailConfigured, false);
        assert.strictEqual(unconfigured.body.devPreview, false);
        assert.strictEqual(unconfigured.body.resetUrl, undefined);
        assert.strictEqual(unconfigured.body.developmentResetLink, undefined);
        assert.strictEqual(unconfigured.body.deliveryMode, undefined);
        assert.match(unconfigured.body.message, /not configured/i);
        assert.match(unconfigured.body.message, /no password reset email was sent/i);
        assert.doesNotMatch(
          JSON.stringify(unconfigured.body),
          /resetUrl|developmentResetLink|reset-password\?token=/i
        );

        const staleAfterUnconfigured = await Otp.findById(staleToken._id);
        assert.strictEqual(
          staleAfterUnconfigured.consumed,
          false,
          'unconfigured email must not issue or invalidate reset tokens'
        );
        const tokenCountBeforeDelivery = await Otp.countDocuments({
          email: testEmail,
          purpose: 'password_reset_token',
        });
        assert.strictEqual(
          tokenCountBeforeDelivery,
          1,
          'unconfigured email must not create an unusable reset token'
        );
      } finally {
        Object.assign(config.email, savedEmailConfig);
        Object.assign(config.smtp, savedSmtpConfig);
      }

      let capturedResetLink = '';
      global.__MOCK_EMAIL_TRANSPORT = {
        verify: async () => true,
        sendMail: async (opts) => {
          const match = opts.text.match(/https?:\/\/[^\s]+\/reset-password\?[^\s]+/i);
          capturedResetLink = match ? match[0] : '';
          return { messageId: 'reset-link-ok', accepted: [opts.to], rejected: [] };
        },
      };

      const send = await post('/api/auth/forgot-password/send-link', { email: testEmail });
      assert.strictEqual(send.status, 200);
      assert.strictEqual(send.body.success, true);
      assert.strictEqual(send.body.emailDelivered, true);
      assert.strictEqual(send.body.devPreview, false);
      assert.strictEqual(send.body.resetUrl, undefined);
      assert.strictEqual(send.body.developmentResetLink, undefined);
      assert.doesNotMatch(send.body.message, /development reset link/i);

      const staleAfterDelivery = await Otp.findById(staleToken._id);
      assert.strictEqual(
        staleAfterDelivery.consumed,
        true,
        'older unused reset links must be invalidated'
      );

      const resetUrl = new URL(capturedResetLink);
      assert.strictEqual(resetUrl.pathname, '/reset-password');
      assert.strictEqual(resetUrl.searchParams.get('email'), testEmail);
      const rawToken = resetUrl.searchParams.get('token');
      assert.ok(rawToken && rawToken.length === 64, 'token should be 32 random bytes hex-encoded');

      // Only the SHA-256 hash is persisted, with an expiry.
      const tokenRecord = await Otp.findOne({
        email: testEmail,
        purpose: 'password_reset_token',
        consumed: false,
      }).select('+resetToken');
      assert.ok(tokenRecord, 'reset token record should be stored');
      assert.notStrictEqual(tokenRecord.resetToken, rawToken);
      assert.strictEqual(tokenRecord.resetToken, hashResetToken(rawToken));
      assert.ok(tokenRecord.expiresAt.getTime() > Date.now(), 'token should not be expired');
      assert.ok(
        tokenRecord.expiresAt.getTime() <= Date.now() + 61 * 60 * 1000,
        'token expiry should be 1 hour'
      );

      const payload = {
        email: testEmail,
        token: rawToken,
        newPassword: 'NewPass456!',
        confirmPassword: 'NewPass456!',
      };
      const reset = await post('/api/auth/forgot-password/reset-with-link', payload);
      assert.strictEqual(reset.status, 200, `reset should succeed: ${JSON.stringify(reset.body)}`);
      assert.strictEqual(reset.body.success, true);

      const preResetSession = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${preResetToken}` },
      });
      assert.strictEqual(preResetSession.status, 401, 'password reset must revoke existing local JWTs');
      assert.strictEqual((await preResetSession.json()).errorCode, 'AUTH_TOKEN_REVOKED');

      // New password gets a JWT; old password stops working.
      const loginNew = await post('/api/auth/login', {
        identifier: testEmail,
        password: 'NewPass456!',
      });
      assert.strictEqual(loginNew.status, 200, 'new password should log in');
      assert.ok(loginNew.body.token, 'login should return a JWT');

      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${loginNew.body.token}` },
      });
      assert.strictEqual(meRes.status, 200, 'JWT should authenticate /auth/me');
      const meBody = await meRes.json();
      assert.strictEqual(meBody.data?.email || meBody.user?.email, testEmail);

      const loginOld = await post('/api/auth/login', {
        identifier: testEmail,
        password: originalPassword,
      });
      assert.strictEqual(loginOld.status, 401, 'old password must stop working');

      // Replay is blocked.
      const reuse = await post('/api/auth/forgot-password/reset-with-link', payload);
      assert.strictEqual(reuse.status, 400);
      assert.strictEqual(reuse.body.errorCode, 'INVALID_RESET_LINK');

      // Identity and all non-password fields are preserved.
      const afterUser = await User.findOne({ email: testEmail }).select('+passwordHash').lean();
      assert.strictEqual(String(afterUser._id), String(beforeUser._id));
      assert.strictEqual(afterUser.email, beforeUser.email);
      assert.strictEqual(afterUser.fullName, beforeUser.fullName);
      assert.strictEqual(afterUser.role, beforeUser.role);
      assert.strictEqual(afterUser.isActive, beforeUser.isActive);
      assert.strictEqual(
        new Date(afterUser.createdAt).getTime(),
        new Date(beforeUser.createdAt).getTime()
      );
      assert.strictEqual(await bcrypt.compare('NewPass456!', afterUser.passwordHash), true);
      assert.notStrictEqual(afterUser.passwordHash, beforeUser.passwordHash);
    }
  );

  test(
    'account without a local passwordHash can request a reset link and set a new bcrypt passwordHash',
    mongoTestOptions,
    async () => {
      assert.strictEqual(isMongoConnected(), true);
      await Otp.deleteMany({ email: noHashEmail });
      await User.deleteMany({ email: noHashEmail });

      const created = await User.create({
        email: noHashEmail,
        fullName: 'No Hash Reset Link User',
        role: 'student',
        isActive: true,
        authProvider: 'google',
      });
      assert.ok(!created.passwordHash, 'seed account must not have a local passwordHash');

      const loginBefore = await post('/api/auth/login', {
        identifier: noHashEmail,
        password: 'anything',
      });
      assert.strictEqual(loginBefore.status, 401);
      assert.strictEqual(loginBefore.body.errorCode, 'PASSWORD_NOT_SET');

      let capturedResetLink = '';
      try {
        global.__MOCK_EMAIL_TRANSPORT = {
          verify: async () => true,
          sendMail: async (opts) => {
            const match = opts.text.match(/https?:\/\/[^\s]+\/reset-password\?[^\s]+/i);
            capturedResetLink = match ? match[0] : '';
            return { messageId: 'no-hash-reset-ok', accepted: [opts.to], rejected: [] };
          },
        };

        const send = await post('/api/auth/forgot-password/send-link', { email: noHashEmail });
        assert.strictEqual(
          send.status,
          200,
          `no-hash account should be able to request a reset link: ${JSON.stringify(send.body)}`
        );
        assert.strictEqual(send.body.success, true);
        assert.strictEqual(send.body.emailDelivered, true);
        assert.strictEqual(send.body.devPreview, false);
        assert.strictEqual(send.body.resetUrl, undefined);
        assert.strictEqual(send.body.developmentResetLink, undefined);

        const rawToken = new URL(capturedResetLink).searchParams.get('token');
        assert.ok(rawToken && rawToken.length === 64, 'reset link should contain a 64-char token');

        const newPassword = 'NoHashReset123!';
        const reset = await post('/api/auth/forgot-password/reset-with-link', {
          email: noHashEmail,
          token: rawToken,
          newPassword,
          confirmPassword: newPassword,
        });
        assert.strictEqual(
          reset.status,
          200,
          `no-hash account should be able to set a password: ${JSON.stringify(reset.body)}`
        );
        assert.strictEqual(reset.body.success, true);

        const afterUser = await User.findOne({ email: noHashEmail })
          .select('+passwordHash')
          .lean();
        assert.ok(afterUser, 'account should still exist');
        assert.ok(afterUser.passwordHash, 'reset should persist a local passwordHash');
        assert.strictEqual(await bcrypt.compare(newPassword, afterUser.passwordHash), true);

        const loginAfter = await post('/api/auth/login', {
          identifier: noHashEmail,
          password: newPassword,
        });
        assert.strictEqual(loginAfter.status, 200, 'new local password should work for login');
        assert.ok(loginAfter.body.token, 'login should return a JWT');
      } finally {
        delete global.__MOCK_EMAIL_TRANSPORT;
        await Otp.deleteMany({ email: noHashEmail }).catch(() => {});
        await User.deleteMany({ email: noHashEmail }).catch(() => {});
      }
    }
  );
});
