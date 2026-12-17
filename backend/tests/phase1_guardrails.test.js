const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
// Isolated local JSON store only; this suite must never touch schoolportal_staging.
process.env.MONGODB_URI = '';
const TEST_DB_FILE = path.join(
  os.tmpdir(),
  `schoolportal_phase1_guardrails_${process.pid}_${Date.now()}.json`
);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');
const runSeed = require('../src/scripts/seed');
const { db, COLLECTIONS } = require('../src/config/firebase');
const config = require('../src/config/env');
const authController = require('../src/controllers/authController');
const { rupeesToPaise } = require('../src/services/moneyService');
const {
  calculateFeeBreakdown,
  applyPayment,
  reversePayment,
} = require('../src/services/feeCalculationService');
const { calculateSalaryNet } = require('../src/services/accountsCalculationService');

let server;
let baseUrl;
let ownerToken;
let teacherToken;
let accountsAdminToken;
let accountsStaffToken;

async function login(identifier) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password: 'password123' }),
  });
  const body = await res.json();
  assert.strictEqual(res.status, 200, `login failed for ${identifier}: ${JSON.stringify(body)}`);
  return body.token;
}

async function request(pathname, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const contentType = res.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await res.json() : null;
  return { res, body: payload };
}

async function auditActionExists(action) {
  const snap = await db.collection(COLLECTIONS.AUDIT_LOGS).where('action', '==', action).get();
  return snap.size > 0;
}

