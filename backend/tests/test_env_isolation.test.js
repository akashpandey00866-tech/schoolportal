const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('test configuration never loads developer dotenv credentials', () => {
  const env = { ...process.env, NODE_ENV: 'test' };
  for (const key of ['MONGODB_URI', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'RESEND_API_KEY']) delete env[key];
  const result = spawnSync(process.execPath, ['-e', "const c=require('./src/config/env'); process.stdout.write(JSON.stringify({mongo:c.mongodb.uri,smtp:c.smtp.host,resend:c.email.resendApiKey}))"], { cwd: path.resolve(__dirname, '..'), env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { mongo: '', smtp: '', resend: '' });
});

test('production rejects emulator endpoints and requires an explicit owner', () => {
  const env = { ...process.env, NODE_ENV: 'production', OWNER_EMAIL: 'owner@example.test', MONGODB_URI: 'mongodb://127.0.0.1:27017', CORS_ORIGIN: 'https://school.example.test', FIREBASE_PROJECT_ID: 'test', FIREBASE_CLIENT_EMAIL: 'test@example.test', FIREBASE_PRIVATE_KEY: 'test', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIRESTORE_EMULATOR_HOST: ' ', FIREBASE_STORAGE_EMULATOR_HOST: ' ', STORAGE_EMULATOR_HOST: ' ' };
  const run = () => spawnSync(process.execPath, ['-e', "require('./src/config/env')"], { cwd: path.resolve(__dirname, '..'), env, encoding: 'utf8' });
  const emulator = run();
  assert.notEqual(emulator.status, 0);
  assert.match(emulator.stderr, /emulator endpoints are not allowed/);
  env.FIREBASE_AUTH_EMULATOR_HOST = ' ';
  env.OWNER_EMAIL = ' ';
  const missingOwner = run();
  assert.notEqual(missingOwner.status, 0);
  assert.match(missingOwner.stderr, /explicit OWNER_EMAIL/);
});
