const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const authController = require('../controllers/authController');
const authenticate = require('../middleware/authMiddleware');

const authStrictLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please wait a minute and try again.',
    errorCode: 'RATE_LIMITED',
  },
});

// Public auth routes (strictly no public signup route!)
router.post('/setup-owner', authStrictLimiter, authController.setupOwner);
router.post('/login', authStrictLimiter, authController.login);
router.post('/resolve-identifier', authStrictLimiter, authController.resolveIdentifier);
router.post('/forgot-password', authStrictLimiter, authController.forgotPassword);

// Protected Firebase / JWT Session Routes
router.post('/session', authenticate, authController.createFirebaseSession);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.getCurrentUser);

module.exports = router;
