const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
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
const corsOrigins = (config.corsOrigin || '').split(',').map(o => o.trim()).filter(Boolean);
if (config.isProduction && corsOrigins.length === 0) {
  throw new Error('[Startup] CORS_ORIGIN must be set to production frontend URL(s) in production');
}
const allowedOrigins = corsOrigins.length > 0 ? corsOrigins : ['http://localhost:5173'];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, Render health checks, etc.)
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    const err = new Error(`CORS: Origin ${origin} not allowed`);
    err.statusCode = 403;
    err.errorCode = 'CORS_NOT_ALLOWED';
    return callback(err);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Idempotency-Key'],
  maxAge: 86400, // 24 hours
};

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
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests from this IP, please try again later.' }
});
app.use('/api', limiter);

// Root & Health Check (enhanced with service status)
app.get('/api/health', (req, res) => {
  const mongoStatus = getDatabaseStatus();
  const firebaseStatus = isUsingLiveFirebase();
  const razorpayConfigured = Boolean(config.razorpay.keyId && config.razorpay.keySecret);
  const healthy = config.isProduction ? mongoStatus.connected && firebaseStatus : true;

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

// Production safety guard: never silently fall back to local JSON when MongoDB is disconnected
app.use('/api', (req, res, next) => {
  if (config.isProduction && !isMongoConnected()) {
    return res.status(503).json({
      success: false,
      message: 'Database service unavailable. MongoDB connection is required in production.',
      errorCode: 'MONGODB_UNAVAILABLE',
    });
  }
  return next();
});

// API Routes
app.use('/api/auth', authRoutes);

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
    console.warn('[Startup] MongoDB connection failed:', status.lastError);
    console.warn('[Startup] DEVELOPMENT ONLY: Falling back to local JSON store.');
  }

  if (config.isProduction && !isUsingLiveFirebase()) {
    throw new Error('[Production Startup Blocked] Firebase Admin SDK credentials are required in production.');
  }

  app.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(` SCHOOL PORTAL BACKEND SERVICE ACTIVE`);
    console.log(` Port: ${PORT}`);
    console.log(` Owner / Super Admin: ${config.ownerEmail}`);
    console.log(` Environment: ${config.nodeEnv}`);
    console.log(` MongoDB: ${mongoOk ? 'CONNECTED' : 'LOCAL FALLBACK'}`);
    console.log(` Firebase: ${isUsingLiveFirebase() ? 'LIVE' : 'JWT FALLBACK'}`);
    console.log(` Razorpay: ${config.razorpay.keyId ? 'CONFIGURED' : 'NOT CONFIGURED'}`);
    console.log(` Health: http://localhost:${PORT}/api/health`);
    console.log(`====================================================`);
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[Fatal] Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = app;
