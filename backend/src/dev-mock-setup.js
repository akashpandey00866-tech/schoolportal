// Development Mock Setup
// This file sets up mock services for development when real credentials are not available

if (process.env.NODE_ENV !== 'production') {
  const crypto = require('crypto');
  let orderSeq = 1;

  // Mock Razorpay client for development (minimal - used when no real credentials)
  // The test suite provides a more complete mock with fetch methods
  global.__MOCK_RAZORPAY_CLIENT = {
    orders: {
      create: async (opts) => ({
        id: `order_dev_${orderSeq++}`,
        amount: opts.amount,
        currency: opts.currency || 'INR',
        receipt: opts.receipt,
        status: 'created',
      }),
      fetch: async (orderId) => ({
        id: orderId,
        amount: 100000,
        currency: 'INR',
        receipt: `REC-2026-000001`,
        status: 'created',
        payments: [],
      }),
    },
    payments: {
      refund: async (paymentId, opts) => ({
        id: `rfnd_dev_${Date.now()}`,
        payment_id: paymentId,
        amount: opts.amount,
        status: 'processed',
      }),
      fetch: async (paymentId) => ({
        id: paymentId,
        order_id: `order_dev_${paymentId.replace('pay_', '')}`,
        amount: 100000,
        currency: 'INR',
        status: 'captured',
        method: 'card',
        captured: true,
        created_at: Math.floor(Date.now() / 1000),
      }),
    },
  };

  console.log('[Dev Setup] Mock Razorpay client enabled for development');
}

module.exports = {};