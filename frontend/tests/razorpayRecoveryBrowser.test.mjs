import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { paymentDisplayStatus } from '../src/services/paymentStatus.mjs';

let vite, browser, baseUrl;
before(async () => {
  process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5099/api';
  process.env.VITE_ENABLE_RAZORPAY = 'true';
  process.env.VITE_ACTIVITY_TRACKING_ENABLED = 'false';
  vite = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await vite.listen();
  baseUrl = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
});
after(async () => { await browser?.close(); await vite?.close(); });

test('status labels do not mistake an order for a successful payment', () => {
  assert.equal(paymentDisplayStatus('CREATED'), 'PENDING');
  assert.equal(paymentDisplayStatus('COMPLETED'), 'SUCCESSFUL');
  assert.equal(paymentDisplayStatus('FAILED'), 'FAILED');
  assert.equal(paymentDisplayStatus('REFUNDED'), 'REFUNDED');
});

test('decimal checkout pending verification can be checked without paying again', async () => {
  const page = await browser.newPage();
  const user = { uid: 'test', role: 'student', fullName: 'Test Student', studentId: 'student-1', portalAccess: ['student'] };
  let completed = false;
  let requestedAmount,orders=0,checks=0,verifications=0;
  await page.addInitScript(user => {
    localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'student');
    window.Razorpay = function Razorpay(options) { this.on = () => {}; this.open = () => {for(let n=0;n<2;n++) options.handler({ razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: 'signature' });}; };
  }, user);
  await page.route('http://127.0.0.1:5099/api/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === '/api/accounts/razorpay/verify') verifications++;
    if (path === '/api/accounts/razorpay/verify') return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false }) });
    if (path === '/api/accounts/razorpay/orders') {
      orders++;
      requestedAmount = route.request().postDataJSON().amount;
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: { orderId: 'order_1', amount: 2091, schoolFeePaise: 2050, platformFeePaise: 41, keyId: 'test', currency: 'INR' } }) });
    }
    if (path === '/api/accounts/razorpay/reconcile/order_1') {
      if(++checks===1) return route.fulfill({json:{success:true,data:{status:'CREATED'}}});
      completed = true; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, message: 'Payment verified.', data:{status:'COMPLETED',razorpayOrderId:'order_1'} }) }); }
    let data = {};
    if (path === '/api/accounts/student-fees') data = [{ id: 'fee-1', pendingBalance: completed ? 79.5 : 100, academicYear: '2026-27' }];
    if (path === '/api/accounts/fee-payments') data = [{ id: 'payment-1', status: completed ? 'COMPLETED' : 'CREATED', razorpayOrderId: 'order_1', amount: 20.5 }];
    if (path === '/api/accounts/razorpay/config') data = { configured: true, mode: 'test' };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
  try {
    await page.goto(`${baseUrl}/student/online-payments`);
    await page.getByText(/Test mode: payments are simulated/).waitFor();
    const amount = page.locator('#payment-amount');
    await amount.waitFor();
    assert.equal(await amount.getAttribute('step'), '0.01');
    await amount.fill('20.50');
    await page.getByText('₹20.91').waitFor();
    await page.getByRole('button', { name: 'Pay Now' }).click();
    await page.getByText(/Payment confirmation is pending/).waitFor();
    assert.equal(requestedAmount, 20.5);
    await page.reload();
    await page.getByText(/Payment confirmation is pending/).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Pay Now' }).isDisabled(), true);
    await page.getByRole('button', { name: 'Check payment status' }).click();
    await page.getByText(/Payment status could not be checked/).waitFor();
    assert.equal(await page.getByRole('button',{name:'Pay Now'}).isDisabled(),true);
    await page.getByRole('button',{name:'Check payment status'}).click();
    await page.getByText('Payment verified.').waitFor();
    assert.equal(orders,1);
    assert.equal(verifications,1);
    await page.getByText('SUCCESSFUL', { exact: true }).waitFor();
  } finally { await page.close(); }
});

