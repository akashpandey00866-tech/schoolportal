const { recordSecurityEvent } = require('../services/auditService');
const { canAccessPortal } = require('../services/authorizationService');

/**
 * Portal Access Enforcement Middleware
 * 
 * Enforces that the authenticated user has access to a specific portal.
 * Must be used AFTER authenticate middleware so that req.user is populated.
 * 
 * Usage in route files:
 * router.get('/', authenticate, requirePortalAccess('accounts'), controller.method);
 * 
 * Or for router-level:
 * router.use(authenticate, requirePortalAccess('accounts'));
 */
function requirePortalAccess(requiredPortal) {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
        errorCode: 'AUTH_TOKEN_MISSING',
      });
    }

    // Super admin and owner bypass all portal checks
    if (req.user.isOwner || req.user.role === 'super_admin') {
      return next();
    }

    if (!canAccessPortal(req.user, requiredPortal)) {
      await recordSecurityEvent(req, {
        action: 'UNAUTHORIZED_PORTAL_ACCESS',
        status: 'DENIED',
        module: 'rbac',
        reason: `Role '${req.user.role}' denied access to '${requiredPortal}' portal.`,
        details: {
          method: req.method,
          path: req.originalUrl,
          requiredPortal,
          userPortalAccess: req.user.portalAccess || [],
        },
      });
      return res.status(403).json({
        success: false,
        message: `Forbidden: Access to ${requiredPortal} portal requires appropriate role.`,
        errorCode: 'FORBIDDEN_PORTAL',
      });
    }

    return next();
  };
}

/**
 * Optional: Middleware that infers required portal from URL path
 * Can be used as a catch-all after specific portal middlewares
 */
function inferPortalFromPath(path) {
  if (path.startsWith('/admin')) return 'admin';
  if (path.startsWith('/teacher')) return 'teacher';
  if (path.startsWith('/student')) return 'student';
  if (path.startsWith('/accounts')) return 'accounts';
  if (path.startsWith('/publication')) return 'result_publication';
  return null;
}

module.exports = {
  requirePortalAccess,
  inferPortalFromPath,
};