const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const teacherController = require('../controllers/teacherController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireTeacherOrAdmin } = require('../middleware/roleMiddleware');

const createTeacherLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many teacher creation requests. Please try again later.',
    errorCode: 'RATE_LIMITED',
  },
});

router.use(authenticate);

// Teacher's own assignments & self profile
router.get('/my-assignments', requireTeacherOrAdmin, teacherController.getMyAssignments);
router.get('/:id', requireTeacherOrAdmin, teacherController.getTeacherById);

// Admin-managed teacher list
router.get('/', requireAdmin, teacherController.getTeachers);
router.post('/', requireAdmin, createTeacherLimiter, teacherController.createTeacher);
router.patch('/:id', requireAdmin, teacherController.updateTeacher);
router.delete('/:id', requireAdmin, teacherController.deleteTeacher);

module.exports = router;
