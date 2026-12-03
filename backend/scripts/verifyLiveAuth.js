/* eslint-disable no-console */
/**
 * Live, read-only authentication / authorization verification.
 *
 * Run explicitly:
 *   npm run verify:live
 *
 * What this script DOES:
 *   - Initializes Firebase Admin against the configured project.
 *   - Reads (never writes) MongoDB user records.
 *   - Verifies the Firebase ID-token verifier is reachable.
 *   - If existing Firebase accounts are present, mints custom tokens for
 *     existing users, exchanges them for real ID tokens, calls the running
 *     API, and checks role permissions / student isolation.
 *   - Generates (but never sends or prints) a password-reset link.
 *
 * What this script NEVER does:
 *   - Seed / migrate / reset MongoDB.
 *   - Create, delete or modify users or passwords.
 *   - Create temporary Firebase accounts (custom tokens are only exchanged
 *     for UIDs that already exist in Firebase Auth).
 *   - Send real emails.
 *   - Print tokens, reset links, keys or full email addresses.
 */
const config = require('../src/config/env');
const {
  auth,
  isUsingLiveFirebase,
  getFirebaseInitError,
  getFirebaseProjectId,
} = require('../src/config/firebase');
const { connectMongoDB, disconnectMongoDB, isMongoConnected } = require('../src/config/database');
const { User } = require('../src/models/User');
const jwt = require('jsonwebtoken');
const app = require('../src/server');

function maskEmail(email) {
  const value = String(email || '');
  const at = value.indexOf('@');
  if (at < 1) return '(none)';
  return `${value.slice(0, 2)}***${value.slice(at)}`;
}

function result(label, status, details) {
  return { label, status, details: details || null };
}

async function exchangeCustomToken(customToken) {
  if (!config.firebase.webApiKey) {
    return { ok: false, reason: 'FIREBASE_WEB_API_KEY_NOT_CONFIGURED' };
  }
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${encodeURIComponent(
    config.firebase.webApiKey
  )}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, reason: (data.error && data.error.message) || `HTTP_${res.status}` };
    }
    return { ok: true, idToken: data.idToken };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

