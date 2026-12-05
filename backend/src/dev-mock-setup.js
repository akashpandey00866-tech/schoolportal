// Development Mock Setup
// This file sets up mock services for development when real credentials are not available

if (process.env.NODE_ENV !== 'production') {
  const crypto = require('crypto');
  let orderSeq = 1;

  // Mock Razorpay client for development
  global.__MOCK_RAZORPAY_CLIENT = {
    orders: {
      create: async (opts) => ({
        id: `order_dev_${orderSeq++}`,
        amount: opts.amount,
        currency: opts.currency || 'INR',
        receipt: opts.receipt,
        status: 'created',
      }),
    },
    payments: {
      refund: async (paymentId, opts) => ({
        id: `rfnd_dev_${Date.now()}`,
        payment_id: paymentId,
        amount: opts.amount,
        status: 'processed',
      }),
    },
  };

  console.log('[Dev Setup] Mock Razorpay client enabled for development');
}

module.exports = {};