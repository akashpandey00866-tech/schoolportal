const config = require('../config/env');

/**
 * Returns true when the backend is running with production hardening enabled.
 */
function isProductionRuntime() {
  return Boolean(config.isProduction || config.nodeEnv === 'production' || process.env.NODE_ENV === 'production');
}

function resolveErrorStatus(error) {
  const status = Number(error && (error.statusCode || error.status));
  return Number.isInteger(status) && status >= 400 && status < 600 ? status : 500;
}

/**
 * Returns an error message that is safe to send to API clients.
 * Known 4xx validation/auth errors keep their explicit message; unexpected
 * 5xx errors are masked in production so internal details never leak.
 */
function publicErrorMessage(error, fallback = 'Internal server error.') {
  const status = resolveErrorStatus(error);
  if (!isProductionRuntime()) {
    if (error && typeof error === 'object' && typeof error.message === 'string' && error.message) {
      return error.message;
    }
    if (typeof error === 'string' && error) return error;
    return fallback;
  }
  if (status >= 400 && status < 500) {
    const message = error && typeof error === 'object' && typeof error.message === 'string' ? error.message : '';
    return message || fallback;
  }
  return fallback;
}

/**
 * Returns a safe errorCode for client responses. Known 4xx error codes are
 * preserved; 5xx errors only expose a code explicitly supplied by the caller.
 */
function publicErrorCode(error, fallback = undefined) {
  const status = resolveErrorStatus(error);
  if (!isProductionRuntime() || (status >= 400 && status < 500)) {
    if (error && typeof error === 'object' && error.errorCode) return error.errorCode;
    return fallback;
  }
  return fallback;
}

module.exports = {
  isProductionRuntime,
  resolveErrorStatus,
  publicErrorMessage,
  publicErrorCode,
};
