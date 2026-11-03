const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireTeacherOrAdmin } = require('../middleware/roleMiddleware');

router.use(authenticate);

// View students allowed for teachers and admins
router.get('/', requireTeacherOrAdmin, studentController.getStudents);
router.get('/:id', studentController.getStudentById);

// Admin only actions
router.post('/', requireAdmin, studentController.createStudent);
router.patch('/:id', requireAdmin, studentController.updateStudent);
router.delete('/:id', requireAdmin, studentController.deleteStudent);

module.exports = router;
