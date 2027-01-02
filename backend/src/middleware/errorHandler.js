const {randomUUID}=require('node:crypto');

// Express needs the four-argument signature to recognize an error handler.
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const status=Number.isInteger(err.statusCode) && err.statusCode>=400 && err.statusCode<=599?err.statusCode:500;
  const reference=randomUUID();
  console.error('Portal request failed',{reference,status});
  res.set?.('X-Error-Reference',reference);
  return res.status(status).json({
    success: false,
    message: status>=500?'Internal Server Error':'Bad request',
    errorCode: typeof err.errorCode==='string' && /^[A-Z_]{2,64}$/.test(err.errorCode)?err.errorCode:undefined,
    ...(status>=500?{reference}:{}),
  });
}

module.exports = errorHandler;