test('development live checkout requires informed confirmation', async () => {
  const page = await browser.newPage();
  const user = { uid: 'test', role: 'student', fullName: 'Test Student', studentId: 'student-1', portalAccess: ['student'] };
  await page.addInitScript(user => {
    localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'student');
  }, user);
  await page.route('http://127.0.0.1:5099/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data = {};
    if (path === '/api/accounts/student-fees') data = [{ id: 'fee-1', pendingBalance: 100, academicYear: '2026-27' }];
    if (path === '/api/accounts/fee-payments') data = [];
    if (path === '/api/accounts/razorpay/config') data = { configured: true, mode: 'live', developmentLiveGateway: true };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
  try {
    await page.goto(`${baseUrl}/student/online-payments`);
    const checkbox = page.getByRole('checkbox', { name: /development server uses live payments/i });
    await checkbox.waitFor();
    const button = page.getByRole('button', { name: 'Pay Now' });
    assert.equal(await button.isDisabled(), true);
    await checkbox.check();
    assert.equal(await button.isEnabled(), true);
  } finally { await page.close(); }
});

test('admin receipt history shows paise and the stored gateway total', async () => {
  const page = await browser.newPage();
  const user = { uid: 'owner', role: 'super_admin', isOwner: true, fullName: 'Test Owner', portalAccess: ['admin'] };
  await page.addInitScript(user => {
    localStorage.setItem('token', 'test'); localStorage.setItem('user', JSON.stringify(user)); localStorage.setItem('active_portal', 'admin');
  }, user);
  await page.route('http://127.0.0.1:5099/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data = {};
    if (path === '/api/accounts/fee-payments') data = [
      { id: 'p1', studentId: 'student-1', studentFeeId: 'fee-1', receiptNumber: 'REC-1', studentName: 'Test Student', amount: 1, platformFeePaise: 2, gatewayAmountPaise: 102, newPendingBalance: 3729.4, paymentMethod: 'razorpay', status: 'COMPLETED', paymentTimestamp: '2026-12-26T12:30:00.000Z' },
      { id: 'p2', receiptNumber: 'REC-OLD', studentName: 'Test Student', amount: 20.5, newPendingBalance: 0, paymentMethod: 'razorpay', status: 'COMPLETED' },
      { id: 'p3', receiptNumber: 'REC-PENDING', studentName: 'Test Student', amount: 2, newPendingBalance: 10, paymentMethod: 'razorpay', status: 'CREATED', paymentTimestamp: '2026-12-26T12:30:00.000Z' },
    ];
    if (path === '/api/accounts/student-fees/fee-1') data = { academicYear: '2026-27', tuitionFee: 100, netPayable: 100 };
    if (path === '/api/students/student-1') data = { fullName: 'Test Student', guardianName: 'Test Guardian', address: 'Test Address' };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, user, data }) });
  });
  try {
    await page.goto(`${baseUrl}/admin/accounts/receipts`);
    const row = page.getByRole('row').filter({ hasText: 'REC-1' });
    await row.waitFor();
    assert.match(await row.innerText(), /₹1\.00/);
    assert.match(await row.innerText(), /Platform fee: ₹0\.02/);
    assert.match(await row.innerText(), /Gateway total: ₹1\.02/);
    assert.match(await row.innerText(), /₹3,729\.40/);
    assert.match(await row.getByRole('cell').nth(3).innerText(), /Saturday.*26 Dec 2026.*06:00:00/i);
    const oldRow = page.getByRole('row').filter({ hasText: 'REC-OLD' });
    assert.match(await oldRow.innerText(), /₹20\.50/);
    assert.doesNotMatch(await oldRow.innerText(), /Gateway total/);
    assert.equal(await oldRow.getByRole('cell').nth(3).innerText(), '—');
    assert.equal(await page.getByRole('row').filter({ hasText: 'REC-PENDING' }).getByRole('cell').nth(3).innerText(), '—');
    await row.getByTitle('View Receipt').click();
    const dialog = page.getByRole('dialog', { name: 'Fee receipt preview' });
    await dialog.getByTitle('Fee receipt PDF preview').waitFor();
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'PDF' }).click();
    assert.equal((await download).suggestedFilename(), 'Receipt-REC-1.pdf');
    await dialog.getByRole('button', { name: 'Close' }).click();
    assert.equal(await page.getByRole('dialog', { name: 'Fee receipt preview' }).count(), 0);
  } finally { await page.close(); }
});
