const express = require('express');
const router = express.Router();
const classController = require('../controllers/classController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireTeacherOrAdmin } = require('../middleware/roleMiddleware');

router.use(authenticate);

// List classes
router.get('/', requireTeacherOrAdmin, classController.getClasses);
router.get('/:id', requireTeacherOrAdmin, classController.getClassById);

// Admin mutations
router.post('/', requireAdmin, classController.createClass);
router.patch('/:id', requireAdmin, classController.updateClass);
router.delete('/:id', requireAdmin, classController.deleteClass);

// Section mutations
router.post('/:id/sections', requireAdmin, classController.addSection);
router.patch('/:id/sections/:sectionId', requireAdmin, classController.updateSection);

module.exports = router;
