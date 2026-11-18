const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess, requireAccountsAdmin, requireSensitiveFinance } = require('../middleware/roleMiddleware');
const {
  createDiscount,
  getAllDiscounts,
  getDiscountById,
  updateDiscount,
  deleteDiscount
} = require('../controllers/discountController');

router.get('/', authenticate, requireAccountsAccess, getAllDiscounts);
router.get('/:id', authenticate, requireAccountsAccess, getDiscountById);
router.post('/', authenticate, requireAccountsAdmin, createDiscount);
router.put('/:id', authenticate, requireAccountsAdmin, updateDiscount);
router.delete('/:id', authenticate, requireSensitiveFinance, deleteDiscount);

module.exports = router;

