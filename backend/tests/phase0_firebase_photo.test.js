const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test';

const config = require('../src/config/env');
const firebaseConfig = require('../src/config/firebase');
const originalLiveFirebase = firebaseConfig.isUsingLiveFirebase;
const originalVerifyIdToken = firebaseConfig.auth.verifyIdToken;
let liveFirebaseForTest = false;
// authMiddleware captures this wrapper at module load, while the mutable flag
// lets individual tests exercise Firebase and local-JWT modes in one process.
firebaseConfig.isUsingLiveFirebase = () => liveFirebaseForTest;

const photoService = require('../src/services/photoService');
const deletedStoragePaths = [];

// Must be installed before the app/controller captures this dependency.
photoService.deleteFromStorage = async (photoPath) => {
  deletedStoragePaths.push(photoPath);
  return true;
};

const app = require('../src/server');
const {
  connectMongoDB,
  disconnectMongoDB,
  isMongoConnected,
} = require('../src/config/database');
const { User } = require('../src/models/User');

const mongoAvailable = Boolean(config.mongodb.uri);
const suiteOptions = mongoAvailable
  ? {}
  : { skip: 'MONGODB_URI is required for the isolated Firebase/photo Phase 0 tests' };

const suffix = `${process.pid}_${Date.now()}`;
const emails = {
  link: `phase0.link.${suffix}@schoolportal-verified.example`,
  ownPhoto: `phase0.photo.${suffix}@schoolportal-verified.example`,
  badPhoto: `phase0.badphoto.${suffix}@schoolportal-verified.example`,
  legacyPhoto: `phase0.legacyphoto.${suffix}@schoolportal-verified.example`,
};
const unlinkedFirebaseUid = `phase0_firebase_${suffix}`;

let server;
let baseUrl;
let users;

function localToken(user) {
  return jwt.sign(
    {
      uid: String(user._id),
      email: user.email,
      name: user.fullName,
      role: user.role,
      isOwner: false,
    },
    config.jwtSecret,
    { expiresIn: '5m' }
  );
}

