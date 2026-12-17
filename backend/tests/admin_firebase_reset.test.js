const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
// Isolated local JSON store only; never touches the configured staging DB.
process.env.MONGODB_URI = '';
const TEST_DB_FILE = path.join(
  os.tmpdir(),
  `schoolportal_admin_fb_reset_${process.pid}_${Date.now()}.json`
);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-admin-fb-reset-secret';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const runSeed = require('../src/scripts/seed');
const config = require('../src/config/env');
const { db, COLLECTIONS } = require('../src/config/firebase');

const OWNER_EMAIL = 'akashpandey00866@gmail.com';
const TEACHER_EMAIL = 'ramesh.gupta@school.edu';
const SEED_PASSWORD = 'password123';
const TARGET_USER_ID = 'test_fb_reset_target';
const TARGET_EMAIL = 'target.reset@schoolportal.local';
const TARGET_NO_EMAIL_ID = 'test_fb_reset_no_email';
const MASKED_TARGET_EMAIL = 'ta***@schoolportal.local';
const TEST_WEB_API_KEY = 'test-only-firebase-web-api-key';

let server;
let baseUrl;
let ownerToken;
let teacherToken;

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

async function login(identifier) {
  const res = await request('/api/auth/login', {
    method: 'POST',
    body: { identifier, password: SEED_PASSWORD },
  });
  assert.strictEqual(res.status, 200, `login failed for ${identifier}: ${JSON.stringify(res.body)}`);
  return res.body.token;
}

function installFirebaseFetchMock(handler) {
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    if (String(url).startsWith('https://identitytoolkit.googleapis.com/')) {
      return handler(String(url), options);
    }
    return originalFetch(url, options);
  };
  return () => {
    global.fetch = originalFetch;
  };
}

function firebaseResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('Admin Firebase password reset endpoint', () => {
  before(async () => {
    await runSeed();

    await db.collection(COLLECTIONS.USERS).doc(TARGET_USER_ID).set({
      email: TARGET_EMAIL,
      fullName: 'Firebase Reset Target',
      role: 'student',
      isActive: true,
    });
    await db.collection(COLLECTIONS.USERS).doc(TARGET_NO_EMAIL_ID).set({
      fullName: 'No Email Target',
      role: 'student',
      isActive: true,
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    ownerToken = await login(OWNER_EMAIL);
    teacherToken = await login(TEACHER_EMAIL);
  });

  after(async () => {
    config.firebase.webApiKey = '';
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (fs.existsSync(TEST_DB_FILE)) {
      fs.unlinkSync(TEST_DB_FILE);
    }
  });

  test('unauthenticated and non-admin requests are blocked with 401 and 403', async () => {
    const endpoint = `/api/admin/users/${TARGET_USER_ID}/send-firebase-password-reset`;

    const unauth = await request(endpoint, { method: 'POST' });
    assert.strictEqual(unauth.status, 401);
    assert.strictEqual(unauth.body.success, false);

    const nonAdmin = await request(endpoint, { method: 'POST', token: teacherToken });
    assert.strictEqual(nonAdmin.status, 403);
    assert.strictEqual(nonAdmin.body.success, false);
  });

  test('missing FIREBASE_WEB_API_KEY returns 503 FIREBASE_NOT_CONFIGURED', async () => {
    const previousEnvKey = process.env.FIREBASE_WEB_API_KEY;
    delete process.env.FIREBASE_WEB_API_KEY;
    config.firebase.webApiKey = '';
    try {
      const res = await request(
        `/api/admin/users/${TARGET_USER_ID}/send-firebase-password-reset`,
        { method: 'POST', token: ownerToken }
      );
      assert.strictEqual(res.status, 503);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.errorCode, 'FIREBASE_NOT_CONFIGURED');
    } finally {
      if (previousEnvKey !== undefined) process.env.FIREBASE_WEB_API_KEY = previousEnvKey;
    }
  });

  test('user not found returns 404 and missing email returns 400', async () => {
    config.firebase.webApiKey = TEST_WEB_API_KEY;

    const notFound = await request('/api/admin/users/does_not_exist/send-firebase-password-reset', {
      method: 'POST',
      token: ownerToken,
    });
    assert.strictEqual(notFound.status, 404);
    assert.strictEqual(notFound.body.success, false);

    const missingEmail = await request(
      `/api/admin/users/${TARGET_NO_EMAIL_ID}/send-firebase-password-reset`,
      { method: 'POST', token: ownerToken }
    );
    assert.strictEqual(missingEmail.status, 400);
    assert.strictEqual(missingEmail.body.success, false);
    assert.strictEqual(missingEmail.body.errorCode, 'INVALID_EMAIL');
  });

  test('Firebase EMAIL_NOT_FOUND maps to 404 FIREBASE_USER_NOT_FOUND', async () => {
    config.firebase.webApiKey = TEST_WEB_API_KEY;
    const restoreFetch = installFirebaseFetchMock(async () =>
      firebaseResponse(400, { error: { message: 'EMAIL_NOT_FOUND' } })
    );
    try {
      const res = await request(
        `/api/admin/users/${TARGET_USER_ID}/send-firebase-password-reset`,
        { method: 'POST', token: ownerToken }
      );
      assert.strictEqual(res.status, 404);
      assert.strictEqual(res.body.success, false);
      assert.strictEqual(res.body.errorCode, 'FIREBASE_USER_NOT_FOUND');
      assert.strictEqual(res.body.message, 'This account is not registered in Firebase Auth.');
    } finally {
      restoreFetch();
    }
  });

  test('Firebase INVALID_EMAIL, TOO_MANY_ATTEMPTS_TRY_LATER, and generic errors map cleanly', async () => {
    config.firebase.webApiKey = TEST_WEB_API_KEY;
    const endpoint = `/api/admin/users/${TARGET_USER_ID}/send-firebase-password-reset`;

    let restoreFetch = installFirebaseFetchMock(async () =>
      firebaseResponse(400, { error: { message: 'INVALID_EMAIL' } })
    );
    try {
      const invalidEmail = await request(endpoint, { method: 'POST', token: ownerToken });
      assert.strictEqual(invalidEmail.status, 400);
      assert.strictEqual(invalidEmail.body.errorCode, 'INVALID_EMAIL');
    } finally {
      restoreFetch();
    }

    restoreFetch = installFirebaseFetchMock(async () =>
      firebaseResponse(429, { error: { message: 'TOO_MANY_ATTEMPTS_TRY_LATER' } })
    );
    try {
      const tooMany = await request(endpoint, { method: 'POST', token: ownerToken });
      assert.strictEqual(tooMany.status, 429);
      assert.strictEqual(tooMany.body.errorCode, 'RATE_LIMITED');
    } finally {
      restoreFetch();
    }

    restoreFetch = installFirebaseFetchMock(async () =>
      firebaseResponse(500, { error: { message: 'INTERNAL_UNEXPECTED_ERROR' } })
    );
    try {
      const generic = await request(endpoint, { method: 'POST', token: ownerToken });
      assert.strictEqual(generic.status, 502);
      assert.strictEqual(generic.body.success, false);
      assert.strictEqual(generic.body.errorCode, 'FIREBASE_RESET_FAILED');
      assert.ok(!JSON.stringify(generic.body).includes(TEST_WEB_API_KEY));
      assert.ok(!JSON.stringify(generic.body).includes('INTERNAL_UNEXPECTED_ERROR'));
    } finally {
      restoreFetch();
    }
  });

  test('successful Firebase call returns 200, never leaks link/OOB code, and records an audit log', async () => {
    config.firebase.webApiKey = TEST_WEB_API_KEY;
    let capturedUrl = '';
    let capturedBody = null;
    const restoreFetch = installFirebaseFetchMock(async (url, options) => {
      capturedUrl = url;
      capturedBody = JSON.parse(options.body);
      return firebaseResponse(200, {
        email: TARGET_EMAIL,
        oobCode: 'super-secret-oob-code',
        resetLink: 'https://firebase.example/reset?oobCode=super-secret-oob-code',
      });
    });

    try {
      const res = await request(
        `/api/admin/users/${TARGET_USER_ID}/send-firebase-password-reset`,
        { method: 'POST', token: ownerToken }
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.email, MASKED_TARGET_EMAIL);
      assert.strictEqual(
        res.body.message,
        `Password reset link sent to ${MASKED_TARGET_EMAIL} via Firebase.`
      );
      assert.strictEqual(res.body.oobCode, undefined);
      assert.strictEqual(res.body.resetLink, undefined);
      assert.ok(!JSON.stringify(res.body).includes('super-secret-oob-code'));
      assert.ok(!JSON.stringify(res.body).includes(TEST_WEB_API_KEY));

      assert.ok(capturedUrl.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key='));
      assert.deepStrictEqual(capturedBody, {
        requestType: 'PASSWORD_RESET',
        email: TARGET_EMAIL,
      });

      const auditSnap = await db
        .collection(COLLECTIONS.AUDIT_LOGS)
        .where('action', '==', 'ADMIN_SENT_FIREBASE_PASSWORD_RESET')
        .get();
      assert.ok(auditSnap.size > 0, 'expected an audit log for the reset action');
      const auditLog = auditSnap.docs
        .map((doc) => doc.data())
        .find((entry) => entry.details?.targetUserId === TARGET_USER_ID);
      assert.ok(auditLog, 'expected an audit log for the target user');
      assert.strictEqual(auditLog.action, 'ADMIN_SENT_FIREBASE_PASSWORD_RESET');
      assert.strictEqual(auditLog.status, 'SUCCESS');
      assert.strictEqual(auditLog.details.adminId, 'owner_super_admin');
      assert.strictEqual(auditLog.details.targetUserId, TARGET_USER_ID);
      assert.strictEqual(auditLog.details.email, MASKED_TARGET_EMAIL);
      assert.strictEqual(auditLog.details.status, 'SUCCESS');
      assert.ok(!JSON.stringify(auditLog).includes(TARGET_EMAIL));
    } finally {
      restoreFetch();
    }
  });
});
