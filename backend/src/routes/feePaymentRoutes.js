const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireStudentOrAccounts, requireAccountsStaff, requireSensitiveFinance } = require('../middleware/roleMiddleware');
const {
  processFeePayment,
  getAllFeePayments,
  getFeePaymentById,
  getReceiptByNumber,
  cancelPayment,
} = require('../controllers/feePaymentController');

router.get('/', authenticate, requireStudentOrAccounts, getAllFeePayments);
router.get('/receipt/:receiptNumber', authenticate, requireStudentOrAccounts, getReceiptByNumber);
router.get('/:id', authenticate, requireStudentOrAccounts, getFeePaymentById);
router.post('/', authenticate, requireAccountsStaff, processFeePayment);
router.post('/:id/cancel', authenticate, requireSensitiveFinance, cancelPayment);

module.exports = router;
