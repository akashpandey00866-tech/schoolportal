const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const { requireTeacherOrAdmin, requireRoles, requireTeacher } = require('../middleware/roleMiddleware');
const {
  markAttendance,
  getAttendance,
  getAttendanceHistory,
  getAttendanceReports,
  getTeacherAssignedClasses,
  getStudentsForAttendance,
  getAttendanceBySubject,
  getTeacherDashboardStats,
  exportAttendance,
} = require('../controllers/attendanceController');

router.use(authenticate);

// Teacher-only endpoints
router.get('/dashboard/stats', requireTeacher, getTeacherDashboardStats);
router.get('/assigned-classes', requireTeacher, getTeacherAssignedClasses);
router.get('/students', requireTeacher, getStudentsForAttendance);
router.get('/by-subject', requireTeacher, getAttendanceBySubject);

// Shared endpoints (teacher, admin, student)
router.get('/', requireRoles('super_admin', 'admin', 'teacher', 'student'), getAttendance);
router.get('/history', requireRoles('super_admin', 'admin', 'teacher'), getAttendanceHistory);
router.get('/reports', requireRoles('super_admin', 'admin', 'teacher'), getAttendanceReports);
router.get('/assigned-classes', requireTeacher, getTeacherAssignedClasses);
router.get('/students', requireTeacher, getStudentsForAttendance);
router.get('/by-subject', requireTeacher, getAttendanceBySubject);

// Teacher & Admin write (Teacher restricted to assigned classes/sections in controller)
router.post('/', requireTeacherOrAdmin, markAttendance);

// Export endpoints
router.get('/export/excel', requireRoles('super_admin', 'admin', 'teacher', 'student'), exportAttendance);

module.exports = router;
