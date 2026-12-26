/* eslint-disable no-console */
/**
 * Read-only deployment configuration verification.
 *
 * Usage:
 *   npm run verify:config
 *
 * This script NEVER prints environment values, connection strings, keys or
 * email addresses. It only reports presence flags, the effective email
 * provider, MongoDB connectivity/collections/index coverage, and Firebase
 * Admin initialization status.
 *
 * It is read-only: Mongoose autoIndex/strictQuery are set so no collections or
 * indexes are created, modified or dropped.
 */
const mongoose = require('mongoose');

mongoose.set('autoIndex', false);
mongoose.set('strictQuery', true);

function redactSecrets(text) {
  return String(text || '')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"']+/gi, '[redacted-mongodb-uri]')
    .replace(/-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/g, '[redacted-key]')
    .replace(/(key=)[^&\s]+/gi, '$1[redacted]');
}

function isSet(name) {
  return Boolean(String(process.env[name] || '').trim());
}

async function main() {
  let config;
  try {
    config = require('../src/config/env');
  } catch (err) {
    console.log(
      'DEPLOYMENT_CONFIG_REPORT ' +
        JSON.stringify(
          {
            ok: false,
            stage: 'config-load',
            error: redactSecrets(err && err.message),
          },
          null,
          2
        )
    );
    process.exitCode = 1;
    return;
  }

  const report = {
    ok: true,
    nodeEnv: config.nodeEnv,
    isProduction: config.isProduction,
    envPresence: {
      server: {
        NODE_ENV: isSet('NODE_ENV'),
        PORT: isSet('PORT'),
        TRUST_PROXY: isSet('TRUST_PROXY'),
        OWNER_EMAIL: isSet('OWNER_EMAIL'),
        OWNER_SETUP_TOKEN: isSet('OWNER_SETUP_TOKEN'),
        JWT_SECRET: isSet('JWT_SECRET'),
        CORS_ORIGIN: isSet('CORS_ORIGIN'),
        APP_BASE_URL: isSet('APP_BASE_URL'),
        ACTIVITY_TRACKING_ENABLED: isSet('ACTIVITY_TRACKING_ENABLED'),
      },
      mongodb: {
        MONGODB_URI: isSet('MONGODB_URI'),
        MONGODB_DB_NAME: isSet('MONGODB_DB_NAME'),
      },
      firebaseAdmin: {
        FIREBASE_PROJECT_ID: isSet('FIREBASE_PROJECT_ID'),
        FIREBASE_CLIENT_EMAIL: isSet('FIREBASE_CLIENT_EMAIL'),
        FIREBASE_PRIVATE_KEY: isSet('FIREBASE_PRIVATE_KEY'),
        FIREBASE_SERVICE_ACCOUNT_PATH: isSet('FIREBASE_SERVICE_ACCOUNT_PATH'),
        FIREBASE_STORAGE_BUCKET: isSet('FIREBASE_STORAGE_BUCKET'),
        FIREBASE_WEB_API_KEY: isSet('FIREBASE_WEB_API_KEY'),
      },
      email: {
        EMAIL_PROVIDER: isSet('EMAIL_PROVIDER'),
        BREVO_API_KEY: isSet('BREVO_API_KEY'),
        RESEND_API_KEY: isSet('RESEND_API_KEY'),
        EMAIL_FROM: isSet('EMAIL_FROM'),
        EMAIL_TIMEOUT_MS: isSet('EMAIL_TIMEOUT_MS'),
        RESEND_BASE_URL: isSet('RESEND_BASE_URL'),
        SMTP_HOST: isSet('SMTP_HOST'),
        SMTP_PORT: isSet('SMTP_PORT'),
        SMTP_SECURE: isSet('SMTP_SECURE'),
        SMTP_USER: isSet('SMTP_USER'),
        SMTP_PASS: isSet('SMTP_PASS'),
        SMTP_FROM: isSet('SMTP_FROM'),
      },
      razorpay: {
        RAZORPAY_MODE: isSet('RAZORPAY_MODE'),
        RAZORPAY_KEY_ID: isSet('RAZORPAY_KEY_ID'),
        RAZORPAY_KEY_SECRET: isSet('RAZORPAY_KEY_SECRET'),
        RAZORPAY_WEBHOOK_SECRET: isSet('RAZORPAY_WEBHOOK_SECRET'),
      },
    },
    email: null,
    firebase: null,
    mongodb: null,
    production: null,
    warnings: [],
  };

  const explicitProvider = String(config.email.provider || '').trim().toLowerCase();
  const smtpComplete = Boolean(
    config.smtp.host &&
      config.smtp.user &&
      config.smtp.pass &&
      Number.isFinite(config.smtp.port) &&
      config.smtp.port > 0
  );
  const brevoConfigured = Boolean(isSet('BREVO_API_KEY') && config.email.from);
  const resendConfigured = Boolean(config.email.resendApiKey && config.email.from);
  let effectiveProvider;
  if (config.isProduction) effectiveProvider = explicitProvider === 'brevo' && isSet('BREVO_API_KEY') ? 'brevo' : 'resend';
  else if (explicitProvider === 'brevo') effectiveProvider = 'brevo';
  else if (explicitProvider === 'resend') effectiveProvider = 'resend';
  else if (explicitProvider === 'smtp') effectiveProvider = 'smtp';
  else if (smtpComplete) effectiveProvider = 'smtp';
  else if (brevoConfigured) effectiveProvider = 'brevo';
  else effectiveProvider = resendConfigured ? 'resend' : 'smtp';

  report.email = {
    explicitProvider: explicitProvider || 'unset',
    brevoConfigured,
    resendConfigured,
    smtpComplete,
    effectiveDeliveryProvider: effectiveProvider,
    // Production uses Brevo or Resend HTTPS; SMTP_* values are ignored there.
    renderFreeSmtpBlockedRisk: null,
  };
  if (config.isProduction && smtpComplete) {
    report.warnings.push('PRODUCTION_IGNORES_SMTP_USE_RESEND');
  }

  // Firebase Admin initialization status (no values logged by this script).
  const {
    isUsingLiveFirebase,
    getFirebaseInitError,
  } = require('../src/config/firebase');
  report.firebase = {
    adminInitialized: Boolean(isUsingLiveFirebase()),
    initError: Boolean(getFirebaseInitError()),
  };
  if (!report.firebase.adminInitialized) {
    report.warnings.push('FIREBASE_ADMIN_NOT_INITIALIZED');
  }

  // Production readiness checks mirroring config/env.js and server.js.
  const missingForProduction = [];
  if (!isSet('JWT_SECRET') && !(isSet('FIREBASE_PROJECT_ID') && isSet('FIREBASE_PRIVATE_KEY'))) {
    missingForProduction.push('JWT_SECRET (or FIREBASE_PROJECT_ID + FIREBASE_PRIVATE_KEY)');
  }
  if (!isSet('CORS_ORIGIN')) missingForProduction.push('CORS_ORIGIN');
  else {
    const origins = String(process.env.CORS_ORIGIN).split(',').map((value) => value.trim()).filter(Boolean);
    if (!origins.length || origins.some((origin) => {
      try { return new URL(origin).protocol !== 'https:'; } catch (_) { return true; }
    })) missingForProduction.push('CORS_ORIGIN must contain only valid HTTPS origins');
  }
  if (!isSet('OWNER_EMAIL')) missingForProduction.push('OWNER_EMAIL');
  if (!isSet('APP_BASE_URL')) missingForProduction.push('APP_BASE_URL');
  else {
    try {
      if (new URL(config.appBaseUrl).protocol !== 'https:') missingForProduction.push('APP_BASE_URL must use HTTPS');
    } catch (_) {
      missingForProduction.push('APP_BASE_URL must be a valid HTTPS URL');
    }
  }
  if (effectiveProvider === 'brevo' && !brevoConfigured) missingForProduction.push('BREVO_API_KEY + EMAIL_FROM');
  if (effectiveProvider === 'resend' && !resendConfigured) missingForProduction.push('RESEND_API_KEY + EMAIL_FROM');
  if (!isSet('MONGODB_URI')) missingForProduction.push('MONGODB_URI');
  if (String(config.razorpay.mode) === 'live' && (!isSet('RAZORPAY_KEY_ID') || !isSet('RAZORPAY_KEY_SECRET'))) {
    missingForProduction.push('RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET (RAZORPAY_MODE=live)');
  }
  if (String(config.razorpay.mode) === 'live' && !isSet('RAZORPAY_WEBHOOK_SECRET')) {
    missingForProduction.push('RAZORPAY_WEBHOOK_SECRET (RAZORPAY_MODE=live)');
  }
  if (!['test', 'live'].includes(config.razorpay.mode)) missingForProduction.push('RAZORPAY_MODE must be test or live');
  if (/staging|stage|test/i.test(config.mongodb.dbName)) report.warnings.push('DATABASE_NAME_LOOKS_NON_PRODUCTION_VERIFY_TARGET');
  if (
    !isSet('FIREBASE_SERVICE_ACCOUNT_PATH') &&
    (!isSet('FIREBASE_PROJECT_ID') || !isSet('FIREBASE_CLIENT_EMAIL') || !isSet('FIREBASE_PRIVATE_KEY'))
  ) {
    missingForProduction.push('FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY');
  }
  if (!report.firebase.adminInitialized) {
    missingForProduction.push('Live Firebase Admin initialization (required to start in production)');
  }
  report.production = {
    missingRequired: missingForProduction,
    ready: missingForProduction.length === 0,
  };

  if (config.isProduction) {
    if (missingForProduction.length > 0) {
      report.warnings.push('PRODUCTION_STARTUP_REQUIREMENTS_MISSING');
    }
  }

  // Read-only MongoDB inventory and index coverage check.
  if (!config.mongodb.uri) {
    report.mongodb = { configured: false, connected: false, skipped: true };
    if (config.isProduction) {
      report.warnings.push('MONGODB_URI_MISSING');
    }
  } else {
    const {
      connectMongoDB,
      disconnectMongoDB,
      isMongoConnected,
    } = require('../src/config/database');
    const Attendance = require('../src/models/Attendance');
    const Section = require('../src/models/Section');
    const Marks = require('../src/models/Marks');
    const { User } = require('../src/models/User');
    const AuditLog = require('../src/models/AuditLog');
    const NotificationRead = require('../src/models/NotificationRead');
    const ActivityEvent = require('../src/models/ActivityEvent');

    const mongo = {
      configured: true,
      connected: false,
      dbName: config.mongodb.dbName,
      collections: [],
      collectionCount: 0,
      coreCollections: {},
      missingCoreCollections: [],
      indexes: {},
      missingIndexes: [],
    };

    try {
      const connected = await connectMongoDB();
      if (!connected || !isMongoConnected()) {
        mongo.connected = false;
        mongo.errorCategory = 'CONNECTION_FAILED';
        report.warnings.push('MONGODB_CONNECTION_FAILED');
      } else {
        mongo.connected = true;
        const db = mongoose.connection.db;
        const all = await db.listCollections().toArray();
        const names = all.map((entry) => entry.name).sort();
        mongo.collectionCount = names.length;
        mongo.collections = names;

        const core = [
          'users',
          'teachers',
          'students',
          'classes',
          'sections',
          'subjects',
          'academicsessions',
          'marks',
          'attendances',
          'auditlogs',
          'results',
          'schoolsettings',
        ];
        for (const name of core) {
          const exists = names.includes(name);
          mongo.coreCollections[name] = exists;
          if (!exists) mongo.missingCoreCollections.push(name);
        }
        if (mongo.missingCoreCollections.length > 0) {
          report.warnings.push('MONGODB_CORE_COLLECTIONS_MISSING');
        }

        const models = {
          users: User,
          sections: Section,
          marks: Marks,
          attendances: Attendance,
          auditlogs: AuditLog,
          notificationreads: NotificationRead,
          ...(process.env.ACTIVITY_TRACKING_ENABLED === 'true' ? { activityevents: ActivityEvent } : {}),
        };
        for (const [key, Model] of Object.entries(models)) {
          const collectionName = Model.collection.collectionName;
          if (!names.includes(collectionName)) {
            mongo.indexes[key] = {
              collection: collectionName,
              exists: false,
              expectedIndexCount: Model.schema.indexes().length,
              missing: [],
            };
            if (key === 'notificationreads') {
              mongo.missingIndexes.push({ collection: collectionName, key: { notificationId: 1, userId: 1 }, unique: true, reason: 'collection_missing' });
            }
            if (key === 'activityevents') {
              mongo.missingIndexes.push({ collection: collectionName, key: { expiresAt: 1 }, expireAfterSeconds: 0, reason: 'collection_missing' });
            }
            continue;
          }
          const existing = await db.collection(collectionName).indexes();
          const missing = [];
          for (const [keySpec, options] of Model.schema.indexes()) {
            const opt = options || {};
            const matching = existing.find((idx) => JSON.stringify(idx.key) === JSON.stringify(keySpec) &&
              (!opt.unique || idx.unique === true) && (!opt.sparse || idx.sparse === true) &&
              (opt.expireAfterSeconds === undefined || idx.expireAfterSeconds === opt.expireAfterSeconds));
            if (!matching) {
              missing.push({
                key: keySpec,
                name: opt.name || null,
                unique: Boolean(opt.unique),
                sparse: Boolean(opt.sparse),
              });
            }
          }
          mongo.indexes[key] = {
            collection: collectionName,
            exists: true,
            existingIndexCount: existing.length,
            expectedIndexCount: Model.schema.indexes().length,
            missing,
          };
          for (const item of missing) {
            mongo.missingIndexes.push({ collection: collectionName, ...item });
          }
        }
        if (mongo.missingIndexes.length > 0) {
          report.warnings.push('MONGODB_INDEXES_MISSING');
        }
      }
    } catch (err) {
      mongo.connected = false;
      mongo.errorCategory = 'CONNECTION_ERROR';
      report.warnings.push('MONGODB_CONNECTION_FAILED');
    } finally {
      if (isMongoConnected()) {
        await disconnectMongoDB().catch(() => {});
      }
    }
    report.mongodb = mongo;
  }

  if (config.isProduction) {
    report.ok = Boolean(
      report.production.ready &&
        report.mongodb &&
        report.mongodb.connected &&
        report.mongodb.missingCoreCollections.length === 0 &&
        report.mongodb.missingIndexes.length === 0
    );
  } else {
    report.ok = Boolean(
      !report.mongodb ||
        !report.mongodb.configured ||
        (report.mongodb.connected &&
          report.mongodb.missingCoreCollections.length === 0 &&
          report.mongodb.missingIndexes.length === 0)
    );
  }

  console.log('DEPLOYMENT_CONFIG_REPORT ' + JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}

main().catch((err) => {
  console.log(
    'DEPLOYMENT_CONFIG_REPORT ' +
      JSON.stringify(
        {
          ok: false,
          stage: 'unexpected',
          errorName: err && err.name,
          error: redactSecrets(err && err.message),
        },
        null,
        2
      )
  );
  process.exitCode = 1;
});
