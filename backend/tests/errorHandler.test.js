process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const errorHandler = require('../src/middleware/errorHandler');
test('unexpected errors expose only a shared diagnostic reference',()=>{
  const log=console.error;
  let logged,body;
  try {
    console.error=(...args)=>{logged=args;};
    errorHandler(new Error('private-fixture@example.test'),{},{
      status(n){assert.equal(n,500);return this;},json(value){body=value;}
    });
    assert.match(body.reference,/^[a-f0-9-]{36}$/);
    assert.equal(logged[1].reference,body.reference);
    assert.doesNotMatch(JSON.stringify([logged,body]),/private-fixture|stack/);
  } finally {console.error=log;}
});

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
