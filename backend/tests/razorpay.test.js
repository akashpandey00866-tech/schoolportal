const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

process.env.NODE_ENV = 'test';
// This suite runs against the isolated local JSON store, not Atlas.
process.env.MONGODB_URI = '';
const TEST_DB_FILE = path.join(os.tmpdir(), `schoolportal_razorpay_test_${process.pid}_${Date.now()}.json`);
process.env.LOCAL_DB_FILE = TEST_DB_FILE;

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config/env');
const app = require('../src/server');
const runSeed = require('../src/scripts/seed');

let server;
let baseUrl;
const TEST_KEY_ID = 'rzp_test_unit_key_123';
const TEST_KEY_SECRET = 'rzp_test_unit_secret_456';
const TEST_WEBHOOK_SECRET = 'whsec_test_unit_789';

let origKeyId;
let origKeySecret;
let origWebhookSecret;
let orderSeq = 1;

before(async () => {
  origKeyId = config.razorpay.keyId;
  origKeySecret = config.razorpay.keySecret;
  origWebhookSecret = config.razorpay.webhookSecret;

  config.razorpay.keyId = TEST_KEY_ID;
  config.razorpay.keySecret = TEST_KEY_SECRET;
  config.razorpay.webhookSecret = TEST_WEBHOOK_SECRET;

  // Track orders and their associated payments for reconciliation tests
  const mockOrders = new Map();
  const mockPayments = new Map();

  global.__MOCK_RAZORPAY_CLIENT = {
    orders: {
      create: async (opts) => {
        const orderId = `order_test_${orderSeq++}`;
        const order = {
          id: orderId,
          amount: opts.amount,
          currency: opts.currency || 'INR',
          receipt: opts.receipt,
          status: 'created',
          payments: [],
        };
        mockOrders.set(orderId, order);
        return order;
      },
      fetch: async (orderId) => {
        const order = mockOrders.get(orderId);
        if (!order) return null;
        const { payments, ...entity } = order;
        return entity;
      },
      fetchPayments: async (orderId) => ({ entity: 'collection', items: mockOrders.get(orderId)?.payments || [] }),
    },
    payments: {
      refund: async (paymentId, opts) => ({
        id: `rfnd_test_${Date.now()}`,
        payment_id: paymentId,
        amount: opts.amount,
        status: 'processed',
      }),
      fetch: async (paymentId) => {
        return mockPayments.get(paymentId) || null;
      },
    },
    // Test helper to associate payment with order
    __testHelpers: {
      associatePayment: (orderId, paymentId, status = 'captured') => {
        const order = mockOrders.get(orderId);
        if (order) {
          const payment = {
            id: paymentId,
            order_id: orderId,
            amount: order.amount,
            currency: order.currency,
            status,
            method: 'card',
            captured: status === 'captured',
            created_at: Math.floor(Date.now() / 1000),
            error_code: status === 'failed' ? 'BAD_CARD' : undefined,
            error_description: status === 'failed' ? 'Card declined' : undefined,
            error_source: status === 'failed' ? 'customer' : undefined,
            error_step: status === 'failed' ? 'payment_processing' : undefined,
            error_reason: status === 'failed' ? 'card_declined' : undefined,
          };
          mockPayments.set(paymentId, payment);
          order.payments.push(payment);
          if (status === 'captured') order.status = 'paid';
        }
      },
      setOrderStatus: (orderId, status) => {
        const order = mockOrders.get(orderId);
        if (order) order.status = status;
      },
      setPaymentStatus: (paymentId, status) => {
        const payment = mockPayments.get(paymentId);
        if (payment) {
          payment.status = status;
          payment.captured = status === 'captured';
        }
      },
      updatePayment: (paymentId, patch) => {
        const payment = mockPayments.get(paymentId);
        if (payment) Object.assign(payment, patch);
      },
      updateOrder: (orderId, patch) => {
        const order = mockOrders.get(orderId);
        if (order) Object.assign(order, patch);
      },
      reset: () => {
        mockOrders.clear();
        mockPayments.clear();
      },
    },
  };

  await runSeed();
  return new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

function resetMocksAndGetFreshFee() {
  global.__MOCK_RAZORPAY_CLIENT.__testHelpers.reset();
  return targetFeeId;
}

after(async () => {
  delete global.__MOCK_RAZORPAY_CLIENT;
  config.razorpay.keyId = origKeyId;
  config.razorpay.keySecret = origKeySecret;
  config.razorpay.webhookSecret = origWebhookSecret;
  if (server) await new Promise((resolve) => server.close(resolve));
  if (fs.existsSync(TEST_DB_FILE)) fs.unlinkSync(TEST_DB_FILE);
});

async function login(identifier) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password: 'password123' }),
  });
  return res.json();
}

