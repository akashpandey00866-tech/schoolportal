const express = require('express');
const router = express.Router();
const resultController = require('../controllers/resultController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireTeacherOrAdmin, requireRoles } = require('../middleware/roleMiddleware');

router.use(authenticate);

// List results (students can only see published, teachers/admins see workflow)
const requireAcademicRead = requireRoles('admin', 'teacher', 'student');
router.get('/', requireAcademicRead, resultController.getResults);
router.get('/:id', requireAcademicRead, resultController.getResultById);
router.get('/:id/history', requireAdmin, resultController.getResultHistory);

// Teacher actions: calculate, draft, submit
router.post('/calculate', requireTeacherOrAdmin, resultController.calculateResults);
router.post('/calculate-save', requireTeacherOrAdmin, resultController.calculateAndSaveResults);
router.post('/save-draft', requireTeacherOrAdmin, resultController.saveDraftResults);
router.post('/submit', requireTeacherOrAdmin, resultController.submitResults);

// Admin actions: verify, reject, publish
router.post('/verify', requireAdmin, resultController.verifyResults);
router.post('/reject', requireAdmin, resultController.rejectResults);
router.post('/publish', requireAdmin, resultController.publishResults);

module.exports = router;
