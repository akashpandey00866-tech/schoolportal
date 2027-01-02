const express = require('express');
const rateLimit = require('express-rate-limit');
const authenticate = require('../middleware/authMiddleware');
const { requireSuperAdmin } = require('../middleware/roleMiddleware');
const { recordAudit } = require('../services/auditService');
const { db } = require('../config/firebase');
const { isMongoConnected } = require('../config/database');
const ActivityEvent = require('../models/ActivityEvent');
const { normalizeIp } = require('../utils/clientIp');
const { setBlocked, blockedPage } = require('../services/ipBlockService');
const { activityDevice } = require('../utils/activityDevice');
const { activityStudentClasses } = require('../services/activityStudentClasses');

const router = express.Router();
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const pages = new Set(['/', '/about', '/academics', '/facilities', '/gallery', '/notices', '/admissions', '/contact', '/fee-structure', '/privacy-policy', '/terms', '/refund-policy', '/admin', '/admin/students', '/admin/teachers', '/admin/classes', '/admin/subjects', '/admin/sessions', '/admin/examinations', '/admin/marks', '/admin/results', '/admin/publication', '/admin/promotions', '/admin/users', '/admin/settings', '/admin/audit-logs', '/admin/activity', '/admin/attendance', '/admin/accounts', '/teacher', '/teacher/marks-entry', '/teacher/results', '/teacher/promotions', '/teacher/attendance', '/student', '/student/fees', '/student/attendance', '/student/online-payments', '/student/history', '/accounts', '/publication']);
for (const page of ['/admin/public-website', '/admin/school-profile', '/admin/attendance/mark', '/admin/attendance/reports', '/admin/attendance/history', '/teacher/attendance/mark', '/teacher/attendance/history', '/teacher/attendance/reports', '/student/marksheets']) pages.add(page);
for (const prefix of ['/accounts', '/admin/accounts']) {
  for (const suffix of ['/fee-structures', '/student-fees', '/fee-collection', '/receipts', '/expenses', '/salaries', '/discounts', '/reports']) pages.add(prefix + suffix);
}
const actions = new Set(['navigate', 'save', 'submit', 'search', 'filter', 'reset', 'download', 'print', 'refresh', 'open', 'close', 'other']);
const enabled = () => process.env.ACTIVITY_TRACKING_ENABLED === 'true';
const eventLimiter = rateLimit({ windowMs: 60_000, max: 120, standardHeaders: true, legacyHeaders: false });

// Only allow-listed names and paths are accepted. No form fields, query strings,
// tokens, raw browser fingerprints or arbitrary button text are stored.
router.post('/events', eventLimiter, (req, res, next) => {
  if (!enabled()) return res.status(204).end();
  return req.headers.authorization ? authenticate(req, res, next) : next();
}, async (req, res) => {
  const { type, page, action = '' } = req.body || {};
  if (!['page_view', 'click'].includes(type) || !pages.has(page) || (type === 'click' && !actions.has(action)) || (type === 'page_view' && action)) {
    return res.status(400).json({ success: false, message: 'Invalid event.' });
  }
  const ip = normalizeIp(req.ip);
  if (!ip) return res.status(400).json({ success: false, message: 'Client IP unavailable.' });
  const now = new Date();
  const event = { type, page, action, ip, userId: String(req.user?.id || '').slice(0, 80), userName: String(req.user?.fullName || req.user?.name || '').slice(0, 100), role: req.user?.role || 'visitor', device: activityDevice(req.headers['user-agent'], req.headers['sec-ch-ua-mobile'], req.body?.deviceHint), createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + RETENTION_MS).toISOString() };
  try {
    if (isMongoConnected()) {
      // Ensure TTL protection is in place before retaining personal activity data.
      await ActivityEvent.init();
      const indexes = await ActivityEvent.collection.indexes();
      if (!indexes.some(index => index.key?.expiresAt === 1 && index.expireAfterSeconds === 0)) {
        return res.status(503).json({ success: false, message: 'Activity retention index is unavailable.' });
      }
      await ActivityEvent.create(event);
    } else {
      const old = await db.collection('activityEvents').get();
      await Promise.all(old.docs.filter((d) => new Date(d.data().expiresAt).getTime() <= Date.now()).map((d) => db.collection('activityEvents').doc(d.id).delete()));
      await db.collection('activityEvents').add(event);
    }
    return res.status(204).end();
  } catch (_) {
    return res.status(503).json({ success: false, message: 'Activity service unavailable.' });
  }
});

