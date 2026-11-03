const { db, COLLECTIONS } = require('../config/firebase');

async function getAuditLogs(req, res) {
  try {
    const { action, resource, limit = 100 } = req.query;

    let query = db.collection(COLLECTIONS.AUDIT_LOGS);

    if (action) query = query.where('action', '==', action);
    if (resource) query = query.where('resource', '==', resource);

    const snap = await query.get();
    let logs = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // Sort descending by createdAt
    logs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    if (limit) {
      logs = logs.slice(0, parseInt(limit, 10));
    }

    return res.json({ success: true, count: logs.length, data: logs });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

module.exports = {
  getAuditLogs
};
