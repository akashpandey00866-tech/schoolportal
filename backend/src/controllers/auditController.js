const { redact } = require('../utils/auditPrivacy');
const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const AuditLog = require('../models/AuditLog');
const { recordSecurityEvent } = require('../services/auditService');

async function getAuditLogs(req, res) {
  try {
    const {
      action,
      module: modFilter,
      resource,
      role,
      userId,
      recordId,
      status,
      fromDate,
      toDate,
      search,
      page = 1,
      limit = 50,
    } = req.query;

    const effectiveModule = modFilter || resource;
    const maxLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const pageNum = Math.max(parseInt(page, 10) || 1, 1);

    // Non-super-admin admins cannot view sensitive super-admin/auth security internals if restricted,
    // or all admin-level operational logs are filtered safely.
    if (isMongoConnected()) {
      const filter = {};
      if (action) filter.action = action;
      if (effectiveModule) filter.module = effectiveModule;
      if (role) filter.actorRole = role;
      if (userId) filter.actorUid = userId;
      if (recordId) filter.entityId = recordId;
      if (status) filter.status = status;
      if (fromDate || toDate) {
        filter.createdAt = {};
        if (fromDate) filter.createdAt.$gte = new Date(fromDate);
        if (toDate) {
          const end = new Date(toDate);
          end.setHours(23, 59, 59, 999);
          filter.createdAt.$lte = end;
        }
      }
      if (search) {
        const escaped = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const rx = new RegExp(escaped, 'i');
        filter.$or = [
          { action: rx },
          { module: rx },
          { actorName: rx },
          { actorEmail: rx },
          { entityId: rx },
          { recordReference: rx },
          { requestId: rx },
        ];
      }

      const [total, docs] = await Promise.all([
        AuditLog.countDocuments(filter),
        AuditLog.find(filter)
          .sort({ createdAt: -1 })
          .skip((pageNum - 1) * maxLimit)
          .limit(maxLimit),
      ]);

      return res.json({
        success: true,
        count: docs.length,
        total,
        page: pageNum,
        totalPages: Math.max(1, Math.ceil(total / maxLimit)),
        data: docs.map((d) => redact(d.toJSON())),
      });
    }

    // Legacy local fallback
    let query = db.collection(COLLECTIONS.AUDIT_LOGS);
    if (action) query = query.where('action', '==', action);
    if (effectiveModule) query = query.where('resource', '==', effectiveModule);

    const snap = await query.get();
    let logs = snap.docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        ...d,
        module: d.module || d.resource || 'system',
        actorName: d.actorName || d.performedBy?.name || 'System',
        actorEmail: d.actorEmail || d.performedBy?.email || '',
        actorRole: d.actorRole || d.performedBy?.role || 'system',
        actorUid: d.actorUid || d.performedBy?.uid || 'system',
        entityId: d.entityId || '',
        status: d.status || 'SUCCESS',
      };
    });

    if (role) logs = logs.filter((l) => l.actorRole === role);
    if (userId) logs = logs.filter((l) => l.actorUid === userId);
    if (recordId) logs = logs.filter((l) => l.entityId === recordId);
    if (status) logs = logs.filter((l) => l.status === status);
    if (fromDate) logs = logs.filter((l) => (l.createdAt || '') >= fromDate);
    if (toDate) logs = logs.filter((l) => (l.createdAt || '').slice(0, 10) <= toDate);
    if (search) {
      const s = search.toLowerCase();
      logs = logs.filter(
        (l) =>
          (l.action || '').toLowerCase().includes(s) ||
          (l.module || '').toLowerCase().includes(s) ||
          (l.actorName || '').toLowerCase().includes(s) ||
          (l.actorEmail || '').toLowerCase().includes(s) ||
          (l.entityId || '').toLowerCase().includes(s) ||
          (l.recordReference || '').toLowerCase().includes(s)
      );
    }

    logs.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const total = logs.length;
    const paged = logs.slice((pageNum - 1) * maxLimit, pageNum * maxLimit);

    return res.json({
      success: true,
      count: paged.length,
      total,
      page: pageNum,
      totalPages: Math.max(1, Math.ceil(total / maxLimit)),
      data: paged.map(item=>redact(item)),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function exportAuditLogs(req, res) {
  try {
    // Only super_admin should reach here via route middleware
    req.query.limit = 1000;
    req.query.page = 1;
    let logs = [];

    if (isMongoConnected()) {
      const docs = await AuditLog.find({}).sort({ createdAt: -1 }).limit(1000);
      logs = docs.map((d) => d.toJSON());
    } else {
      const snap = await db.collection(COLLECTIONS.AUDIT_LOGS).get();
      logs = snap.docs
        .map((doc) => ({ id: doc.id, ...doc.data() }))
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        .slice(0, 1000);
    }

    await recordSecurityEvent(req, {
      action: 'EXPORT_AUDIT_LOGS',
      status: 'SUCCESS',
      module: 'auditLogs',
      details: { count: logs.length },
    });

    const header = ['Timestamp', 'Action', 'Module', 'Entity ID', 'Actor Name', 'Actor Role', 'Status', 'Request ID', 'IP Address'];
    const escapeCsv = (value) => {
      let text = String(value ?? '');
      // CSV quoting does not stop spreadsheet applications evaluating formulas.
      if (/^[\t\r\n]/.test(text) || /^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = logs.map(item=>redact(item)).map((l) =>
      [
        l.createdAt,
        l.action,
        l.module || l.resource,
        l.entityId || '',
        l.actorName || l.performedBy?.name || '',
        l.actorRole || l.performedBy?.role || '',
        l.status || 'SUCCESS',
        l.requestId || '',
        l.ipAddress || '',
      ]
        .map(escapeCsv)
        .join(',')
    );

    const csv = [header.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit_logs_${Date.now()}.csv"`);
    return res.send(csv);
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function rejectAuditMutation(req, res) {
  await recordSecurityEvent(req, {
    action: 'AUDIT_TAMPER_ATTEMPT',
    status: 'DENIED',
    module: 'auditLogs',
    reason: 'Attempted modification or deletion of append-only audit log.',
    details: { method: req.method, path: req.originalUrl },
  });
  return res.status(403).json({
    success: false,
    message: 'Forbidden: Audit logs are immutable and append-only.',
    errorCode: 'AUDIT_IMMUTABLE',
  });
}

module.exports = {
  getAuditLogs,
  exportAuditLogs,
  rejectAuditMutation,
};
