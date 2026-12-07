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

const makeResetLimiter = () =>
  rateLimit({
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

// Password reset endpoints get dedicated 5/15m budgets so responses remain generic
// and different reset sub-flows do not prematurely exhaust each other.
const passwordResetLimiter = makeResetLimiter();
const sendOtpLimiter = makeResetLimiter();
const sendLinkLimiter = makeResetLimiter();

// Verification & final reset submit have a dedicated limiter so normal users
// completing send -> verify -> reset are not blocked by send-request counts.
const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: {
    success: false,
    message: 'Too many verification attempts. Please wait 15 minutes and try again.',
    errorCode: 'RATE_LIMITED',
  },
});

const passwordSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: {
    success: false,
    message: 'Too many password reset submissions. Please wait 15 minutes and try again.',
    errorCode: 'RATE_LIMITED',
  },
});

// Public auth routes (strictly no public signup route!)
router.post('/setup-owner', authStrictLimiter, authController.setupOwner);
router.post('/login', authStrictLimiter, authController.login);
router.post('/resolve-identifier', authStrictLimiter, authController.resolveIdentifier);
router.post('/forgot-password', passwordResetLimiter, authController.forgotPassword);

// OTP-based Password Reset Routes (public, rate-limited)
router.post('/forgot-password/send-otp', sendOtpLimiter, authController.sendOtp);
router.post('/forgot-password/verify-otp', otpVerifyLimiter, authController.verifyOtp);
router.post('/forgot-password/reset-password', passwordSubmitLimiter, authController.resetPassword);

// Email Link Password Reset Routes (public, rate-limited) - DEFAULT METHOD
router.post('/forgot-password/send-link', sendLinkLimiter, authController.sendResetLink);
router.post('/forgot-password/reset-with-link', passwordSubmitLimiter, authController.resetPasswordWithLink);

// Protected Firebase / JWT Session Routes
router.post('/session', authenticate, authController.createFirebaseSession);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.getCurrentUser);

module.exports = router;
