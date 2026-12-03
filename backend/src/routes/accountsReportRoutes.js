const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireAccountsAccess } = require('../middleware/roleMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const { generateReport, generateReportExport } = require('../controllers/accountsReportController');

router.use(authenticate, requirePortalAccess('accounts'));

router.get('/export/:format', requireAccountsAccess, generateReportExport);
router.get('/', requireAccountsAccess, generateReport);

module.exports = router;
