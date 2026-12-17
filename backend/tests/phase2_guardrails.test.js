const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
// Phase 2 unit/integration tests must never touch the configured staging DB.
process.env.MONGODB_URI = '';
process.env.MONGODB_DB_NAME = 'schoolportal_test';
const TEST_DB_FILE = path.join(
  os.tmpdir(),
  `schoolportal_phase2_${process.pid}_${Date.now()}.json`
);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-phase2-secret';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const app = require('../src/server');
const runSeed = require('../src/scripts/seed');
const config = require('../src/config/env');
const emailService = require('../src/services/emailService');
const { sanitizeObject } = require('../src/middleware/sanitizeMiddleware');
const {
  validateCachePattern,
  escapeRegExp,
  MAX_PATTERN_LENGTH,
} = require('../src/middleware/responseCacheMiddleware');
const { createPasswordResetLimiter } = require('../src/middleware/rateLimiters');
const { publicErrorMessage } = require('../src/utils/errorResponse');
const {
  revokeToken,
  revokeAllTokensForUser,
  isTokenRevoked,
  clearTokenRevocations,
  getRevocationStats,
} = require('../src/services/tokenRevocationService');

const OWNER_EMAIL = 'akashpandey00866@gmail.com';
const SEED_PASSWORD = 'password123';
let server;
let baseUrl;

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

async function loginOwner() {
  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { identifier: OWNER_EMAIL, password: SEED_PASSWORD },
  });
  assert.strictEqual(login.status, 200, JSON.stringify(login.body));
  assert.ok(login.body.token);
  return login.body.token;
}

