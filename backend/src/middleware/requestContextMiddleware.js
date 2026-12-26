const { v4: uuidv4 } = require('uuid');

/**
 * Attaches a unique requestId, normalized IP address, and userAgent to every request
 * so all downstream audit logs and error responses can trace execution cleanly.
 */
function requestContext(req, res, next) {
  const incomingId = req.headers['x-request-id'];
  req.requestId = typeof incomingId === 'string' && incomingId.trim() ? incomingId.trim() : uuidv4();
  res.setHeader('X-Request-Id', req.requestId);

  // Express resolves req.ip using the configured trust proxy boundary. Never
  // trust a client-supplied X-Forwarded-For header directly.
  const rawIp = req.ip || req.socket?.remoteAddress || 'unknown';

  req.clientIp = String(rawIp).replace(/^::ffff:/, '');
  req.userAgent = String(req.headers['user-agent'] || 'unknown').slice(0, 300);
  next();
}

module.exports = requestContext;
