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

// Password reset gets its own tighter budget. Responses are generic so the
// limiter cannot be used to enumerate registered emails.
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: {
    success: false,
    message: 'Too many password reset requests. Please wait 15 minutes and try again.',
    errorCode: 'RATE_LIMITED',
  },
});

// Public auth routes (strictly no public signup route!)
router.post('/setup-owner', authStrictLimiter, authController.setupOwner);
router.post('/login', authStrictLimiter, authController.login);
router.post('/resolve-identifier', authStrictLimiter, authController.resolveIdentifier);
router.post('/forgot-password', passwordResetLimiter, authController.forgotPassword);

// OTP-based Password Reset Routes (public, rate-limited)
router.post('/forgot-password/send-otp', passwordResetLimiter, authController.sendOtp);
router.post('/forgot-password/verify-otp', passwordResetLimiter, authController.verifyOtp);
router.post('/forgot-password/reset-password', passwordResetLimiter, authController.resetPassword);

// Email Link Password Reset Routes (public, rate-limited) - DEFAULT METHOD
router.post('/forgot-password/send-link', passwordResetLimiter, authController.sendResetLink);
router.post('/forgot-password/reset-with-link', passwordResetLimiter, authController.resetPasswordWithLink);

// Protected Firebase / JWT Session Routes
router.post('/session', authenticate, authController.createFirebaseSession);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.getCurrentUser);

module.exports = router;
