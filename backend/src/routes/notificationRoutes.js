const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const { getMyNotifications, markNotificationRead } = require('../controllers/notificationController');

router.use(authenticate, requirePortalAccess('result_publication'));

router.get('/', getMyNotifications);
router.patch('/:id/read', markNotificationRead);

module.exports = router;
