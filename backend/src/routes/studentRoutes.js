const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const studentFeeController = require('../controllers/studentFeeController');
const feePaymentController = require('../controllers/feePaymentController');
const razorpayController = require('../controllers/razorpayController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireRoles, requireStudentOrAccounts } = require('../middleware/roleMiddleware');
const { studentCreationLimiter: createStudentLimiter } = require('../middleware/rateLimiters');

router.use(authenticate);

// Student self-service profile (must be mounted before /:id)
router.get('/me', requireStudentOrAccounts, studentController.getMyProfile);

// View students: Admin, Teachers (scoped to assigned classes) - Accounts users excluded
router.get('/', requireRoles('super_admin', 'admin', 'teacher'), studentController.getStudents);
router.get('/:id', requireRoles('admin', 'teacher', 'student'), studentController.getStudentById);

// Admin only actions
router.post('/', requireAdmin, createStudentLimiter, studentController.createStudent);
router.patch('/:id', requireAdmin, studentController.updateStudent);
router.delete('/:id', requireAdmin, studentController.deleteStudent);

// ===========================
// Student Portal - Self Service Fee & Payment Access
// These endpoints allow students to view ONLY their own financial records
// ===========================

// Match the primary accounts routes: teachers and unrelated roles must not use
// these aliases to bypass financial role checks. Student ownership is still
// enforced by each controller.
router.use('/me', requireStudentOrAccounts);

// Student fee records (own only)
router.get('/me/fees', studentFeeController.getStudentFees);
router.get('/me/fees/:id', studentFeeController.getStudentFeeById);

// Student payment history (own only)
router.get('/me/payments', feePaymentController.getAllFeePayments);
router.get('/me/payments/:id', feePaymentController.getFeePaymentById);
router.get('/me/receipts/:receiptNumber', feePaymentController.getReceiptByNumber);

// Razorpay online payment (own fees only)
router.get('/me/razorpay/config', razorpayController.getRazorpayConfigStatus);
router.post('/me/razorpay/orders', razorpayController.createOrder);
router.post('/me/razorpay/verify', razorpayController.verifyCheckoutPayment);

module.exports = router;