router.use(authenticate, requireSuperAdmin);
router.get('/summary', async (req, res) => {
  const requested = req.query.blockPage ?? '1';
  if (typeof requested !== 'string' || !/^[1-9][0-9]{0,6}$/.test(requested)) {
    return res.status(400).json({success:false,message:'Invalid block page.'});
  }
  try {
    const since = new Date(Date.now() - RETENTION_MS);
    let rows, totals, byIp, byAction, byUser;
    let retentionReady = !isMongoConnected();
    if (isMongoConnected()) {
      try {
        const indexes = await ActivityEvent.collection.indexes();
        retentionReady = indexes.some((index) => index.key?.expiresAt === 1 && index.expireAfterSeconds === 0);
      } catch (error) {
        if (error.code !== 26 && error.codeName !== 'NamespaceNotFound') throw error;
      }
      const [recent, aggregated] = await Promise.all([
        ActivityEvent.find({ createdAt: { $gte: since }, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).limit(500).lean(),
        ActivityEvent.aggregate([{ $match: { createdAt: { $gte: since }, expiresAt: { $gt: new Date() } } }, { $facet: {
          totals: [{ $group: { _id: null, views: { $sum: { $cond: [{ $eq: ['$type', 'page_view'] }, 1, 0] } }, clicks: { $sum: { $cond: [{ $eq: ['$type', 'click'] }, 1, 0] } } } }],
          ips: [{ $group: { _id: '$ip', events: { $sum: 1 }, lastSeen: { $max: '$createdAt' } } }, { $sort: { lastSeen: -1 } }, { $limit: 100 }],
          users: [{ $group: { _id: { userId: '$userId', role: '$role' }, userName: { $first: '$userName' }, views: { $sum: { $cond: [{ $eq: ['$type', 'page_view'] }, 1, 0] } }, clicks: { $sum: { $cond: [{ $eq: ['$type', 'click'] }, 1, 0] } }, lastSeen: { $max: '$createdAt' } } }, { $sort: { lastSeen: -1 } }, { $limit: 100 }],
          actions: [{ $match: { type: 'click' } }, { $group: { _id: { action: '$action', page: '$page' }, count: { $sum: 1 } } }, { $sort: { count: -1 } }],
        } }]).option({ maxTimeMS: 10000 }),
      ]);
      rows = recent;
      totals = aggregated[0]?.totals?.[0] || { views: 0, clicks: 0 };
      byIp = (aggregated[0]?.ips || []).map((row) => ({ ip: row._id, events: row.events, lastSeen: row.lastSeen }));
      byUser = (aggregated[0]?.users || []).map((row) => ({ userId: row._id.userId, userName: row.userName || '', role: row._id.role, views: row.views, clicks: row.clicks, lastSeen: row.lastSeen }));
      byAction = (aggregated[0]?.actions || []).map((row) => ({ page: row._id.page, action: row._id.action, count: row.count }));
    }
    else {
      const snap = await db.collection('activityEvents').get();
      const all = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => new Date(d.createdAt) >= since && new Date(d.expiresAt) > new Date()).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      rows = all.slice(0, 500);
      totals = { views: all.filter((d) => d.type === 'page_view').length, clicks: all.filter((d) => d.type === 'click').length };
      const ips = new Map(), users = new Map(), actionsCount = new Map();
      for (const row of all) {
        const item = ips.get(row.ip) || { ip: row.ip, events: 0, lastSeen: row.createdAt };
        item.events++; ips.set(row.ip, item);
        const userKey = JSON.stringify([row.userId || '', row.role]);
        const user = users.get(userKey) || { userId: row.userId || '', userName: row.userName || '', role: row.role, views: 0, clicks: 0, lastSeen: row.createdAt };
        if (row.type === 'click') user.clicks++; else user.views++;
        users.set(userKey, user);
        if (row.type === 'click') {
          const key = JSON.stringify([row.page, row.action]);
          actionsCount.set(key, (actionsCount.get(key) || 0) + 1);
        }
      }
      byIp = [...ips.values()].slice(0, 100);
      byUser = [...users.values()].slice(0, 100);
      byAction = [...actionsCount].map(([key, count]) => { const [page, action] = JSON.parse(key); return { page, action, count }; }).sort((a, b) => b.count - a.count);
    }
    let studentClasses = new Map();
    let studentClassesAvailable = true;
    try { studentClasses = await activityStudentClasses(byUser, isMongoConnected()); }
    catch (error) {
      studentClassesAvailable = false;
      console.warn('[Activity] Student class lookup failed:', error.code || error.name);
    }
    byUser = byUser.map(row => ({ ...row, studentClassName: row.role === 'student' ? studentClasses.get(String(row.userId || '')) || null : null }));
    const blocks = await blockedPage(Number(requested),byIp.map(row=>row.ip));
    byIp = byIp.map(row=>({...row,blocked:blocks.matched.has(row.ip)}));
    return res.json({ success: true, data: { enabled: enabled(), retentionDays: 7, retentionReady, studentClassesAvailable, totals, byIp, byUser, byAction, events: rows, blocked: blocks.entries, blockedTotal: blocks.total, blockPage: blocks.page, blockPages: blocks.pages, currentIp: normalizeIp(req.ip), sampleLimit: 500 } });
  } catch (_) { return res.status(503).json({ success: false, message: 'Activity data unavailable.' }); }
});

router.post('/blocks', async (req, res) => {
  const ip = normalizeIp(req.body?.ip);
  const ownIp = normalizeIp(req.ip);
  if (!ip || !ownIp || ip === ownIp) return res.status(400).json({ success: false, message: 'Invalid IP or your current IP cannot be blocked.' });
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 160) : '';
  try {
    await setBlocked(ip, true, reason, String(req.user.id));
    await recordAudit(req, { action: 'IP_BLOCKED', module: 'security', entityType: 'ip', entityId: ip, reason });
    return res.json({ success: true, message: 'IP blocked at the application API.' });
  } catch (_) { return res.status(503).json({ success: false, message: 'Could not block IP.' }); }
});

router.delete('/blocks', async (req, res) => {
  const ip = normalizeIp(req.body?.ip);
  if (!ip) return res.status(400).json({ success: false, message: 'Invalid IP.' });
  try {
    await setBlocked(ip, false, '', String(req.user.id));
    await recordAudit(req, { action: 'IP_UNBLOCKED', module: 'security', entityType: 'ip', entityId: ip });
    return res.json({ success: true, message: 'IP unblocked.' });
  } catch (_) { return res.status(503).json({ success: false, message: 'Could not unblock IP.' }); }
});

module.exports = router;
