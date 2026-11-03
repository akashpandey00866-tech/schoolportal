const express = require('express');
const router = express.Router();
const promotionController = require('../controllers/promotionController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin, requireTeacherOrAdmin } = require('../middleware/roleMiddleware');

router.use(authenticate);

router.get('/', requireTeacherOrAdmin, promotionController.getPromotions);
router.post('/', requireTeacherOrAdmin, promotionController.createPromotionRequest);
router.post('/:id/approve', requireAdmin, promotionController.approvePromotion);
router.post('/:id/reject', requireAdmin, promotionController.rejectPromotion);

module.exports = router;
