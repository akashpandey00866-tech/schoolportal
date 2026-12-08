const crypto = require('crypto');
const Razorpay = require('razorpay');
const config = require('../config/env');

let razorpayClient = null;

function isRazorpayConfigured() {
  const hasKeys = Boolean(config.razorpay.keyId && config.razorpay.keySecret);
  if (!hasKeys) return false;
  const isLiveKey = config.razorpay.keyId.startsWith('rzp_live_');
  const wantsLive = config.razorpay.mode === 'live';
  // Prevent accidental live charges when RAZORPAY_MODE !== 'live', or test keys in live mode
  if (isLiveKey && !wantsLive) return false;
  if (wantsLive && (!config.isProduction || !isLiveKey)) return false;
  return true;
}

function getRazorpayClient() {
  if (process.env.NODE_ENV === 'test' && global.__MOCK_RAZORPAY_CLIENT) {
    return global.__MOCK_RAZORPAY_CLIENT;
  }
  // Only use mock client when Razorpay is NOT configured (no real credentials)
  // This allows real credentials to work in development mode
  if (!isRazorpayConfigured() && global.__MOCK_RAZORPAY_CLIENT) {
    return global.__MOCK_RAZORPAY_CLIENT;
  }
  if (!isRazorpayConfigured()) {
    return null;
  }
  if (!razorpayClient) {
    razorpayClient = new Razorpay({
      key_id: config.razorpay.keyId,
      key_secret: config.razorpay.keySecret,
    });
  }
  return razorpayClient;
}

function verifyPaymentSignature({ orderId, paymentId, signature, secretOverride = null }) {
  const secret = secretOverride || config.razorpay.keySecret;
  if (!secret || !orderId || !paymentId || !signature) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  try {
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(signature), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function verifyWebhookSignature(rawBody, signatureHeader, secretOverride = null) {
  const secret = secretOverride || config.razorpay.webhookSecret;
  if (!secret || !rawBody || !signatureHeader) return false;
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expected = crypto.createHmac('sha256', secret).update(bodyBuf).digest('hex');
  try {
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(signatureHeader), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

async function createRazorpayOrder({ amountInRupees, receipt, notes = {} }) {
  const client = getRazorpayClient();
  if (!client) {
    const err = new Error('Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured.');
    err.statusCode = 503;
    err.errorCode = 'RAZORPAY_NOT_CONFIGURED';
    throw err;
  }
  const amountInPaise = Math.round(Number(amountInRupees) * 100);
  if (!Number.isFinite(amountInPaise) || amountInPaise < 100) {
    const err = new Error('Order amount must be at least ₹1 (100 paise).');
    err.statusCode = 400;
    throw err;
  }
  return client.orders.create({
    amount: amountInPaise,
    currency: 'INR',
    receipt: String(receipt).slice(0, 40),
    notes,
  });
}

async function refundRazorpayPayment({ paymentId, amountInRupees, notes = {} }) {
  const client = getRazorpayClient();
  if (!client) {
    const err = new Error('Razorpay credentials are not configured.');
    err.statusCode = 503;
    throw err;
  }
  const amountInPaise = Math.round(Number(amountInRupees) * 100);
  return client.payments.refund(paymentId, {
    amount: amountInPaise,
    notes,
  });
}

/**
 * Fetch payment status from Razorpay API for reconciliation.
 * Returns payment entity with status: captured, authorized, failed, pending, etc.
 */
async function fetchRazorpayPayment(paymentId) {
  const client = getRazorpayClient();
  if (!client) {
    const err = new Error('Razorpay credentials are not configured.');
    err.statusCode = 503;
    err.errorCode = 'RAZORPAY_NOT_CONFIGURED';
    throw err;
  }
  return client.payments.fetch(paymentId);
}

/**
 * Fetch order status from Razorpay API for reconciliation.
 */
async function fetchRazorpayOrder(orderId) {
  const client = getRazorpayClient();
  if (!client) {
    const err = new Error('Razorpay credentials are not configured.');
    err.statusCode = 503;
    err.errorCode = 'RAZORPAY_NOT_CONFIGURED';
    throw err;
  }
  return client.orders.fetch(orderId);
}

module.exports = {
  isRazorpayConfigured,
  getRazorpayClient,
  verifyPaymentSignature,
  verifyWebhookSignature,
  createRazorpayOrder,
  refundRazorpayPayment,
  fetchRazorpayPayment,
  fetchRazorpayOrder,
};
