const crypto = require('crypto');
const Razorpay = require('razorpay');
const config = require('../config/env');
const { rupeesToPaise } = require('./moneyService');

let razorpayClient = null;

function isRazorpayConfigured() {
  const hasKeys = Boolean(config.razorpay.keyId && config.razorpay.keySecret);
  if (!hasKeys) return false;

  // Isolated tests inject their own deterministic gateway client.
  if (process.env.NODE_ENV === 'test' && global.__MOCK_RAZORPAY_CLIENT) return true;

  const keyId = config.razorpay.keyId;
  const keySecret = config.razorpay.keySecret;
  const mode = config.razorpay.mode;
  if (!['test', 'live'].includes(mode)) return false;
  if (mode === 'test' && !keyId.startsWith('rzp_test_')) return false;
  if (mode === 'live' && !keyId.startsWith('rzp_live_')) return false;

  // Local test keys may be placeholders; live keys are validated in every environment.
  if (!config.isProduction && mode === 'test') return true;

  // Validate that keys look like real Razorpay keys (not placeholder values)
  // Real Razorpay test keys: rzp_test_ followed by 14+ chars
  // Real Razorpay live keys: rzp_live_ followed by 14+ chars
  const isValidKeyFormat = /^rzp_(test|live)_[a-zA-Z0-9]{14,}$/.test(keyId) &&
                           keySecret.length >= 16;
  if (!isValidKeyFormat) return false;

  return true;
}

function getRazorpayClient() {
  if (process.env.NODE_ENV === 'test' && global.__MOCK_RAZORPAY_CLIENT) {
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
  // Authentication must fail closed in every environment. Tests inject their
  // own deterministic webhook secrets instead of bypassing verification.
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

async function createRazorpayOrder({ amountInRupees, amountInPaise: suppliedPaise, receipt, notes = {} }) {
  const client = getRazorpayClient();
  if (!client) {
    const err = new Error('Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured.');
    err.statusCode = 503;
    err.errorCode = 'RAZORPAY_NOT_CONFIGURED';
    throw err;
  }
  const amountInPaise = suppliedPaise !== undefined
    ? suppliedPaise
    : rupeesToPaise(amountInRupees, 'amount', { allowZero: false });
  if (!Number.isSafeInteger(amountInPaise) || amountInPaise < 100) {
    const err = new Error('Order amount must be at least ₹1 (100 paise).');
    err.statusCode = 400;
    err.errorCode = 'INVALID_MONETARY_VALUE';
    throw err;
  }
  return client.orders.create({
    amount: amountInPaise,
    currency: 'INR',
    receipt: String(receipt).slice(0, 40),
    notes,
  });
}

async function refundRazorpayPayment({ paymentId, amountInRupees, receipt, notes = {} }) {
  const client = getRazorpayClient();
  if (!client) {
    const err = new Error('Razorpay credentials are not configured.');
    err.statusCode = 503;
    throw err;
  }
  if (!paymentId) {
    const err = new Error('paymentId is required for a Razorpay refund.');
    err.statusCode = 400;
    err.errorCode = 'INVALID_MONETARY_VALUE';
    throw err;
  }
  const amountInPaise = rupeesToPaise(amountInRupees, 'refundAmount', { allowZero: false });
  return client.payments.refund(paymentId, {
    amount: amountInPaise,
    receipt,
    notes,
  });
}

async function fetchRazorpayRefunds(paymentId) {
  const client = getRazorpayClient();
  if (!client) {
    const err = new Error('Razorpay credentials are not configured.');
    err.statusCode = 503;
    throw err;
  }
  const response = await client.payments.fetchMultipleRefund(paymentId, { count: 100 });
  if (!response || !Array.isArray(response.items)) throw new Error('Invalid refund list from Razorpay.');
  return response.items;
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

async function fetchRazorpayOrderPayments(orderId) {
  const client = getRazorpayClient();
  if (!client) {
    const err = new Error('Razorpay credentials are not configured.');
    err.statusCode = 503;
    err.errorCode = 'RAZORPAY_NOT_CONFIGURED';
    throw err;
  }
  const response = await client.orders.fetchPayments(orderId);
  if (!response || !Array.isArray(response.items)) {
    const err = new Error('Razorpay returned an invalid order payment list.');
    err.statusCode = 502;
    err.errorCode = 'RAZORPAY_PROVIDER_FETCH_FAILED';
    throw err;
  }
  return response.items;
}

module.exports = {
  isRazorpayConfigured,
  getRazorpayClient,
  verifyPaymentSignature,
  verifyWebhookSignature,
  createRazorpayOrder,
  refundRazorpayPayment,
  fetchRazorpayRefunds,
  fetchRazorpayPayment,
  fetchRazorpayOrder,
  fetchRazorpayOrderPayments,
};
