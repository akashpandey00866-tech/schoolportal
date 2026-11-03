const express = require('express');
const router = express.Router();
const sessionController = require('../controllers/sessionController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireTeacherOrAdmin } = require('../middleware/roleMiddleware');

router.use(authenticate);

router.get('/', requireTeacherOrAdmin, sessionController.getSessions);
router.post('/', requireAdmin, sessionController.createSession);
router.patch('/:id', requireAdmin, sessionController.updateSession);
router.patch('/:id/activate', requireAdmin, sessionController.setActiveSession);

module.exports = router;
