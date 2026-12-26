// Central registration for existing API routes. Order is significant.
const { requirePortalAccess } = require('../middleware/portalMiddleware');
// Import routes
const authRoutes = require('./authRoutes');
const studentRoutes = require('./studentRoutes');
const teacherRoutes = require('./teacherRoutes');
const classRoutes = require('./classRoutes');
const sectionRoutes = require('./sectionRoutes');
const subjectRoutes = require('./subjectRoutes');
const sessionRoutes = require('./sessionRoutes');
const examRoutes = require('./examRoutes');
const marksRoutes = require('./marksRoutes');
const resultRoutes = require('./resultRoutes');
const promotionRoutes = require('./promotionRoutes');
const userRoutes = require('./userRoutes');
const adminUserRoutes = require('./adminUserRoutes');
const settingsRoutes = require('./settingsRoutes');
const auditRoutes = require('./auditRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const attendanceRoutes = require('./attendanceRoutes');
const notificationRoutes = require('./notificationRoutes');
const photoRoutes = require('./photoRoutes');

// Accounts Department Routes
const accountsDashboardRoutes = require('./accountsDashboardRoutes');
const feeStructureRoutes = require('./feeStructureRoutes');
const studentFeeRoutes = require('./studentFeeRoutes');
const feePaymentRoutes = require('./feePaymentRoutes');
const expenseRoutes = require('./expenseRoutes');
const salaryRoutes = require('./salaryRoutes');
const discountRoutes = require('./discountRoutes');
const transactionRoutes = require('./transactionRoutes');
const accountsReportRoutes = require('./accountsReportRoutes');
const razorpayRoutes = require('./razorpayRoutes');
const cacheRoutes = require('./cacheRoutes');
const activityRoutes = require('./activityRoutes');
const publicSiteRoutes = require('./publicSiteRoutes');
const publicAnnouncementRoutes = require('./publicAnnouncementRoutes');
const publicContentRoutes = require('./publicContentRoutes');


function registerApiRoutes(app, { admissionLimiter, curatedPublicCache }) {
  // API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/activity', activityRoutes);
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
  const { handleWebhook } = require('../controllers/razorpayController');
  app.post('/api/webhooks/razorpay', handleWebhook);

}

module.exports = registerApiRoutes;
