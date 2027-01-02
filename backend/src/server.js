const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const config = require('./config/env');
const operations = require('./services/operations');

const { connectMongoDB, getDatabaseStatus, isMongoConnected } = require('./config/database');
const { isUsingLiveFirebase } = require('./config/firebase');
const requestContextMiddleware = require('./middleware/requestContextMiddleware');
const errorHandler = require('./middleware/errorHandler');
const { mongoSanitizeMiddleware } = require('./middleware/sanitizeMiddleware');
const { responseCacheMiddleware, clearCache } = require('./middleware/responseCacheMiddleware');

const registerApiRoutes = require('./routes/registerApiRoutes');

const app = express();

// Only trust proxy headers when explicitly configured; otherwise a client
// could spoof X-Forwarded-For and evade the rate limiters below.
// Default: false (disabled). Set TRUST_PROXY=1 for single proxy, or exact IP CIDR.
app.set('trust proxy', config.trustProxy ?? false);

// Security middleware - Helmet with CSP
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "https://*.razorpay.com", "https://*.firebaseio.com", "wss://*.firebaseio.com"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false, // Required for some Firebase features
  crossOriginResourcePolicy: { policy: 'same-site' },
  dnsPrefetchControl: { allow: false },
  frameguard: { action: 'deny' },
  hidePoweredBy: true,
  hsts: { maxAge: 15552000, includeSubDomains: true, preload: true },
  ieNoOpen: true,
  noSniff: true,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xssFilter: true,
}));

// Fail safe for every API route. Curated public GET handlers below explicitly
// replace this with a short public cache policy; everything else is no-store.
app.use('/api', operations.measure);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// CORS - Fail fast in production if not configured
function normalizeOrigin(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().replace(/^['"]|['"]$/g, '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

const corsOrigins = (config.corsOrigin || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);
if (config.isProduction && corsOrigins.length === 0) {
  throw new Error('[Startup] CORS_ORIGIN must be set to production frontend URL(s) in production');
}
const allowedOrigins = new Set(corsOrigins.length > 0 ? corsOrigins : ['http://localhost:5173']);

// In local development Vite picks the next free port (5173, 5174, ...) when the
// default one is already in use. Those local origins are still the developer's
// own machine; production keeps the exact CORS_ORIGIN allow-list below.
function isLocalDevelopmentOrigin(origin) {
  if (config.isProduction) return false;
  try {
    const url = new URL(origin);
    const isLoopback =
      url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1';
    return isLoopback && (url.protocol === 'http:' || url.protocol === 'https:');
  } catch {
    return false;
  }
}

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, Render health checks, etc.)
    if (!origin) return callback(null, true);
    const normalizedOrigin = normalizeOrigin(origin);
    if (normalizedOrigin && allowedOrigins.has(normalizedOrigin)) {
      // Return the exact request origin so Access-Control-Allow-Origin is
      // always a single explicit value (required when credentials are enabled).
      return callback(null, origin);
    }
    if (isLocalDevelopmentOrigin(origin)) return callback(null, origin);
    const err = new Error(`CORS: Origin ${origin} not allowed`);
    err.statusCode = 403;
    err.errorCode = 'CORS_NOT_ALLOWED';
    return callback(err);
  },
  credentials: true,
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  // Omitted allowedHeaders: cors reflects Access-Control-Request-Headers for
  // allow-listed origins, so custom headers never fail preflight.
  maxAge: 86400, // 24 hours
};

// Handle CORS on every route (including error/404 responses) and short-circuit
// OPTIONS preflight requests for all paths before any other middleware runs.
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// Logging
if (config.nodeEnv !== 'test') {
  // Keep query strings, reset links and identifiers out of request logs.
  morgan.token('route-pattern', req=>req.route?.path || 'unmatched');
  app.use(morgan(':method :route-pattern :status :response-time ms'));
}

