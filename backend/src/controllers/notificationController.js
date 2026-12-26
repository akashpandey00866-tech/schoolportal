const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const Notification = require('../models/Notification');
const NotificationRead = require('../models/NotificationRead');

async function getMyNotifications(req, res) {
  try {
    const user = req.user;
    if (isMongoConnected()) {
      const filter = {
        $or: [{ recipientUserId: user._id }, { recipientUserId: null, targetRole: user.role }],
      };
      const docs = await Notification.find(filter).sort({ createdAt: -1 }).limit(50);
      const reads = await NotificationRead.find({ userId: user._id, notificationId: { $in: docs.filter((n) => !n.recipientUserId).map((n) => n._id) } }).select('notificationId').lean();
      const readIds = new Set(reads.map((r) => String(r.notificationId)));
      const notifications = docs.map((d) => ({ ...d.toJSON(), isRead: d.recipientUserId ? d.isRead : readIds.has(String(d._id)) }));
      const unreadCount = notifications.filter((n) => !n.isRead).length;
      return res.json({
        success: true,
        count: docs.length,
        unreadCount,
        data: notifications,
      });
    }

    const snap = await db.collection(COLLECTIONS.NOTIFICATIONS).get();
    const reads = await db.collection('notificationReads').where('userId', '==', user.id).get();
    const readIds = new Set(reads.docs.map((d) => d.data().notificationId));
    const all = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((n) => n.recipientUserId === user.id || (!n.recipientUserId && n.targetRole === user.role))
      .map((n) => ({ ...n, isRead: n.recipientUserId ? Boolean(n.isRead) : readIds.has(n.id) }));
    all.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const unreadCount = all.filter((n) => !n.isRead).length;
    return res.json({ success: true, count: all.length, unreadCount, data: all.slice(0, 50) });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

async function markNotificationRead(req, res) {
  try {
    const { id } = req.params;
    const now = new Date().toISOString();

    if (isMongoConnected()) {
      const doc = await Notification.findById(id);
      if (!doc) return res.status(404).json({ success: false, message: 'Notification not found.' });
      if (!req.user.isOwner) {
        if (doc.recipientUserId && String(doc.recipientUserId) !== String(req.user._id)) {
          return res.status(403).json({ success: false, message: 'Forbidden.' });
        }
        if (!doc.recipientUserId && doc.targetRole !== req.user.role) {
          return res.status(403).json({ success: false, message: 'Forbidden.' });
        }
      }
      if (!doc.recipientUserId) {
        await NotificationRead.updateOne({ notificationId: doc._id, userId: req.user._id }, { $setOnInsert: { readAt: now } }, { upsert: true });
        return res.json({ success: true, message: 'Notification marked as read.', data: { ...doc.toJSON(), isRead: true } });
      }
      doc.isRead = true;
      doc.readAt = now;
      await doc.save();
      return res.json({ success: true, message: 'Notification marked as read.', data: doc.toJSON() });
    }

    const ref = db.collection(COLLECTIONS.NOTIFICATIONS).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ success: false, message: 'Notification not found.' });
    const notification = snap.data();
    if (!req.user.isOwner) {
      if (notification.recipientUserId && String(notification.recipientUserId) !== String(req.user.id)) {
        return res.status(403).json({ success: false, message: 'Forbidden.' });
      }
      if (!notification.recipientUserId && notification.targetRole !== req.user.role) {
        return res.status(403).json({ success: false, message: 'Forbidden.' });
      }
    }
    if (!notification.recipientUserId) {
      await db.collection('notificationReads').doc(`${req.user.id}_${id}`).set({ userId: req.user.id, notificationId: id, readAt: now });
    } else {
      await ref.update({ isRead: true, readAt: now });
    }
    return res.json({ success: true, message: 'Notification marked as read.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getMyNotifications,
  markNotificationRead,
};
