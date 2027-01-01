const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
process.env.NODE_ENV = 'test';
process.env.MONGODB_DB_NAME = 'schoolportal_test_razorpay_transaction';
const config = require('../src/config/env');
const { connectMongoDB, disconnectMongoDB } = require('../src/config/database');
const { User } = require('../src/models/User');
const Student = require('../src/models/Student');
const StudentFee = require('../src/models/StudentFee');
const FeePayment = require('../src/models/FeePayment');
const FeeReceipt = require('../src/models/FeeReceipt');
const FinancialTransaction = require('../src/models/FinancialTransaction');
const app = require('../src/server');

let server, base, token, ownerToken, fee, payment, order;
const opts = process.env.MONGODB_URI ? {} : { skip: 'Requires disposable local MongoDB replica set' };
before(async () => {
  if (!process.env.MONGODB_URI) return;
  assert.equal(await connectMongoDB(), true);
  config.razorpay.keyId = 'rzp_test_isolated';
  config.razorpay.keySecret = 'isolated-test-secret';
  const student = await Student.create({ fullName: 'Test Student', enrollmentNumber: 'TEST-DECIMAL-001', email: 'test-student@example.test', classId: new mongoose.Types.ObjectId(), status: 'active' });
  const user = await User.create({ firebaseUid: 'test-student-uid', email: 'test-student@example.test', fullName: 'Test Student', role: 'student', isActive: true, studentId: student._id, portalAccess: ['student'] });
  const owner = await User.create({ firebaseUid: 'test-owner-uid', email: 'test-owner@example.test', fullName: 'Test Owner', role: 'super_admin', isActive: true, portalAccess: ['admin'] });
  fee = await StudentFee.create({ studentId: student._id, studentName: 'Test Student', studentEnrollment: 'TEST-DECIMAL-001', academicYear: '2026-27', netPayable: 100, pendingBalance: 100, paidAmount: 0 });
  token = jwt.sign({ uid: user.firebaseUid, email: user.email }, config.jwtSecret, {expiresIn:'5m'});
  ownerToken = jwt.sign({ uid: owner.firebaseUid, email: owner.email }, config.jwtSecret, {expiresIn:'5m'});
  global.__MOCK_RAZORPAY_CLIENT = {
    orders: {
      create: async opts => { order = { id: 'order_repl_test', amount: opts.amount, currency: 'INR', status: 'created' }; return order; },
      fetch: async () => order,
      fetchPayments: async () => ({ entity: 'collection', items: payment ? [payment] : [] }),
    },
    payments: { fetch: async () => payment },
  };
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  delete global.__MOCK_RAZORPAY_CLIENT;
  if (mongoose.connection.readyState === 1) await disconnectMongoDB();
});

test('captured decimal payment reconciles once into MongoDB and appears in history', opts, async () => {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const created = await fetch(`${base}/accounts/razorpay/orders`, { method: 'POST', headers, body: JSON.stringify({ studentFeeId: String(fee._id), amount: 20.50 }) });
  const body = await created.json();
  assert.equal(created.status, 201, JSON.stringify(body));
  assert.equal(body.data.schoolFeePaise, 2050);
  assert.equal(body.data.platformFeePaise, 41);
  assert.equal(body.data.amount, 2091);
  payment = { id: 'pay_repl_test', order_id: order.id, amount: 2091, currency: 'INR', status: 'captured', captured: true };
  order.status = 'paid';
  const reconcile = () => fetch(`${base}/accounts/razorpay/reconcile/${order.id}`, { method: 'POST', headers });
  const results = await Promise.all([reconcile(), reconcile()]);
  const responses = await Promise.all(results.map(r => r.json()));
  assert.ok(results.every(r => r.status === 200), JSON.stringify(responses));
  assert.equal(await FeePayment.countDocuments({ razorpayOrderId: order.id, status: 'COMPLETED' }), 1);
  assert.equal(await FeeReceipt.countDocuments(), 1);
  assert.equal(await FinancialTransaction.countDocuments({ gatewayOrderId: order.id }), 1);
  const updatedFee = await StudentFee.findById(fee._id).lean();
  assert.equal(updatedFee.paidAmount, 20.5);
  assert.equal(updatedFee.pendingBalance, 79.5);
  const studentHistory = await (await fetch(`${base}/accounts/fee-payments`, { headers })).json();
  assert.ok(studentHistory.data.some(p => p.razorpayOrderId === order.id && p.status === 'COMPLETED'));
  const adminHistory = await (await fetch(`${base}/accounts/fee-payments`, { headers: { Authorization: `Bearer ${ownerToken}` } })).json();
  assert.ok(adminHistory.data.some(p => p.razorpayOrderId === order.id && p.status === 'COMPLETED'));
});

