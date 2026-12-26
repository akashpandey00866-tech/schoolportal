const { v4: uuidv4 } = require('uuid');
const { db, COLLECTIONS } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const AuditLog = require('../models/AuditLog');
const { localDb } = require('../config/localDb');

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'idtoken',
  'refreshtoken',
  'privatekey',
  'secret',
  'jwtsecret',
  'keysecret',
  'webhooksecret',
  'razorpaysignature',
  'cvv',
  'cardnumber',
]);

function redactSensitive(obj, depth = 0) {
  if (depth > 6) return '[TRUNCATED]';
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map((item) => redactSensitive(item, depth + 1));
  if (typeof obj !== 'object') return obj;
  if (obj instanceof Date) return obj.toISOString();
  // Convert ObjectId or objects with toHexString cleanly
  if (typeof obj.toHexString === 'function') return obj.toString();

  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactSensitive(v, depth + 1);
    }
  }
  return out;
}

function computeFieldDiff(previousObj, newObj) {
  const prevClean = redactSensitive(previousObj || {});
  const nextClean = redactSensitive(newObj || {});
  const ignoredKeys = new Set(['updatedAt', 'createdAt', '_id', '__v', 'id']);

  const allKeys = new Set([
    ...Object.keys(prevClean || {}),
    ...Object.keys(nextClean || {}),
  ]);

  const changedFields = [];
  const previousValues = {};
  const newValues = {};

  for (const key of allKeys) {
    if (ignoredKeys.has(key)) continue;
    const prevVal = prevClean[key];
    const nextVal = nextClean[key];
    if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
      changedFields.push(key);
      if (previousObj) previousValues[key] = prevVal ?? null;
      if (newObj) newValues[key] = nextVal ?? null;
    }
  }

  return { changedFields, previousValues, newValues };
}

/**
 * Centralized Audit Logging Service.
 * Supports:
 *   recordAudit(reqOrNull, payload, { session, strict })
 * Also maintains backwards-compatible aliases auditLog(payload) and logAudit(req, payload).
 */
async function recordAudit(req, payload = {}, options = {}) {
  const { session = null, strict = false } = options;

  // Support calling recordAudit({ action, ... }) directly without req
  let actualReq = req;
  let actualPayload = payload;
  if (req && !req.headers && !req.method && !req.user && typeof req.action === 'string') {
    actualPayload = req;
    actualReq = null;
  }

  const user = actualPayload.actor || actualReq?.user || null;
  const actorUid = actualPayload.userId || user?.firebaseUid || user?.uid || 'system';
  const actorUserId = user?._id || (typeof user?.id === 'string' && /^[a-f0-9]{24}$/i.test(user.id) ? user.id : null);
  const actorName = actualPayload.actorName || user?.fullName || user?.name || 'System';
  const actorEmail = actualPayload.actorEmail || user?.email || '';
  const actorRole = actualPayload.actorRole || user?.role || 'system';

  const moduleName = actualPayload.module || actualPayload.resource || 'system';
  const entityType = actualPayload.entityType || moduleName;
  const entityId = String(
    actualPayload.entityId ||
      actualPayload.recordId ||
      actualPayload.details?.id ||
      actualPayload.details?.studentId ||
      actualPayload.details?.teacherId ||
      actualPayload.details?.userId ||
      actualPayload.details?.requestId ||
      ''
  );

  let previousValues = actualPayload.previousValues ? redactSensitive(actualPayload.previousValues) : null;
  let newValues = actualPayload.newValues ? redactSensitive(actualPayload.newValues) : null;
  let changedFields = Array.isArray(actualPayload.changedFields) ? actualPayload.changedFields : [];

  if ((previousValues || newValues) && changedFields.length === 0) {
    const diff = computeFieldDiff(previousValues, newValues);
    changedFields = diff.changedFields;
    if (previousValues) previousValues = diff.previousValues;
    if (newValues) newValues = diff.newValues;
  }

  const auditEntry = {
    auditId: uuidv4(),
    requestId: actualPayload.requestId || actualReq?.requestId || '',
    actorUserId: actorUserId || null,
    actorUid: String(actorUid),
    actorName,
    actorEmail,
    actorRole,
    action: String(actualPayload.action || 'UNKNOWN_ACTION'),
    module: moduleName,
    entityType,
    entityId,
    recordReference: String(actualPayload.recordReference || ''),
    previousValues,
    newValues,
    changedFields,
    reason: actualPayload.reason || null,
    details: redactSensitive(actualPayload.details || {}),
    ipAddress: actualPayload.ipAddress || actualReq?.clientIp || actualReq?.ip || '127.0.0.1',
    userAgent: actualPayload.userAgent || actualReq?.userAgent || 'unknown',
    status: actualPayload.status || 'SUCCESS',
  };

  async function tryWriteAudit(dbInstance) {
    return dbInstance.collection(COLLECTIONS.AUDIT_LOGS).add({
      ...auditEntry,
      resource: auditEntry.module,
      performedBy: {
        uid: auditEntry.actorUid,
        email: auditEntry.actorEmail,
        role: auditEntry.actorRole,
        name: auditEntry.actorName,
      },
      createdAt: new Date().toISOString(),
    });
  }

  try {
    if (isMongoConnected()) {
      const createOpts = session ? { session } : {};
      await AuditLog.create([auditEntry], createOpts);
    } else {
      try {
        await tryWriteAudit(db);
      } catch (firestoreErr) {
        // Firestore API disabled or unavailable - fall back to localDb
        if (firestoreErr.code === 7 || firestoreErr.reason === 'SERVICE_DISABLED' || firestoreErr.message?.includes('SERVICE_DISABLED')) {
          console.warn('[AuditService] Firestore unavailable, falling back to localDb:', firestoreErr.message);
          await tryWriteAudit(localDb);
        } else {
          throw firestoreErr;
        }
      }
    }
    return auditEntry;
  } catch (error) {
    console.error('[AuditService Error]: Failed to write audit log:', error.message);
    if (strict) {
      throw error;
    }
    return null;
  }
}

async function auditLog(payload, options = {}) {
  return recordAudit(null, payload, options);
}

async function logAudit(req, payload, options = {}) {
  return recordAudit(req, payload, options);
}

async function recordSecurityEvent(req, { action, status = 'DENIED', module = 'security', reason = '', details = {}, userId = null }) {
  const result = await recordAudit(req, {
    action,
    status,
    module,
    entityType: 'security_event',
    userId,
    reason,
    details,
  });
  try {
    const { normalizeIp } = require('../utils/clientIp');
    const ip = normalizeIp(req?.ip);
    const signal = require('./securitySignals').observe(action, ip);
    if (signal) {
      await recordAudit(req, {
        action: 'SUSPICIOUS_ACTIVITY', module: 'security', entityType: 'security_event',
        status: 'SUCCESS', reason: 'Repeated security events require review.',
        details: { ...signal, severity: 'medium' },
      });
    }
  } catch (error) {
    console.error('[SecuritySignals] Could not record alert:', error.message);
  }
  return result;
}

module.exports = {
  recordAudit,
  auditLog,
  logAudit,
  recordSecurityEvent,
  computeFieldDiff,
  redactSensitive,
};
