const { db, COLLECTIONS } = require('../config/firebase');
const { publicErrorMessage } = require('../utils/errorResponse');
const { isMongoConnected } = require('../config/database');
const Notification = require('../models/Notification');

async function getMyNotifications(req, res) {
  try {
    const user = req.user;
    if (isMongoConnected()) {
      const filter = {
        $or: [{ recipientUserId: user._id }, { targetRole: user.role }],
      };
      const docs = await Notification.find(filter).sort({ createdAt: -1 }).limit(50);
      const unreadCount = docs.filter((n) => !n.isRead).length;
      return res.json({
        success: true,
        count: docs.length,
        unreadCount,
        data: docs.map((d) => d.toJSON()),
      });
    }

    const snap = await db.collection(COLLECTIONS.NOTIFICATIONS).get();
    const all = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((n) => n.recipientUserId === user.id || n.targetRole === user.role);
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
        if (!doc.recipientUserId && doc.targetRole && doc.targetRole !== req.user.role) {
          return res.status(403).json({ success: false, message: 'Forbidden.' });
        }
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
      if (!notification.recipientUserId && notification.targetRole && notification.targetRole !== req.user.role) {
        return res.status(403).json({ success: false, message: 'Forbidden.' });
      }
    }
    await ref.update({ isRead: true, readAt: now });
    return res.json({ success: true, message: 'Notification marked as read.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

module.exports = {
  getMyNotifications,
  markNotificationRead,
};
