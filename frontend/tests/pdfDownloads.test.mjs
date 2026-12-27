import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let vite, createMarksheetPDF, generateReceiptPDF, generateSalarySlipPDF, getReceiptContext, api;
before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  ({ createMarksheetPDF } = await vite.ssrLoadModule('/src/services/pdfService.js'));
  ({ generateReceiptPDF } = await vite.ssrLoadModule('/src/services/receiptPdfService.js'));
  ({ generateSalarySlipPDF } = await vite.ssrLoadModule('/src/services/salarySlipPdfService.js'));
  ({ getReceiptContext } = await vite.ssrLoadModule('/src/services/receiptActions.js'));
  ({ default: api } = await vite.ssrLoadModule('/src/services/api.js'));
});
after(async () => { await vite?.close(); });

test('marksheet uses recorded values without fabricating missing results', () => {
  const doc = createMarksheetPDF({ studentName: 'Sample Student', enrollmentNumber: 'TEST-001', subjectResults: [{ subjectName: 'Mathematics', obtainedTotal: 0, maxTotal: 100 }], grandTotalObtained: 0, grandTotalMax: 100 }, {});
  const pdf = doc.output();
  for (const value of ['Sample Student', 'TEST-001', 'Mathematics', 'Not available', '0 / 100']) assert.ok(pdf.includes(value), `Missing ${value}`);
  for (const invented of ['2025-2026', 'Class 10', 'Promoted to next academic level', 'PASSED']) assert.ok(!pdf.includes(invented), `Unexpected ${invented}`);
  // Match displayed PDF text, not random hexadecimal document IDs that can
  // coincidentally contain the substring "A1".
  assert.ok(!pdf.includes('(A1)'), 'Unexpected A1 grade');
});

test('marksheet hides unresolved academic IDs and uses real reference names', () => {
  const unknown = createMarksheetPDF({ studentName: 'Sample Student', classId: 'class_10', sectionId: 'sec_10_A', sessionId: 'session_2025_2026' }, {}).output();
  for (const id of ['class_10', 'sec_10_A', 'session_2025_2026']) assert.ok(!unknown.includes(id), `Exposed unresolved ID ${id}`);
  assert.ok(unknown.includes('Not available'));
  const known = createMarksheetPDF({ classId: { name: 'Class 7' }, sectionId: { name: 'B' }, sessionName: '2025-2026' }, {}).output();
  for (const name of ['Class 7', '(B)', '2025-2026']) assert.ok(known.includes(name), `Missing ${name}`);
});

test('marksheet paginates a long subject list', () => {
  const subjects = Array.from({ length: 55 }, (_, i) => ({ subjectName: `Subject ${i + 1}`, obtainedTotal: i, maxTotal: 100, status: 'PASS' }));
  const doc = createMarksheetPDF({ studentName: 'Sample Student', subjectResults: subjects, grandTotalObtained: 100, grandTotalMax: 200, overallStatus: 'PASS' }, { schoolName: 'Example School' });
  assert.ok(doc.getNumberOfPages() > 1);
  assert.ok(doc.output().includes('Subject 55'));
  assert.ok(doc.output().includes(`Page ${doc.getNumberOfPages()} of ${doc.getNumberOfPages()}`));
});

test('marksheet uses only grayscale PDF drawing colors', () => {
  const pdf = createMarksheetPDF({ studentName: 'Sample Student', subjectResults: [{ subjectName: 'Math', obtainedTotal: 80, maxTotal: 100 }] }, { schoolName: 'Example School' }).output();
  const colors = [...pdf.matchAll(/(\d*\.?\d+)\s+(\d*\.?\d+)\s+(\d*\.?\d+)\s+(?:rg|RG)\b/g)];
  for (const [, r, g, b] of colors) assert.ok(Number(r) === Number(g) && Number(g) === Number(b), `Non-grayscale color: ${r} ${g} ${b}`);
});

test('salary slip displays recorded details on A4 without invented deductions', () => {
  const doc = generateSalarySlipPDF({ slipNumber: 'SAL-TEST', employeeName: 'Sample Teacher', month: 5, year: 2026, basicSalary: 25000, allowances: 2000, deductions: 1000, netSalary: 26000, status: 'PAID', paymentDate: '2026-05-31' }, { schoolName: 'Example School' });
  const pdf = doc.output();
  for (const value of ['SAL-TEST', 'Sample Teacher', 'May 2026', 'INR 25,000.00', 'INR 2,000.00', 'INR 1,000.00', 'INR 26,000.00', 'PAID', 'Not available']) assert.ok(pdf.includes(value), `Missing ${value}`);
  assert.ok(!pdf.includes('PF / Tax'));
  assert.ok(Math.abs(doc.internal.pageSize.getWidth() - 210) < 0.1);
  assert.ok(Math.abs(doc.internal.pageSize.getHeight() - 297) < 0.1);
});

