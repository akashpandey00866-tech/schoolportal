const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

process.env.NODE_ENV = 'test';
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

  global.__MOCK_RAZORPAY_CLIENT = {
    orders: {
      create: async (opts) => ({
        id: `order_test_${orderSeq++}`,
        amount: opts.amount,
        currency: opts.currency || 'INR',
        receipt: opts.receipt,
        status: 'created',
      }),
    },
    payments: {
      refund: async (paymentId, opts) => ({
        id: `rfnd_test_${Date.now()}`,
        payment_id: paymentId,
        amount: opts.amount,
        status: 'processed',
      }),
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

  test('Creating order does NOT mark fee paid; invalid signature is rejected without changing balance', async () => {
    const ordRes = await fetch(`${baseUrl}/api/accounts/razorpay/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student1Token}` },
      body: JSON.stringify({ studentFeeId: targetFeeId, amount: 1000 }),
    });
    assert.strictEqual(ordRes.status, 201);
    const ordBody = await ordRes.json();
    assert.ok(ordBody.data.orderId);
    assert.strictEqual(ordBody.data.amount, 100000); // paise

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
});
