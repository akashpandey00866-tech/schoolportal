const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess, requireAccountsStaff, requireSensitiveFinance } = require('../middleware/roleMiddleware');
const {
  processFeePayment,
  getAllFeePayments,
  getFeePaymentById,
  getReceiptByNumber,
  cancelPayment
} = require('../controllers/feePaymentController');

router.get('/', authenticate, requireAccountsAccess, getAllFeePayments);
router.get('/receipt/:receiptNumber', authenticate, requireAccountsAccess, getReceiptByNumber);
router.get('/:id', authenticate, requireAccountsAccess, getFeePaymentById);
router.post('/', authenticate, requireAccountsStaff, processFeePayment);
router.post('/:id/cancel', authenticate, requireSensitiveFinance, cancelPayment);

module.exports = router;