// ----- Razorpay webhook raw body capture (must be BEFORE json parser) -----
app.use(
  '/api/webhooks/razorpay',
  express.raw({
    type: 'application/json',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

// Request parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request context (requestId, clientIp, userAgent)
app.use(requestContextMiddleware);

// Deny blocked IPs at the API layer. Static frontend traffic needs an edge WAF.
// Health checks remain available to the hosting platform.
const { isBlocked } = require('./services/ipBlockService');
app.use('/api', async (req, res, next) => {
  if (req.path === '/health' || (config.mongodb.uri && !isMongoConnected())) return next();
  try {
    if (await isBlocked(req.ip)) return res.status(403).json({ success: false, message: 'Access denied.' });
    return next();
  } catch (_) {
    return res.status(503).json({ success: false, message: 'Security service unavailable.' });
  }
});

// MongoDB injection sanitization
app.use(mongoSanitizeMiddleware);

// Rate limiting
const { apiLimiter: limiter, admissionLimiter } = require('./middleware/rateLimiters');
app.use('/api', (req, res, next) => req.path === '/activity/events' ? next() : limiter(req, res, next));

// Root & Health Check (enhanced with service status)
app.get('/api/health', (req, res) => {
  const mongoStatus = getDatabaseStatus();
  const firebaseStatus = isUsingLiveFirebase();
  const razorpayConfigured = require('./services/razorpayService').isRazorpayConfigured();
  // If MongoDB is configured, a failed connection is a real outage: report
  // unhealthy instead of pretending the local JSON store is the database.
  const databaseHealthy = mongoStatus.connected || (!mongoStatus.configured && !config.isProduction);
  const healthy = config.isProduction ? mongoStatus.connected && firebaseStatus : databaseHealthy;

  res.status(healthy ? 200 : 503).json({
    success: healthy,
    status: healthy ? 'healthy' : 'unhealthy',
    timestamp: new Date().toISOString(),
    mode: config.nodeEnv,
    services: {
      mongodb: {
        connected: mongoStatus.connected,
        mode: mongoStatus.mode,
        configured: mongoStatus.configured,
        databaseName: mongoStatus.dbName,
      },
      firebase: {
        initialized: firebaseStatus,
        mode: firebaseStatus ? 'firebase_admin' : 'jwt_fallback',
      },
      razorpay: {
        configured: razorpayConfigured,
        mode: razorpayConfigured ? (config.razorpay.keyId?.startsWith('rzp_live_') ? 'live' : 'test') : 'disabled',
      },
    },
  });
});

// Production safety guard: never silently fall back to local JSON when MongoDB is disconnected.
// The same rule applies in every environment once MONGODB_URI is configured:
// a configured-but-unreachable database must produce a clear error, never
// seeded/sample local data. Local JSON is only used when no URI is configured
// and the environment is not production (zero-setup development and tests).
app.use('/api', (req, res, next) => {
  const requiresMongo = config.isProduction || Boolean(config.mongodb.uri);
  if (requiresMongo && !isMongoConnected()) {
    return res.status(503).json({
      success: false,
      message: config.mongodb.uri
        ? 'Database unavailable: MongoDB is configured but the backend could not connect. No local or sample data will be served. Check MONGODB_URI and the database network access, then restart the backend.'
        : 'Database service unavailable. MongoDB connection is required in production.',
      errorCode: 'MONGODB_UNAVAILABLE',
    });
  }
  return next();
});

// Response caching is restricted to explicit public-read endpoints. Private
// responses must never be cached before authentication/authorization.
const longCacheMiddleware = responseCacheMiddleware({ ttl: 10 * 60 * 1000 });

// Any successful write can change public school content. Invalidate the small
// public cache on mutations; private responses are never entered into it.
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }
  const originalJson = res.json.bind(res);
  res.json = (data) => {
    if (res.statusCode >= 200 && res.statusCode < 400) {
      clearCache();
    }
    return originalJson(data);
  };
  return next();
});

// Only compress curated public responses. Keep private and token responses out.
const compressPublic = require('compression')({ threshold: 2048, level: 3 });
function curatedPublicCache(req, res, next) {
  if (req.method !== 'GET') return next();
  res.set('Cache-Control', 'public, max-age=300');
  return compressPublic(req, res, () => longCacheMiddleware(req, res, next));
}

const capacity = require('./services/loginCapacity');
const authenticated = require('./middleware/authMiddleware');
const { requireAdmin } = require('./middleware/roleMiddleware');
app.get('/api/daily-review', authenticated, requireAdmin, require('./controllers/dailyReview').dailyReview);
app.get('/api/presence', authenticated, requireAdmin, capacity.report);
app.put('/api/presence', authenticated, requireAdmin, capacity.update);
app.get('/api/operations', require('./middleware/authMiddleware'),
  require('./middleware/roleMiddleware').requireSuperAdmin, operations.health);
registerApiRoutes(app, { admissionLimiter, curatedPublicCache });

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'API endpoint not found.'
  });
});

app.use(errorHandler);

const PORT = config.port;

async function startServer() {
  const mongoOk = await connectMongoDB();
  if (mongoOk) {
    console.log('[Startup] MongoDB connected successfully.');
  } else {
    const status = getDatabaseStatus();
    if (config.isProduction) {
      throw new Error(`[Production Startup Blocked] MongoDB connection failed: ${status.lastError || status.mode}. MongoDB connection is required in production. Check your MONGODB_URI credentials in .env and ensure the database user exists in MongoDB Atlas with correct permissions.`);
    }
    if (config.mongodb.uri) {
      console.error('[Startup] MongoDB is configured but the connection failed. Data APIs will return 503 MONGODB_UNAVAILABLE; local JSON fallback is disabled while MONGODB_URI is set. Error:', status.lastError);
    } else {
      console.warn('[Startup] MONGODB_URI is not set; DEVELOPMENT ONLY local JSON store is active.');
    }
  }

  if (config.isProduction && !isUsingLiveFirebase()) {
    throw new Error('[Production Startup Blocked] Firebase Admin SDK credentials are required in production.');
  }

  const server = app.listen(PORT, () => {
    if (mongoOk) {
      require('./services/scheduledBackup').start();
      capacity.start().catch(()=>console.error('[Presence] History unavailable.'));
    }
    console.log(`====================================================`);
    console.log(` SCHOOL PORTAL BACKEND SERVICE ACTIVE`);
    console.log(` Port: ${PORT}`);
    console.log(` Environment: ${config.nodeEnv}`);
    console.log(` MongoDB: ${mongoOk ? 'CONNECTED' : config.mongodb.uri ? 'CONFIGURED BUT UNAVAILABLE' : 'LOCAL FALLBACK (NO URI)'}`);
    console.log(` Firebase: ${isUsingLiveFirebase() ? 'LIVE' : 'JWT FALLBACK'}`);
    console.log(` Razorpay: ${config.razorpay.keyId ? 'CONFIGURED' : 'NOT CONFIGURED'}`);
    console.log(` Health: http://localhost:${PORT}/api/health`);
    console.log(`====================================================`);
  });

  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error(`[Startup] Port ${PORT} is already in use (EADDRINUSE). Another backend instance is already running.`);
      console.error(`[Startup] Find the process using port ${PORT}: netstat -ano | findstr :${PORT}`);
      console.error(`[Startup] Stop the duplicate process safely: taskkill /PID <PID> /F`);
      process.exit(1);
    }
    console.error('[Startup] Server failed to start:', err);
    process.exit(1);
  });

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[Fatal] Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = app;
