const { v4: uuidv4 } = require('uuid');

/**
 * Attaches a unique requestId, normalized IP address, and userAgent to every request
 * so all downstream audit logs and error responses can trace execution cleanly.
 */
function requestContext(req, res, next) {
  const incomingId = req.headers['x-request-id'];
  req.requestId = typeof incomingId === 'string' && incomingId.trim() ? incomingId.trim() : uuidv4();
  res.setHeader('X-Request-Id', req.requestId);

  const forwarded = req.headers['x-forwarded-for'];
  const rawIp = Array.isArray(forwarded)
    ? forwarded[0]
    : (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : null) ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';

  req.clientIp = String(rawIp).replace(/^::ffff:/, '');
  req.userAgent = String(req.headers['user-agent'] || 'unknown').slice(0, 300);
  next();
}

module.exports = requestContext;
