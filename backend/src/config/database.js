const mongoose = require('mongoose');
const config = require('./env');

let connectionState = {
  connected: false,
  mode: 'unconfigured', // 'mongodb' | 'disconnected' | 'unconfigured'
  lastError: null,
};
let listenersAttached = false;

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    connectionState = { connected: true, mode: 'mongodb', lastError: null };
  });

  mongoose.connection.on('reconnected', () => {
    connectionState = { connected: true, mode: 'mongodb', lastError: null };
    console.log(`[MongoDB] Reconnected to database: ${config.mongodb.dbName}`);
  });

  mongoose.connection.on('disconnected', () => {
    connectionState.connected = false;
    connectionState.mode = config.mongodb.uri ? 'disconnected' : 'unconfigured';
  });

  mongoose.connection.on('error', (err) => {
    connectionState.connected = false;
    connectionState.mode = config.mongodb.uri ? 'disconnected' : 'unconfigured';
    connectionState.lastError = err?.message || 'MongoDB connection error';
    console.error('[MongoDB] Connection error:', connectionState.lastError);
  });
}

// Share only simultaneous attempts to open the configured pool. Explicit
// overrides still go through the isolated test database checks below.
let openingPool;
function connectMongoDB(uriOverride = null) {
  if (uriOverride) return openMongoDB(uriOverride);
  if (!openingPool) {
    openingPool = openMongoDB().finally(() => { openingPool = undefined; });
  }
  return openingPool;
}

async function openMongoDB(uriOverride = null) {
  const uri = uriOverride || config.mongodb.uri;
  if (!uri) {
    connectionState = {
      connected: false,
      mode: 'unconfigured',
      lastError: 'MONGODB_URI is not configured in environment.',
    };
    return false;
  }

  // Test suites clear collections. Never let them connect to a remote server or
  // a database whose name does not clearly identify it as disposable.
  if (process.env.NODE_ENV === 'test') {
    let local = false;
    try {
      const parsed = new URL(uri);
      local = parsed.protocol === 'mongodb:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
    } catch (_) {
      local = false;
    }
    if (!local || !/^schoolportal_test(?:_|$)/.test(config.mongodb.dbName || '')) {
      connectionState = { connected: false, mode: 'disconnected', lastError: 'Tests require a local MongoDB server and a schoolportal_test database.' };
      return false;
    }
  }

  attachConnectionListeners();

  try {
    if (mongoose.connection.readyState === 1) {
      connectionState = { connected: true, mode: 'mongodb', lastError: null };
      return true;
    }

    await mongoose.connect(uri, {
      dbName: config.mongodb.dbName,
      serverSelectionTimeoutMS: 8000,
    });

    connectionState = {
      connected: true,
      mode: 'mongodb',
      lastError: null,
    };
    console.log(`[MongoDB] Connected to database: ${mongoose.connection.db?.databaseName || config.mongodb.dbName}`);
    return true;
  } catch (err) {
    connectionState = {
      connected: false,
      mode: 'disconnected',
      lastError: err.message,
    };
    console.error('[MongoDB] Connection failed:', err.message);
    return false;
  }
}

async function disconnectMongoDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  connectionState.connected = false;
  connectionState.mode = config.mongodb.uri ? 'disconnected' : 'unconfigured';
}

function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}

function getDatabaseStatus() {
  return {
    connected: isMongoConnected(),
    readyState: mongoose.connection.readyState,
    mode: isMongoConnected() ? 'mongodb' : connectionState.mode,
    dbName: isMongoConnected() ? config.mongodb.dbName : null,
    configured: Boolean(config.mongodb.uri),
    lastError: connectionState.lastError,
  };
}

/**
 * Helper to execute multi-document atomic operations using Mongoose ClientSession
 * when backed by a MongoDB replica set / Atlas, falling back cleanly if standalone.
 */
async function withMongoTransaction(workFn, { requireTransaction = false } = {}) {
  if (!isMongoConnected()) {
    throw new Error('MongoDB is not connected.');
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await workFn(session);
    });
    return result;
  } catch (err) {
    // Standalone MongoDB instances do not support replica-set transactions
    if (
      err.message &&
      (err.message.includes('Transaction numbers are only allowed on a replica set member') ||
        err.message.includes('transactions are not supported'))
    ) {
      if (requireTransaction) {
        const unavailable = new Error('Payment settlement requires MongoDB transactions.');
        unavailable.statusCode = 503;
        unavailable.errorCode = 'PAYMENT_TRANSACTION_UNAVAILABLE';
        throw unavailable;
      }
      return workFn(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession();
    }
  }
}

module.exports = {
  connectMongoDB,
  disconnectMongoDB,
  isMongoConnected,
  getDatabaseStatus,
  withMongoTransaction,
};
