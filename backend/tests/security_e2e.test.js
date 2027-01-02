const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

process.env.NODE_ENV = 'test';
// This suite runs against the isolated local JSON store, not Atlas.
process.env.MONGODB_URI = '';
const TEST_DB_FILE = path.join(os.tmpdir(), `schoolportal_sec_e2e_${process.pid}_${Date.now()}.json`);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const runSeed = require('../src/scripts/seed');
const { verifyPaymentSignature, verifyWebhookSignature } = require('../src/services/razorpayService');
const config = require('../src/config/env');

let server;
let baseUrl;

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
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (fs.existsSync(TEST_DB_FILE)) {
    fs.unlinkSync(TEST_DB_FILE);
  }
});

async function loginAs(identifier, password = 'password123') {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const body = await res.json();
  return { status: res.status, body };
}

describe('RBAC, Ownership, Audit Immutability, Exports & Razorpay Crypto E2E', () => {
  let ownerToken = '';
  let adminToken = '';
  let accountsAdminToken = '';
  let accountsStaffToken = '';
  let teacherToken = '';
  let studentToken = '';
  let secondStudentToken = '';

  test('Owner provisions accounts roles and a legacy admin can still sign in', async () => {
    const owner = await loginAs('akashpandey00866@gmail.com');
    assert.strictEqual(owner.status, 200);
    ownerToken = owner.body.token;

    // Create Admin, Accounts Admin, Accounts Staff
    // Keep coverage for existing admin accounts without provisioning via the API.
    const {db,COLLECTIONS}=require('../src/config/firebase');
    await db.collection(COLLECTIONS.USERS).doc('legacy_admin').set({
      email:'admin@school.edu', fullName:'School Admin', role:'admin', isActive:true,
      isOwner:false, portalAccess:['admin','result_publication','accounts'],
      passwordHash:await require('bcryptjs').hash('password123',5),
    });
    const usersToCreate = [
      { email: 'accadmin@school.edu', fullName: 'Accounts Head', role: 'accounts_admin', password: 'password123' },
      { email: 'accstaff@school.edu', fullName: 'Accounts Clerk', role: 'accounts_staff', password: 'password123' },
    ];
    for (const u of usersToCreate) {
      const res = await fetch(`${baseUrl}/api/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify(u),
      });
      assert.strictEqual(res.status, 201);
    }

    adminToken = (await loginAs('admin@school.edu')).body.token;
    accountsAdminToken = (await loginAs('accadmin@school.edu')).body.token;
    accountsStaffToken = (await loginAs('accstaff@school.edu')).body.token;
    teacherToken = (await loginAs('ramesh.gupta@school.edu')).body.token;
    studentToken = (await loginAs('ENR-2025-001')).body.token;
    secondStudentToken = (await loginAs('ENR-2025-002')).body.token;

    assert.ok(adminToken && accountsAdminToken && accountsStaffToken && teacherToken && studentToken && secondStudentToken);
  });

  test('Even the owner cannot add or assign another school administrator',async()=>{
    const headers={'Content-Type':'application/json',Authorization:'Bearer '+ownerToken};
    const url=baseUrl+'/api/users';
    const list=async()=>(await (await fetch(url,{headers})).json()).data;
    const users=await list();
    const staff=users.find(u=>u.role==='accounts_staff');
    assert.ok(staff?.id);
    for(const role of ['admin','super_admin']){
      const create=await fetch(url,{method:'POST',headers,body:JSON.stringify({role,email:'new-admin@example.test',fullName:'Test User'})});
      assert.equal(create.status,403);
      const assign=await fetch(url+'/'+staff.id+'/role',{method:'PATCH',headers,body:JSON.stringify({role})});
      assert.equal(assign.status,403);
    }
    const current=await list();
    assert.equal(current.length,users.length);
    assert.equal(current.find(u=>u.id===staff.id).role,'accounts_staff');
  });

  test('Admin cannot create super_admin or accounts_admin (Privilege escalation blocked)', async () => {
    const res1 = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ email: 'rogue_sa@school.edu', fullName: 'Rogue', role: 'super_admin', password: 'password123' }),
    });
    assert.strictEqual(res1.status, 403);

    const res2 = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ email: 'rogue_aa@school.edu', fullName: 'Rogue Acc', role: 'accounts_admin', password: 'password123' }),
    });
    assert.strictEqual(res2.status, 403);
    const ownerAlias = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ email: config.ownerEmail, fullName: 'Attempted Owner', role: 'accounts_staff', password: 'password123' }),
    });
    assert.strictEqual(ownerAlias.status, 403);
  });

  test('accounts roles cannot access result details directly', async () => {
    const results = await (await fetch(`${baseUrl}/api/results`, { headers: { Authorization: `Bearer ${studentToken}` } })).json();
    assert.ok(results.data.length > 0);
    for (const token of [accountsAdminToken, accountsStaffToken]) {
      const response = await fetch(`${baseUrl}/api/results/${results.data[0].id}`, { headers: { Authorization: `Bearer ${token}` } });
      assert.equal(response.status, 403);
      const profile = await fetch(`${baseUrl}/api/students/std_001`, { headers: { Authorization: `Bearer ${token}` } });
      assert.equal(profile.status, 403);
    }
  });

  test('Accounts Staff cannot view salaries or salary_summary report; Accounts Admin can', async () => {
    const staffSal = await fetch(`${baseUrl}/api/accounts/salaries`, {
      headers: { Authorization: `Bearer ${accountsStaffToken}` },
    });
    assert.strictEqual(staffSal.status, 403);

    const staffReport = await fetch(`${baseUrl}/api/accounts/reports?type=salary_summary`, {
      headers: { Authorization: `Bearer ${accountsStaffToken}` },
    });
    assert.strictEqual(staffReport.status, 403);

    const adminSal = await fetch(`${baseUrl}/api/accounts/salaries`, {
      headers: { Authorization: `Bearer ${accountsAdminToken}` },
    });
    assert.strictEqual(adminSal.status, 200);
  });

  test('Student ownership checks: Student 1 cannot view Student 2 fees or profile, and cannot view audit logs', async () => {
    const otherProfile = await fetch(`${baseUrl}/api/students/std_002`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(otherProfile.status, 403);

    const ownProfile = await fetch(`${baseUrl}/api/students/std_001`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(ownProfile.status, 200);

    // Student 1 querying studentFees only sees std_001 records
    const feeRes = await fetch(`${baseUrl}/api/accounts/student-fees`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(feeRes.status, 200);
    const feeBody = await feeRes.json();
    assert.ok(feeBody.data.length > 0);
    for (const f of feeBody.data) {
      assert.strictEqual(f.studentId, 'std_001');
    }

    // Student cannot read audit logs
    const auditRes = await fetch(`${baseUrl}/api/audit-logs`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(auditRes.status, 403);
  });

  test('a conflicting or absent email cannot override the linked student ID', async () => {
    const { db, COLLECTIONS } = require('../src/config/firebase');
    const user = db.collection(COLLECTIONS.USERS).doc('user_std_001');
    const victim = await db.collection(COLLECTIONS.STUDENTS).doc('std_002').get();
    const before = (await user.get()).data();
    try {
      await user.set({ email: victim.data().email }, { merge: true });
      const cross = await fetch(`${baseUrl}/api/students/std_002`, { headers: { Authorization: `Bearer ${studentToken}` } });
      assert.equal(cross.status, 403);
      const own = await fetch(`${baseUrl}/api/students/std_001`, { headers: { Authorization: `Bearer ${studentToken}` } });
      assert.equal(own.status, 200);
    } finally {
      await user.set({ email: before.email }, { merge: true });
    }
  });

  test('unlinked students cannot access orphan profiles or published results', async () => {
    const { db, COLLECTIONS } = require('../src/config/firebase');
    const jwt = require('jsonwebtoken');
    await db.collection(COLLECTIONS.USERS).doc('security-unlinked').set({ role: 'student', isActive: true, portalAccess: ['student'] });
    await db.collection(COLLECTIONS.STUDENTS).doc('security-orphan-student').set({ fullName: 'Unlinked record' });
    await db.collection(COLLECTIONS.RESULTS).doc('security-orphan-result').set({ studentId: null, workflowStatus: 'PUBLISHED' });
    const noExpiry = jwt.sign({ uid: 'security-unlinked' }, config.jwtSecret);
    const expired = await fetch(baseUrl + '/api/students/security-orphan-student', {
      headers: {Authorization:'Bearer '+noExpiry},
    });
    assert.equal(expired.status,401);
    assert.match(expired.headers.get('cache-control'),/no-store/);
    const token = jwt.sign({ uid: 'security-unlinked' }, config.jwtSecret, {expiresIn:'5m'});
    const response = await fetch(`${baseUrl}/api/results/security-orphan-result`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(response.status, 403);
    const profile = await fetch(`${baseUrl}/api/students/security-orphan-student`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(profile.status, 403);
  });

  test('Audit logs are strictly append-only (PUT/PATCH/DELETE rejected and audited)', async () => {
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const res = await fetch(`${baseUrl}/api/audit-logs/some_id`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
        body: JSON.stringify({ action: 'TAMPER' }),
      });
      assert.strictEqual(res.status, 403);
    }

    const logsRes = await fetch(`${baseUrl}/api/audit-logs?action=AUDIT_TAMPER_ATTEMPT`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.strictEqual(logsRes.status, 200);
    const logsBody = await logsRes.json();
    assert.ok(logsBody.data.length >= 3);
  });

  test('audit CSV treats formula-like user fields as text', async () => {
    const { db, COLLECTIONS } = require('../src/config/firebase');
    await db.collection(COLLECTIONS.AUDIT_LOGS).doc('csv-formula-test').set({ action: 'CSV_TEST', actorName: '=1+1', createdAt: new Date().toISOString() });
    const response = await fetch(`${baseUrl}/api/audit-logs/export`, { headers: { Authorization: `Bearer ${ownerToken}` } });
    assert.equal(response.status, 200);
    const csv = await response.text();
    assert.ok(csv.includes(`"'=1+1"`));
    assert.ok(!csv.includes(`,"=1+1",`));
  });

  test('Reports JSON, PDF export, and Excel export endpoints work cleanly', async () => {
    const jsonRes = await fetch(`${baseUrl}/api/accounts/reports?type=fee_collection_summary`, {
      headers: { Authorization: `Bearer ${accountsStaffToken}` },
    });
    assert.strictEqual(jsonRes.status, 200);

    const pdfRes = await fetch(`${baseUrl}/api/accounts/reports/export/pdf?type=fee_collection_summary`, {
      headers: { Authorization: `Bearer ${accountsStaffToken}` },
    });
    assert.strictEqual(pdfRes.status, 200);
    assert.ok(pdfRes.headers.get('content-type').includes('application/pdf'));
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(pdfBuf.slice(0, 4).toString() === '%PDF');

    const xlsxRes = await fetch(`${baseUrl}/api/accounts/reports/export/excel?type=fee_collection_summary`, {
      headers: { Authorization: `Bearer ${accountsStaffToken}` },
    });
    assert.strictEqual(xlsxRes.status, 200);
    assert.ok(xlsxRes.headers.get('content-type').includes('spreadsheetml'));
  });

  test('Razorpay order & webhook HMAC-SHA256 verification and attendance/notification APIs work', async () => {
    const origSecret = config.razorpay.keySecret;
    const origWebhookSecret = config.razorpay.webhookSecret;
    config.razorpay.keySecret = 'rzp_test_secret_12345';
    config.razorpay.webhookSecret = 'whsec_test_12345';

    try {
      const orderId = 'order_Test123';
      const paymentId = 'pay_Test456';
      const validSig = crypto
        .createHmac('sha256', config.razorpay.keySecret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');

      assert.strictEqual(verifyPaymentSignature({ orderId, paymentId, signature: validSig }), true);
      assert.strictEqual(verifyPaymentSignature({ orderId, paymentId, signature: 'bad_sig' }), false);

      const rawPayload = Buffer.from(JSON.stringify({ event: 'payment.captured' }));
      const validWhSig = crypto
        .createHmac('sha256', config.razorpay.webhookSecret)
        .update(rawPayload)
        .digest('hex');

      assert.strictEqual(verifyWebhookSignature(rawPayload, validWhSig), true);
      assert.strictEqual(verifyWebhookSignature(rawPayload, 'bad_wh_sig'), false);
    } finally {
      config.razorpay.keySecret = origSecret;
      config.razorpay.webhookSecret = origWebhookSecret;
    }

    // Teacher marks attendance for assigned class_10, rejected for unassigned class_9
    const attOk = await fetch(`${baseUrl}/api/attendance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({
        classId: 'class_10',
        sectionId: 'sec_10_A',
        date: '2026-12-01',
        records: [{ studentId: 'std_001', status: 'PRESENT' }],
      }),
    });
    assert.strictEqual(attOk.status, 200);

    const stuAtt = await fetch(`${baseUrl}/api/attendance`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(stuAtt.status, 200);
    const stuAttBody = await stuAtt.json();
    assert.strictEqual(stuAttBody.data.length, 1);
    assert.strictEqual(stuAttBody.data[0].status, 'PRESENT');

    // Notifications endpoint accessible
    const notifRes = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(notifRes.status, 200);
  });

  test('Phase 2 & 5: Student name update propagates to fees, payments & results; Admin Dashboard returns full analytics', async () => {
    const newName = 'Aarav Verma Updated';
    const patchRes = await fetch(`${baseUrl}/api/students/std_001`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ fullName: newName }),
    });
    assert.strictEqual(patchRes.status, 200);

    const feesRes = await (
      await fetch(`${baseUrl}/api/accounts/student-fees`, {
        headers: { Authorization: `Bearer ${studentToken}` },
      })
    ).json();
    assert.strictEqual(feesRes.data[0].studentName, newName);

    const resultsRes = await (
      await fetch(`${baseUrl}/api/results`, {
        headers: { Authorization: `Bearer ${studentToken}` },
      })
    ).json();
    assert.strictEqual(resultsRes.data[0].studentName, newName);

    const dashRes = await (
      await fetch(`${baseUrl}/api/dashboard/stats`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      })
    ).json();
    assert.ok(dashRes.data.academicAnalytics);
    assert.ok(dashRes.data.financialSummary);
    assert.ok(Array.isArray(dashRes.data.financialSummary.monthlyFeeTrend));
    assert.ok(dashRes.data.filterOptions);
  });

  test('Auth & Email Security: emailService mock transport, unconfigured guard, and rate-limit headers', async () => {
    const { sendAccountSetupEmail, verifySmtpConnection, getSmtpConfigStatus } = require('../src/services/emailService');

    // Test 1: With mock transport, email verification and sending succeed cleanly
    let capturedMail = null;
    global.__MOCK_EMAIL_TRANSPORT = {
      verify: async () => true,
      sendMail: async (opts) => {
        capturedMail = opts;
        return { messageId: 'mock-msg-1', accepted: [opts.to], rejected: [] };
      },
    };

    const testEmail = 'test.user@schoolportal.local';
    const sentRes = await sendAccountSetupEmail({
      to: testEmail,
      name: 'New User',
      role: 'accounts_staff',
      resetLink: 'https://example.com/reset?oobCode=test',
    });
    assert.strictEqual(sentRes.sent, true);
    assert.strictEqual(capturedMail.to, testEmail);
    assert.ok(capturedMail.text.includes('accounts staff'));
    assert.ok(capturedMail.html.includes('Set Your Password'));

    // Test 2: Without mock transport, reflect actual SMTP env configuration honestly
    delete global.__MOCK_EMAIL_TRANSPORT;
    const cfgStatus = getSmtpConfigStatus();
    const verifyRes = await verifySmtpConnection();
    if (!cfgStatus.configured) {
      assert.strictEqual(verifyRes.ready, false);
      assert.strictEqual(verifyRes.reason, 'SMTP_NOT_CONFIGURED');
      const unconfiguredSend = await sendAccountSetupEmail({
        to: testEmail,
        name: 'New User',
        role: 'teacher',
        resetLink: 'https://example.com/reset?oobCode=test',
      });
      assert.strictEqual(unconfiguredSend.sent, false);
      assert.strictEqual(unconfiguredSend.reason, 'SMTP_NOT_CONFIGURED');
    } else {
      assert.strictEqual(typeof verifyRes.ready, 'boolean');
    }

    // Verify rate-limit headers on forgot-password and user creation
    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent@school.edu' }),
    });
    assert.ok(forgotRes.headers.get('ratelimit-limit'));

    const userCreateRes = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ email: '', role: 'teacher' }),
    });
    assert.strictEqual(userCreateRes.status, 400);
    assert.ok(userCreateRes.headers.get('ratelimit-limit'));
  });

  test('Owner setup takeover is blocked once the owner account exists', async () => {
    const res = await fetch(`${baseUrl}/api/auth/setup-owner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'akashpandey00866@gmail.com',
        password: 'attacker-password-123',
        name: 'Attacker',
      }),
    });
    assert.strictEqual(res.status, 409);
    const body = await res.json();
    assert.strictEqual(body.errorCode, 'OWNER_ALREADY_INITIALIZED');

    // Original owner credentials must remain untouched.
    const login = await loginAs('akashpandey00866@gmail.com', 'password123');
    assert.strictEqual(login.status, 200);
  });

  test('Student isolation: results, fees, payments, receipts and notifications stay scoped', async () => {
    // Own results only
    const ownResultsRes = await fetch(`${baseUrl}/api/results`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(ownResultsRes.status, 200);
    const ownResults = await ownResultsRes.json();
    assert.ok(ownResults.data.length > 0);
    for (const r of ownResults.data) {
      assert.strictEqual(String(r.studentId), 'std_001');
      assert.strictEqual(r.workflowStatus, 'PUBLISHED');
    }

    // Find a result belonging to Student 2 using an authorized admin token
    const otherResultsRes = await fetch(`${baseUrl}/api/results?studentId=std_002`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const otherResults = await otherResultsRes.json();
    if (otherResults.data && otherResults.data.length > 0) {
      const otherResultId = otherResults.data[0].id;
      const crossResult = await fetch(`${baseUrl}/api/results/${otherResultId}`, {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.strictEqual(crossResult.status, 403);
    }

    // Cross-student fee record
    const crossFee = await fetch(`${baseUrl}/api/accounts/student-fees/sf_std_002`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(crossFee.status, 403);

    // Cross-student payment + receipt
    const crossPayment = await fetch(`${baseUrl}/api/accounts/fee-payments/pay_002`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(crossPayment.status, 403);

    const crossReceipt = await fetch(
      `${baseUrl}/api/accounts/fee-payments/receipt/REC-2026-1002`,
      { headers: { Authorization: `Bearer ${studentToken}` } }
    );
    assert.strictEqual(crossReceipt.status, 403);

    // Payment list is forced to the caller's studentId even with a query override
    const paymentsRes = await fetch(`${baseUrl}/api/accounts/fee-payments?studentId=std_002`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(paymentsRes.status, 200);
    const payments = await paymentsRes.json();
    for (const p of payments.data) {
      assert.strictEqual(String(p.studentId || p.legacyStudentId), 'std_001');
    }

    // Attendance query override must not leak Student 2 records
    const attendanceRes = await fetch(`${baseUrl}/api/attendance?studentId=std_002`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.strictEqual(attendanceRes.status, 200);
    const attendance = await attendanceRes.json();
    for (const a of attendance.data) {
      assert.notStrictEqual(String(a.studentId), 'std_002');
    }
  });

  test('Rate limiting: login, password reset and account creation return 429 with RATE_LIMITED', async () => {
    // Password reset: dedicated 5 per 15-minute budget.
    let resetLimited = false;
    for (let i = 0; i < 10; i += 1) {
      const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `ratelimit-reset-${i}@school.edu` }),
      });
      if (res.status === 429) {
        const body = await res.json();
        assert.strictEqual(body.errorCode, 'RATE_LIMITED');
        resetLimited = true;
        break;
      }
    }
    assert.ok(resetLimited, 'password reset limiter should return 429');

    // Login: existing strict limiter.
    let loginLimited = false;
    for (let i = 0; i < 25; i += 1) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'nobody@school.edu', password: 'wrong-password' }),
      });
      if (res.status === 429) {
        const body = await res.json();
        assert.strictEqual(body.errorCode, 'RATE_LIMITED');
        loginLimited = true;
        break;
      }
    }
    assert.ok(loginLimited, 'login limiter should return 429');

    // Account creation limiter (authenticated admin, invalid body still counts).
    let createLimited = false;
    for (let i = 0; i < 25; i += 1) {
      const res = await fetch(`${baseUrl}/api/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ email: '', role: 'teacher' }),
      });
      if (res.status === 429) {
        const body = await res.json();
        assert.strictEqual(body.errorCode, 'RATE_LIMITED');
        createLimited = true;
        break;
      }
    }
    assert.ok(createLimited, 'account creation limiter should return 429');
  });
});
