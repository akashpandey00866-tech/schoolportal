const os = require('os');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test';
const TEST_DB_FILE = path.join(os.tmpdir(), `schoolportal_fp_test_${process.pid}_${Date.now()}.json`);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const config = require('../src/config/env');
const { connectMongoDB, disconnectMongoDB, isMongoConnected } = require('../src/config/database');
const { User } = require('../src/models/User');
const { Otp, hashResetToken } = require('../src/models/Otp');

// The OTP/reset-link flow intentionally has no JSON-file fallback: it needs
// MongoDB for token storage. Skip the Atlas integration phases in local mode
// instead of reporting a misleading failure. Phase 1 still verifies the
// fail-closed 503 behaviour that local mode relies on.
const MONGO_AVAILABLE_FOR_TESTS = Boolean(config.mongodb.uri);
const mongoTestOptions = MONGO_AVAILABLE_FOR_TESTS
  ? {}
  : { skip: 'MONGODB_URI is not configured; email reset integration requires MongoDB' };

let server;
let baseUrl;
const testEmail = `fp.test.${process.pid}@schoolportal.local`;
const testEmailOther = `fp.other.${process.pid}@schoolportal.local`;

describe('Forgot Password Complete Flow (MongoDB + SMTP + OTP + Reset Link)', () => {
  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    delete global.__MOCK_EMAIL_TRANSPORT;
    if (isMongoConnected()) {
      await Otp.deleteMany({ email: { $in: [testEmail, testEmailOther] } }).catch(() => {});
      await User.deleteMany({ email: { $in: [testEmail, testEmailOther] } }).catch(() => {});
      await disconnectMongoDB().catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (fs.existsSync(TEST_DB_FILE)) {
      fs.unlinkSync(TEST_DB_FILE);
    }
  });

  test('Phase 1: OTP and reset-link endpoints fail closed with 503 when MongoDB is disconnected (no JSON fallback)', async () => {
    await disconnectMongoDB();
    assert.strictEqual(isMongoConnected(), false);

    const endpoints = [
      ['/api/auth/forgot-password/send-otp', { email: testEmail }],
      ['/api/auth/forgot-password/verify-otp', { email: testEmail, otp: '123456' }],
      ['/api/auth/forgot-password/reset-password', { email: testEmail, newPassword: 'Password123!', confirmPassword: 'Password123!', resetToken: 'tok' }],
      ['/api/auth/forgot-password/send-link', { email: testEmail }],
      ['/api/auth/forgot-password/reset-with-link', { email: testEmail, newPassword: 'Password123!', confirmPassword: 'Password123!', token: 'tok' }],
    ];

    for (const [ep, payload] of endpoints) {
      const res = await fetch(`${baseUrl}${ep}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.strictEqual(res.status, 503, `${ep} should return 503 without MongoDB`);
      const body = await res.json();
      assert.strictEqual(body.errorCode, 'MONGODB_UNAVAILABLE');
    }
  });

  test('Phase 1 & 2: Connect MongoDB Atlas (schoolportal_test) and return a clear non-delivery message without a reset link when email is not configured', mongoTestOptions, async () => {
    const ok = await connectMongoDB();
    assert.strictEqual(ok, true, 'MongoDB Atlas connection should succeed');
    assert.strictEqual(isMongoConnected(), true);

    await Otp.deleteMany({ email: { $in: [testEmail, testEmailOther] } });
    await User.deleteMany({ email: { $in: [testEmail, testEmailOther] } });

    const passwordHash = await bcrypt.hash('InitialPass123!', 10);
    await User.create([
      {
        email: testEmail,
        fullName: 'Forgot Password Test User',
        role: 'student',
        isActive: true,
        passwordHash,
      },
      {
        email: testEmailOther,
        fullName: 'Unrelated User',
        role: 'teacher',
        isActive: true,
        passwordHash,
      },
    ]);

    delete global.__MOCK_EMAIL_TRANSPORT;
    delete global.__MOCK_RESEND_CLIENT;
    const savedHost = config.smtp.host;
    const savedPass = config.smtp.pass;
    const savedResendKey = config.email.resendApiKey;
    const savedEmailFrom = config.email.from;
    const savedEmailProvider = config.email.provider;
    try {
      config.email.provider = '';
      config.email.resendApiKey = '';
      config.email.from = '';
      config.smtp.host = '';
      config.smtp.pass = '';

      await Otp.deleteMany({ email: testEmail, purpose: 'password_reset_token' });
      const res = await fetch(`${baseUrl}/api/auth/forgot-password/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: testEmail }),
      });
      assert.strictEqual(
        res.status,
        200,
        'non-production unconfigured email must return a clear status message'
      );
      const rawText = await res.text();
      const body = JSON.parse(rawText);
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.emailDelivered, false);
      assert.strictEqual(body.emailConfigured, false);
      assert.strictEqual(body.devPreview, false);
      assert.strictEqual(body.resetUrl, undefined);
      assert.strictEqual(body.developmentResetLink, undefined);
      assert.strictEqual(body.deliveryMode, undefined);
      assert.match(body.message, /not configured/i);
      assert.match(body.message, /no password reset email was sent/i);
      assert.doesNotMatch(rawText, /resetUrl|developmentResetLink|reset-password\?token=/i);

      const tokenCount = await Otp.countDocuments({
        email: testEmail,
        purpose: 'password_reset_token',
      });
      assert.strictEqual(
        tokenCount,
        0,
        'Unconfigured email must not issue an unusable reset token or link'
      );
    } finally {
      config.smtp.host = savedHost;
      config.smtp.pass = savedPass;
      config.email.resendApiKey = savedResendKey;
      config.email.from = savedEmailFrom;
      config.email.provider = savedEmailProvider;
    }

    // Also verify transporter.verify() auth/connection failure reports not-ready (503 SMTP_UNAVAILABLE)
    const { verifySmtpConnection } = require('../src/services/emailService');
    global.__MOCK_EMAIL_TRANSPORT = {
      verify: async () => {
        throw new Error('Invalid login: 535-5.7.8 Username and Password not accepted');
      },
      sendMail: async () => ({ messageId: 'should-not-send' }),
    };
    const badVerify = await verifySmtpConnection();
    assert.strictEqual(badVerify.ready, false);
    assert.strictEqual(badVerify.reason, 'SMTP_VERIFICATION_FAILED');
    delete global.__MOCK_EMAIL_TRANSPORT;
  });

  test('Phase 3: SMTP delivery failure invalidates only the newly created OTP record and preserves unrelated OTPs', mongoTestOptions, async () => {
    // Seed an active OTP for an unrelated user to verify it is NOT touched
    const unrelatedOtp = await Otp.create({
      email: testEmailOther,
      purpose: 'password_reset',
      otpHash: await bcrypt.hash('654321', 10),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      lastSentAt: new Date(Date.now() - 120000),
      maxAttempts: 5,
    });

    global.__MOCK_EMAIL_TRANSPORT = {
      verify: async () => true,
      sendMail: async (opts) => ({
        messageId: 'rejected-msg',
        accepted: [],
        rejected: [opts.to],
      }),
    };

    const failRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(failRes.status, 502);
    const failBody = await failRes.json();
    assert.strictEqual(failBody.errorCode, 'EMAIL_DELIVERY_FAILED');

    const testUserOtps = await Otp.find({ email: testEmail, purpose: 'password_reset' });
    assert.strictEqual(testUserOtps.length, 1);
    assert.strictEqual(testUserOtps[0].consumed, true, 'Failed OTP record must be invalidated');

    const stillActiveUnrelated = await Otp.findById(unrelatedOtp._id);
    assert.strictEqual(stillActiveUnrelated.consumed, false, 'Unrelated OTP record must stay intact');

    // Clean up failed record cooldown for next test
    await Otp.deleteMany({ email: testEmail, purpose: 'password_reset' });
  });

  test('Phase 3: Account enumeration protection does not leak nonexistent email or call SMTP', mongoTestOptions, async () => {
    let sendCalled = false;
    global.__MOCK_EMAIL_TRANSPORT = {
      verify: async () => true,
      sendMail: async () => {
        sendCalled = true;
        return { messageId: 'unexpected', accepted: ['none'] };
      },
    };

    const res = await fetch(`${baseUrl}/api/auth/forgot-password/send-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'does.not.exist@schoolportal.local' }),
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(sendCalled, false);
  });

  test('Phase 3: OTP invalid guess, max 5 attempts lock, and expired OTP rejection', mongoTestOptions, async () => {
    let sentOtp = '';
    global.__MOCK_EMAIL_TRANSPORT = {
      verify: async () => true,
      sendMail: async (opts) => {
        const match = opts.text.match(/One-Time Password \(OTP\) is:\s*(\d{6})/);
        sentOtp = match ? match[1] : '';
        return { messageId: 'ok-1', accepted: [opts.to], rejected: [] };
      },
    };

    const sendRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(sendRes.status, 200);
    assert.match(sentOtp, /^\d{6}$/);

    // Verify stored OTP is hashed (never plaintext) and expires in ~5 min
    const storedOtp = await Otp.findOne({ email: testEmail, purpose: 'password_reset', consumed: false });
    assert.ok(storedOtp);
    assert.notStrictEqual(storedOtp.otpHash, sentOtp);
    const ttlMs = storedOtp.expiresAt.getTime() - Date.now();
    assert.ok(ttlMs > 4 * 60 * 1000 && ttlMs <= 5 * 60 * 1000 + 5000);

    // 5 wrong OTP attempts exhaust and lock the OTP
    const wrongOtp = sentOtp === '000000' ? '111111' : '000000';
    for (let i = 1; i <= 5; i += 1) {
      const badRes = await fetch(`${baseUrl}/api/auth/forgot-password/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: testEmail, otp: wrongOtp }),
      });
      assert.strictEqual(badRes.status, 400);
      const badBody = await badRes.json();
      if (i < 5) {
        assert.strictEqual(badBody.errorCode, 'OTP_INVALID');
      } else {
        assert.strictEqual(badBody.errorCode, 'OTP_MAX_ATTEMPTS');
      }
    }

    // Even the real OTP is rejected after 5 failed attempts
    const lockedRes = await fetch(`${baseUrl}/api/auth/forgot-password/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, otp: sentOtp }),
    });
    assert.strictEqual(lockedRes.status, 400);

    // Expired OTP is rejected
    await Otp.deleteMany({ email: testEmail, purpose: 'password_reset' });
    await Otp.create({
      email: testEmail,
      purpose: 'password_reset',
      otpHash: await bcrypt.hash('246810', 10),
      expiresAt: new Date(Date.now() - 10000),
      lastSentAt: new Date(Date.now() - 120000),
      maxAttempts: 5,
    });
    const expRes = await fetch(`${baseUrl}/api/auth/forgot-password/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, otp: '246810' }),
    });
    assert.strictEqual(expRes.status, 400);
    assert.strictEqual((await expRes.json()).errorCode, 'OTP_INVALID_OR_EXPIRED');
    await Otp.deleteMany({ email: testEmail, purpose: 'password_reset' });
  });

  test('Phase 3: Concurrent OTP verification succeeds once only, resets password, and prevents reuse', mongoTestOptions, async () => {
    let sentOtp = '';
    global.__MOCK_EMAIL_TRANSPORT = {
      verify: async () => true,
      sendMail: async (opts) => {
        const match = opts.text.match(/One-Time Password \(OTP\) is:\s*(\d{6})/);
        sentOtp = match ? match[1] : '';
        return { messageId: 'ok-2', accepted: [opts.to], rejected: [] };
      },
    };

    const sendRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(sendRes.status, 200);

    // Fire two concurrent verification calls with the same valid OTP
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/auth/forgot-password/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: testEmail, otp: sentOtp }),
      }),
      fetch(`${baseUrl}/api/auth/forgot-password/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: testEmail, otp: sentOtp }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepStrictEqual(statuses, [200, 400], 'Only one concurrent verify-otp call may succeed');

    const winnerBody = r1.status === 200 ? await r1.json() : await r2.json();
    const resetToken = winnerBody.data.resetToken;
    assert.ok(resetToken);

    // Concurrent / replay reset-password calls: strictly one succeeds
    const [p1, p2] = await Promise.all([
      fetch(`${baseUrl}/api/auth/forgot-password/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testEmail,
          newPassword: 'NewSecurePass!99',
          confirmPassword: 'NewSecurePass!99',
          resetToken,
        }),
      }),
      fetch(`${baseUrl}/api/auth/forgot-password/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testEmail,
          newPassword: 'NewSecurePass!99',
          confirmPassword: 'NewSecurePass!99',
          resetToken,
        }),
      }),
    ]);
    assert.deepStrictEqual([p1.status, p2.status].sort(), [200, 400]);

    const updatedUser = await User.findOne({ email: testEmail }).select('+passwordHash');
    assert.strictEqual(await bcrypt.compare('NewSecurePass!99', updatedUser.passwordHash), true);

    const loginNew = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: testEmail, password: 'NewSecurePass!99' }),
    });
    assert.strictEqual(loginNew.status, 200, 'OTP reset must allow login with the new password');
    const loginNewBody = await loginNew.json();
    assert.strictEqual(loginNewBody.success, true);
    assert.ok(loginNewBody.token, 'new password login should return a JWT');

    const loginOld = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: testEmail, password: 'InitialPass123!' }),
    });
    assert.strictEqual(loginOld.status, 401, 'OTP reset must reject the old password');

    // Dedicated send-otp limiter is 5/15m per IP. Use fresh addresses so the
    // per-email 60s cooldown cannot mask the IP rate limit.
    let otpRateLimited = null;
    for (let i = 0; i < 8; i += 1) {
      const rateRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `fp.rate.${i}.${process.pid}@schoolportal.local` }),
      });
      const rateBody = await rateRes.json();
      if (rateRes.status === 429 && rateBody.errorCode === 'RATE_LIMITED') {
        otpRateLimited = rateBody;
        break;
      }
    }
    assert.ok(otpRateLimited, 'send-otp must be rate limited after the budget is exhausted');
    assert.strictEqual(otpRateLimited.errorCode, 'RATE_LIMITED');
  });

  test('Phase 4: Reset-link stores SHA-256 hash, cleans up on delivery error, updates password, and blocks reuse', mongoTestOptions, async () => {
    // Email failure invalidates only the newly created reset-link token
    global.__MOCK_EMAIL_TRANSPORT = {
      verify: async () => true,
      sendMail: async () => {
        throw new Error('Transient SMTP error');
      },
    };

    const failLinkRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(failLinkRes.status, 502);

    const failedToken = await Otp.findOne({ email: testEmail, purpose: 'password_reset_token' });
    assert.strictEqual(failedToken.consumed, true);
    await Otp.deleteMany({ email: testEmail, purpose: 'password_reset_token' });

    // Successful send-link
    let capturedLink = '';
    global.__MOCK_EMAIL_TRANSPORT = {
      verify: async () => true,
      sendMail: async (opts) => {
        const match = opts.text.match(/https?:\/\/[^\s]+\/reset-password\?token=([a-f0-9]+)/i);
        capturedLink = match ? match[0] : '';
        return { messageId: 'link-ok-1', accepted: [opts.to], rejected: [] };
      },
    };

    const okRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(okRes.status, 200);
    const rawToken = new URL(capturedLink).searchParams.get('token');
    assert.ok(rawToken && rawToken.length === 64);

    // Stored token in DB is SHA-256 hash, NOT rawToken
    const dbToken = await Otp.findOne({
      email: testEmail,
      purpose: 'password_reset_token',
      consumed: false,
    }).select('+resetToken');
    assert.ok(dbToken);
    assert.notStrictEqual(dbToken.resetToken, rawToken);
    assert.strictEqual(dbToken.resetToken, hashResetToken(rawToken));

    // Cooldown triggers on second request within 60s
    const linkCooldownRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(linkCooldownRes.status, 429);
    assert.strictEqual((await linkCooldownRes.json()).errorCode, 'RESEND_COOLDOWN');

    // Dedicated send-link limiter is 5/15m per IP. Use fresh addresses so the
    // per-email cooldown cannot mask the IP rate limit.
    let linkRateLimited = null;
    for (let i = 0; i < 8; i += 1) {
      const linkRateRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `fp.link.rate.${i}.${process.pid}@schoolportal.local` }),
      });
      const linkRateBody = await linkRateRes.json();
      if (linkRateRes.status === 429 && linkRateBody.errorCode === 'RATE_LIMITED') {
        linkRateLimited = linkRateBody;
        break;
      }
    }
    assert.ok(linkRateLimited, 'send-link must be rate limited after the budget is exhausted');
    assert.strictEqual(linkRateLimited.errorCode, 'RATE_LIMITED');

    // Reset password via link
    const resetRes = await fetch(`${baseUrl}/api/auth/forgot-password/reset-with-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        newPassword: 'LinkResetPass!42',
        confirmPassword: 'LinkResetPass!42',
        token: rawToken,
      }),
    });
    assert.strictEqual(resetRes.status, 200);

    const updatedUser = await User.findOne({ email: testEmail }).select('+passwordHash');
    assert.strictEqual(await bcrypt.compare('LinkResetPass!42', updatedUser.passwordHash), true);

    // Token reuse blocked
    const reuseRes = await fetch(`${baseUrl}/api/auth/forgot-password/reset-with-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        newPassword: 'AnotherPass!99',
        confirmPassword: 'AnotherPass!99',
        token: rawToken,
      }),
    });
    assert.strictEqual(reuseRes.status, 400);
  });
});
