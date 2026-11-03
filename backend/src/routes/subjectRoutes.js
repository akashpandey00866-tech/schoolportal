const express = require('express');
const router = express.Router();
const subjectController = require('../controllers/subjectController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireTeacherOrAdmin } = require('../middleware/roleMiddleware');

router.use(authenticate);

router.get('/', requireTeacherOrAdmin, subjectController.getSubjects);
router.get('/:id', requireTeacherOrAdmin, subjectController.getSubjectById);
router.post('/', requireAdmin, subjectController.createSubject);
router.patch('/:id', requireAdmin, subjectController.updateSubject);
router.delete('/:id', requireAdmin, subjectController.deleteSubject);

module.exports = router;
