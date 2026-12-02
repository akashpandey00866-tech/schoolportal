const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireTeacherOrAdmin, requireRoles } = require('../middleware/roleMiddleware');
const { markAttendance, getAttendance } = require('../controllers/attendanceController');

router.use(authenticate);

router.get('/', requireRoles('super_admin', 'admin', 'teacher', 'student'), getAttendance);
router.post('/', requireTeacherOrAdmin, markAttendance);

module.exports = router;
