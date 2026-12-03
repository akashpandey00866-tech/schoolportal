const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const { getAccountsDashboardStats } = require('../controllers/accountsDashboardController');

router.use(authenticate, requirePortalAccess('accounts'));

router.get('/stats', requireAccountsAccess, getAccountsDashboardStats);

module.exports = router;