function signPayment(orderId, paymentId) {
  return crypto.createHmac('sha256', TEST_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
}

function signWebhook(bodyStr) {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(bodyStr).digest('hex');
}

describe('Phase 1 — Razorpay End-to-End Payment & Webhook Verification', () => {
  let student1Token = '';
  let student2Token = '';
  let targetFeeId = '';
  let initialPending = 0;

  test('Student 2 fetches own pending fee and Razorpay config status', async () => {
    const s1 = await login('ENR-2025-002'); // Diya Sen (has pending fee in seed)
    const s2 = await login('ENR-2025-001'); // Aarav Verma
    student1Token = s1.token;
    student2Token = s2.token;

    const cfgRes = await fetch(`${baseUrl}/api/accounts/razorpay/config`, {
      headers: { Authorization: `Bearer ${student1Token}` },
    });
    assert.strictEqual(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.strictEqual(cfg.data.configured, true);
    assert.strictEqual(cfg.data.keyId, TEST_KEY_ID);

    const feesRes = await fetch(`${baseUrl}/api/accounts/student-fees`, {
      headers: { Authorization: `Bearer ${student1Token}` },
    });
    assert.strictEqual(feesRes.status, 200);
    const fees = await feesRes.json();
    const pendingFee = fees.data.find((f) => f.pendingBalance > 0);
    assert.ok(pendingFee, 'Expected seeded student 1 to have a pending fee');
    targetFeeId = pendingFee.id;
    initialPending = pendingFee.pendingBalance;
  });

  // Capture the original initial pending for Phase 2 tests
  let phase2InitialPending = 0;
  test('Capture initial pending balance for Phase 2 tests', async () => {
    const feesRes = await fetch(`${baseUrl}/api/accounts/student-fees`, {
      headers: { Authorization: `Bearer ${student1Token}` },
    });
    const fees = await feesRes.json();
    const pendingFee = fees.data.find((f) => f.id === targetFeeId);
    phase2InitialPending = pendingFee.pendingBalance;
  });

  test('Student 2 cannot create Razorpay order for Student 1 fee (403 ownership check)', async () => {
    const res = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student2Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: 100 }),
    });
    assert.strictEqual(res.status, 403);
  });

  test('Amount mismatch / overpayment (> pendingBalance or <= 0) rejected with 400', async () => {
    const overRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: initialPending + 500 }),
    });
    assert.strictEqual(overRes.status, 400);

    const zeroRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: 0 }),
    });
    assert.strictEqual(zeroRes.status, 400);
  });

  test('20 rupees produces 40 paise platform fee and 2040 paise total', async () => {
    const response = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: 20 }),
    });
    const body = await response.json();
    assert.equal(response.status, 201);
    assert.equal(body.data.schoolFeePaise, 2000);
    assert.equal(body.data.platformFeePaise, 40);
    assert.equal(body.data.amount, 2040);
  });

  test('Creating order does NOT mark fee paid; invalid signature is rejected without changing balance', async () => {
    const ordRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: 1000 }),
    });
    assert.strictEqual(ordRes.status, 201);
    const ordBody = await ordRes.json();
    assert.ok(ordBody.data.orderId);
    assert.strictEqual(ordBody.data.amount, 102000); // school fee plus 2% platform fee
    assert.strictEqual(ordBody.data.platformFeePaise, 2000);

    // Fee pendingBalance must still be initialPending
    const feeCheck1 = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    assert.strictEqual(feeCheck1.data.pendingBalance, initialPending);

    // Invalid signature rejected
    const badVerify = await fetch(`${baseUrl}/api/accounts/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({
        razorpay_order_id: ordBody.data.orderId,
        razorpay_payment_id: 'pay_fake_001',
        razorpay_signature: 'invalid_hmac_signature',
      }),
    });
    assert.strictEqual(badVerify.status, 400);
    const badBody = await badVerify.json();
    assert.strictEqual(badBody.errorCode, 'RAZORPAY_INVALID_SIGNATURE');

    // Balance still unchanged
    const feeCheck2 = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    assert.strictEqual(feeCheck2.data.pendingBalance, initialPending);
  });

  test('Valid signature settles partial payment, generates receipt, and is idempotent on duplicate verify & webhook', async () => {
    const payAmount = 1000;
    const ordRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: payAmount }),
    });
    const ordBody = await ordRes.json();
    const orderId = ordBody.data.orderId;
    const paymentId = 'pay_valid_001';
    const sig = signPayment(orderId, paymentId);
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(orderId, paymentId, 'captured');

    // 1st verify
    const verifyRes = await fetch(`${baseUrl}/api/accounts/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: sig,
      }),
    });
    assert.strictEqual(verifyRes.status, 200);
    const verifyBody = await verifyRes.json();
    assert.strictEqual(verifyBody.duplicate, false);
    assert.strictEqual(verifyBody.data.status, 'COMPLETED');
    assert.strictEqual(verifyBody.data.amount, 1000);
    assert.strictEqual(verifyBody.data.platformFeePaise, 2000);
    assert.strictEqual(verifyBody.data.gatewayAmountPaise, 102000);
    assert.ok(verifyBody.receipt?.receiptNumber);

    // 2nd duplicate verify
    const dupVerify = await fetch(`${baseUrl}/api/accounts/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: sig,
      }),
    });
    assert.strictEqual(dupVerify.status, 200);
    const dupBody = await dupVerify.json();
    assert.strictEqual(dupBody.duplicate, true);

    // Duplicate webhook delivery
    const whPayload = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: paymentId, order_id: orderId } } },
    });
    const whRes = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signWebhook(whPayload),
      },
      body: whPayload,
    });
    assert.strictEqual(whRes.status, 200);

    // Fee balance reduced EXACTLY ONCE by 1000
    const feeAfter = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    assert.strictEqual(feeAfter.data.pendingBalance, initialPending - payAmount);
  });

  test('Invalid webhook signature is rejected; payment.failed webhook marks intent FAILED without changing balance', async () => {
    const ordBody = await (
      await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({ studentFeeId: targetFeeId, amount: 500 }),
      })
    ).json();

    const failPayload = JSON.stringify({
      event: 'payment.failed',
      payload: { payment: { entity: { id: 'pay_fail_01', order_id: ordBody.data.orderId, error_description: 'Card declined' } } },
    });

    const badWh = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'wrong_sig' },
      body: failPayload,
    });
    assert.strictEqual(badWh.status, 400);

    const okWh = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(failPayload) },
      body: failPayload,
    });
    assert.strictEqual(okWh.status, 200);

    const feeAfterFail = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    assert.strictEqual(feeAfterFail.data.pendingBalance, initialPending - 1000);
  });

  test('Paying remaining balance settles fee to PAID; subsequent order attempt rejected with 400', async () => {
    const feeBefore = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    const remaining = feeBefore.data.pendingBalance;
    assert.ok(remaining > 0);

    const ordBody = await (
      await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({ studentFeeId: targetFeeId, amount: remaining }),
      })
    ).json();

    const whPayload = JSON.stringify({
      event: 'order.paid',
      payload: { payment: { entity: { id: 'pay_final_01', order_id: ordBody.data.orderId } } },
    });
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(ordBody.data.orderId, 'pay_final_01', 'captured');
    const whRes = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(whPayload) },
      body: whPayload,
    });
    assert.strictEqual(whRes.status, 200);

    const feeSettled = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    assert.strictEqual(feeSettled.data.pendingBalance, 0);
    assert.strictEqual(feeSettled.data.status, 'PAID');

    // Attempt another order after PAID -> 400
    const afterPaidRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: 100 }),
    });
    assert.strictEqual(afterPaidRes.status, 400);
  });

  // ==================== Phase 2: Payment Reconciliation Tests ====================

  // Helper to reset student fee balance for reconciliation tests
  async function resetFeeBalance(feeId, balance) {
    const { db, COLLECTIONS } = require('../src/config/firebase');
    const { clearCache } = require('../src/middleware/responseCacheMiddleware');
    // Direct DB writes bypass the API's cache invalidation, so clear it here.
    clearCache();
    // Reset student fee. Keep netPayable - paidAmount === pendingBalance so the
    // specification is not violated; otherwise the next payment would recompute
    // pending from the full netPayable and jump far above the reset balance.
    const feeRef = db.collection(COLLECTIONS.STUDENT_FEES).doc(feeId);
    const feeSnap = await feeRef.get();
    const netPayable = Number(feeSnap.data()?.netPayable || balance);
    const resetPaidAmount = Math.max(0, netPayable - balance);
    await feeRef.update({
      paidAmount: resetPaidAmount,
      pendingBalance: balance,
      status: balance <= 0 ? 'PAID' : resetPaidAmount > 0 ? 'PARTIAL' : 'PENDING',
      updatedAt: new Date().toISOString(),
    });
    // Reset payment intents for this fee
    const paymentSnap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('studentFeeId', '==', feeId).get();
    for (const doc of paymentSnap.docs) {
      const paymentRef = db.collection(COLLECTIONS.FEE_PAYMENTS).doc(doc.id);
      await paymentRef.update({
        status: 'CREATED',
        razorpayPaymentId: null,
        razorpaySignatureVerified: false,
        previousPaidAmount: 0,
        newPaidAmount: 0,
        newPendingBalance: balance,
        updatedAt: new Date().toISOString(),
      });
    }
    // Delete receipts for this fee
    const receiptSnap = await db.collection(COLLECTIONS.FEE_RECEIPTS).where('studentFeeId', '==', feeId).get();
    for (const doc of receiptSnap.docs) {
      const receiptRef = db.collection(COLLECTIONS.FEE_RECEIPTS).doc(doc.id);
      await receiptRef.delete();
    }
    // Delete financial transactions for this fee
    const txnSnap = await db.collection(COLLECTIONS.TRANSACTIONS).where('studentFeeId', '==', feeId).get();
    for (const doc of txnSnap.docs) {
      const txnRef = db.collection(COLLECTIONS.TRANSACTIONS).doc(doc.id);
      await txnRef.delete();
    }
  }

  test('legacy order without platform fee still settles the original amount', async () => {
    await resetFeeBalance(targetFeeId, phase2InitialPending);
    const created = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: 20 }),
    });
    const order = (await created.json()).data;
    const { db, COLLECTIONS } = require('../src/config/firebase');
    const snap = await db.collection(COLLECTIONS.FEE_PAYMENTS).where('razorpayOrderId', '==', order.orderId).get();
    const { platformFeePaise, gatewayAmountPaise, ...legacy } = snap.docs[0].data();
    await db.collection(COLLECTIONS.FEE_PAYMENTS).doc(snap.docs[0].id).set(legacy);
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.updateOrder(order.orderId, { amount: 2000 });
    const paymentId = 'pay_legacy_fee_test';
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(order.orderId, paymentId, 'captured');
    const response = await fetch(`${baseUrl}/api/accounts/razorpay/verify`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ razorpay_order_id: order.orderId, razorpay_payment_id: paymentId, razorpay_signature: signPayment(order.orderId, paymentId) }),
    });
    assert.equal(response.status, 200);
    const fee = await (await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, { headers: { Authorization: `Bearer ${student1Token}` } })).json();
    assert.equal(fee.data.pendingBalance, phase2InitialPending - 20);
  });

  test('Reconcile endpoint recovers captured payment when browser closed before /verify', async () => {
    // Reset fee balance to Phase 2 initial state
    await resetFeeBalance(targetFeeId, phase2InitialPending);

    const payAmount = 500;
    const ordRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: payAmount }),
    });
    assert.strictEqual(ordRes.status, 201);
    const ordBody = await ordRes.json();
    const orderId = ordBody.data.orderId;
    const paymentId = `pay_valid_${orderId.replace('order_test_', '')}`;

    // Simulate payment captured at Razorpay but user never called /verify
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(orderId, paymentId, 'captured');

    // Payment intent should still be CREATED
    const feeBeforeReconcile = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    assert.strictEqual(feeBeforeReconcile.data.pendingBalance, phase2InitialPending);

    // Call reconcile endpoint - should fetch payment from Razorpay and settle
    const reconcileRes = await fetch(`${baseUrl}/api/accounts/razorpay/reconcile/${orderId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
    });
    assert.strictEqual(reconcileRes.status, 200);
    const reconcileBody = await reconcileRes.json();
    assert.strictEqual(reconcileBody.success, true);
    assert.strictEqual(reconcileBody.duplicate, false);
    assert.ok(reconcileBody.data);
    assert.ok(reconcileBody.receipt);

    // Fee balance should now be reduced
    const feeAfterReconcile = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    assert.strictEqual(feeAfterReconcile.data.pendingBalance, phase2InitialPending - payAmount);
  });

  test('Reconcile endpoint is idempotent - duplicate calls return duplicate: true', async () => {
    await resetFeeBalance(targetFeeId, phase2InitialPending);

    const payAmount = 300;
    const ordRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: payAmount }),
    });
    const ordBody = await ordRes.json();
    const orderId = ordBody.data.orderId;
    const paymentId = `pay_valid_${orderId.replace('order_test_', '')}`;

    // Simulate captured payment
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(orderId, paymentId, 'captured');

    // First reconcile
    const reconcileRes1 = await fetch(`${baseUrl}/api/accounts/razorpay/reconcile/${orderId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
    });
    assert.strictEqual(reconcileRes1.status, 200);
    const body1 = await reconcileRes1.json();
    assert.strictEqual(body1.duplicate, false);

    // Second reconcile - should return duplicate: true
    const reconcileRes2 = await fetch(`${baseUrl}/api/accounts/razorpay/reconcile/${orderId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
    });
    assert.strictEqual(reconcileRes2.status, 200);
    const body2 = await reconcileRes2.json();
    assert.strictEqual(body2.duplicate, true);
    assert.strictEqual(body2.message, 'Payment already reconciled.');

    // Fee balance should only be reduced once
    const feeAfter = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    // The helper reset the fee before this test, so only its own 300 payment
    // is deducted. The duplicate reconcile must not deduct again.
    assert.strictEqual(feeAfter.data.pendingBalance, phase2InitialPending - 300);
  });

  test('Reconcile endpoint returns 404 for non-existent order', async () => {
    const res = await fetch(`${baseUrl}/api/accounts/razorpay/reconcile/order_nonexistent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
    });
    assert.strictEqual(res.status, 404);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.message, 'Payment intent not found for this order.');
  });

  test('Reconcile endpoint enforces ownership - Student 2 cannot reconcile Student 1 order', async () => {
    await resetFeeBalance(targetFeeId, phase2InitialPending);

    const payAmount = 200;
    const ordRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: payAmount }),
    });
    const ordBody = await ordRes.json();
    const orderId = ordBody.data.orderId;

    // Simulate captured payment (though ownership check happens before Razorpay call)
    const paymentId = `pay_valid_${orderId.replace('order_test_', '')}`;
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(orderId, paymentId, 'captured');

    // Student 2 tries to reconcile Student 1's order
    const res = await fetch(`${baseUrl}/api/accounts/razorpay/reconcile/${orderId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student2Token}` },
    });
    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.errorCode, 'FORBIDDEN_STUDENT_PAYMENT');
  });

  test('Reconcile handles failed payment status from Razorpay', async () => {
    await resetFeeBalance(targetFeeId, phase2InitialPending);

    const payAmount = 100;
    const ordRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: payAmount }),
    });
    const ordBody = await ordRes.json();
    const orderId = ordBody.data.orderId;
    const paymentId = `pay_valid_${orderId.replace('order_test_', '')}`;

    // Simulate failed payment
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(orderId, paymentId, 'failed');

    const res = await fetch(`${baseUrl}/api/accounts/razorpay/reconcile/${orderId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.errorCode, 'RECONCILE_PAYMENT_FAILED');
    assert.ok(body.data.error);

    // Verify local payment record marked as FAILED
    const feeAfter = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    // Balance should NOT change for failed payment.
    assert.strictEqual(feeAfter.data.pendingBalance, phase2InitialPending);
  });

  test('Reconcile handles authorized but not captured payment', async () => {
    await resetFeeBalance(targetFeeId, phase2InitialPending);

    const payAmount = 50;
    const ordRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: payAmount }),
    });
    const ordBody = await ordRes.json();
    const orderId = ordBody.data.orderId;
    const paymentId = `pay_valid_${orderId.replace('order_test_', '')}`;

    // Simulate authorized but not captured
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(orderId, paymentId, 'authorized');

    const res = await fetch(`${baseUrl}/api/accounts/razorpay/reconcile/${orderId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.errorCode, 'RECONCILE_PAYMENT_AUTHORIZED');
  });

  test('Reconcile handles pending order status from Razorpay', async () => {
    await resetFeeBalance(targetFeeId, phase2InitialPending);

    const payAmount = 50;
    const ordRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: payAmount }),
    });
    const ordBody = await ordRes.json();
    const orderId = ordBody.data.orderId;

    // Don't associate any payment - order remains 'created' with no payments
    // Order status should be 'created' by default

    const res = await fetch(`${baseUrl}/api/accounts/razorpay/reconcile/${orderId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, false);
    assert.strictEqual(body.errorCode, 'RECONCILE_PAYMENT_PENDING');
  });

  test('Reconcile explains provider authentication and rate limit errors without settling', async () => {
    await resetFeeBalance(targetFeeId, phase2InitialPending);
    const orderResponse = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: 50 }),
    });
    const orderId = (await orderResponse.json()).data.orderId;
    const original = global.__MOCK_RAZORPAY_CLIENT.orders.fetchPayments;
    try {
      for (const [status, code] of [[400, 'RAZORPAY_ORDER_UNAVAILABLE'], [401, 'RAZORPAY_AUTH_UNAVAILABLE'], [429, 'RAZORPAY_RATE_LIMITED']]) {
        global.__MOCK_RAZORPAY_CLIENT.orders.fetchPayments = async () => { throw { statusCode: status }; };
        const result = await fetch(`${baseUrl}/api/accounts/razorpay/reconcile/${orderId}`, {
          method: 'POST', headers: { Authorization: `Bearer ${student1Token}` },
        });
        assert.equal(result.status, 503);
        assert.equal((await result.json()).errorCode, code);
      }
    } finally { global.__MOCK_RAZORPAY_CLIENT.orders.fetchPayments = original; }
    const fee = await (await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, { headers: { Authorization: `Bearer ${student1Token}` } })).json();
    assert.equal(fee.data.pendingBalance, phase2InitialPending);
  });

  test('Order creation rejects invalid minor-unit and non-scalar amounts', async () => {
    for (const amount of [10.999, -5, 'abc', null, '']) {
      const res = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({ studentFeeId: targetFeeId, amount }),
      });
      assert.strictEqual(res.status, 400, `amount ${JSON.stringify(amount)} should be rejected`);
      const body = await res.json();
      assert.strictEqual(body.success, false);
      assert.strictEqual(body.errorCode, 'INVALID_MONETARY_VALUE');
    }
  });

  test('development live payment requires explicit confirmation', async () => {
    const previousMode = config.razorpay.mode;
    config.razorpay.mode = 'live';
    try {
      const response = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({ studentFeeId: targetFeeId, amount: 10 }),
      });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).errorCode, 'LIVE_DEVELOPMENT_CONFIRMATION_REQUIRED');
    } finally { config.razorpay.mode = previousMode; }
  });

  test('Authorized-only payment is not settled by verify or webhook', async () => {
    await resetFeeBalance(targetFeeId, phase2InitialPending);
    const ordBody = await (
      await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({ studentFeeId: targetFeeId, amount: 100 }),
      })
    ).json();
    const orderId = ordBody.data.orderId;
    const paymentId = `pay_auth_${orderId}`;
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(orderId, paymentId, 'authorized');

    const verifyRes = await fetch(`${baseUrl}/api/accounts/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signPayment(orderId, paymentId),
      }),
    });
    assert.strictEqual(verifyRes.status, 400);
    const verifyBody = await verifyRes.json();
    assert.strictEqual(verifyBody.errorCode, 'RAZORPAY_PAYMENT_NOT_CAPTURED');

    const whPayload = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: paymentId, order_id: orderId, status: 'captured', captured: true } } },
    });
    const whRes = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(whPayload) },
      body: whPayload,
    });
    assert.notStrictEqual(whRes.status, 200);

    const feeAfter = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    assert.strictEqual(feeAfter.data.pendingBalance, phase2InitialPending);
  });

  test('Amount, currency and order mismatches are rejected without settling', async () => {
    await resetFeeBalance(targetFeeId, phase2InitialPending);
    const makeOrder = async (amount) => {
      const body = await (
        await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
          body: JSON.stringify({ studentFeeId: targetFeeId, amount }),
        })
      ).json();
      return body.data.orderId;
    };
    const verify = (orderId, paymentId) => fetch(`${baseUrl}/api/accounts/razorpay/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signPayment(orderId, paymentId),
      }),
    });

    // Payment amount mismatch
    const amountOrder = await makeOrder(100);
    const amountPayment = `pay_amount_mismatch_${amountOrder}`;
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(amountOrder, amountPayment, 'captured');
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.updatePayment(amountPayment, { amount: 1 });
    const amountRes = await verify(amountOrder, amountPayment);
    assert.strictEqual(amountRes.status, 400);
    assert.strictEqual((await amountRes.json()).errorCode, 'RAZORPAY_AMOUNT_MISMATCH');

    // Currency mismatch
    const currencyOrder = await makeOrder(100);
    const currencyPayment = `pay_currency_mismatch_${currencyOrder}`;
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(currencyOrder, currencyPayment, 'captured');
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.updatePayment(currencyPayment, { currency: 'USD' });
    const currencyRes = await verify(currencyOrder, currencyPayment);
    assert.strictEqual(currencyRes.status, 400);
    assert.strictEqual((await currencyRes.json()).errorCode, 'RAZORPAY_CURRENCY_MISMATCH');

    // Payment belongs to a different order
    const orderA = await makeOrder(100);
    const orderB = await makeOrder(100);
    const crossPayment = `pay_cross_order_${orderB}`;
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(orderA, crossPayment, 'captured');
    const crossRes = await verify(orderB, crossPayment);
    assert.strictEqual(crossRes.status, 400);
    assert.strictEqual((await crossRes.json()).errorCode, 'RAZORPAY_ORDER_MISMATCH');

    // Order amount mismatch: payment matches its own order but order amount was mutated
    const mutatedOrder = await makeOrder(100);
    const mutatedPayment = `pay_order_amount_${mutatedOrder}`;
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.associatePayment(mutatedOrder, mutatedPayment, 'captured');
    global.__MOCK_RAZORPAY_CLIENT.__testHelpers.updateOrder(mutatedOrder, { amount: 999 });
    const orderRes = await verify(mutatedOrder, mutatedPayment);
    assert.strictEqual(orderRes.status, 400);
    assert.strictEqual((await orderRes.json()).errorCode, 'RAZORPAY_AMOUNT_MISMATCH');

    const feeAfter = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    assert.strictEqual(feeAfter.data.pendingBalance, phase2InitialPending);
  });

  test('Signed webhook with untrusted payload for unassociated payment fails closed', async () => {
    await resetFeeBalance(targetFeeId, phase2InitialPending);
    const ordBody = await (
      await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
        body: JSON.stringify({ studentFeeId: targetFeeId, amount: 250 }),
      })
    ).json();
    const orderId = ordBody.data.orderId;
    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_payload_only_fake',
            order_id: orderId,
            amount: 25000,
            currency: 'INR',
            status: 'captured',
            captured: true,
          },
        },
      },
    });
    const res = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(payload) },
      body: payload,
    });
    assert.strictEqual(res.status, 500);

    const feeAfter = await (
      await fetch(`${baseUrl}/api/accounts/student-fees/${targetFeeId}`, {
        headers: { Authorization: `Bearer ${student1Token}` },
      })
    ).json();
    assert.strictEqual(feeAfter.data.pendingBalance, phase2InitialPending);
  });

  test('Malformed captured webhook payload without payment entity is rejected', async () => {
    const payload = JSON.stringify({ event: 'payment.captured', payload: {} });
    const res = await fetch(`${baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signWebhook(payload) },
      body: payload,
    });
    assert.strictEqual(res.status, 400);
  });
});
