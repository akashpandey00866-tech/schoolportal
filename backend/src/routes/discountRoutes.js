const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess, requireAccountsAdmin, requireSensitiveFinance } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const {
  createDiscount,
  getAllDiscounts,
  getDiscountById,
  updateDiscount,
  deleteDiscount
} = require('../controllers/discountController');

router.use(authenticate, requirePortalAccess('accounts'));

router.get('/', requireAccountsAccess, getAllDiscounts);
router.get('/:id', requireAccountsAccess, getDiscountById);
router.post('/', requireAccountsAdmin, createDiscount);
router.put('/:id', requireAccountsAdmin, updateDiscount);
router.delete('/:id', requireSensitiveFinance, deleteDiscount);

module.exports = router;

