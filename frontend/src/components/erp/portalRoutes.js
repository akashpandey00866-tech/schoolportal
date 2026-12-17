// Maps a route pathname to the portal it belongs to, so the shell chrome
// (sidebar navigation and portal chip) always reflects the page being viewed.
export function getPortalFromPath(pathname = '') {
  if (pathname === '/accounts' || pathname.startsWith('/accounts/')) return 'accounts';
  if (pathname === '/teacher' || pathname.startsWith('/teacher/')) return 'teacher';
  if (pathname === '/student' || pathname.startsWith('/student/')) return 'student';
  if (pathname === '/publication' || pathname.startsWith('/publication/')) return 'result_publication';
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'admin';
  return null;
}

export const PORTAL_HOME_PATHS = Object.freeze({
  admin: '/admin',
  accounts: '/accounts',
  teacher: '/teacher',
  student: '/student',
});

const ADMIN_OWNER_ROLES = Object.freeze(['owner', 'super_admin', 'admin']);
const ACCOUNTS_ROLES = Object.freeze(['accounts_admin', 'accounts_staff']);

export function isAdminOwnerUser(user) {
  return Boolean(user && (user.isOwner || ADMIN_OWNER_ROLES.includes(user.role)));
}

/**
 * Role-based portal isolation. Backend RBAC remains authoritative for API
 * access; this mirrors the strict frontend portal mapping so a signed-in role
 * can never navigate into another role's workspace.
 */
export function getAllowedPortals(user) {
  if (!user) return [];
  if (isAdminOwnerUser(user)) return ['admin', 'accounts'];
  if (ACCOUNTS_ROLES.includes(user.role)) return ['accounts'];
  if (user.role === 'teacher') return ['teacher'];
  return ['student'];
}

export function canAccessPortal(user, portal) {
  return Boolean(portal && getAllowedPortals(user).includes(portal));
}

export function getDefaultPortalForUser(user) {
  return getAllowedPortals(user)[0] || null;
}

export function getHomePathForUser(user) {
  if (!user) return '/login';
  const defaultPortal = getDefaultPortalForUser(user);
  return PORTAL_HOME_PATHS[defaultPortal] || '/student';
}

export function hasAllowedRole(user, allowedRoles) {
  if (!user) return false;
  if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) return true;
  if (allowedRoles.includes(user.role)) return true;
  if (user.isOwner && allowedRoles.includes('owner')) return true;
  return false;
}

export default getPortalFromPath;
