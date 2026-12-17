const rateLimit = require('express-rate-limit');

function buildLimitMessage(message, errorCode) {
  if (message && typeof message === 'object') return message;
  const payload = { success: false, message: String(message || 'Too many requests. Please try again later.') };
  if (errorCode) payload.errorCode = errorCode;
  return payload;
}

/**
 * Shared express-rate-limit factory preserving the existing response shape and
 * rate-limit headers used across the API.
 */
function createRateLimiter({
  windowMs,
  max,
  message,
  errorCode = 'RATE_LIMITED',
  statusCode = 429,
  standardHeaders = true,
  legacyHeaders = false,
}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders,
    legacyHeaders,
    statusCode,
    message: buildLimitMessage(message, errorCode),
  });
}

const authStrictLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Too many authentication attempts. Please wait a minute and try again.',
});

const createPasswordResetLimiter = () =>
  createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: 'Too many password reset requests. Please wait 15 minutes and try again.',
  });

const otpVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Too many verification attempts. Please wait 15 minutes and try again.',
});

const passwordSubmitLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many password reset submissions. Please wait 15 minutes and try again.',
});

const userCreationLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Too many account creation requests. Please try again later.',
});

const studentCreationLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Too many student admission requests. Please try again later.',
});

const teacherCreationLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Too many teacher creation requests. Please try again later.',
});

const apiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: 'Too many requests from this IP, please try again later.',
  errorCode: null,
});

const admissionLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 8,
  message: 'Too many admission enquiries. Please try again later.',
  errorCode: null,
});

module.exports = {
  createRateLimiter,
  authStrictLimiter,
  createPasswordResetLimiter,
  otpVerifyLimiter,
  passwordSubmitLimiter,
  userCreationLimiter,
  studentCreationLimiter,
  teacherCreationLimiter,
  apiLimiter,
  admissionLimiter,
};
