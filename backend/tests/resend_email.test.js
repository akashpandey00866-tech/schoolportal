const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test';
const TEST_DB_FILE = path.join(os.tmpdir(), `schoolportal_resend_test_${process.pid}_${Date.now()}.json`);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const config = require('../src/config/env');
const { connectMongoDB, disconnectMongoDB, isMongoConnected } = require('../src/config/database');
const { User } = require('../src/models/User');
const { Otp } = require('../src/models/Otp');
const emailService = require('../src/services/emailService');
const { sendInvitation } = require('../src/services/invitationService');

let appServer;
let baseUrl;
let mockResendServer;
let mockResendUrl;
let resendHandler;
const capturedResendRequests = [];

const originalEmailConfig = { ...config.email };
const originalSmtpConfig = { ...config.smtp };
const originalIsProduction = config.isProduction;

const testEmail = `resend.test.${process.pid}@schoolportal-verified.example`;
const unrelatedEmail = `resend.other.${process.pid}@schoolportal-verified.example`;

// OTP/reset-token storage has no JSON-file fallback, so this integration suite
// cannot run without MongoDB. Local mode is covered by the fail-closed tests.
const MONGO_AVAILABLE_FOR_TESTS = Boolean(config.mongodb.uri);

function restoreConfig() {
  config.isProduction = originalIsProduction;
  Object.assign(config.email, originalEmailConfig);
  Object.assign(config.smtp, originalSmtpConfig);
  emailService.clearEmailVerificationCache();
}