test('refund recovers after provider response is lost without sending twice', opts, async () => {
  const record = await FeePayment.findOne({ razorpayOrderId: 'order_repl_test' });
  let calls = 0;
  let providerRefund;
  global.__MOCK_RAZORPAY_CLIENT.payments.refund = async (paymentId, data) => {
    calls++;
    providerRefund = { id: 'rfnd_repl_test', payment_id: paymentId, receipt: data.receipt, amount: data.amount, currency: 'INR', status: 'processed' };
    throw new Error('Simulated lost response');
  };
  global.__MOCK_RAZORPAY_CLIENT.payments.fetchMultipleRefund = async () => ({ items: providerRefund ? [providerRefund] : [] });
  const refund = () => fetch(`${base}/accounts/razorpay/refund/${record._id}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` }, body: JSON.stringify({ reason: 'Isolated test' }),
  });
  const initial = await refund();
  assert.equal(initial.status, 202);
  assert.equal((await initial.json()).errorCode, 'REFUND_PENDING_RECONCILIATION');
  assert.equal((await FeePayment.findById(record._id)).status, 'COMPLETED');
  const recovered = await Promise.all([refund(), refund()]);
  const results = await Promise.all(recovered.map(r => r.clone().json()));
  assert.ok(recovered.every(r => r.status === 200), JSON.stringify(results));
  assert.equal((await FeePayment.findById(record._id)).status, 'REFUNDED');
  assert.equal((await StudentFee.findById(fee._id)).paidAmount, 0);
  assert.equal(await FinancialTransaction.countDocuments({ type: 'REFUND', referenceId: record._id }), 1);
  const duplicate = await refund();
  assert.equal(duplicate.status, 200);
  assert.equal((await duplicate.json()).duplicate, true);
  assert.equal(calls, 1);
});

test('refund recovers after database write failure without sending twice', opts, async () => {
  const extraFee = await StudentFee.create({ studentId: fee.studentId, studentName: 'Test Student', studentEnrollment: 'TEST-DECIMAL-001', academicYear: '2026-28', netPayable: 100, pendingBalance: 80, paidAmount: 20 });
  const record = await FeePayment.create({ receiptNumber: 'TEST-REFUND-2', transactionId: 'TEST-TXN-2', studentFeeId: extraFee._id, studentId: fee.studentId, studentName: 'Test Student', amount: 20, amountPaise: 2000, platformFeePaise: 40, gatewayAmountPaise: 2040, paymentMethod: 'razorpay', gatewayProvider: 'razorpay', paymentDate: '2026-01-01', status: 'COMPLETED', razorpayOrderId: 'order_refund_2', razorpayPaymentId: 'pay_refund_2' });
  await FeeReceipt.create({ receiptNumber: 'TEST-REFUND-2', paymentId: record._id, studentFeeId: extraFee._id, studentId: fee.studentId, amount: 20, paymentMethod: 'razorpay', paymentDate: '2026-01-01', transactionId: 'TEST-TXN-2' });
  let calls = 0;
  let providerRefund;
  global.__MOCK_RAZORPAY_CLIENT.payments.refund = async (paymentId, data) => {
    calls++;
    providerRefund = { id: 'rfnd_repl_2', payment_id: paymentId, receipt: data.receipt, amount: data.amount, currency: 'INR', status: 'processed' };
    return providerRefund;
  };
  global.__MOCK_RAZORPAY_CLIENT.payments.fetchMultipleRefund = async () => ({ items: [providerRefund] });
  const originalUpdate = FeeReceipt.updateOne;
  FeeReceipt.updateOne = async () => { throw new Error('Simulated database write failure'); };
  const refund = () => fetch(`${base}/accounts/razorpay/refund/${record._id}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` }, body: JSON.stringify({ reason: 'Isolated database failure test' }) });
  try {
    const failed = await refund();
    assert.equal(failed.status, 500);
    assert.equal((await FeePayment.findById(record._id)).status, 'COMPLETED');
    assert.equal((await StudentFee.findById(extraFee._id)).paidAmount, 20);
  } finally { FeeReceipt.updateOne = originalUpdate; }
  const recovered = await refund();
  assert.equal(recovered.status, 200, JSON.stringify(await recovered.clone().json()));
  assert.equal((await FeePayment.findById(record._id)).status, 'REFUNDED');
  assert.equal((await StudentFee.findById(extraFee._id)).paidAmount, 0);
  assert.equal(calls, 1);
});
