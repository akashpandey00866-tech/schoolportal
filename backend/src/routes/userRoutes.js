const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const userController = require('../controllers/userController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/roleMiddleware');

const userCreationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many account creation requests. Please try again later.',
    errorCode: 'RATE_LIMITED',
  },
});

router.use(authenticate, requireAdmin);

router.get('/', userController.getUsers);
router.post('/', userCreationLimiter, userController.createUser);
router.patch('/:id/role', userController.updateUserRole);
router.patch('/:id/status', userController.toggleUserStatus);

module.exports = router;
