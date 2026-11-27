const express = require('express');
const router = express.Router();
const auditController = require('../controllers/auditController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireSuperAdmin } = require('../middleware/roleMiddleware');

router.use(authenticate);

router.get('/', requireAdmin, auditController.getAuditLogs);
router.get('/export', requireSuperAdmin, auditController.exportAuditLogs);

// Explicitly deny and audit any attempt to modify or delete audit logs
router.put('*', auditController.rejectAuditMutation);
router.patch('*', auditController.rejectAuditMutation);
router.delete('*', auditController.rejectAuditMutation);

module.exports = router;
