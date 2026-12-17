const express = require('express');
const router = express.Router();
const marksController = require('../controllers/marksController');
const authenticate = require('../middleware/authMiddleware');
const { requireTeacherOrAdmin, requireRoles } = require('../middleware/roleMiddleware');

router.use(authenticate);

// Students are additionally restricted to their own class and studentId in the
// controller; marks writes remain Teacher/Admin only.
router.get('/', requireRoles('super_admin', 'admin', 'teacher', 'student'), marksController.getMarks);
router.post('/bulk', requireTeacherOrAdmin, marksController.bulkSaveMarks);

module.exports = router;
