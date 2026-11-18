const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess } = require('../middleware/roleMiddleware');
const { getAccountsDashboardStats } = require('../controllers/accountsDashboardController');

router.get('/stats', authenticate, requireAccountsAccess, getAccountsDashboardStats);

module.exports = router;

