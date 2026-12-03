const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess, requireAccountsStaff, requireAccountsAdmin, requireSensitiveFinance } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const {
  createExpense,
  getAllExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
  EXPENSE_CATEGORIES
} = require('../controllers/expenseController');

router.use(authenticate, requirePortalAccess('accounts'));

router.get('/categories', requireAccountsAccess, (req, res) => {
  res.json({ success: true, data: EXPENSE_CATEGORIES });
});
router.get('/', requireAccountsAccess, getAllExpenses);
router.get('/:id', requireAccountsAccess, getExpenseById);
router.post('/', requireAccountsStaff, createExpense);
router.put('/:id', requireAccountsAdmin, updateExpense);
router.delete('/:id', requireSensitiveFinance, deleteExpense);

module.exports = router;

