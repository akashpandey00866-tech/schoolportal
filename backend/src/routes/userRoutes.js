const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/roleMiddleware');
const { userCreationLimiter } = require('../middleware/rateLimiters');

router.use(authenticate, requireAdmin);

router.get('/', userController.getUsers);
router.post('/', userCreationLimiter, userController.createUser);
router.patch('/:id/role', userController.updateUserRole);
router.patch('/:id/status', userController.toggleUserStatus);

module.exports = router;
