const { test } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
const config = require('../src/config/env');
const { isRazorpayConfigured, getRazorpayClient } = require('../src/services/razorpayService');

test('gateway keys must match the configured mode, including on localhost', () => {
  const original = { ...config.razorpay };
  const originalProduction = config.isProduction;
  try {
    config.razorpay.keySecret = 'a-valid-length-test-secret';
    config.razorpay.keyId = 'rzp_test_12345678901234';
    config.razorpay.mode = 'test';
    config.isProduction = false;
    assert.equal(isRazorpayConfigured(), true);
    config.razorpay.keyId = 'rzp_test_placeholder_key';
    assert.equal(isRazorpayConfigured(), false);
    assert.equal(getRazorpayClient(), null);
    config.razorpay.keyId = 'rzp_test_12345678901234';
    config.razorpay.keySecret = 'short';
    assert.equal(isRazorpayConfigured(), false);
    config.razorpay.keySecret = 'a-valid-length-test-secret';
    config.razorpay.mode = 'live';
    assert.equal(isRazorpayConfigured(), false);
    config.razorpay.keyId = 'rzp_live_12345678901234';
    assert.equal(isRazorpayConfigured(), true);
    config.isProduction = true;
    assert.equal(isRazorpayConfigured(), true);
    config.razorpay.mode = 'test';
    assert.equal(isRazorpayConfigured(), false);
    assert.equal(getRazorpayClient(), null);
  } finally {
    Object.assign(config.razorpay, original);
    config.isProduction = originalProduction;
  }
});