describe('Resend HTTPS Email API Integration & Security Suite', {
  skip: MONGO_AVAILABLE_FOR_TESTS
    ? false
    : 'MONGODB_URI is not configured; email reset integration requires MongoDB',
}, () => {
  before(async () => {
    await new Promise((resolve) => {
      mockResendServer = http.createServer(async (req, res) => {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const rawBody = Buffer.concat(chunks).toString('utf8');
        let parsedBody = null;
        try {
          parsedBody = rawBody ? JSON.parse(rawBody) : null;
        } catch {
          parsedBody = rawBody;
        }
        capturedResendRequests.push({
          method: req.method,
          url: req.url,
          auth: req.headers.authorization,
          body: parsedBody,
        });
        await resendHandler(req, res, parsedBody);
      });
      mockResendServer.listen(0, '127.0.0.1', () => {
        mockResendUrl = `http://127.0.0.1:${mockResendServer.address().port}`;
        resolve();
      });
    });

    await new Promise((resolve) => {
      appServer = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${appServer.address().port}`;
        resolve();
      });
    });

    const connected = await connectMongoDB();
    assert.strictEqual(connected, true, 'MongoDB test connection required');
    await Otp.deleteMany({ email: { $in: [testEmail, unrelatedEmail] } });
    await User.deleteMany({ email: { $in: [testEmail, unrelatedEmail] } });

    const passwordHash = await bcrypt.hash('InitialPass123!', 10);
    await User.create([
      {
        email: testEmail,
        fullName: 'Resend Test User',
        role: 'student',
        isActive: true,
        passwordHash,
      },
      {
        email: unrelatedEmail,
        fullName: 'Resend Unrelated User',
        role: 'teacher',
        isActive: true,
        passwordHash,
      },
    ]);
  });

  beforeEach(() => {
    delete global.__MOCK_EMAIL_TRANSPORT;
    delete global.__MOCK_RESEND_CLIENT;
    capturedResendRequests.length = 0;
    restoreConfig();
    resendHandler = (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ name: 'schoolportal-example.com', status: 'verified' }] }));
    };
  });

  after(async () => {
    restoreConfig();
    delete global.__MOCK_EMAIL_TRANSPORT;
    delete global.__MOCK_RESEND_CLIENT;
    if (isMongoConnected()) {
      await Otp.deleteMany({ email: { $in: [testEmail, unrelatedEmail] } }).catch(() => {});
      await User.deleteMany({ email: { $in: [testEmail, unrelatedEmail] } }).catch(() => {});
      await disconnectMongoDB().catch(() => {});
    }
    if (appServer) await new Promise((resolve) => appServer.close(resolve));
    if (mockResendServer) await new Promise((resolve) => mockResendServer.close(resolve));
    if (fs.existsSync(TEST_DB_FILE)) fs.unlinkSync(TEST_DB_FILE);
  });

  test('NODE_ENV=production refuses unconfigured email and never returns reset-link preview fields', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    config.isProduction = false;
    config.email.provider = '';
    config.email.resendApiKey = '';
    config.email.from = '';
    config.smtp.host = 'smtp.gmail.com';
    config.smtp.user = 'user@gmail.com';
    config.smtp.pass = 'local-app-pass';

    try {
      const check = await emailService.verifyEmailConnection();
      assert.strictEqual(check.ready, false);
      assert.strictEqual(check.provider, 'resend');
      assert.strictEqual(check.reason, 'EMAIL_NOT_CONFIGURED');

      for (const pathname of ['/api/auth/forgot-password/send-otp', '/api/auth/forgot-password/send-link']) {
        const res = await fetch(`${baseUrl}${pathname}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: testEmail }),
        });
        assert.strictEqual(res.status, 503);
        const rawText = await res.text();
        const body = JSON.parse(rawText);
        assert.strictEqual(body.errorCode, 'EMAIL_NOT_CONFIGURED');
        assert.strictEqual(body.devPreview, undefined);
        assert.strictEqual(body.resetUrl, undefined);
        assert.strictEqual(body.developmentResetLink, undefined);
        assert.doesNotMatch(rawText, /devPreview|resetUrl|developmentResetLink|reset-password\?token=/i);
      }
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
      restoreConfig();
    }
  });

  test('Rejects consumer unverified sender domain like gmail.com for Resend', async () => {
    config.isProduction = true;
    config.email.resendApiKey = 're_test_dummy_key_123';
    config.email.from = 'School Portal <someone@gmail.com>';

    const check = await emailService.verifyEmailConnection();
    assert.strictEqual(check.ready, false);
    assert.strictEqual(check.reason, 'RESEND_UNVERIFIED_SENDER_DOMAIN');
  });

  test('Resend authentication verification handles verified domain, sending_only key, unverified domain, and invalid key', async () => {
    config.isProduction = true;
    config.email.resendApiKey = 're_valid_test_key_abc';
    config.email.from = 'School Portal <noreply@schoolportal-example.com>';
    config.email.resendBaseUrl = mockResendUrl;

    // 1. Verified custom domain
    resendHandler = (req, res) => {
      assert.strictEqual(req.headers.authorization, 'Bearer re_valid_test_key_abc');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ name: 'schoolportal-example.com', status: 'verified' }] }));
    };
    const ok = await emailService.verifyEmailConnection();
    assert.strictEqual(ok.ready, true);
    assert.strictEqual(ok.provider, 'resend');
    assert.strictEqual(ok.scope, 'full_access');

    // 2. Sending-only API key (restricted_api_key)
    emailService.clearEmailVerificationCache();
    resendHandler = (_req, res) => {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ name: 'restricted_api_key', statusCode: 401, message: 'Restricted to sending' }));
    };
    const sendingOnly = await emailService.verifyEmailConnection();
    assert.strictEqual(sendingOnly.ready, true);
    assert.strictEqual(sendingOnly.scope, 'sending_only');

    // 3. Unverified custom domain -> fails closed
    emailService.clearEmailVerificationCache();
    resendHandler = (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ name: 'schoolportal-example.com', status: 'pending' }] }));
    };
    const unverified = await emailService.verifyEmailConnection();
    assert.strictEqual(unverified.ready, false);
    assert.strictEqual(unverified.reason, 'RESEND_DOMAIN_UNVERIFIED');

    // 4. Invalid API key -> fails closed with 503 on Forgot Password API and never exposes key
    emailService.clearEmailVerificationCache();
    resendHandler = (_req, res) => {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ name: 'invalid_api_key', statusCode: 401, message: 'API key is invalid' }));
    };
    const badCheck = await emailService.verifyEmailConnection();
    assert.strictEqual(badCheck.ready, false);
    assert.strictEqual(badCheck.reason, 'RESEND_AUTH_FAILED');

    const apiRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(apiRes.status, 503);
    const apiBodyText = await apiRes.text();
    assert.strictEqual(JSON.parse(apiBodyText).errorCode, 'EMAIL_SERVICE_UNAVAILABLE');
    assert.strictEqual(apiBodyText.includes('re_valid_test_key_abc'), false);
  });

  test('Resend delivers OTP email, Reset Link email, and Account Setup email and validates provider message ID', async () => {
    config.isProduction = true;
    config.email.resendApiKey = 're_live_mock_key_999';
    config.email.from = 'School Portal <onboarding@resend.dev>';
    config.email.resendBaseUrl = mockResendUrl;

    resendHandler = (req, res) => {
      if (req.url === '/domains') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [] }));
        return;
      }
      if (req.url === '/emails') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: `msg_${capturedResendRequests.length}` }));
        return;
      }
      res.writeHead(404).end();
    };

    const otpSend = await fetch(`${baseUrl}/api/auth/forgot-password/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(otpSend.status, 200);

    const linkSend = await fetch(`${baseUrl}/api/auth/forgot-password/send-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(linkSend.status, 200);

    const setupResult = await emailService.sendAccountSetupEmail({
      to: testEmail,
      name: 'Alice',
      role: 'teacher',
      resetLink: 'https://schoolportal-three.vercel.app/login?oobCode=test',
    });
    assert.strictEqual(setupResult.sent, true);
    assert.strictEqual(setupResult.provider, 'resend');
    assert.ok(setupResult.messageId);

    // invitationService works when Resend succeeds without falling back
    const emailSends = capturedResendRequests.filter((r) => r.url === '/emails');
    assert.strictEqual(emailSends.length, 3);
    assert.strictEqual(emailSends[0].body.from, 'School Portal <onboarding@resend.dev>');
    assert.deepStrictEqual(emailSends[0].body.to, [testEmail]);
    assert.match(emailSends[0].body.subject, /Password Reset OTP/);
    assert.match(emailSends[1].body.subject, /Password Reset Link/);
    assert.match(emailSends[2].body.subject, /Account Created/);

    // Missing message ID in 200 response MUST NOT report success
    resendHandler = (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    };
    const missingIdResult = await emailService.sendOtpEmail({ to: testEmail, otp: '123456' });
    assert.strictEqual(missingIdResult.sent, false);
    assert.strictEqual(missingIdResult.reason, 'UNCONFIRMED_DELIVERY_STATUS');

    await Otp.deleteMany({ email: testEmail });
  });

  test('Rejected recipient / validation error rolls back ONLY the newly created OTP/reset-token record', async () => {
    config.isProduction = true;
    config.email.resendApiKey = 're_test_validation_key';
    config.email.from = 'School Portal <onboarding@resend.dev>';
    config.email.resendBaseUrl = mockResendUrl;

    const existingOtherOtp = await Otp.create({
      email: unrelatedEmail,
      purpose: 'password_reset',
      otpHash: await bcrypt.hash('112233', 10),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      lastSentAt: new Date(Date.now() - 120000),
      maxAttempts: 5,
    });

    resendHandler = (req, res) => {
      if (req.url === '/domains') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [] }));
        return;
      }
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          name: 'validation_error',
          statusCode: 403,
          message: 'You can only send testing emails to your own email address.',
        })
      );
    };

    const failOtpRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(failOtpRes.status, 502);
    assert.strictEqual((await failOtpRes.json()).errorCode, 'EMAIL_DELIVERY_FAILED');

    const failLinkRes = await fetch(`${baseUrl}/api/auth/forgot-password/send-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.strictEqual(failLinkRes.status, 502);

    const createdForTest = await Otp.find({ email: testEmail });
    assert.strictEqual(createdForTest.length, 2);
    assert.strictEqual(createdForTest.every((r) => r.consumed === true), true);

    const otherRecord = await Otp.findById(existingOtherOtp._id);
    assert.strictEqual(otherRecord.consumed, false, 'Unrelated user OTP must remain intact');

    await Otp.deleteMany({ email: { $in: [testEmail, unrelatedEmail] } });
  });

  test('Handles network timeouts gracefully without returning success or hanging', async () => {
    config.isProduction = true;
    config.email.resendApiKey = 're_test_timeout_key';
    config.email.from = 'School Portal <onboarding@resend.dev>';
    config.email.resendBaseUrl = mockResendUrl;
    config.email.timeoutMs = 120;

    resendHandler = async (req, res) => {
      await new Promise((r) => setTimeout(r, 600));
      if (!res.writableEnded) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: 'too-late' }));
      }
    };

    const verifyTimeout = await emailService.verifyEmailConnection();
    assert.strictEqual(verifyTimeout.ready, false);
    assert.strictEqual(verifyTimeout.reason, 'RESEND_TIMEOUT');

    const sendTimeout = await emailService.sendResetLinkEmail({
      to: testEmail,
      resetLink: 'https://schoolportal-three.vercel.app/reset-password?token=abc',
    });
    assert.strictEqual(sendTimeout.sent, false);
    assert.strictEqual(sendTimeout.reason, 'RESEND_TIMEOUT');
  });

  test('Mock sendInvitation function signature compatibility', async () => {
    assert.strictEqual(typeof sendInvitation, 'function');
  });
});
