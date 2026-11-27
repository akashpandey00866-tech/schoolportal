const { db, COLLECTIONS, FieldValue } = require('../config/firebase');

// Unified audit logging function used across controllers.
// Accepts an object with the following shape:
//   { action: string, userId: string, resource?: string, details?: object }
// It creates an audit entry recording who performed the action and optional resource.
async function auditLog({ action, userId, resource = null, details = {} }) {
  try {
    const auditEntry = {
      action,
      resource,
      details,
      performedBy: {
        uid: userId || 'system',
        // In a real system we could lookup email/name, but we keep it minimal.
        email: 'unknown',
        role: 'unknown',
        name: 'Unknown',
      },
      ipAddress: '127.0.0.1', // backend services typically run locally.
      createdAt: new Date().toISOString(),
    };
    await db.collection(COLLECTIONS.AUDIT_LOGS).add(auditEntry);
  } catch (error) {
    console.error('[AuditService Error]: Failed to write audit log:', error.message);
  }
}

module.exports = {
  auditLog,
};
