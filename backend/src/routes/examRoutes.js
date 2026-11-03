const express = require('express');
const router = express.Router();
const examController = require('../controllers/examController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireTeacherOrAdmin } = require('../middleware/roleMiddleware');

router.use(authenticate);

router.get('/', requireTeacherOrAdmin, examController.getExaminations);
router.post('/', requireAdmin, examController.createExamination);

module.exports = router;