describe('Phase 2 defensive security guardrails', () => {
  before(async () => {
    await runSeed();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    clearTokenRevocations();
    delete global.__MOCK_EMAIL_TRANSPORT;
    if (server) await new Promise((resolve) => server.close(resolve));
    if (fs.existsSync(TEST_DB_FILE)) fs.unlinkSync(TEST_DB_FILE);
  });

  test('sanitizer removes MongoDB operators and prototype-pollution keys recursively', () => {
    const input = JSON.parse(`{
      "safe": "value",
      "$where": "function() { return true; }",
      "profile.name": "injected",
      "__proto__": { "polluted": true },
      "nested": {
        "constructor": { "prototype": { "polluted": true } },
        "prototype": { "polluted": true },
        "ok": 1,
        "items": [{ "$gt": 100, "name": "preserved" }]
      }
    }`);

    const clean = sanitizeObject(input);
    assert.deepStrictEqual(clean, {
      safe: 'value',
      nested: { ok: 1, items: [{ name: 'preserved' }] },
    });
    assert.strictEqual({}.polluted, undefined);
    assert.strictEqual(Object.prototype.polluted, undefined);
  });

  test('cache invalidation validates regex length, syntax, controls, and nested quantifiers', () => {
    const valid = validateCachePattern('students.*std_001');
    assert.ok(valid instanceof RegExp);
    assert.strictEqual(valid.test('/api/students:std_001'), true);

    const invalidPatterns = [
      '[',
      '',
      'a'.repeat(MAX_PATTERN_LENGTH + 1),
      '(a+)+$',
      '(.*)*dashboard',
      'students\n.*',
    ];
    for (const pattern of invalidPatterns) {
      assert.throws(
        () => validateCachePattern(pattern),
        (error) => {
          assert.strictEqual(error.statusCode, 400);
          assert.strictEqual(error.errorCode, 'INVALID_CACHE_PATTERN');
          return true;
        },
        `pattern should be rejected: ${JSON.stringify(pattern)}`
      );
    }
    assert.throws(() => validateCachePattern(null), /non-empty string/);
    assert.strictEqual(escapeRegExp('std.1$[x]'), 'std\\.1\\$\\[x\\]');
  });

  test('email HTML escaping covers text and attribute delimiters', () => {
    assert.strictEqual(
      emailService.escapeHtml(`&<>"'`),
      '&amp;&lt;&gt;&quot;&#39;'
    );
    assert.strictEqual(emailService.escapeHtml(null), '');
  });

  test('account setup, OTP, and reset-link templates escape HTML and sanitize subjects', async () => {
    const sent = [];
    global.__MOCK_EMAIL_TRANSPORT = {
      sendMail: async (mail) => {
        sent.push(mail);
        return { messageId: `phase2-mock-${sent.length}`, accepted: [mail.to], rejected: [] };
      },
    };

    const recipient = 'phase2.security@schoolportal-verified.example';
    const maliciousName = `<img src=x onerror=alert(1)> & "Admin" 'User'`;
    const maliciousRole = 'teacher"><script>alert(1)</script>';
    const maliciousLink = 'https://example.test/reset?token=abc&next="><script>alert(1)</script>';

    const setup = await emailService.sendAccountSetupEmail({
      to: recipient,
      name: maliciousName,
      role: maliciousRole,
      resetLink: maliciousLink,
    });
    assert.strictEqual(setup.sent, true);
    const setupMail = sent[0];
    assert.ok(setupMail.html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(setupMail.html.includes('&quot;Admin&quot;'));
    assert.ok(setupMail.html.includes('&#39;User&#39;'));
    assert.ok(setupMail.html.includes('teacher&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(setupMail.html.includes('token=abc&amp;next=&quot;&gt;&lt;script&gt;'));
    assert.strictEqual(setupMail.html.includes('<img src=x'), false);
    assert.strictEqual(setupMail.html.includes('<script>alert(1)</script>'), false);
    assert.ok(setupMail.html.includes('Set Your Password'));
    assert.ok(setupMail.text.includes(maliciousName), 'plain text must remain readable');

    const hostileSchoolName = 'School <Admin> & "Friends"\r\nBcc: victim@example.com';
    const otp = await emailService.sendOtpEmail({
      to: recipient,
      otp: '<123456>',
      schoolName: hostileSchoolName,
      expiryMinutes: 5,
    });
    assert.strictEqual(otp.sent, true);
    const otpMail = sent[1];
    assert.strictEqual(/[\r\n]/.test(otpMail.subject), false, 'subject header injection must be removed');
    assert.ok(otpMail.html.includes('School &lt;Admin&gt; &amp; &quot;Friends&quot;'));
    assert.ok(otpMail.html.includes('&lt;123456&gt;'));
    assert.strictEqual(otpMail.html.includes('<123456>'), false);

    const link = await emailService.sendResetLinkEmail({
      to: recipient,
      resetLink: maliciousLink,
      schoolName: hostileSchoolName,
      expiryHours: 1,
    });
    assert.strictEqual(link.sent, true);
    const linkMail = sent[2];
    assert.strictEqual(/[\r\n]/.test(linkMail.subject), false);
    assert.ok(linkMail.html.includes('token=abc&amp;next=&quot;&gt;&lt;script&gt;'));
    assert.strictEqual(linkMail.html.includes('<script>alert(1)</script>'), false);
    assert.ok(linkMail.text.includes(maliciousLink), 'plain-text reset link must remain usable');
  });

  test('production error helper masks unexpected failures but preserves known 4xx messages', () => {
    const originalProduction = config.isProduction;
    try {
      config.isProduction = true;
      assert.strictEqual(
        publicErrorMessage(new Error('secret connection string failed')),
        'Internal server error.'
      );
      assert.strictEqual(
        publicErrorMessage(new Error('database credentials leaked'), 'Unable to process request.'),
        'Unable to process request.'
      );
      const known = new Error('Invalid fee amount.');
      known.statusCode = 400;
      known.errorCode = 'INVALID_MONETARY_VALUE';
      assert.strictEqual(publicErrorMessage(known), 'Invalid fee amount.');

      config.isProduction = false;
      assert.strictEqual(
        publicErrorMessage(new Error('development diagnostic')),
        'development diagnostic'
      );
    } finally {
      config.isProduction = originalProduction;
    }
  });

  test('password-reset limiter factory keeps independent per-route budgets', () => {
    const first = createPasswordResetLimiter();
    const second = createPasswordResetLimiter();
    assert.strictEqual(typeof first, 'function');
    assert.strictEqual(typeof second, 'function');
    assert.notStrictEqual(first, second);
  });

  test('token revocation service supports single-token, user-wide, legacy, and expiry cleanup', () => {
    clearTokenRevocations();
    const identity = { uid: 'phase2-revocation-user', email: 'phase2-revoke@example.com' };
    const oldToken = jwt.sign(
      { ...identity, issuedAtMs: Date.now() - 1000 },
      config.jwtSecret,
      { expiresIn: '1h' }
    );
    assert.strictEqual(isTokenRevoked(jwt.decode(oldToken), oldToken), false);
    revokeAllTokensForUser(identity);
    assert.strictEqual(isTokenRevoked(jwt.decode(oldToken), oldToken), true);

    const otherToken = jwt.sign(
      { uid: 'another-user', email: 'another@example.com', issuedAtMs: Date.now() - 1000 },
      config.jwtSecret,
      { expiresIn: '1h' }
    );
    assert.strictEqual(isTokenRevoked(jwt.decode(otherToken), otherToken), false);

    const freshToken = jwt.sign(
      { ...identity, issuedAtMs: Date.now() + 1000 },
      config.jwtSecret,
      { expiresIn: '1h' }
    );
    assert.strictEqual(isTokenRevoked(jwt.decode(freshToken), freshToken), false);

    const legacyToken = jwt.sign({ uid: 'legacy-user' }, config.jwtSecret, { expiresIn: '1h' });
    revokeAllTokensForUser({ uid: 'legacy-user' });
    assert.strictEqual(isTokenRevoked(jwt.decode(legacyToken), legacyToken), true);

    const singleToken = jwt.sign({ uid: 'single-token-user' }, config.jwtSecret, { expiresIn: '1h' });
    assert.strictEqual(revokeToken(singleToken), true);
    assert.strictEqual(isTokenRevoked(jwt.decode(singleToken), singleToken), true);

    clearTokenRevocations();
    const expiredToken = jwt.sign({ uid: 'expired-user' }, config.jwtSecret, { expiresIn: -10 });
    revokeToken(expiredToken);
    assert.deepStrictEqual(getRevocationStats(), { revokedTokens: 0, revokedUsers: 0 });
    clearTokenRevocations();
  });

  test('local JWTs contain unique IDs and logout makes replay fail closed', async () => {
    const token = await loginOwner();
    const decoded = jwt.decode(token);
    assert.strictEqual(typeof decoded.jti, 'string');
    assert.ok(decoded.jti.length >= 32);
    assert.strictEqual(typeof decoded.issuedAtMs, 'number');

    const beforeLogout = await request('/api/auth/me', { token });
    assert.strictEqual(beforeLogout.status, 200);

    const logout = await request('/api/auth/logout', { method: 'POST', token, body: {} });
    assert.strictEqual(logout.status, 200);
    assert.strictEqual(logout.body.success, true);

    const replay = await request('/api/auth/me', { token });
    assert.strictEqual(replay.status, 401);
    assert.strictEqual(replay.body.errorCode, 'AUTH_TOKEN_REVOKED');

    const freshToken = await loginOwner();
    assert.notStrictEqual(freshToken, token);
    const freshSession = await request('/api/auth/me', { token: freshToken });
    assert.strictEqual(freshSession.status, 200, 'a new login must create a usable session');
  });

  test('cache invalidation endpoint returns 400 instead of compiling unsafe patterns', async () => {
    const token = await loginOwner();
    for (const pattern of ['[', '(a+)+$', 'x'.repeat(MAX_PATTERN_LENGTH + 1)]) {
      const result = await request('/api/cache/invalidate/pattern', {
        method: 'POST',
        token,
        body: { pattern },
      });
      assert.strictEqual(result.status, 400);
      assert.strictEqual(result.body.errorCode, 'INVALID_CACHE_PATTERN');
      assert.strictEqual(result.body.success, false);
    }

    const valid = await request('/api/cache/invalidate/pattern', {
      method: 'POST',
      token,
      body: { pattern: 'students' },
    });
    assert.strictEqual(valid.status, 200);
    assert.strictEqual(valid.body.success, true);
  });
});
