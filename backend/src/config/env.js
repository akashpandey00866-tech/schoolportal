const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const envPath = path.resolve(__dirname, '../../.env');
const initiallyPresentEnvKeys = new Set(Object.keys(process.env));
// Test processes must never silently inherit credentials or a database URI from
// the developer's real .env. Integration tests pass their isolated URI explicitly.
if (String(process.env.NODE_ENV || '').toLowerCase() !== 'test') {
  dotenv.config({ path: envPath });
}

/**
 * backend/.env has historically accumulated repeated configuration blocks.
 * dotenv keeps the last assignment, so later blank SMTP placeholders can erase
 * an earlier working configuration. Recover only email-related values from the
 * first non-empty assignment when the effective value is blank. Real process
 * environment variables always win, and tests never inherit real local SMTP
 * credentials through this compatibility recovery.
 */
function recoverEmptyEmailEnvValues() {
  if ((process.env.NODE_ENV || '').toLowerCase() === 'test') return;

  const emailKeys = [
    'EMAIL_PROVIDER',
    'RESEND_API_KEY',
    'EMAIL_FROM',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASS',
    'SMTP_FROM',
  ];

  let lines;
  try {
    lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  } catch (_) {
    return;
  }

  for (const key of emailKeys) {
    if (initiallyPresentEnvKeys.has(key)) continue;
    if (String(process.env[key] || '').trim()) continue;

    const assignmentPattern = new RegExp(`^\\s*${key}\\s*=`);
    for (const line of lines) {
      if (!assignmentPattern.test(line)) continue;
      const parsed = dotenv.parse(line);
      const value = String(parsed[key] ?? '');
      if (value.trim()) {
        process.env[key] = value;
        break;
      }
    }
  }
}

recoverEmptyEmailEnvValues();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

// Validate critical production configuration at startup
if (isProduction) {
  const emulatorVariables = ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST', 'STORAGE_EMULATOR_HOST'];
  if (emulatorVariables.some((key) => String(process.env[key] || '').trim())) {
    throw new Error('[Config] Firebase emulator endpoints are not allowed in production');
  }
  if (!String(process.env.OWNER_EMAIL || '').trim()) {
    throw new Error('[Config] Production requires an explicit OWNER_EMAIL');
  }
  if (!process.env.JWT_SECRET && !(process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY)) {
    throw new Error('[Config] Production requires JWT_SECRET or Firebase Admin credentials (FIREBASE_PROJECT_ID + FIREBASE_PRIVATE_KEY)');
  }
  if (!process.env.CORS_ORIGIN || process.env.CORS_ORIGIN.trim() === '') {
    throw new Error('[Config] Production requires CORS_ORIGIN to be set to your frontend URL(s)');
  }
  if (!process.env.MONGODB_URI || process.env.MONGODB_URI.trim() === '') {
    throw new Error('[Config] Production requires MONGODB_URI to be set');
  }
  if (String(process.env.RAZORPAY_MODE || '').trim().toLowerCase() === 'live' && (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET)) {
    throw new Error('[Config] Razorpay live mode requires RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET');
  }
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_PATH && (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_PRIVATE_KEY || !process.env.FIREBASE_CLIENT_EMAIL)) {
    throw new Error('[Config] Production requires FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY');
  }
}

function parseTrustProxy(value) {
  if (value === undefined || value === '' || value === null) return false;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  if (/^\d+$/.test(normalized)) return Number(normalized);
  return String(value).trim();
}

// Generate a secure random secret for development only
function getJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (nodeEnv === 'test') return 'test-only-ephemeral-secret';
  // Development: generate a random secret and warn
  const devSecret = 'dev-insecure-' + crypto.randomBytes(32).toString('hex');
  console.warn('[Config] WARNING: Using auto-generated JWT_SECRET for development. Set JWT_SECRET in .env for consistency across restarts.');
  return devSecret;
}

const config = {
  port: Number(process.env.PORT || 5000),
  nodeEnv,
  isProduction,
  // Only enable when the app is actually behind a trusted reverse proxy.
  // Leaving this off in dev prevents X-Forwarded-For spoofing from bypassing rate limits.
  // Set TRUST_PROXY=1 for single proxy (e.g., Render, Heroku), or exact IP CIDR.
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  ownerEmail: (process.env.OWNER_EMAIL || 'akashpandey00866@gmail.com').toLowerCase().trim(),
  // Optional out-of-band one-time bootstrap secret. Required in production.
  ownerSetupToken: (process.env.OWNER_SETUP_TOKEN || '').trim(),
  jwtSecret: getJwtSecret(),

  // MongoDB Atlas / MongoDB Connection
  mongodb: {
    uri: process.env.MONGODB_URI || '',
    dbName: process.env.MONGODB_DB_NAME || 'schoolportal',
  },

  // Firebase Admin configuration
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
    privateKey: process.env.FIREBASE_PRIVATE_KEY
      ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
      : '',
    // Optional: path to a service-account JSON instead of individual env vars.
    serviceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '',
    // Public web API key, used only for Firebase-hosted password reset emails.
    webApiKey: process.env.FIREBASE_WEB_API_KEY || '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
    databaseUrl: process.env.FIREBASE_DATABASE_URL || '',
    emulatorHost: process.env.FIRESTORE_EMULATOR_HOST || '',
    // Tests must remain fully offline/deterministic by default.
    allowLiveInTests: process.env.USE_LIVE_FIREBASE_IN_TESTS === 'true',
  },

  // Razorpay Payment Gateway (Test/Live Mode via ENV)
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
    mode: (process.env.RAZORPAY_MODE || 'test').trim().toLowerCase(),
  },

  // Primary email delivery configuration (Resend HTTPS API for production)
  // SMTP below remains optional for local development only when Resend is not configured.
  email: {
    provider: (process.env.EMAIL_PROVIDER || '').trim().toLowerCase(),
    from: (process.env.EMAIL_FROM || '').trim(),
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    resendBaseUrl: (process.env.RESEND_BASE_URL || '').trim(),
    timeoutMs: Number(process.env.EMAIL_TIMEOUT_MS || 15000),
  },

  // Optional SMTP Email configuration for local development only
  smtp: {
    host: (process.env.SMTP_HOST || '').trim(),
    port: Number(process.env.SMTP_PORT || 587),
    secure:
      process.env.SMTP_SECURE !== undefined && process.env.SMTP_SECURE !== ''
        ? String(process.env.SMTP_SECURE).trim().toLowerCase() === 'true'
        : Number(process.env.SMTP_PORT || 587) === 465,
    user: (process.env.SMTP_USER || '').trim(),
    pass: process.env.SMTP_PASS || '',
    // Default SMTP_FROM to SMTP_USER for Gmail compatibility (prevents bounces)
    from: (process.env.SMTP_FROM || process.env.SMTP_USER || 'noreply@schoolportal.local').trim(),
  },

  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  // Frontend base URL for generating reset links, email links, etc.
  // In production, set APP_BASE_URL to your frontend domain (e.g., https://school.example.com)
  // In development, it should match your frontend dev server port
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:5173',
};

module.exports = config;
