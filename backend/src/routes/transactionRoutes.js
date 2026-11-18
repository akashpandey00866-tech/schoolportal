const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess } = require('../middleware/roleMiddleware');
const { getAllTransactions, getTransactionById } = require('../controllers/transactionController');

router.get('/', authenticate, requireAccountsAccess, getAllTransactions);
router.get('/:id', authenticate, requireAccountsAccess, getTransactionById);

module.exports = router;

