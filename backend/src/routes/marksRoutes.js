const express = require('express');
const router = express.Router();
const marksController = require('../controllers/marksController');
const authenticate = require('../middleware/authMiddleware');
const { requireTeacherOrAdmin } = require('../middleware/roleMiddleware');

router.use(authenticate);

router.get('/', requireTeacherOrAdmin, marksController.getMarks);
router.post('/bulk', requireTeacherOrAdmin, marksController.bulkSaveMarks);

module.exports = router;
