const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

if (isProduction && !process.env.JWT_SECRET && !(process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY)) {
  console.warn('[Config] Production security warning: Firebase Admin credentials or JWT_SECRET must be set.');
}

function parseTrustProxy(value) {
  if (value === undefined || value === '') return false;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  if (/^\d+$/.test(normalized)) return Number(normalized);
  return String(value).trim();
}

const config = {
  port: Number(process.env.PORT || 5000),
  nodeEnv,
  isProduction,
  // Only enable when the app is actually behind a trusted reverse proxy.
  // Leaving this off in dev prevents X-Forwarded-For spoofing from bypassing rate limits.
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  ownerEmail: (process.env.OWNER_EMAIL || 'akashpandey00866@gmail.com').toLowerCase().trim(),
  jwtSecret: process.env.JWT_SECRET || (nodeEnv === 'test' ? 'test-only-ephemeral-secret' : ''),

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
    mode: (process.env.RAZORPAY_MODE || 'test').toLowerCase(),
  },

  // Optional SMTP Email configuration for account invitations
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'noreply@schoolportal.local',
  },

  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:5173',
};

module.exports = config;
