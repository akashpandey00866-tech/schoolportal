const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
// This suite runs against the isolated local JSON store, not Atlas.
process.env.MONGODB_URI = '';
const TEST_DB_FILE = path.join(os.tmpdir(), `schoolportal_api_test_${process.pid}_${Date.now()}.json`);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const runSeed = require('../src/scripts/seed');

let server;
let baseUrl;

before(async () => {
  // Ensure seeded state
  await runSeed();
  return new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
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

describe('School Portal REST API Tests', () => {
  let superAdminToken = '';
  let teacherToken = '';
  let studentToken = '';

  test('Health check returns online and service status', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.status, 'healthy');
    assert.ok(body.services);
    assert.ok(body.services.mongodb);
    assert.ok(body.services.firebase);
    assert.ok(body.services.razorpay);
    // primaryOwner field removed for security - should not be exposed
    assert.strictEqual(body.primaryOwner, undefined);
  });

  test('Super Admin login succeeds for akashpandey00866@gmail.com and receives super_admin role', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'akashpandey00866@gmail.com',
        password: 'password123'
      })
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.user.role, 'super_admin');
    assert.strictEqual(body.user.isOwner, true);
    assert.ok(body.user.portalAccess.includes('admin'));
    assert.ok(body.user.portalAccess.includes('teacher'));
    assert.ok(body.user.portalAccess.includes('student'));
    assert.ok(body.user.portalAccess.includes('result_publication'));
    assert.ok(body.token);

    superAdminToken = body.token;
  });

  test('Teacher login succeeds and receives teacher role with restricted portal access', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'ramesh.gupta@school.edu',
        password: 'password123'
      })
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.user.role, 'teacher');
    assert.strictEqual(body.user.isOwner, false);
    assert.strictEqual(body.user.portalAccess.length, 1);
    assert.strictEqual(body.user.portalAccess[0], 'teacher');

    teacherToken = body.token;
  });

  test('Student login succeeds using enrollment number', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'ENR-2025-001',
        password: 'password123'
      })
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.user.role, 'student');
    assert.ok(body.token);

    studentToken = body.token;
  });

  test('Incorrect password rejected with 401', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'akashpandey00866@gmail.com',
        password: 'wrong_password_attempt'
      })
    });

    assert.strictEqual(res.status, 401);
  });

  test('Public user cannot register as Admin via /api/users without Super Admin token', async () => {
    const res = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'attacker@evil.com',
        name: 'Hacker',
        role: 'admin',
        password: 'pass'
      })
    });

    assert.strictEqual(res.status, 401); // Unauthorized
  });

  test('Student cannot view other student results or unpublished results', async () => {
    const res = await fetch(`${baseUrl}/api/results`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    // All returned results must strictly be PUBLISHED and belong to the student
    for (const r of body.data) {
      assert.strictEqual(r.workflowStatus, 'PUBLISHED');
      assert.strictEqual(r.studentId, 'std_001');
    }
  });

  test('Result workflow: Submit -> Verify -> Reject with reason -> Publish', async () => {
    // 1. Submit results (Teacher or Admin)
    const submitRes = await fetch(`${baseUrl}/api/results/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`
      },
      body: JSON.stringify({
        resultIds: ['std_004_session_2025_2026_class_10']
      })
    });
    assert.strictEqual(submitRes.status, 200);

    // 2. Reject with reason (Admin only)
    const rejectRes = await fetch(`${baseUrl}/api/results/reject`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`
      },
      body: JSON.stringify({
        resultIds: ['std_004_session_2025_2026_class_10'],
        rejectionReason: 'Verify final examination practical component score.'
      })
    });
    assert.strictEqual(rejectRes.status, 200);

    // 3. Verify teacher cannot publish results
    const teacherPublishRes = await fetch(`${baseUrl}/api/results/publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`
      },
      body: JSON.stringify({
        resultIds: ['std_003_session_2025_2026_class_10']
      })
    });
    assert.strictEqual(teacherPublishRes.status, 403); // Forbidden

    // 4. Admin verifies result
    const verifyRes = await fetch(`${baseUrl}/api/results/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`
      },
      body: JSON.stringify({
        resultIds: ['std_003_session_2025_2026_class_10']
      })
    });
    assert.strictEqual(verifyRes.status, 200);

    // 5. Admin publishes verified result
    const publishRes = await fetch(`${baseUrl}/api/results/publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`
      },
      body: JSON.stringify({
        resultIds: ['std_003_session_2025_2026_class_10']
      })
    });
    assert.strictEqual(publishRes.status, 200);
    const pubData = await publishRes.json();
    assert.strictEqual(pubData.publishedCount, 1);
  });

  test('Promotion workflow: Teacher requests promotion, Admin approves and updates class', async () => {
    // 1. Teacher creates promotion request
    const promoRes = await fetch(`${baseUrl}/api/promotions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`
      },
      body: JSON.stringify({
        currentSessionId: 'session_2025_2026',
        targetSessionId: 'session_2026_2027',
        currentClassId: 'class_10',
        currentSectionId: 'sec_10_A',
        targetClassId: 'class_10',
        targetSectionId: 'sec_10_A',
        studentIds: ['std_001'],
        reason: 'Cleared current class assessments with A grade'
      })
    });
    assert.strictEqual(promoRes.status, 201);
    const promoData = await promoRes.json();
    const requestId = promoData.data.id;

    // 2. Admin approves promotion
    const approveRes = await fetch(`${baseUrl}/api/promotions/${requestId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    assert.strictEqual(approveRes.status, 200);

    // 3. Verify student class and history updated
    const studentRes = await fetch(`${baseUrl}/api/students/std_001`, {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    const sBody = await studentRes.json();
    assert.strictEqual(sBody.data.currentClassId, 'class_10');
    assert.ok(sBody.data.history.some(h => h.status === 'promoted'));
  });

  test('Admin Dashboard stats returns live dynamic metrics', async () => {
    const res = await fetch(`${baseUrl}/api/dashboard/stats`, {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.ok(body.data.totalStudents >= 5);
    assert.ok(body.data.totalTeachers >= 1);
    assert.ok(body.data.totalClasses >= 2);
    assert.strictEqual(body.data.activeAcademicSession, '2025-2026');
  });
});
