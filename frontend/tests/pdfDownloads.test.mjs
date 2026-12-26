import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let vite, createMarksheetPDF, generateReceiptPDF;
before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
  ({ createMarksheetPDF } = await vite.ssrLoadModule('/src/services/pdfService.js'));
  ({ generateReceiptPDF } = await vite.ssrLoadModule('/src/services/receiptPdfService.js'));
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

test('marksheet paginates a long subject list', () => {
  const subjects = Array.from({ length: 55 }, (_, i) => ({ subjectName: `Subject ${i + 1}`, obtainedTotal: i, maxTotal: 100, status: 'PASS' }));
  const doc = createMarksheetPDF({ studentName: 'Sample Student', subjectResults: subjects, grandTotalObtained: 100, grandTotalMax: 200, overallStatus: 'PASS' }, { schoolName: 'Example School' });
  assert.ok(doc.getNumberOfPages() > 1);
  assert.ok(doc.output().includes('Subject 55'));
  assert.ok(doc.output().includes(`Page ${doc.getNumberOfPages()} of ${doc.getNumberOfPages()}`));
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