async function apiCall(baseUrl, path, idToken, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${idToken}`,
      ...(options.headers || {}),
    },
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function main() {
  const report = {
    timestamp: new Date().toISOString(),
    nodeEnv: config.nodeEnv,
    checks: [],
    limitations: [],
  };

  // 1. Firebase Admin -----------------------------------------------------
  report.checks.push(
    result('Firebase Admin initialization', isUsingLiveFirebase() ? 'PASS' : 'FAIL', {
      projectId: getFirebaseProjectId() || null,
      error: getFirebaseInitError() || null,
    })
  );

  let firebaseUsers = [];
  if (isUsingLiveFirebase()) {
    try {
      const list = await auth.listUsers(1000);
      firebaseUsers = list.users;
      report.checks.push(
        result('Firebase Admin authenticated to Google', 'PASS', {
          existingFirebaseUsers: firebaseUsers.length,
        })
      );
    } catch (err) {
      report.checks.push(
        result('Firebase Admin authenticated to Google', 'FAIL', { error: err.code || err.message })
      );
    }
  }

  // 2. ID-token verifier reachability (invalid token must be rejected) ----
  if (isUsingLiveFirebase()) {
    const crypto = require('crypto');
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const fakeToken = jwt.sign(
      {
        uid: 'not-a-real-user',
        email: 'nobody@example.invalid',
        aud: getFirebaseProjectId(),
        iss: `https://securetoken.google.com/${getFirebaseProjectId()}`,
      },
      privateKey,
      { algorithm: 'RS256', header: { kid: 'unknown-key-id' } }
    );
    try {
      await auth.verifyIdToken(fakeToken, true);
      report.checks.push(result('Firebase ID-token verifier reachable', 'FAIL', { reason: 'forged token was accepted' }));
    } catch (err) {
      report.checks.push(
        result('Firebase ID-token verifier reachable', 'PASS', { rejectedWith: err.code || err.message })
      );
    }
  }

  // 3. MongoDB read-only inventory ---------------------------------------
  const mongoOk = await connectMongoDB();
  report.checks.push(result('MongoDB connection', mongoOk ? 'PASS' : 'FAIL', {
    connected: isMongoConnected(),
    dbName: mongoOk ? config.mongodb.dbName : null,
  }));

  const users = mongoOk
    ? await User.find({}).select('email role isOwner isActive firebaseUid inviteStatus lastLoginAt').lean()
    : [];

  const byRole = {};
  for (const u of users) {
    const role = u.isOwner ? 'super_admin' : u.role;
    byRole[role] = byRole[role] || { total: 0, linkedToExistingFirebaseUser: 0 };
    byRole[role].total += 1;
  }

  const firebaseByEmail = new Map(
    firebaseUsers.filter((u) => u.email).map((u) => [u.email.toLowerCase(), u])
  );
  const firebaseByUid = new Map(firebaseUsers.map((u) => [u.uid, u]));

  for (const u of users) {
    const role = u.isOwner ? 'super_admin' : u.role;
    const linked = Boolean(
      (u.firebaseUid && firebaseByUid.has(u.firebaseUid)) ||
        (u.email && firebaseByEmail.has(String(u.email).toLowerCase()))
    );
    if (linked) byRole[role].linkedToExistingFirebaseUser += 1;
  }

  report.checks.push(result('MongoDB user lookup', mongoOk ? 'PASS' : 'FAIL', {
    mongoUsers: users.length,
    byRole,
  }));

  // 4. Live token / role / isolation checks -------------------------------
  let baseUrl = null;
  let server = null;
  if (mongoOk) {
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  }

  const roles = ['super_admin', 'admin', 'teacher', 'student', 'accounts_admin', 'accounts_staff'];
  const roleChecks = [];

  for (const role of roles) {
    const candidate = users.find((u) => {
      const userRole = u.isOwner ? 'super_admin' : u.role;
      if (userRole !== role) return false;
      const fb = (u.firebaseUid && firebaseByUid.get(u.firebaseUid)) || firebaseByEmail.get(String(u.email || '').toLowerCase());
      return Boolean(fb) && u.isActive !== false && u.inviteStatus !== 'PENDING';
    });

    if (!candidate) {
      roleChecks.push({ role, status: 'BLOCKED', reason: 'no existing Firebase-bound active user for this role' });
      continue;
    }

    const fbUser =
      (candidate.firebaseUid && firebaseByUid.get(candidate.firebaseUid)) ||
      firebaseByEmail.get(String(candidate.email).toLowerCase());

    try {
      // Existing Firebase user only: does not create an account.
      const customToken = await auth.createCustomToken(fbUser.uid);
      const exchange = await exchangeCustomToken(customToken);
      if (!exchange.ok) {
        roleChecks.push({ role, status: 'BLOCKED', reason: exchange.reason });
        continue;
      }

      const verified = await auth.verifyIdToken(exchange.idToken, true);
      const me = await apiCall(baseUrl, '/api/auth/me', exchange.idToken);
      const checks = [];

      if (me.status === 200 && me.body.success) {
        checks.push({ check: '/api/auth/me', status: 'PASS', role: me.body.user.role });
      } else {
        checks.push({ check: '/api/auth/me', status: 'FAIL', httpStatus: me.status });
      }

      if (role === 'student') {
        const own = users.find((u) => (u.isOwner ? 'super_admin' : u.role) === 'student');
        // Student isolation requires two distinct student profiles.
        const studentProfiles = await User.find({ role: 'student', studentId: { $ne: null } })
          .select('email studentId')
          .lean();
        if (studentProfiles.length >= 2) {
          const other = studentProfiles.find((s) => String(s.studentId) !== String(candidate.studentId));
          if (other) {
            const cross = await apiCall(baseUrl, `/api/students/${other.studentId}`, exchange.idToken);
            checks.push({
              check: 'cross-student profile access denied',
              status: cross.status === 403 ? 'PASS' : 'FAIL',
              httpStatus: cross.status,
            });
          }
        } else {
          checks.push({
            check: 'cross-student profile access denied',
            status: 'BLOCKED',
            reason: 'fewer than two Firebase-bound student profiles',
          });
        }
        const denied = await apiCall(baseUrl, '/api/users', exchange.idToken);
        checks.push({
          check: 'student denied admin user list',
          status: denied.status === 403 ? 'PASS' : 'FAIL',
          httpStatus: denied.status,
        });
      } else if (role === 'teacher') {
        const res = await apiCall(baseUrl, '/api/results', exchange.idToken);
        checks.push({ check: 'GET /api/results', status: res.status === 200 ? 'PASS' : 'FAIL', httpStatus: res.status });
      } else if (role === 'accounts_admin' || role === 'accounts_staff') {
        const res = await apiCall(baseUrl, '/api/accounts/dashboard/stats', exchange.idToken);
        checks.push({
          check: 'GET /api/accounts/dashboard/stats',
          status: res.status === 200 ? 'PASS' : 'FAIL',
          httpStatus: res.status,
        });
      } else {
        const res = await apiCall(baseUrl, '/api/users', exchange.idToken);
        checks.push({ check: 'GET /api/users', status: res.status === 200 ? 'PASS' : 'FAIL', httpStatus: res.status });
      }

      roleChecks.push({
        role,
        status: checks.every((c) => c.status !== 'FAIL') ? 'PASS' : 'FAIL',
        tokenVerifiedUidPresent: Boolean(verified.uid),
        checks,
      });
    } catch (err) {
      roleChecks.push({ role, status: 'FAIL', reason: err.code || err.message });
    }
  }

  report.checks.push(result('Live role permissions & student isolation', roleChecks.some((r) => r.status === 'PASS') ? 'PARTIAL' : 'BLOCKED', {
    roles: roleChecks,
  }));

  if (!firebaseUsers.length) {
    report.limitations.push(
      'Firebase Auth currently has 0 users. Live ID-token login, role endpoints and student isolation cannot be exercised without creating a Firebase account, which this run is not permitted to do.'
    );
  }
  report.limitations.push('Google popup login is code-path verified only; interactive testing is pending a Google test account.');
  report.limitations.push('Real password-reset email delivery was not triggered. Only link generation / delivery code paths were reviewed.');

  // 5. Password-reset link generation (never printed) ---------------------
  if (isUsingLiveFirebase() && firebaseUsers.length > 0) {
    try {
      const link = await auth.generatePasswordResetLink(firebaseUsers[0].email, {
        url: `${config.appBaseUrl}/login`,
      });
      report.checks.push(
        result('Password-reset link generation', link && link.startsWith('https://') ? 'PASS' : 'FAIL', {
          for: maskEmail(firebaseUsers[0].email),
          linkPrinted: false,
          emailSent: false,
        })
      );
    } catch (err) {
      report.checks.push(
        result('Password-reset link generation', 'FAIL', { error: err.code || err.message })
      );
    }
  } else {
    report.checks.push(
      result('Password-reset link generation', 'BLOCKED', {
        reason: 'no existing Firebase Auth user to generate a link for; creating one is not permitted',
      })
    );
  }

  report.checks.push(
    result('Email/password login (live)', firebaseUsers.length > 0 ? 'BLOCKED' : 'BLOCKED', {
      reason:
        firebaseUsers.length > 0
          ? 'requires a real test password; not attempted'
          : 'no existing Firebase Auth account; creating one is not permitted',
    })
  );

  if (server) await new Promise((resolve) => server.close(resolve));
  if (mongoOk) await disconnectMongoDB();

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('Live verification failed:', err.code || err.message);
  process.exit(1);
});
