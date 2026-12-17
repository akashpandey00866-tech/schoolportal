const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/roleMiddleware');
const controller = require('../controllers/publicAnnouncementController');
const router = express.Router();

router.get('/announcements', controller.listAnnouncements);
router.get('/admin/announcements', authenticate, requireAdmin, controller.listForAdmin);
router.post('/admin/announcements', authenticate, requireAdmin, controller.createAnnouncement);
router.patch('/admin/announcements/:id', authenticate, requireAdmin, controller.updateAnnouncement);
router.delete('/admin/announcements/:id', authenticate, requireAdmin, controller.deleteAnnouncement);
module.exports = router;
