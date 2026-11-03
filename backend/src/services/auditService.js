const { db, COLLECTIONS, FieldValue } = require('../config/firebase');

async function logAudit(req, { action, resource, details = {} }) {
  try {
    const user = req?.user || { uid: 'system', email: 'system@portal', role: 'system', name: 'System' };
    const ipAddress = req?.headers['x-forwarded-for'] || req?.socket?.remoteAddress || '127.0.0.1';

    const auditEntry = {
      action,
      resource,
      details,
      ipAddress: String(ipAddress),
      performedBy: {
        uid: user.uid || 'anonymous',
        email: user.email || 'unknown',
        role: user.role || 'unknown',
        name: user.name || 'Unknown'
      },
      createdAt: new Date().toISOString()
    };

    await db.collection(COLLECTIONS.AUDIT_LOGS).add(auditEntry);
  } catch (error) {
    console.error('[AuditService Error]: Failed to write audit log:', error.message);
  }
}

module.exports = {
  logAudit
};
