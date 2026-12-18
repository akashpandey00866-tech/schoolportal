const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const config = require('./config/env');

// Development mock setup (must be loaded before services that use Razorpay)
if (process.env.NODE_ENV !== 'production') {
  require('./dev-mock-setup');
}

const { connectMongoDB, getDatabaseStatus, isMongoConnected } = require('./config/database');
const { isUsingLiveFirebase } = require('./config/firebase');
const requestContextMiddleware = require('./middleware/requestContextMiddleware');
const { mongoSanitizeMiddleware } = require('./middleware/sanitizeMiddleware');
const { requirePortalAccess } = require('./middleware/portalMiddleware');
const { responseCacheMiddleware, clearCache } = require('./middleware/responseCacheMiddleware');

// Import routes
const authRoutes = require('./routes/authRoutes');
const studentRoutes = require('./routes/studentRoutes');
const teacherRoutes = require('./routes/teacherRoutes');
const classRoutes = require('./routes/classRoutes');
const sectionRoutes = require('./routes/sectionRoutes');
const subjectRoutes = require('./routes/subjectRoutes');
const sessionRoutes = require('./routes/sessionRoutes');
const examRoutes = require('./routes/examRoutes');
const marksRoutes = require('./routes/marksRoutes');
const resultRoutes = require('./routes/resultRoutes');
const promotionRoutes = require('./routes/promotionRoutes');
const userRoutes = require('./routes/userRoutes');
const adminUserRoutes = require('./routes/adminUserRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const auditRoutes = require('./routes/auditRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const photoRoutes = require('./routes/photoRoutes');

// Accounts Department Routes
const accountsDashboardRoutes = require('./routes/accountsDashboardRoutes');
const feeStructureRoutes = require('./routes/feeStructureRoutes');
const studentFeeRoutes = require('./routes/studentFeeRoutes');
const feePaymentRoutes = require('./routes/feePaymentRoutes');
const expenseRoutes = require('./routes/expenseRoutes');
const salaryRoutes = require('./routes/salaryRoutes');
const discountRoutes = require('./routes/discountRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const accountsReportRoutes = require('./routes/accountsReportRoutes');
const razorpayRoutes = require('./routes/razorpayRoutes');
const cacheRoutes = require('./routes/cacheRoutes');
const publicSiteRoutes = require('./routes/publicSiteRoutes');
const publicAnnouncementRoutes = require('./routes/publicAnnouncementRoutes');
const publicContentRoutes = require('./routes/publicContentRoutes');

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
  app.use(morgan('dev'));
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

// MongoDB injection sanitization
app.use(mongoSanitizeMiddleware);

// Rate limiting
const { apiLimiter: limiter, admissionLimiter } = require('./middleware/rateLimiters');
app.use('/api', limiter);

// Root & Health Check (enhanced with service status)
app.get('/api/health', (req, res) => {
  const mongoStatus = getDatabaseStatus();
  const firebaseStatus = isUsingLiveFirebase();
  const razorpayConfigured = Boolean(config.razorpay.keyId && config.razorpay.keySecret);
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

// Fail safe for every API route. Curated public GET handlers below explicitly
// replace this with a short public cache policy; everything else is no-store.
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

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

function curatedPublicCache(req, res, next) {
  if (req.method !== 'GET') return next();
  res.set('Cache-Control', 'public, max-age=300');
  return longCacheMiddleware(req, res, next);
}

// API Routes
app.use('/api/auth', authRoutes);
// Only curated school identity, active class choices, and admission enquiries
// are public. All operational ERP routes below remain authenticated.
app.use(
  '/api/public',
  (req, res, next) => (req.path === '/admissions' ? admissionLimiter(req, res, next) : next()),
  curatedPublicCache,
  publicSiteRoutes
);
app.use(
  '/api/public-content',
  (req, res, next) => {
    const isPublicRead = req.method === 'GET' && (req.path === '/' || req.path === '/announcements');
    return isPublicRead ? curatedPublicCache(req, res, next) : next();
  },
  publicAnnouncementRoutes,
  publicContentRoutes
);

// Academic Routes - shared between admin and teacher portals (role middleware handles scoping)
app.use('/api/students', studentRoutes);
app.use('/api/teachers', teacherRoutes);
app.use('/api/classes', classRoutes);
app.use('/api/sections', sectionRoutes);
app.use('/api/subjects', subjectRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/examinations', examRoutes);
app.use('/api/marks', marksRoutes);
app.use('/api/results', resultRoutes);
app.use('/api/promotions', promotionRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin/users', adminUserRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/photo', photoRoutes);

// Accounts Department API Routes
// Portal middleware applied at route level (after authenticate)
app.use('/api/accounts/dashboard', accountsDashboardRoutes);
app.use('/api/accounts/fee-structures', feeStructureRoutes);
app.use('/api/accounts/expenses', expenseRoutes);
app.use('/api/accounts/salaries', salaryRoutes);
app.use('/api/accounts/discounts', discountRoutes);
app.use('/api/accounts/transactions', transactionRoutes);
app.use('/api/accounts/reports', accountsReportRoutes);

// Student-facing accounts routes - accessible to students with ownership checks
app.use('/api/accounts/student-fees', studentFeeRoutes);
app.use('/api/accounts/fee-payments', feePaymentRoutes);
app.use('/api/accounts/razorpay', razorpayRoutes);

// Result Publication Portal Routes - exclusive to admin/super_admin (portal middleware enforces)
app.use('/api/publication', requirePortalAccess('result_publication'), notificationRoutes);

// Cache Management Routes (super_admin only)
app.use('/api/cache', cacheRoutes);

// Razorpay Webhook (uses raw body captured above)
const { handleWebhook } = require('./controllers/razorpayController');
app.post('/api/webhooks/razorpay', handleWebhook);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint not found: ${req.method} ${req.originalUrl}`
  });
});

// Centralized Error Handler
app.use((err, req, res, next) => {
  console.error('[Unhandled Error]:', err.message || err);
  if (config.nodeEnv === 'development') {
    console.error(err.stack);
  }
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    success: false,
    message: config.isProduction ? 'Internal Server Error' : (err.message || 'Internal Server Error'),
    errorCode: err.errorCode || undefined
    // Stack traces are never returned to clients - logged server-side only
  });
});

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
    console.log(`====================================================`);
    console.log(` SCHOOL PORTAL BACKEND SERVICE ACTIVE`);
    console.log(` Port: ${PORT}`);
    console.log(` Owner / Super Admin: ${config.ownerEmail}`);
    console.log(` Environment: ${config.nodeEnv}`);
    console.log(` MongoDB: ${mongoOk ? 'CONNECTED' : config.mongodb.uri ? 'CONFIGURED BUT UNAVAILABLE' : 'LOCAL FALLBACK (NO URI)'}`);
    if (mongoOk) {
      console.log(` Database: ${config.mongodb.dbName}`);
    }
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
