const express = require('express');
const router = express.Router();
const resultController = require('../controllers/resultController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireTeacherOrAdmin } = require('../middleware/roleMiddleware');

router.use(authenticate);

// List results (students can only see published, teachers/admins see workflow)
router.get('/', resultController.getResults);
router.get('/:id', resultController.getResultById);
router.get('/:id/history', requireAdmin, resultController.getResultHistory);

// Teacher actions: calculate, draft, submit
router.post('/calculate', requireTeacherOrAdmin, resultController.calculateResults);
router.post('/save-draft', requireTeacherOrAdmin, resultController.saveDraftResults);
router.post('/submit', requireTeacherOrAdmin, resultController.submitResults);

// Admin actions: verify, reject, publish
router.post('/verify', requireAdmin, resultController.verifyResults);
router.post('/reject', requireAdmin, resultController.rejectResults);
router.post('/publish', requireAdmin, resultController.publishResults);

module.exports = router;