async function call(pathname, { token, method = 'GET', body } = {}) {
  return fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('Phase 0 Firebase linking and Firebase Storage ownership', suiteOptions, () => {
  before(async () => {
    assert.strictEqual(await connectMongoDB(), true, 'isolated MongoDB connection should succeed');
    await User.deleteMany({ email: { $in: Object.values(emails) } });

    users = {
      link: await User.create({
        email: emails.link,
        fullName: 'Phase 0 Firebase Link User',
        role: 'teacher',
        isActive: true,
      }),
      ownPhoto: await User.create({
        email: emails.ownPhoto,
        fullName: 'Phase 0 Owned Photo User',
        role: 'student',
        isActive: true,
        photoPublicId: 'owned.jpg',
      }),
      badPhoto: await User.create({
        email: emails.badPhoto,
        fullName: 'Phase 0 Invalid Photo User',
        role: 'student',
        isActive: true,
        photoPublicId: 'victim.jpg',
      }),
      legacyPhoto: await User.create({
        email: emails.legacyPhoto,
        fullName: 'Phase 0 Legacy Photo User',
        role: 'student',
        isActive: true,
        photoPublicId: 'legacy.jpg',
      }),
    };

    users.ownPhoto.photoPath = `profile-photos/student/${users.ownPhoto._id}/owned.jpg`;
    await users.ownPhoto.save();
    users.badPhoto.photoPath = `profile-photos/student/${users.ownPhoto._id}/victim.jpg`;
    await users.badPhoto.save();

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    firebaseConfig.isUsingLiveFirebase = originalLiveFirebase;
    firebaseConfig.auth.verifyIdToken = originalVerifyIdToken;
    if (isMongoConnected()) {
      const ids = Object.values(users || {}).map((user) => String(user._id));
      // Direct cleanup is intentionally limited to this isolated test DB and
      // these test users. The application's append-only audit API is unchanged.
      await require('mongoose').connection.db.collection('auditlogs').deleteMany({
        $or: [
          { entityId: { $in: ids } },
          { 'details.email': { $in: Object.values(emails) } },
          { recordReference: { $in: Object.values(emails) } },
        ],
      }).catch(() => {});
      await User.deleteMany({ email: { $in: Object.values(emails) } }).catch(() => {});
      await disconnectMongoDB().catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  test('unverified Firebase email cannot inherit an existing teacher account', async () => {
    liveFirebaseForTest = true;
    firebaseConfig.auth.verifyIdToken = async () => ({
      auth_time: Math.floor(Date.now()/1000),
      exp: Math.floor(Date.now()/1000)+300,
      uid: unlinkedFirebaseUid,
      email: emails.link,
      name: 'Unverified Claim',
      email_verified: false,
    });

    const res = await call('/api/auth/me', { token: 'phase0-unverified-firebase-token' });
    const body = await res.json();
    assert.strictEqual(res.status, 403, JSON.stringify(body));
    assert.strictEqual(body.errorCode, 'EMAIL_NOT_VERIFIED');
    const unchanged = await User.findById(users.link._id);
    assert.strictEqual(unchanged.firebaseUid || null, null, 'unverified UID must not be linked');
    assert.strictEqual(unchanged.role, 'teacher');
  });

  test('verified Firebase email links the same user and preserves role; UID login still works', async () => {
    liveFirebaseForTest = true;
    firebaseConfig.auth.verifyIdToken = async () => ({
      auth_time: Math.floor(Date.now()/1000),
      exp: Math.floor(Date.now()/1000)+300,
      uid: unlinkedFirebaseUid,
      email: emails.link,
      name: 'Verified Teacher',
      email_verified: true,
    });
    const linked = await call('/api/auth/me', { token: 'phase0-verified-firebase-token' });
    const linkedBody = await linked.json();
    assert.strictEqual(linked.status, 200, JSON.stringify(linkedBody));
    assert.strictEqual(linkedBody.user.role, 'teacher');
    assert.strictEqual(String(linkedBody.user._id), String(users.link._id));

    const stored = await User.findById(users.link._id);
    assert.strictEqual(stored.firebaseUid, unlinkedFirebaseUid);
    assert.strictEqual(stored.role, 'teacher');

    firebaseConfig.auth.verifyIdToken = async () => ({
      auth_time: Math.floor(Date.now()/1000),
      exp: Math.floor(Date.now()/1000)+300,
      uid: 'different-test-identity', email: emails.link, email_verified: true,
    });
    const mismatch = await call('/api/auth/me', { token: 'different-identity-test' });
    assert.equal(mismatch.status,403);
    assert.equal((await mismatch.json()).errorCode,'ACCOUNT_LINK_MISMATCH');

    // Existing UID mappings do not repeat the email-based linking path.
    firebaseConfig.auth.verifyIdToken = async () => ({
      auth_time: Math.floor(Date.now()/1000),
      exp: Math.floor(Date.now()/1000)+300,
      uid: unlinkedFirebaseUid,
      email: emails.link,
      name: 'Existing UID Mapping',
      email_verified: false,
    });
    const existing = await call('/api/auth/me', { token: 'phase0-existing-uid-token' });
    assert.strictEqual(existing.status, 200);
    assert.strictEqual((await existing.json()).user.role, 'teacher');
  });

  test('photo deletion ignores a client path and deletes only the server-owned path', async () => {
    liveFirebaseForTest = false;
    deletedStoragePaths.length = 0;
    const ownedPath = `profile-photos/student/${users.ownPhoto._id}/owned.jpg`;
    const res = await call('/api/photo/me/photo', {
      token: localToken(users.ownPhoto),
      method: 'DELETE',
      body: { photoPath: 'profile-photos/admin/another-user/private.jpg' },
    });
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(deletedStoragePaths, [ownedPath]);
    const cleared = await User.findById(users.ownPhoto._id);
    assert.strictEqual(cleared.photoPath, '');
    assert.strictEqual(cleared.photoPublicId, '');
  });

  test('legacy filename resolves under the authenticated user prefix', async () => {
    deletedStoragePaths.length = 0;
    const expected = `profile-photos/student/${users.legacyPhoto._id}/legacy.jpg`;
    const res = await call('/api/photo/me/photo', {
      token: localToken(users.legacyPhoto),
      method: 'DELETE',
      body: { photoPath: 'profile-photos/admin/another-user/private.jpg' },
    });
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(deletedStoragePaths, [expected]);
  });

  test('cross-user stored paths and unauthenticated deletion are rejected without storage writes', async () => {
    deletedStoragePaths.length = 0;
    const malicious = await call('/api/photo/me/photo', {
      token: localToken(users.badPhoto),
      method: 'DELETE',
      body: { photoPath: 'profile-photos/student/anything/allowed-by-client.jpg' },
    });
    assert.strictEqual(malicious.status, 403);
    assert.strictEqual((await malicious.json()).errorCode, 'INVALID_PHOTO_PATH');

    const anonymous = await call('/api/photo/me/photo', {
      method: 'DELETE',
      body: { photoPath: 'profile-photos/student/anything/private.jpg' },
    });
    assert.strictEqual(anonymous.status, 401);
    assert.deepStrictEqual(deletedStoragePaths, []);
    const unchanged = await User.findById(users.badPhoto._id);
    assert.notStrictEqual(unchanged.photoPath, '');
  });

  test('photo update rejects another user\'s path', async () => {
    const res = await call('/api/photo/me/photo', {
      token: localToken(users.badPhoto),
      method: 'PUT',
      body: {
        photoPublicId: 'stolen.jpg',
        photoPath: `profile-photos/student/${users.ownPhoto._id}/stolen.jpg`,
        photoUrl: '',
      },
    });
    assert.strictEqual(res.status, 403);
    assert.strictEqual((await res.json()).errorCode, 'INVALID_PHOTO_PATH');
  });
});
