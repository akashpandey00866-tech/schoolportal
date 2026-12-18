// Isolate email provider selection from any local .env credentials.
process.env.NODE_ENV = 'test';
process.env.EMAIL_PROVIDER = '';
process.env.RESEND_API_KEY = '';
process.env.EMAIL_FROM = '';
process.env.SMTP_HOST = '';
process.env.SMTP_PORT = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.SMTP_FROM = '';

const http = require('http');

const { test } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config/env');
const emailService = require('../src/services/emailService');

test('production delivery uses Resend HTTPS even when complete SMTP_* config is present', async () => {
  const originalIsProduction = config.isProduction;
  const originalEmailConfig = { ...config.email };
  const originalSmtpConfig = { ...config.smtp };

  const receivedRequests = [];
  const resendServer = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const rawBody = Buffer.concat(chunks).toString('utf8');
    receivedRequests.push({ method: req.method, url: req.url, body: rawBody });

    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/domains') {
      res.writeHead(200);
      res.end(JSON.stringify({ data: [{ name: 'schoolportal-example.com', status: 'verified' }] }));
      return;
    }
    if (req.url === '/emails') {
      res.writeHead(200);
      res.end(JSON.stringify({ id: 'msg_production_resend_1' }));
      return;
    }
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'not found' }));
  });

  await new Promise((resolve) => resendServer.listen(0, '127.0.0.1', resolve));

  try {
    delete global.__MOCK_EMAIL_TRANSPORT;
    delete global.__MOCK_RESEND_CLIENT;
    config.isProduction = true;

    config.email.provider = '';
    config.email.resendApiKey = 're_test_production_provider_key';
    config.email.from = 'School Portal <noreply@schoolportal-example.com>';
    config.email.resendBaseUrl = `http://127.0.0.1:${resendServer.address().port}`;
    config.email.timeoutMs = 2000;

    // Simulate stale Gmail SMTP variables copied from localhost onto Render.
    config.smtp.host = '127.0.0.1';
    config.smtp.port = 1;
    config.smtp.secure = false;
    config.smtp.user = 'smtp-user@example.com';
    config.smtp.pass = 'smtp-password';
    config.smtp.from = 'smtp-user@example.com';

    emailService.clearEmailVerificationCache();

    const result = await emailService.sendOtpEmail({
      to: 'recipient@schoolportal-example.com',
      otp: '123456',
    });

    assert.strictEqual(result.sent, true);
    assert.strictEqual(result.provider, 'resend');
    assert.strictEqual(result.messageId, 'msg_production_resend_1');

    const emailRequests = receivedRequests.filter((request) => request.url === '/emails');
    assert.strictEqual(emailRequests.length, 1);
    const payload = JSON.parse(emailRequests[0].body);
    assert.strictEqual(payload.from, 'School Portal <noreply@schoolportal-example.com>');
    assert.deepStrictEqual(payload.to, ['recipient@schoolportal-example.com']);
  } finally {
    emailService.clearEmailVerificationCache();
    config.isProduction = originalIsProduction;
    Object.assign(config.email, originalEmailConfig);
    Object.assign(config.smtp, originalSmtpConfig);
    await new Promise((resolve) => resendServer.close(resolve));
  }
});
