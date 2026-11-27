const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireStudentOrAccounts, requireSensitiveFinance } = require('../middleware/roleMiddleware');
const razorpayController = require('../controllers/razorpayController');

router.get('/config', authenticate, requireStudentOrAccounts, razorpayController.getRazorpayConfigStatus);
router.post('/orders', authenticate, requireStudentOrAccounts, razorpayController.createOrder);
router.post('/verify', authenticate, requireStudentOrAccounts, razorpayController.verifyCheckoutPayment);
router.post('/refund/:paymentId', authenticate, requireSensitiveFinance, razorpayController.processRefund);

module.exports = router;
