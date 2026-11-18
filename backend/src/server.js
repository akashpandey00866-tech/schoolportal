const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const config = require('./config/env');

// Import routes
const authRoutes = require('./routes/authRoutes');
const studentRoutes = require('./routes/studentRoutes');
const teacherRoutes = require('./routes/teacherRoutes');
const classRoutes = require('./routes/classRoutes');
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

const app = express();

// Security middleware
app.use(helmet());
app.use(cors({
  origin: '*',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

// Logging
if (config.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

// Request parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // limit each IP to 1000 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests from this IP, please try again later.' }
});
app.use('/api', limiter);

// Root & Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
    primaryOwner: config.ownerEmail,
    mode: process.env.NODE_ENV || 'development'
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/teachers', teacherRoutes);
app.use('/api/classes', classRoutes);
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

// Accounts Department API Routes
app.use('/api/accounts/dashboard', accountsDashboardRoutes);
app.use('/api/accounts/fee-structures', feeStructureRoutes);
app.use('/api/accounts/student-fees', studentFeeRoutes);
app.use('/api/accounts/fee-payments', feePaymentRoutes);
app.use('/api/accounts/expenses', expenseRoutes);
app.use('/api/accounts/salaries', salaryRoutes);
app.use('/api/accounts/discounts', discountRoutes);
app.use('/api/accounts/transactions', transactionRoutes);
app.use('/api/accounts/reports', accountsReportRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint not found: ${req.method} ${req.originalUrl}`
  });
});

// Centralized Error Handler
app.use((err, req, res, next) => {
  console.error('[Unhandled Error]:', err);
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    success: false,
    message: err.message || 'Internal Server Error',
    stack: config.nodeEnv === 'development' ? err.stack : undefined
  });
});

const PORT = config.port;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(` SCHOOL PORTAL BACKEND SERVICE ACTIVE`);
    console.log(` Port: ${PORT}`);
    console.log(` Owner / Super Admin: ${config.ownerEmail}`);
    console.log(` Environment: ${config.nodeEnv}`);
    console.log(` Health: http://localhost:${PORT}/api/health`);
    console.log(`====================================================`);
  });
}

module.exports = app;