describe('Phase 1 guardrails', () => {
  before(async () => {
    await runSeed();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    ownerToken = await login('akashpandey00866@gmail.com');
    teacherToken = await login('ramesh.gupta@school.edu');

    const usersToCreate = [
      { email: 'p1.accadmin@school.edu', fullName: 'Phase One Accounts Admin', role: 'accounts_admin', password: 'password123' },
      { email: 'p1.accstaff@school.edu', fullName: 'Phase One Accounts Staff', role: 'accounts_staff', password: 'password123' },
    ];
    for (const user of usersToCreate) {
      const { res } = await request('/api/users', {
        token: ownerToken,
        method: 'POST',
        body: user,
      });
      assert.strictEqual(res.status, 201, `failed to create ${user.role}`);
    }
    accountsAdminToken = await login('p1.accadmin@school.edu');
    accountsStaffToken = await login('p1.accstaff@school.edu');

    const now = new Date().toISOString();
    // A real student record in a different class/section/session scope.
    await db.collection(COLLECTIONS.STUDENTS).doc('std_other').set({
      id: 'std_other',
      enrollmentNumber: 'ENR-2025-099',
      fullName: 'Other Class Student',
      email: 'other.class@student.internal',
      currentClassId: 'class_9',
      currentSectionId: 'sec_9_A',
      currentSessionId: 'session_2025_2026',
      status: 'active',
      history: [],
      createdAt: now,
    });

    // A dedicated fee structure so assignment tests are independent of seeds.
    await db.collection(COLLECTIONS.FEE_STRUCTURES).doc('fs_p1').set({
      name: 'Phase 1 Fee Structure',
      classId: 'class_10',
      sessionId: 'session_2025_2026',
      academicYear: '2025-2026',
      tuitionFee: 1000,
      admissionFee: 0,
      examinationFee: 0,
      transportFee: 0,
      libraryFee: 0,
      miscellaneousFee: 0,
      grossTotal: 1000,
      frequency: 'annual',
      dueDate: '2026-12-31',
      description: '',
      isActive: true,
      isDeleted: false,
      createdBy: 'system',
      createdAt: now,
      updatedAt: now,
    });

    await db.collection(COLLECTIONS.FEE_PAYMENTS).doc('p1_gateway_pay').set({
      receiptNumber: 'RCPT-P1-GW-0001',
      transactionId: 'TXN-P1-GW-0001',
      studentFeeId: 'sf_std_001',
      studentId: 'std_001',
      studentName: 'Aarav Verma',
      amount: 1000,
      amountPaise: 100000,
      currency: 'INR',
      paymentMethod: 'razorpay',
      gatewayProvider: 'razorpay',
      gatewayOrderId: 'order_p1_test',
      status: 'PENDING',
      createdAt: now,
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (fs.existsSync(TEST_DB_FILE)) fs.unlinkSync(TEST_DB_FILE);
  });

  describe('monetary validation and exact minor-unit arithmetic', () => {
    test('moneyService rejects invalid monetary values and accepts exact paise', () => {
      assert.strictEqual(rupeesToPaise('10.10', 'amount'), 1010);
      assert.strictEqual(rupeesToPaise(10.1, 'amount'), 1010);
      assert.strictEqual(rupeesToPaise(0, 'amount'), 0);

      const invalidValues = [-1, '-0.01', 1.999, '10.999', NaN, Infinity, true, {}, [], undefined, null, 'abc'];
      for (const value of invalidValues) {
        assert.throws(
          () => rupeesToPaise(value, 'amount'),
          (err) => err.errorCode === 'INVALID_MONETARY_VALUE' && err.statusCode === 400,
          `expected ${String(value)} to be rejected`
        );
      }
      assert.throws(
        () => rupeesToPaise(0, 'amount', { allowZero: false }),
        (err) => err.errorCode === 'INVALID_MONETARY_VALUE'
      );
    });

    test('fee breakdown, payment application and salary arithmetic stay exact in paise', () => {
      const breakdown = calculateFeeBreakdown({
        tuitionFee: '100.10',
        admissionFee: '0.20',
        examinationFee: '0.30',
        discountAmount: '0.10',
        scholarshipAmount: '0.05',
        paidAmount: '0.15',
      });
      assert.strictEqual(breakdown.grossTotal, 100.6);
      assert.strictEqual(breakdown.totalConcession, 0.15);
      assert.strictEqual(breakdown.netPayable, 100.45);
      assert.strictEqual(breakdown.pendingBalance, 100.3);

      assert.throws(
        () => calculateFeeBreakdown({ tuitionFee: 100, discountAmount: 50, scholarshipAmount: 50.01 }),
        (err) => err.errorCode === 'CONCESSION_EXCEEDS_GROSS'
      );
      assert.throws(
        () => calculateFeeBreakdown({ tuitionFee: 100.999 }),
        (err) => err.errorCode === 'INVALID_MONETARY_VALUE'
      );
      assert.throws(
        () => calculateFeeBreakdown({ tuitionFee: -1 }),
        (err) => err.errorCode === 'INVALID_MONETARY_VALUE'
      );

      const applied = applyPayment({ netPayable: '100.55', paidAmount: '0.15', paymentAmount: '0.40' });
      assert.strictEqual(applied.newPaidAmount, 0.55);
      assert.strictEqual(applied.newPendingBalance, 100);
      assert.strictEqual(applied.newStatus, 'PARTIAL');

      const reversed = reversePayment({ netPayable: '100.55', paidAmount: '0.55', paymentAmount: '0.40' });
      assert.strictEqual(reversed.newPaidAmount, 0.15);
      assert.strictEqual(reversed.newPendingBalance, 100.4);

      const net = calculateSalaryNet({ basicSalary: '1000.10', allowances: '0.20', deductions: '0.05' });
      assert.strictEqual(net.netSalary, 1000.25);
      assert.throws(
        () => calculateSalaryNet({ basicSalary: '1000.10', allowances: 0, deductions: '1000.999' }),
        (err) => err.errorCode === 'INVALID_MONETARY_VALUE'
      );
      assert.throws(
        () => calculateSalaryNet({ basicSalary: 100, allowances: 0, deductions: 100.01 }),
        (err) => err.errorCode === 'SALARY_DEDUCTIONS_EXCEED_GROSS'
      );
    });
  });

  describe('cross-class membership enforcement', () => {
    test('marks reject students outside the submitted class/section/session and write nothing', async () => {
      const mismatch = await request('/api/marks/bulk', {
        token: teacherToken,
        method: 'POST',
        body: {
          classId: 'class_10',
          sectionId: 'sec_10_A',
          sessionId: 'session_2025_2026',
          subjectId: 'sub_mth_10',
          examType: 'Phase 1 Cross Class Check',
          entries: [{ studentId: 'std_other', enrollmentNumber: 'ENR-2025-099', theoryMarks: 10, practicalMarks: 5 }],
        },
      });
      assert.strictEqual(mismatch.res.status, 403);
      assert.strictEqual(mismatch.body.errorCode, 'STUDENT_OUTSIDE_CLASS_SCOPE');
      assert.strictEqual(await auditActionExists('CROSS_CLASS_MARKS_REJECTED'), true);

      const written = await db
        .collection(COLLECTIONS.MARKS)
        .where('studentId', '==', 'std_other')
        .get();
      assert.strictEqual(written.size, 0);

      const missing = await request('/api/marks/bulk', {
        token: teacherToken,
        method: 'POST',
        body: {
          classId: 'class_10',
          sectionId: 'sec_10_A',
          sessionId: 'session_2025_2026',
          subjectId: 'sub_mth_10',
          examType: 'Phase 1 Cross Class Check',
          entries: [{ studentId: 'std_missing', theoryMarks: 10, practicalMarks: 5 }],
        },
      });
      assert.strictEqual(missing.res.status, 400);
      assert.strictEqual(missing.body.errorCode, 'INVALID_STUDENT_REFERENCE');

      const allowed = await request('/api/marks/bulk', {
        token: teacherToken,
        method: 'POST',
        body: {
          classId: 'class_10',
          sectionId: 'sec_10_A',
          sessionId: 'session_2025_2026',
          subjectId: 'sub_mth_10',
          examType: 'Phase 1 Cross Class Check',
          entries: [{ studentId: 'std_001', enrollmentNumber: 'ENR-2025-001', theoryMarks: 70, practicalMarks: 18 }],
        },
      });
      assert.strictEqual(allowed.res.status, 200);
    });

    test('attendance rejects students outside the submitted class/section/session and writes nothing', async () => {
      const mismatch = await request('/api/attendance', {
        token: teacherToken,
        method: 'POST',
        body: {
          classId: 'class_10',
          sectionId: 'sec_10_A',
          sessionId: 'session_2025_2026',
          date: '2026-03-02',
          records: [{ studentId: 'std_other', status: 'PRESENT' }],
        },
      });
      assert.strictEqual(mismatch.res.status, 403);
      assert.strictEqual(mismatch.body.errorCode, 'STUDENT_OUTSIDE_CLASS_SCOPE');
      assert.strictEqual(await auditActionExists('CROSS_CLASS_ATTENDANCE_REJECTED'), true);

      const written = await db
        .collection(COLLECTIONS.ATTENDANCE)
        .where('date', '==', '2026-03-02')
        .get();
      assert.strictEqual(written.size, 0);

      const missing = await request('/api/attendance', {
        token: teacherToken,
        method: 'POST',
        body: {
          classId: 'class_10',
          sectionId: 'sec_10_A',
          sessionId: 'session_2025_2026',
          date: '2026-03-02',
          records: [{ studentId: 'std_missing', status: 'PRESENT' }],
        },
      });
      assert.strictEqual(missing.res.status, 400);
      assert.strictEqual(missing.body.errorCode, 'INVALID_STUDENT_REFERENCE');

      const allowed = await request('/api/attendance', {
        token: teacherToken,
        method: 'POST',
        body: {
          classId: 'class_10',
          sectionId: 'sec_10_A',
          sessionId: 'session_2025_2026',
          date: '2026-03-02',
          records: [{ studentId: 'std_001', status: 'PRESENT' }],
        },
      });
      assert.strictEqual(allowed.res.status, 200);
    });

    test('promotion requests validate teacher assignment and student membership on create and approve', async () => {
      const unassigned = await request('/api/promotions', {
        token: teacherToken,
        method: 'POST',
        body: {
          currentSessionId: 'session_2025_2026',
          targetSessionId: 'session_2026_2027',
          currentClassId: 'class_9',
          currentSectionId: 'sec_9_A',
          targetClassId: 'class_10',
          targetSectionId: 'sec_10_A',
          studentIds: ['std_001'],
          reason: 'Unassigned class attempt',
        },
      });
      assert.strictEqual(unassigned.res.status, 403);
      assert.strictEqual(unassigned.body.errorCode, 'TEACHER_NOT_ASSIGNED');

      const mismatch = await request('/api/promotions', {
        token: teacherToken,
        method: 'POST',
        body: {
          currentSessionId: 'session_2025_2026',
          targetSessionId: 'session_2026_2027',
          currentClassId: 'class_10',
          currentSectionId: 'sec_10_A',
          targetClassId: 'class_10',
          targetSectionId: 'sec_10_A',
          studentIds: ['std_other'],
          reason: 'Cross class mismatch attempt',
        },
      });
      assert.strictEqual(mismatch.res.status, 403);
      assert.strictEqual(mismatch.body.errorCode, 'STUDENT_OUTSIDE_CLASS_SCOPE');
      assert.strictEqual(await auditActionExists('CROSS_CLASS_PROMOTION_REJECTED'), true);

      const now = new Date().toISOString();
      await db.collection(COLLECTIONS.PROMOTION_REQUESTS).doc('p1_bad_promo').set({
        teacherId: 'tch_001',
        teacherName: 'Ramesh Gupta',
        teacherEmail: 'ramesh.gupta@school.edu',
        currentSessionId: 'session_2025_2026',
        targetSessionId: 'session_2026_2027',
        currentClassId: 'class_10',
        currentSectionId: 'sec_10_A',
        targetClassId: 'class_10',
        targetSectionId: 'sec_10_A',
        studentIds: ['std_other'],
        reason: 'Tampered promotion scope',
        status: 'PENDING',
        createdAt: now,
      });

      const beforeStudent = (await db.collection(COLLECTIONS.STUDENTS).doc('std_other').get()).data();
      const approve = await request('/api/promotions/p1_bad_promo/approve', {
        token: ownerToken,
        method: 'POST',
        body: {},
      });
      assert.strictEqual(approve.res.status, 403);
      assert.strictEqual(approve.body.errorCode, 'STUDENT_OUTSIDE_CLASS_SCOPE');

      const afterPromo = (await db.collection(COLLECTIONS.PROMOTION_REQUESTS).doc('p1_bad_promo').get()).data();
      assert.strictEqual(afterPromo.status, 'PENDING');
      const afterStudent = (await db.collection(COLLECTIONS.STUDENTS).doc('std_other').get()).data();
      assert.deepStrictEqual(afterStudent, beforeStudent);
    });
  });

  describe('concession and discount guardrails', () => {
    test('accounts staff cannot apply concessions or custom fee overrides', async () => {
      const basePayload = {
        studentId: 'std_005',
        feeStructureId: 'fs_p1',
        sessionId: 'session_2025_2026',
        academicYear: '2025-2026',
      };

      const concession = await request('/api/accounts/student-fees', {
        token: accountsStaffToken,
        method: 'POST',
        body: { ...basePayload, discountAmount: 100 },
      });
      assert.strictEqual(concession.res.status, 403);
      assert.strictEqual(concession.body.errorCode, 'FINANCE_ADMIN_REQUIRED');

      const override = await request('/api/accounts/student-fees', {
        token: accountsStaffToken,
        method: 'POST',
        body: { ...basePayload, customTuitionFee: 10 },
      });
      assert.strictEqual(override.res.status, 403);
      assert.strictEqual(override.body.errorCode, 'FINANCE_ADMIN_REQUIRED');

      const preview = await request('/api/accounts/student-fees/preview', {
        token: accountsStaffToken,
        method: 'POST',
        body: { ...basePayload, discountAmount: 100, assignmentType: 'individual', studentIds: ['std_005'] },
      });
      assert.strictEqual(preview.res.status, 403);
      assert.strictEqual(preview.body.errorCode, 'FINANCE_ADMIN_REQUIRED');
      assert.strictEqual(await auditActionExists('UNAUTHORIZED_FEE_CONCESSION'), true);

      const created = await db
        .collection(COLLECTIONS.STUDENT_FEES)
        .where('studentId', '==', 'std_005')
        .where('feeStructureId', '==', 'fs_p1')
        .get();
      assert.strictEqual(created.size, 0);
    });

    test('finance admins can apply exact concessions and benign staff assignments still work', async () => {
      const staffAssign = await request('/api/accounts/student-fees', {
        token: accountsStaffToken,
        method: 'POST',
        body: {
          studentId: 'std_005',
          feeStructureId: 'fs_p1',
          sessionId: 'session_2025_2026',
          academicYear: '2025-2026',
        },
      });
      assert.strictEqual(staffAssign.res.status, 201);
      assert.strictEqual(staffAssign.body.data.netPayable, 1000);

      const adminAssign = await request('/api/accounts/student-fees', {
        token: accountsAdminToken,
        method: 'POST',
        body: {
          studentId: 'std_004',
          feeStructureId: 'fs_p1',
          sessionId: 'session_2025_2026',
          academicYear: '2025-2026',
          discountAmount: '100.50',
          customTransportFee: '10.25',
        },
      });
      assert.strictEqual(adminAssign.res.status, 201);
      assert.strictEqual(adminAssign.body.data.discountAmount, 100.5);
      assert.strictEqual(adminAssign.body.data.transportFee, 10.25);
      assert.strictEqual(adminAssign.body.data.grossTotal, 1010.25);
      assert.strictEqual(adminAssign.body.data.netPayable, 909.75);

      const staffUpdate = await request('/api/accounts/student-fees/sf_std_001', {
        token: accountsStaffToken,
        method: 'PUT',
        body: { discountAmount: 100 },
      });
      assert.strictEqual(staffUpdate.res.status, 403);

      const badUpdate = await request('/api/accounts/student-fees/sf_std_001', {
        token: accountsAdminToken,
        method: 'PUT',
        body: { discountAmount: '1.999' },
      });
      assert.strictEqual(badUpdate.res.status, 400);
      assert.strictEqual(badUpdate.body.errorCode, 'INVALID_MONETARY_VALUE');
    });

    test('discount routes enforce admin roles and validated values', async () => {
      const staffCreate = await request('/api/accounts/discounts', {
        token: accountsStaffToken,
        method: 'POST',
        body: { name: 'P1 Staff Discount', type: 'fixed', value: 100 },
      });
      assert.strictEqual(staffCreate.res.status, 403);

      const badPrecision = await request('/api/accounts/discounts', {
        token: accountsAdminToken,
        method: 'POST',
        body: { name: 'P1 Bad Precision', type: 'fixed', value: '10.999' },
      });
      assert.strictEqual(badPrecision.res.status, 400);
      assert.strictEqual(badPrecision.body.errorCode, 'INVALID_MONETARY_VALUE');

      const overPercent = await request('/api/accounts/discounts', {
        token: accountsAdminToken,
        method: 'POST',
        body: { name: 'P1 Over Percent', type: 'percentage', value: 150 },
      });
      assert.strictEqual(overPercent.res.status, 400);
      assert.strictEqual(overPercent.body.errorCode, 'DISCOUNT_PERCENTAGE_RANGE');
    });
  });

  describe('financial endpoint validation', () => {
    test('expenses reject non-scalar or excess-precision amounts and keep valid values intact', async () => {
      const invalidAmounts = ['10.999', -5, 0, 'abc', true];
      for (const amount of invalidAmounts) {
        const result = await request('/api/accounts/expenses', {
          token: accountsStaffToken,
          method: 'POST',
          body: {
            category: 'stationery',
            amount,
            expenseDate: '2026-04-01',
            paymentMethod: 'cash',
            paidTo: 'Test Vendor',
            financialYear: '2026-2027',
          },
        });
        assert.strictEqual(result.res.status, 400, `expected amount ${String(amount)} to fail`);
        assert.strictEqual(result.body.errorCode, 'INVALID_MONETARY_VALUE');
      }

      const valid = await request('/api/accounts/expenses', {
        token: accountsStaffToken,
        method: 'POST',
        body: {
          category: 'stationery',
          amount: '12.34',
          expenseDate: '2026-04-01',
          paymentMethod: 'cash',
          paidTo: 'Test Vendor',
          financialYear: '2026-2027',
        },
      });
      assert.strictEqual(valid.res.status, 201);
      assert.strictEqual(valid.body.data.amount, 12.34);

      const invalidUpdate = await request(`/api/accounts/expenses/${valid.body.data.id}`, {
        token: accountsAdminToken,
        method: 'PUT',
        body: { amount: '10.999' },
      });
      assert.strictEqual(invalidUpdate.res.status, 400);
      assert.strictEqual(invalidUpdate.body.errorCode, 'INVALID_MONETARY_VALUE');
    });

    test('salary creation validates payroll inputs, period fields and exact net pay', async () => {
      const base = {
        teacherId: 'tch_001',
        employeeName: 'Ramesh Gupta',
        month: 12,
        year: 2026,
        financialYear: '2026-2027',
        basicSalary: '1000.10',
        allowances: '0.20',
        deductions: '0.05',
        paymentMethod: 'bank_transfer',
        paymentDate: '2026-12-01',
      };

      const badPrecision = await request('/api/accounts/salaries', {
        token: ownerToken,
        method: 'POST',
        body: { ...base, basicSalary: '1000.999' },
      });
      assert.strictEqual(badPrecision.res.status, 400);
      assert.strictEqual(badPrecision.body.errorCode, 'INVALID_MONETARY_VALUE');

      const badMonth = await request('/api/accounts/salaries', {
        token: ownerToken,
        method: 'POST',
        body: { ...base, month: 13 },
      });
      assert.strictEqual(badMonth.res.status, 400);
      assert.strictEqual(badMonth.body.errorCode, 'INVALID_SALARY_PERIOD');

      const excessiveDeductions = await request('/api/accounts/salaries', {
        token: ownerToken,
        method: 'POST',
        body: { ...base, deductions: '2000' },
      });
      assert.strictEqual(excessiveDeductions.res.status, 400);
      assert.strictEqual(excessiveDeductions.body.errorCode, 'SALARY_DEDUCTIONS_EXCEED_GROSS');

      const valid = await request('/api/accounts/salaries', {
        token: ownerToken,
        method: 'POST',
        body: base,
      });
      assert.strictEqual(valid.res.status, 201);
      assert.strictEqual(valid.body.data.basicSalary, 1000.1);
      assert.strictEqual(valid.body.data.allowances, 0.2);
      assert.strictEqual(valid.body.data.deductions, 0.05);
      assert.strictEqual(valid.body.data.netSalary, 1000.25);
    });

    test('fee structures validate monetary components on create and update', async () => {
      const badCreate = await request('/api/accounts/fee-structures', {
        token: ownerToken,
        method: 'POST',
        body: {
          name: 'Phase 1 Invalid Structure',
          classId: 'class_10',
          sessionId: 'session_2025_2026',
          academicYear: '2025-2026',
          tuitionFee: '10.999',
        },
      });
      assert.strictEqual(badCreate.res.status, 400);
      assert.strictEqual(badCreate.body.errorCode, 'INVALID_MONETARY_VALUE');

      const badUpdate = await request('/api/accounts/fee-structures/fs_class10_2025_2026', {
        token: ownerToken,
        method: 'PUT',
        body: { tuitionFee: '-5' },
      });
      assert.strictEqual(badUpdate.res.status, 400);
      assert.strictEqual(badUpdate.body.errorCode, 'INVALID_MONETARY_VALUE');

      const unchanged = (await db.collection(COLLECTIONS.FEE_STRUCTURES).doc('fs_class10_2025_2026').get()).data();
      assert.strictEqual(unchanged.tuitionFee, 45000);
      assert.strictEqual(unchanged.grossTotal, 62500);
    });

    test('teacher salary profile fields are validated on create and update', async () => {
      const badCreate = await request('/api/teachers', {
        token: ownerToken,
        method: 'POST',
        body: {
          fullName: 'Phase One Teacher',
          email: 'p1.invalid.teacher@school.edu',
          basicSalary: '-1',
        },
      });
      assert.strictEqual(badCreate.res.status, 400);
      assert.strictEqual(badCreate.body.errorCode, 'INVALID_MONETARY_VALUE');

      const usersWithEmail = await db
        .collection(COLLECTIONS.USERS)
        .where('email', '==', 'p1.invalid.teacher@school.edu')
        .get();
      assert.strictEqual(usersWithEmail.size, 0);

      const beforeTeacher = (await db.collection(COLLECTIONS.TEACHERS).doc('tch_001').get()).data();
      const badUpdate = await request('/api/teachers/tch_001', {
        token: ownerToken,
        method: 'PATCH',
        body: { basicSalary: '10.999' },
      });
      assert.strictEqual(badUpdate.res.status, 400);
      assert.strictEqual(badUpdate.body.errorCode, 'INVALID_MONETARY_VALUE');
      const afterTeacher = (await db.collection(COLLECTIONS.TEACHERS).doc('tch_001').get()).data();
      assert.strictEqual(afterTeacher.basicSalary, beforeTeacher.basicSalary);
    });
  });

  describe('gateway payment manual-entry and cancellation blocks', () => {
    test('manual Razorpay payment entry is rejected and audited', async () => {
      const result = await request('/api/accounts/fee-payments', {
        token: accountsStaffToken,
        method: 'POST',
        body: {
          studentFeeId: 'sf_std_001',
          studentId: 'std_001',
          amount: 100,
          paymentMethod: 'razorpay',
          paymentDate: '2026-04-01',
        },
      });
      assert.strictEqual(result.res.status, 400);
      assert.strictEqual(result.body.errorCode, 'MANUAL_RAZORPAY_NOT_ALLOWED');
      assert.strictEqual(await auditActionExists('MANUAL_RAZORPAY_PAYMENT_REJECTED'), true);
    });

    test('gateway payments cannot be cancelled manually and balances stay untouched', async () => {
      const beforePayment = (await db.collection(COLLECTIONS.FEE_PAYMENTS).doc('p1_gateway_pay').get()).data();
      const beforeFee = (await db.collection(COLLECTIONS.STUDENT_FEES).doc('sf_std_001').get()).data();

      const result = await request('/api/accounts/fee-payments/p1_gateway_pay/cancel', {
        token: ownerToken,
        method: 'POST',
        body: { reason: 'Attempted manual gateway cancellation' },
      });
      assert.strictEqual(result.res.status, 400);
      assert.strictEqual(result.body.errorCode, 'GATEWAY_PAYMENT_REQUIRES_REFUND');
      assert.strictEqual(await auditActionExists('MANUAL_GATEWAY_CANCEL_REJECTED'), true);

      const afterPayment = (await db.collection(COLLECTIONS.FEE_PAYMENTS).doc('p1_gateway_pay').get()).data();
      const afterFee = (await db.collection(COLLECTIONS.STUDENT_FEES).doc('sf_std_001').get()).data();
      assert.strictEqual(afterPayment.status, 'PENDING');
      assert.deepStrictEqual(afterPayment, beforePayment);
      assert.strictEqual(afterFee.paidAmount, beforeFee.paidAmount);
      assert.strictEqual(afterFee.pendingBalance, beforeFee.pendingBalance);
    });

    test('manual payment endpoint rejects excessive precision amounts', async () => {
      const result = await request('/api/accounts/fee-payments', {
        token: accountsStaffToken,
        method: 'POST',
        body: {
          studentFeeId: 'sf_std_001',
          studentId: 'std_001',
          amount: '1.999',
          paymentMethod: 'cash',
          paymentDate: '2026-04-01',
        },
      });
      assert.strictEqual(result.res.status, 400);
      assert.strictEqual(result.body.errorCode, 'INVALID_MONETARY_VALUE');
    });
  });

  describe('owner bootstrap hardening', () => {
    test('production owner bootstrap fails closed without token config and rejects missing tokens', async () => {
      const original = {
        isProduction: config.isProduction,
        ownerEmail: config.ownerEmail,
        ownerSetupToken: config.ownerSetupToken,
      };
      const lockRef = db.collection(COLLECTIONS.USERS).doc('owner_super_admin');
      const lockSnap = await lockRef.get();
      const lockData = lockSnap.exists ? lockSnap.data() : null;
      const invokeSetupOwner = async (body, headers = {}) => {
        const mockReq = {
          body,
          headers,
          method: 'POST',
          originalUrl: '/api/auth/setup-owner',
          ip: '127.0.0.1',
          clientIp: '127.0.0.1',
          get: () => 'test',
          userAgent: 'phase1-test',
          user: null,
        };
        const mockRes = {
          statusCode: 200,
          body: null,
          status(code) {
            this.statusCode = code;
            return this;
          },
          json(payload) {
            this.body = payload;
            return this;
          },
        };
        await authController.setupOwner(mockReq, mockRes);
        return mockRes;
      };

      try {
        // Temporarily remove the seeded owner lock so the fail-closed branches
        // are reached instead of the earlier "owner already initialized" guard.
        if (lockSnap.exists) await lockRef.delete();
        config.isProduction = true;
        config.ownerEmail = 'p1.bootstrap.owner@example.com';
        config.ownerSetupToken = '';

        const unconfigured = await invokeSetupOwner({
          email: 'p1.bootstrap.owner@example.com',
          password: 'BootstrapPass123',
          name: 'Bootstrap Owner',
        });
        assert.strictEqual(unconfigured.statusCode, 503);
        assert.strictEqual(unconfigured.body.errorCode, 'OWNER_SETUP_NOT_CONFIGURED');
        assert.strictEqual(await auditActionExists('OWNER_SETUP_NOT_CONFIGURED'), true);

        config.ownerSetupToken = 'p1-out-of-band-token';
        const missingToken = await invokeSetupOwner({
          email: 'p1.bootstrap.owner@example.com',
          password: 'BootstrapPass123',
          name: 'Bootstrap Owner',
        });
        assert.strictEqual(missingToken.statusCode, 403);
        assert.strictEqual(missingToken.body.errorCode, 'OWNER_SETUP_TOKEN_INVALID');
        assert.strictEqual(await auditActionExists('OWNER_SETUP_TOKEN_DENIED'), true);
      } finally {
        config.isProduction = original.isProduction;
        config.ownerEmail = original.ownerEmail;
        config.ownerSetupToken = original.ownerSetupToken;
        if (lockData) await lockRef.set(lockData);
      }
    });
  });
});
