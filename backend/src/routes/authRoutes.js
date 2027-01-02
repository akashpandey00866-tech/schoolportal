const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authenticate = require('../middleware/authMiddleware');
const {
  authStrictLimiter,
  createPasswordResetLimiter,
  otpVerifyLimiter,
  passwordSubmitLimiter,
} = require('../middleware/rateLimiters');

// Password reset endpoints get dedicated 5/15m budgets so responses remain generic
// and different reset sub-flows do not prematurely exhaust each other.
const passwordResetLimiter = createPasswordResetLimiter();
const sendOtpLimiter = createPasswordResetLimiter();
const sendLinkLimiter = createPasswordResetLimiter();

// Verification & final reset submit have a dedicated limiter so normal users
// completing send -> verify -> reset are not blocked by send-request counts.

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
const factor = require('../services/adminFactor');
router.get('/admin-factor',authenticate,factor.permitted,factor.status);
router.post('/admin-factor/setup',authenticate,factor.permitted,factor.setup);
router.post('/admin-factor/verify',authenticate,factor.permitted,factor.verify);
const devices = require('../services/deviceSessions');
router.get('/heartbeat', authenticate, (_req,res)=>res.status(204).end());
router.get('/devices', authenticate, devices.list);
router.delete('/devices/:id', authenticate, devices.remove);
router.post('/session', authenticate, authController.createFirebaseSession);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.getCurrentUser);

module.exports = router;
