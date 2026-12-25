process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const errorHandler = require('../src/middleware/errorHandler');

test('error handler returns the status and error code without a stack', () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    let result;
    const res = { headersSent: false, status(code) { this.statusCode = code; return this; }, json(body) { result = body; return this; } };
    errorHandler(Object.assign(new Error('Bad request'), { statusCode: 400, errorCode: 'BAD_REQUEST' }), {}, res, () => assert.fail('unexpected next'));
    assert.equal(res.statusCode, 400);
    assert.deepEqual(result, { success: false, message: 'Bad request', errorCode: 'BAD_REQUEST' });
    assert.equal('stack' in result, false);
  } finally {
    console.error = originalError;
  }
});

test('error handler delegates when response headers were already sent', () => {
  const error = new Error('Stream failed');
  let received;
  errorHandler(error, {}, { headersSent: true }, value => { received = value; });
  assert.equal(received, error);
});
