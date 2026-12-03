const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireStudentOrAccounts, requireAccountsStaff, requireSensitiveFinance } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const {
  processFeePayment,
  getAllFeePayments,
  getFeePaymentById,
  getReceiptByNumber,
  cancelPayment,
} = require('../controllers/feePaymentController');

router.use(authenticate, requirePortalAccess('accounts'));

router.get('/', requireStudentOrAccounts, getAllFeePayments);
router.get('/receipt/:receiptNumber', requireStudentOrAccounts, getReceiptByNumber);
router.get('/:id', requireStudentOrAccounts, getFeePaymentById);
router.post('/', requireAccountsStaff, processFeePayment);
router.post('/:id/cancel', requireSensitiveFinance, cancelPayment);

module.exports = router;