test('salary slip keeps zero and missing amounts distinct', () => {
  const pdf = generateSalarySlipPDF({ slipNumber: 'SAL-ZERO', basicSalary: 0 }, {}).output();
  assert.ok(pdf.includes('INR 0.00'));
  assert.ok(pdf.includes('Not available'));
});

test('receipt shows real payment status and does not turn missing amounts into zero', () => {
  const doc = generateReceiptPDF({ receiptNumber: 'TEST-RECEIPT-1', studentName: 'Sample Student', transactionId: 'TXN-123', amount: 1234.5, status: 'CANCELLED', paymentDate: '2026-12-25' }, {});
  const pdf = doc.output();
  for (const value of ['TEST-RECEIPT-1', 'TXN-123', 'CANCELLED', 'INR 1,234.50', 'Not available']) assert.ok(pdf.includes(value), `Missing ${value}`);
  assert.ok(!pdf.includes('PAID IN FULL'));
});

test('receipt separately shows the platform fee and total paid', () => {
  const pdf = generateReceiptPDF({ receiptNumber: 'TEST-FEE', amount: 20, platformFeePaise: 40, gatewayAmountPaise: 2040, status: 'COMPLETED' }, {}).output();
  for (const value of ['Platform fee', 'Total paid', 'INR 0.40', 'INR 20.40']) assert.ok(pdf.includes(value), `Missing ${value}`);
});

test('reference-style receipt uses real student and transaction details on A4', () => {
  const payment = { receiptNumber: 'TEST-REC', studentName: 'Sample Student', studentEnrollment: 'ENR-TEST', className: 'Class 7', sectionName: 'B', paymentDate: '2026-12-26', paymentTimestamp: '2026-12-26T12:30:00Z', transactionId: 'TX-TEST', razorpayPaymentId: 'pay_test', amount: 20.5, totalFee: 100, previousPaidAmount: 30, newPendingBalance: 49.5, platformFeePaise: 41, gatewayAmountPaise: 2091, paymentMethod: 'razorpay', status: 'COMPLETED' };
  const doc = generateReceiptPDF(payment, { schoolName: 'Example School', address: 'Example Road' }, { academicYear: '2026-27', tuitionFee: 100 }, { guardianName: 'Sample Parent', address: 'Sample address' });
  const pdf = doc.output();
  for (const value of ['Example School', 'Fee Receipt', 'Student Copy', 'Sample Student', 'Sample Parent', 'Sample address', 'ENR-TEST', 'Class 7', '2026-27', 'TX-TEST', 'pay_test', 'INR 0.41', 'INR 20.91', 'Rupees Twenty and Ninety One Paise Only']) assert.ok(pdf.includes(value), `Missing ${value}`);
  assert.ok(Math.abs(doc.internal.pageSize.getWidth() - 210) < 0.1);
  assert.ok(Math.abs(doc.internal.pageSize.getHeight() - 297) < 0.1);
  assert.ok(!pdf.includes('ABES ENGINEERING COLLEGE'));
});

test('receipt context uses only endpoints permitted to the signed-in role', async () => {
  const original = api.get;
  const calls = [];
  api.get = async url => { calls.push(url); return { data: { success: true, data: { source: url } } }; };
  try {
    const payment = { studentId: 'student-1', studentFeeId: 'fee-1' };
    const admin = await getReceiptContext(payment, { role: 'admin' });
    assert.equal(admin.fee.source, '/accounts/student-fees/fee-1');
    assert.equal(admin.profile.source, '/students/student-1');
    calls.length = 0;
    const staff = await getReceiptContext(payment, { role: 'accounts_staff' });
    assert.equal(staff.fee.source, '/accounts/student-fees/fee-1');
    assert.equal(staff.profile, null);
    assert.deepEqual(calls, ['/accounts/student-fees/fee-1']);
    calls.length = 0;
    const student = await getReceiptContext(payment, { role: 'student' });
    assert.equal(student.profile.source, '/students/me');
    assert.ok(!calls.includes('/students/student-1'));
    api.get = async () => { throw new Error('unavailable'); };
    assert.deepEqual(await getReceiptContext(payment, { role: 'student' }), { fee: null, profile: null });
  } finally { api.get = original; }
});
