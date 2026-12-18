const test = require('node:test');
const assert = require('node:assert/strict');

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = global.fetch;

function resetEnv(overrides = {}) {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, ORIGINAL_ENV, overrides);
}

function loadEmailServiceFresh() {
  delete require.cache[require.resolve('../src/config/env')];
  delete require.cache[require.resolve('../src/services/emailService')];
  return require('../src/services/emailService');
}

test.afterEach(() => {
  global.fetch = ORIGINAL_FETCH;
  resetEnv();
});

test('Brevo sends HTTPS POST to /v3/smtp/email with expected headers and payload', async () => {
  resetEnv({
    NODE_ENV: 'test',
    EMAIL_PROVIDER: 'brevo',
    BREVO_API_KEY: 'xkeysib-test-key',
    EMAIL_FROM: 'School Portal <akashpandey00866@gmail.com>',
    EMAIL_TIMEOUT_MS: '5000',
  });

  let capturedUrl = null;
  let capturedOptions = null;
  global.fetch = async (url, options) => {
    capturedUrl = url;
    capturedOptions = options;
    return {
      ok: true,
      status: 201,
      json: async () => ({ messageId: '<msg-123@brevo.com>' }),
    };
  };

  const emailService = loadEmailServiceFresh();
  assert.equal(emailService.getEmailConfigStatus().provider, 'brevo');

  const result = await emailService.sendOtpEmail({
    to: 'student@example.com',
    otp: '123456',
    schoolName: 'School Portal',
  });

  assert.equal(result.sent, true);
  assert.equal(result.provider, 'brevo');
  assert.equal(result.messageId, '<msg-123@brevo.com>');
  assert.equal(capturedUrl, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(capturedOptions.method, 'POST');
  assert.equal(capturedOptions.headers['api-key'], 'xkeysib-test-key');
  assert.equal(capturedOptions.headers['content-type'], 'application/json');
  assert.ok(capturedOptions.signal, 'AbortSignal should be passed for EMAIL_TIMEOUT_MS');

  const body = JSON.parse(capturedOptions.body);
  assert.deepEqual(body.sender, {
    name: 'School Portal',
    email: 'akashpandey00866@gmail.com',
  });
  assert.deepEqual(body.to, [{ email: 'student@example.com' }]);
  assert.ok(body.subject.length > 0);
  assert.ok(body.htmlContent.includes('123456'));
  assert.ok(body.textContent.includes('123456'));
});

test('Brevo maps 401/403 to BREVO_AUTH_FAILED and 400 to BREVO_VALIDATION_ERROR without leaking key', async () => {
  resetEnv({
    NODE_ENV: 'test',
    EMAIL_PROVIDER: 'brevo',
    BREVO_API_KEY: 'xkeysib-secret-never-leak',
    EMAIL_FROM: 'School Portal <akashpandey00866@gmail.com>',
  });

  global.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ code: 'unauthorized', message: 'Key not found' }),
  });

  const emailService = loadEmailServiceFresh();
  const authFail = await emailService.sendOtpEmail({
    to: 'student@example.com',
    otp: '123456',
    schoolName: 'School Portal',
  });

  assert.equal(authFail.sent, false);
  assert.equal(authFail.provider, 'brevo');
  assert.equal(authFail.reason, 'BREVO_AUTH_FAILED');
  assert.equal(JSON.stringify(authFail).includes('xkeysib-secret-never-leak'), false);

  global.fetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({ code: 'invalid_parameter', message: 'Invalid email' }),
  });

  const validationFail = await emailService.sendOtpEmail({
    to: 'student@example.com',
    otp: '123456',
    schoolName: 'School Portal',
  });

  assert.equal(validationFail.sent, false);
  assert.equal(validationFail.provider, 'brevo');
  assert.equal(validationFail.reason, 'BREVO_VALIDATION_ERROR');
});
