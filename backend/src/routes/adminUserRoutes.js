const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const authenticate = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/roleMiddleware');
const { createRateLimiter, passwordSubmitLimiter } = require('../middleware/rateLimiters');

const adminPasswordActionLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many password actions requested. Please wait and try again.',
});

router.use(authenticate, requireAdmin);

// Bulk routes must be declared before parameterized /:userId routes.
router.post(
  '/send-all-password-reset-emails',
  adminPasswordActionLimiter,
  userController.sendAllPasswordResetEmails
);

router.post(
  '/send-all-unique-passwords',
  adminPasswordActionLimiter,
  userController.sendAllUniquePasswords
);

router.post(
  '/:userId/send-firebase-password-reset',
  passwordSubmitLimiter,
  userController.sendFirebasePasswordReset
);

router.post(
  '/:userId/send-password-reset-email',
  adminPasswordActionLimiter,
  userController.sendPasswordResetEmail
);

router.post(
  '/:userId/send-unique-password',
  adminPasswordActionLimiter,
  userController.sendUniquePasswordEmail
);

module.exports = router;
