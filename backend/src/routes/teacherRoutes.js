const express = require('express');
const router = express.Router();
const teacherController = require('../controllers/teacherController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/roleMiddleware');

router.use(authenticate);

// Teacher's own assignments
router.get('/my-assignments', teacherController.getMyAssignments);

// Admin-managed teacher list
router.get('/', requireAdmin, teacherController.getTeachers);
router.get('/:id', requireAdmin, teacherController.getTeacherById);
router.post('/', requireAdmin, teacherController.createTeacher);
router.patch('/:id', requireAdmin, teacherController.updateTeacher);
router.delete('/:id', requireAdmin, teacherController.deleteTeacher);

module.exports = router;
