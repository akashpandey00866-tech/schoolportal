const crypto = require('crypto');
const Razorpay = require('razorpay');
const config = require('../config/env');

let razorpayClient = null;

function isRazorpayConfigured() {
  return Boolean(config.razorpay.keyId && config.razorpay.keySecret);
}

function getRazorpayClient() {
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

module.exports = {
  isRazorpayConfigured,
  getRazorpayClient,
  verifyPaymentSignature,
  verifyWebhookSignature,
  createRazorpayOrder,
  refundRazorpayPayment,
};
