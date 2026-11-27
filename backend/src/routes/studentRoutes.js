const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireRoles } = require('../middleware/roleMiddleware');

router.use(authenticate);

// View students: Admin, Teachers (scoped to assigned classes), Accounts (billing ref)
router.get('/', requireRoles('super_admin', 'admin', 'teacher', 'accounts_admin', 'accounts_staff'), studentController.getStudents);
router.get('/:id', studentController.getStudentById);

// Admin only actions
router.post('/', requireAdmin, studentController.createStudent);
router.patch('/:id', requireAdmin, studentController.updateStudent);
router.delete('/:id', requireAdmin, studentController.deleteStudent);

module.exports = router;
