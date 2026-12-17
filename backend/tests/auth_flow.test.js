const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
// This suite exercises the localDb + JWT mode on purpose. Keep it independent
// of the configured Atlas database so CLI writes stay in the temp file store.
process.env.MONGODB_URI = '';
const TEST_DB_FILE = path.join(
  os.tmpdir(),
  `schoolportal_auth_flow_${process.pid}_${Date.now()}.json`
);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-auth-flow-secret';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const app = require('../src/server');
const runSeed = require('../src/scripts/seed');
const {
  updateAdminPassword,
  verifyAdminPassword,
  validatePasswordStrength,
  getAdminPasswordStatus,
} = require('../src/scripts/setAdminPassword');

const OWNER_EMAIL = 'akashpandey00866@gmail.com';
const SEED_PASSWORD = 'password123';
const CLI_PASSWORD = 'CliFlowPass9';

let server;
let baseUrl;

async function request(pathname, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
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

before(async () => {
  await runSeed();
  return new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (fs.existsSync(TEST_DB_FILE)) {
    fs.unlinkSync(TEST_DB_FILE);
  }
});

describe('Authentication flow (localDb + JWT mode)', () => {
  test('login returns 200 with a JWT for valid credentials', async () => {
    const { status, body } = await request('/api/auth/login', {
      method: 'POST',
      body: { identifier: OWNER_EMAIL, password: SEED_PASSWORD },
    });

    assert.strictEqual(status, 200);
    assert.strictEqual(body.success, true);
    assert.ok(body.token, 'expected a JWT');
    assert.strictEqual(body.user.role, 'super_admin');
    assert.strictEqual(body.user.isOwner, true);
    assert.ok(body.user.portalAccess.includes('admin'));
  });

  test('login returns 401 for an incorrect password', async () => {
    const { status, body } = await request('/api/auth/login', {
      method: 'POST',
      body: { identifier: OWNER_EMAIL, password: 'DefinitelyWrong9' },
    });

    assert.strictEqual(status, 401);
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.errorCode, 'INVALID_CREDENTIALS');
    assert.strictEqual(body.token, undefined);
  });

  test('/auth/me returns the profile for a valid JWT and survives a refresh', async () => {
    const login = await request('/api/auth/login', {
      method: 'POST',
      body: { identifier: OWNER_EMAIL, password: SEED_PASSWORD },
    });
    assert.strictEqual(login.status, 200);

    // Called twice to mirror an initial load and a page refresh.
    for (let i = 0; i < 2; i += 1) {
      const me = await request('/api/auth/me', { token: login.body.token });
      assert.strictEqual(me.status, 200);
      assert.strictEqual(me.body.success, true);
      assert.strictEqual(me.body.user.email, OWNER_EMAIL);
      assert.strictEqual(me.body.user.role, 'super_admin');
    }

    const session = await request('/api/auth/session', {
      method: 'POST',
      token: login.body.token,
      body: {},
    });
    assert.strictEqual(session.status, 200);
    assert.strictEqual(session.body.success, true);
    assert.ok(session.body.user);

    const logout = await request('/api/auth/logout', {
      method: 'POST',
      token: login.body.token,
      body: {},
    });
    assert.strictEqual(logout.status, 200);
    assert.strictEqual(logout.body.success, true);
  });

  test('/auth/me rejects missing and invalid tokens with 401', async () => {
    const missing = await request('/api/auth/me');
    assert.strictEqual(missing.status, 401);
    assert.strictEqual(missing.body.errorCode, 'AUTH_TOKEN_MISSING');

    const invalid = await request('/api/auth/me', { token: 'not-a-real-token' });
    assert.strictEqual(invalid.status, 401);
    assert.strictEqual(invalid.body.errorCode, 'AUTH_TOKEN_INVALID');
  });

  test('password reset reports a clear configuration error in local file mode', async () => {
    for (const pathname of [
      '/api/auth/forgot-password',
      '/api/auth/forgot-password/send-link',
      '/api/auth/forgot-password/send-otp',
    ]) {
      const { status, body } = await request(pathname, {
        method: 'POST',
        body: { email: OWNER_EMAIL },
      });

      assert.strictEqual(status, 503, `${pathname} should be 503`);
      assert.strictEqual(body.success, false);
      assert.strictEqual(body.errorCode, 'MONGODB_UNAVAILABLE');
      assert.strictEqual(body.databaseUnavailable, true);
      assert.match(body.message, /MongoDB/);
      assert.doesNotMatch(body.message, /admin:set-password/);
      assert.strictEqual(body.manualResetCommand, undefined);
    }
  });

  test('development CORS accepts Vite fallback ports (5174)', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5174',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    });

    assert.ok([200, 204].includes(res.status), `unexpected status ${res.status}`);
    assert.strictEqual(res.headers.get('access-control-allow-origin'), 'http://localhost:5174');
  });

  test('password strength rules are enforced before writing', () => {
    assert.strictEqual(validatePasswordStrength('short').valid, false);
    assert.strictEqual(validatePasswordStrength('lowercase1').valid, false);
    assert.strictEqual(validatePasswordStrength('NOLOWERCASE1').valid, false);
    assert.strictEqual(validatePasswordStrength('NoNumberHere').valid, false);
    assert.strictEqual(validatePasswordStrength(CLI_PASSWORD).valid, true);
  });

  test('password CLI writes to the same localDb file that login reads', async () => {
    const storeBefore = JSON.parse(fs.readFileSync(TEST_DB_FILE, 'utf8'));
    const beforeUser = storeBefore.users.owner_super_admin;
    assert.ok(beforeUser.passwordHash.startsWith('$2a$10$'), 'seed hash should use 10 rounds');
    const beforeUpdatedAt = beforeUser.updatedAt;

    const result = await updateAdminPassword({
      email: OWNER_EMAIL,
      newPassword: CLI_PASSWORD,
    });

    assert.strictEqual(result.store, 'localDb');
    assert.strictEqual(result.verified, true);
    assert.strictEqual(path.resolve(result.dbPath), path.resolve(TEST_DB_FILE));

    // Read the persisted file directly (what a restarted server would read).
    const storeAfter = JSON.parse(fs.readFileSync(TEST_DB_FILE, 'utf8'));
    const afterUser = storeAfter.users.owner_super_admin;
    assert.ok(afterUser.passwordHash.startsWith('$2a$12$'), 'CLI hash should use 12 rounds');
    assert.notStrictEqual(afterUser.passwordHash, beforeUser.passwordHash);
    assert.notStrictEqual(afterUser.updatedAt, beforeUpdatedAt);
    assert.strictEqual(await bcrypt.compare(CLI_PASSWORD, afterUser.passwordHash), true);
    assert.strictEqual(await bcrypt.compare(SEED_PASSWORD, afterUser.passwordHash), false);

    // The running API must see the new password immediately.
    const newLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { identifier: OWNER_EMAIL, password: CLI_PASSWORD },
    });
    assert.strictEqual(newLogin.status, 200);
    assert.strictEqual(newLogin.body.success, true);

    const oldLogin = await request('/api/auth/login', {
      method: 'POST',
      body: { identifier: OWNER_EMAIL, password: SEED_PASSWORD },
    });
    assert.strictEqual(oldLogin.status, 401);

    const verified = await verifyAdminPassword({
      email: OWNER_EMAIL,
      password: CLI_PASSWORD,
    });
    assert.strictEqual(verified.matched, true);
    assert.strictEqual(verified.store, 'localDb');

    const rejected = await verifyAdminPassword({
      email: OWNER_EMAIL,
      password: 'WrongPassword9',
    });
    assert.strictEqual(rejected.matched, false);

    const status = await getAdminPasswordStatus({ email: OWNER_EMAIL });
    assert.strictEqual(status.store, 'localDb');
    assert.strictEqual(status.uid, 'owner_super_admin');
    assert.strictEqual(status.hasPasswordHash, true);
    assert.strictEqual(status.bcryptRounds, 12);
    assert.strictEqual(status.isActive, true);
    assert.strictEqual(path.resolve(status.dbPath), path.resolve(TEST_DB_FILE));
    assert.strictEqual(Object.prototype.hasOwnProperty.call(status, 'passwordHash'), false);
    assert.strictEqual(JSON.stringify(status).includes('$2a$'), false);
  });
});
