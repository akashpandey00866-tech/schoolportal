const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const { getAllTransactions, getTransactionById } = require('../controllers/transactionController');

router.use(authenticate, requirePortalAccess('accounts'));

router.get('/', requireAccountsAccess, getAllTransactions);
router.get('/:id', requireAccountsAccess, getTransactionById);

module.exports = router;

