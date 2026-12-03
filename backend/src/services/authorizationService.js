/**
 * Central role-hierarchy rules.
 *
 * These rules are intentionally independent of the role named in a Firebase
 * token. Every caller must pass the authoritative user resolved from MongoDB
 * (or the legacy store), never a client-supplied role.
 */

const ADMIN_MANAGED_ROLES = Object.freeze(['teacher', 'student', 'accounts_staff']);
const ACCOUNTS_ADMIN_MANAGED_ROLES = Object.freeze(['accounts_staff']);

function isPrimaryOwner(actor) {
  return Boolean(actor && actor.isOwner === true);
}

/**
 * Can `actor` view/manage an account that currently has `targetRole`?
 * The owner may manage every role. A non-owner super admin may manage every
 * role except super admin, so a second super admin can never be created or
 * demoted by another super admin. Admins are limited to the operational roles
 * they are allowed to provision. Accounts admins can manage accounts_staff.
 */
function canManageRole(actor, targetRole) {
  if (!actor) return false;
  if (isPrimaryOwner(actor)) return true;
  if (actor.role === 'super_admin') return targetRole !== 'super_admin';
  if (actor.role === 'admin') return ADMIN_MANAGED_ROLES.includes(targetRole);
  if (actor.role === 'accounts_admin') return ACCOUNTS_ADMIN_MANAGED_ROLES.includes(targetRole);
  return false;
}

/**
 * Can `actor` assign `targetRole` to an account?
 *
 * Assigning a role is stricter than managing an existing account:
 * - super_admin may only be assigned by the primary owner;
 * - admins may assign only their operational roles;
 * - accounts_admin may assign accounts_staff.
 */
function canAssignRole(actor, targetRole) {
  if (!actor) return false;
  if (!isPrimaryOwner(actor) && targetRole === 'super_admin') return false;
  return canManageRole(actor, targetRole);
}

/**
 * Can `actor` access a specific portal?
 * Portal access is derived from role and isOwner status.
 * This is the SINGLE SOURCE OF TRUTH for portal access checks.
 */
function canAccessPortal(actor, portal) {
  if (!actor) return false;
  
  // Primary owner and super_admin have access to ALL portals
  if (actor.isOwner || actor.role === 'super_admin') return true;
  
  // Admin has access to admin, result_publication, accounts
  if (actor.role === 'admin') {
    return ['admin', 'result_publication', 'accounts'].includes(portal);
  }
  
  // Accounts roles only have accounts portal
  if (actor.role === 'accounts_admin' || actor.role === 'accounts_staff') {
    return portal === 'accounts';
  }
  
  // Teacher only has teacher portal
  if (actor.role === 'teacher') {
    return portal === 'teacher';
  }
  
  // Student ONLY has student portal
  // Student fee/payment access is via /api/student/... routes with ownership checks
  if (actor.role === 'student') {
    return portal === 'student';
  }
  
  return false;
}

module.exports = {
  ADMIN_MANAGED_ROLES,
  ACCOUNTS_ADMIN_MANAGED_ROLES,
  canManageRole,
  canAssignRole,
  isPrimaryOwner,
  canAccessPortal,
};
