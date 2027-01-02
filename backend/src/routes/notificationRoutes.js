const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { openNotification, getMyNotifications, markNotificationRead } = require('../controllers/notificationController');

router.use(authenticate);

router.get('/', getMyNotifications);
router.get('/:id',openNotification);
router.patch('/:id/read', markNotificationRead);

module.exports = router;
