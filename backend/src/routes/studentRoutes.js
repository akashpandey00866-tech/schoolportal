const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const studentController = require('../controllers/studentController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireRoles } = require('../middleware/roleMiddleware');

const createStudentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many student admission requests. Please try again later.',
    errorCode: 'RATE_LIMITED',
  },
});

router.use(authenticate);

// View students: Admin, Teachers (scoped to assigned classes) - Accounts users excluded
router.get('/', requireRoles('super_admin', 'admin', 'teacher'), studentController.getStudents);
router.get('/:id', studentController.getStudentById);

// Admin only actions
router.post('/', requireAdmin, createStudentLimiter, studentController.createStudent);
router.patch('/:id', requireAdmin, studentController.updateStudent);
router.delete('/:id', requireAdmin, studentController.deleteStudent);

module.exports = router;
