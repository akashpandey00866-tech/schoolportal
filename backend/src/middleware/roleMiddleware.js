/**
 * Role-Based Access Control (RBAC) Middleware
 * Enforces role restrictions on protected endpoints.
 * Super Admin / Owner has bypass access to all modules and portals.
 */

function requireRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: User not authenticated.'
      });
    }

    // Super Admin / Owner has unrestricted access to all resources and portals
    if (req.user.isOwner || req.user.role === 'super_admin') {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Access requires one of [${allowedRoles.join(', ')}] role(s). Current role: ${req.user.role}`
      });
    }

    next();
  };
}

const requireAdmin = requireRoles('super_admin', 'admin');
const requireTeacherOrAdmin = requireRoles('super_admin', 'admin', 'teacher');
const requireSuperAdmin = requireRoles('super_admin');

// Accounts Department Roles
const requireAccountsAccess = requireRoles('super_admin', 'admin', 'accounts_admin', 'accounts_staff', 'viewer');
const requireAccountsStaff = requireRoles('super_admin', 'admin', 'accounts_admin', 'accounts_staff');
const requireAccountsAdmin = requireRoles('super_admin', 'admin', 'accounts_admin');
const requireSensitiveFinance = requireRoles('super_admin', 'admin', 'accounts_admin');

module.exports = {
  requireRoles,
  requireAdmin,
  requireTeacherOrAdmin,
  requireSuperAdmin,
  requireAccountsAccess,
  requireAccountsStaff,
  requireAccountsAdmin,
  requireSensitiveFinance
};
