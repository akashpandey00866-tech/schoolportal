const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess } = require('../middleware/roleMiddleware');
const { generateReport } = require('../controllers/accountsReportController');

router.get('/', authenticate, requireAccountsAccess, generateReport);

module.exports = router;

