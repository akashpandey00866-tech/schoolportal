import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

let vite, browser, page;
before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { host: '127.0.0.1', port: 0, strictPort: false }, appType: 'custom' });
  vite.middlewares.use('/pdf-fixture', (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>PDF fixture</title>'); });
  await vite.listen();
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
  page = await browser.newPage({ acceptDownloads: true });
  await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/pdf-fixture`);
});
after(async () => { await browser?.close(); await vite?.close(); });

test('marksheet download produces a PDF in the browser', async () => {
  const download = page.waitForEvent('download');
  await page.evaluate(async () => {
    const { generateMarksheetPDF } = await import('/src/services/pdfService.js');
    generateMarksheetPDF({ studentName: 'Test Student', enrollmentNumber: 'TEST-001', subjectResults: [], overallStatus: 'PASS' }, { schoolName: 'Test School' });
  });
  const file = await download;
  assert.match(file.suggestedFilename(), /^Marksheet_.*\.pdf$/);
  assert.equal((await readFile(await file.path())).subarray(0, 5).toString(), '%PDF-');
});

test('salary slip download produces a PDF in the browser', async () => {
  const download = page.waitForEvent('download');
  await page.evaluate(async () => {
    const { downloadSalarySlipPDF } = await import('/src/services/salarySlipPdfService.js');
    downloadSalarySlipPDF({ slipNumber: 'SAL-TEST', employeeName: 'Sample Teacher', basicSalary: 20000, netSalary: 20000 }, { schoolName: 'Test School' });
  });
  const file = await download;
  assert.equal(file.suggestedFilename(), 'SalarySlip-SAL-TEST.pdf');
  assert.equal((await readFile(await file.path())).subarray(0, 5).toString(), '%PDF-');
});

test('receipt download produces a PDF in the browser', async () => {
  const download = page.waitForEvent('download');
  await page.evaluate(async () => {
    const { downloadReceiptPDF } = await import('/src/services/receiptPdfService.js');
    downloadReceiptPDF({ receiptNumber: 'TEST-RECEIPT', status: 'COMPLETED', amount: 123, paymentDate: '2026-12-25' }, { schoolName: 'Test School' });
  });
  const file = await download;
  assert.equal(file.suggestedFilename(), 'Receipt-TEST-RECEIPT.pdf');
  assert.equal((await readFile(await file.path())).subarray(0, 5).toString(), '%PDF-');
});

test('receipt print keeps a user-opened window while optional details are loaded', async () => {
  const target = await page.evaluate(async () => {
    const originalOpen = window.open;
    const printWindow = { closed: false, location: { href: '' }, close() { this.closed = true; } };
    window.open = () => printWindow;
    try {
      const { printReceiptWithDetails } = await import('/src/services/receiptActions.js');
      await printReceiptWithDetails({ receiptNumber: 'TEST-PRINT', status: 'COMPLETED', amount: 20, paymentMethod: 'cash' }, { schoolName: 'Test School' }, { role: 'accounts_staff' });
      return printWindow.location.href;
    } finally { window.open = originalOpen; }
  });
  assert.match(target, /^blob:/);
});

test('receipt embeds the configured school logo when image data is available', async () => {
  const hasImage = await page.evaluate(async () => {
    const canvas = document.createElement('canvas'); canvas.width = 4; canvas.height = 4;
    const context = canvas.getContext('2d'); context.fillStyle = '#1c754d'; context.fillRect(0, 0, 4, 4);
    const { generateReceiptPDF } = await import('/src/services/receiptPdfService.js');
    const doc = generateReceiptPDF({ receiptNumber: 'LOGO-TEST', status: 'COMPLETED', amount: 20 }, { schoolName: 'Test School', logoDataUrl: canvas.toDataURL('image/png') });
    return doc.output().includes('/Subtype /Image');
  });
  assert.equal(hasImage, true);
});
