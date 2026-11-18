const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess, requireAccountsStaff, requireAccountsAdmin, requireSensitiveFinance } = require('../middleware/roleMiddleware');
const {
  createExpense,
  getAllExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
  EXPENSE_CATEGORIES
} = require('../controllers/expenseController');

router.get('/categories', authenticate, requireAccountsAccess, (req, res) => {
  res.json({ success: true, data: EXPENSE_CATEGORIES });
});
router.get('/', authenticate, requireAccountsAccess, getAllExpenses);
router.get('/:id', authenticate, requireAccountsAccess, getExpenseById);
router.post('/', authenticate, requireAccountsStaff, createExpense);
router.put('/:id', authenticate, requireAccountsAdmin, updateExpense);
router.delete('/:id', authenticate, requireSensitiveFinance, deleteExpense);

module.exports = router;

