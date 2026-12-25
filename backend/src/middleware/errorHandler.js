const config = require('../config/env');

// Express needs the four-argument signature to recognize an error handler.
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  console.error('[Unhandled Error]:', err.message || err);
  if (config.nodeEnv === 'development') console.error(err.stack);
  return res.status(err.statusCode || 500).json({
    success: false,
    message: config.isProduction ? 'Internal Server Error' : (err.message || 'Internal Server Error'),
    errorCode: err.errorCode || undefined,
  });
}

module.exports = errorHandler;
