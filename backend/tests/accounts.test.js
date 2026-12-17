// Accounts Department API integration tests
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
// This suite runs against the isolated local JSON store, not Atlas.
process.env.MONGODB_URI = '';
const TEST_DB_FILE = path.join(os.tmpdir(), `schoolportal_accounts_test_${process.pid}_${Date.now()}.json`);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const runSeed = require('../src/scripts/seed');

let server;
let baseUrl;
let superAdminToken = '';

before(async () => {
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
  if (server) await new Promise((resolve) => server.close(resolve));
  if (fs.existsSync(TEST_DB_FILE)) {
    fs.unlinkSync(TEST_DB_FILE);
  }
});

describe('Accounts Department Endpoints', async () => {
  test('Login as Super Admin to obtain token', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'akashpandey00866@gmail.com', password: 'password123' })
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.ok(body.token);
    superAdminToken = body.token;
  });

  test('Accounts Dashboard stats accessible with full ERP analytics & filters', async () => {
    const res = await fetch(`${baseUrl}/api/accounts/dashboard/stats`, {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    assert.strictEqual(res.status, 200);
    const data = await res.json();
    assert.ok(data.success);
    assert.ok(data.data.totalFeeCollection >= 0);
    assert.ok(data.data.totalFeeDemand >= 0);
    assert.ok(Array.isArray(data.data.collectionVsOutstanding));
    assert.ok(Array.isArray(data.data.classWiseCollection));
    assert.ok(Array.isArray(data.data.paymentMethodBreakdown));
    assert.ok(Array.isArray(data.data.expenseCategoryBreakdown));
    assert.ok(Array.isArray(data.data.pendingDues));
    assert.ok(Array.isArray(data.data.recentExpenses));
    assert.ok(data.data.filterOptions);
  });

  test('Create and fetch a fee structure', async () => {
    // Create
    const createRes = await fetch(`${baseUrl}/api/accounts/fee-structures`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superAdminToken}` },
      body: JSON.stringify({ name: 'Test Structure', classId: 'class_1', sessionId: 'session_2025_2026', academicYear: '2025-2026', tuitionFee: 5000 })
    });
    assert.strictEqual(createRes.status, 201);
    const created = await createRes.json();
    assert.ok(created.data.id);
    const id = created.data.id;
    // Get
    const getRes = await fetch(`${baseUrl}/api/accounts/fee-structures/${id}`, {
      headers: { Authorization: `Bearer ${superAdminToken}` }
    });
    assert.strictEqual(getRes.status, 200);
    const fetched = await getRes.json();
    assert.strictEqual(fetched.data.name, 'Test Structure');
  });
});
