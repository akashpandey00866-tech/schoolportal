const express = require('express');
const router = express.Router();
const teacherController = require('../controllers/teacherController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireTeacherOrAdmin } = require('../middleware/roleMiddleware');
const { teacherCreationLimiter: createTeacherLimiter } = require('../middleware/rateLimiters');
const { requirePortalAccess } = require('../middleware/portalMiddleware');
const { getMySalarySlips } = require('../controllers/salaryController');

router.use(authenticate);

// Teacher's own assignments & self profile
router.get('/my-assignments', requireTeacherOrAdmin, teacherController.getMyAssignments);
router.get('/my-salary-slips', requirePortalAccess('teacher'), getMySalarySlips);
router.get('/:id', requireTeacherOrAdmin, teacherController.getTeacherById);

// Admin-managed teacher list
router.get('/', requireAdmin, teacherController.getTeachers);
router.post('/', requireAdmin, createTeacherLimiter, teacherController.createTeacher);
router.patch('/:id', requireAdmin, teacherController.updateTeacher);
router.delete('/:id', requireAdmin, teacherController.deleteTeacher);

module.exports = router;
