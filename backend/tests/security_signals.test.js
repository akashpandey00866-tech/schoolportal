const test = require('node:test');
const assert = require('node:assert/strict');
const { observe } = require('../src/services/securitySignals');

test('repeated security events alert once per IP and window', () => {
  const ip = '198.51.100.41';
  for (let i = 0; i < 4; i += 1) assert.equal(observe('LOGIN_FAILED', ip, 1000), null);
  assert.deepEqual(observe('LOGIN_FAILED', ip, 1000), { rule: 'failed_login', count: 5, windowMinutes: 10 });
  assert.equal(observe('LOGIN_FAILED', ip, 1000), null);
  assert.equal(observe('LOGIN_FAILED', ip, 601001), null);
  assert.equal(observe('LOGIN_FAILED', '', 1000), null);
  assert.equal(observe('UNRELATED', ip, 1000), null);
});
