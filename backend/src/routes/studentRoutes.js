const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const studentController = require('../controllers/studentController');
const studentFeeController = require('../controllers/studentFeeController');
const feePaymentController = require('../controllers/feePaymentController');
const razorpayController = require('../controllers/razorpayController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireRoles } = require('../middleware/roleMiddleware');

const createStudentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many student admission requests. Please try again later.',
    errorCode: 'RATE_LIMITED',
  },
});

router.use(authenticate);

// View students: Admin, Teachers (scoped to assigned classes) - Accounts users excluded
router.get('/', requireRoles('super_admin', 'admin', 'teacher'), studentController.getStudents);
router.get('/:id', studentController.getStudentById);

// Admin only actions
router.post('/', requireAdmin, createStudentLimiter, studentController.createStudent);
router.patch('/:id', requireAdmin, studentController.updateStudent);
router.delete('/:id', requireAdmin, studentController.deleteStudent);

// ===========================
// Student Portal - Self Service Fee & Payment Access
// These endpoints allow students to view ONLY their own financial records
// ===========================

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
