const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireStudentOrAccounts, requireSensitiveFinance } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const razorpayController = require('../controllers/razorpayController');

router.use(authenticate, requirePortalAccess('accounts'));

router.get('/config', requireStudentOrAccounts, razorpayController.getRazorpayConfigStatus);
router.post('/orders', requireStudentOrAccounts, razorpayController.createOrder);
router.post('/verify', requireStudentOrAccounts, razorpayController.verifyCheckoutPayment);
router.post('/refund/:paymentId', requireSensitiveFinance, razorpayController.processRefund);

module.exports = router;
