const { recordSecurityEvent } = require('../services/auditService');

/**
 * Role-Based Access Control (RBAC) Middleware
 * Enforces authoritative MongoDB user role restrictions on protected endpoints.
 * Logs every unauthorized access attempt to AuditLogs.
 */
function requireRoles(...allowedRoles) {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: User not authenticated.',
        errorCode: 'UNAUTHORIZED',
      });
    }

    if (req.user.isOwner || req.user.role === 'super_admin') {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      await recordSecurityEvent(req, {
        action: 'ACCESS_DENIED',
        status: 'DENIED',
        module: 'rbac',
        reason: `Role '${req.user.role}' denied. Required: [${allowedRoles.join(', ')}]`,
        details: { method: req.method, path: req.originalUrl, allowedRoles },
      });
      return res.status(403).json({
        success: false,
        message: `Forbidden: Access requires one of [${allowedRoles.join(', ')}] role(s). Current role: ${req.user.role}`,
        errorCode: 'FORBIDDEN_ROLE',
      });
    }

    return next();
  };
}

const requireSuperAdmin = requireRoles('super_admin');
const requireAdmin = requireRoles('super_admin', 'admin');
const requireTeacher = requireRoles('super_admin', 'admin', 'teacher');
const requireTeacherOrAdmin = requireRoles('super_admin', 'admin', 'teacher');
const requireStudentSelf = requireRoles('super_admin', 'admin', 'student');

// Accounts Department Roles (removed deprecated 'viewer' role)
const requireAccountsAccess = requireRoles('super_admin', 'admin', 'accounts_admin', 'accounts_staff');
const requireAccountsStaff = requireRoles('super_admin', 'accounts_admin', 'accounts_staff');
const requireAccountsAdmin = requireRoles('super_admin', 'accounts_admin');
const requireSensitiveFinance = requireRoles('super_admin', 'accounts_admin');
const requireStudentOrAccounts = requireRoles('super_admin', 'admin', 'accounts_admin', 'accounts_staff', 'student');

module.exports = {
  requireRoles,
  requireAdmin,
  requireTeacher,
  requireTeacherOrAdmin,
  requireSuperAdmin,
  requireStudentSelf,
  requireAccountsAccess,
  requireAccountsStaff,
  requireAccountsAdmin,
  requireSensitiveFinance,
  requireStudentOrAccounts,
};
