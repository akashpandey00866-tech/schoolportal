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
      const docs = await Notification.find({...filter,$and:[{$or:[{expiresAt:null},{expiresAt:{$gt:new Date()}}]}]}).sort({ createdAt: -1 }).limit(50);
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
      .filter(n=>!n.expiresAt || new Date(n.expiresAt)>new Date())
      .filter((n) => n.recipientUserId === user.id || (!n.recipientUserId && n.targetRole === user.role))
      .map((n) => ({ ...n, isRead: n.recipientUserId ? Boolean(n.isRead) : readIds.has(n.id) }));
    all.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const unreadCount = all.filter((n) => !n.isRead).length;
    return res.json({ success: true, count: all.length, unreadCount, data: all.slice(0, 50) });
  } catch (error) {
    return res.status(500).json({ success: false, message: publicErrorMessage(error) });
  }
}

const unavailable=res=>res.status(404).json({success:false,message:'This update is unavailable.'});
function validNoticeId(id) {
  return isMongoConnected()? /^[a-f0-9]{24}$/i.test(id) : /^[a-zA-Z0-9_-]{1,64}$/.test(id);
}
async function openNotification(req,res) {
  res.set('Cache-Control','private, no-store');
  const {id}=req.params;
  const user=req.user;
  if(!validNoticeId(id)) return unavailable(res);
  try {
    let item;
    if(isMongoConnected()){
      if(!user._id) return unavailable(res);
      item=await Notification.findOne({_id:id,$or:[{recipientUserId:user._id},{recipientUserId:null,targetRole:user.role}]}).lean();
    } else {
      const snap=await db.collection(COLLECTIONS.NOTIFICATIONS).doc(id).get();
      if(!snap.exists) return unavailable(res);
      item=snap.data();
      if(item.recipientUserId ? item.recipientUserId!==user.id : item.targetRole!==user.role) return unavailable(res);
    }
    if(!item || (item.expiresAt && !(new Date(item.expiresAt)>new Date()))) return unavailable(res);
    return res.json({success:true,data:{id,title:item.title,message:item.message,expiresAt:item.expiresAt}});
  } catch {return res.status(503).json({success:false,message:'Service unavailable.'});}
}

async function markNotificationRead(req, res) {
  try {
    const { id } = req.params;
    if(!validNoticeId(id)) return unavailable(res);
    const now = new Date().toISOString();

    if (isMongoConnected()) {
      const doc = await Notification.findById(id);
      if (!doc || (doc.expiresAt && !(doc.expiresAt>new Date()))) return unavailable(res);
      if (!req.user.isOwner) {
        if (doc.recipientUserId && String(doc.recipientUserId) !== String(req.user._id)) {
          return unavailable(res);
        }
        if (!doc.recipientUserId && doc.targetRole !== req.user.role) {
          return unavailable(res);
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
    if (!snap.exists) return unavailable(res);
    const notification = snap.data();
    if(notification.expiresAt && !(new Date(notification.expiresAt)>new Date())) return unavailable(res);
    if (!req.user.isOwner) {
      if (notification.recipientUserId && String(notification.recipientUserId) !== String(req.user.id)) {
        return unavailable(res);
      }
      if (!notification.recipientUserId && notification.targetRole !== req.user.role) {
        return unavailable(res);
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
  openNotification,
  getMyNotifications,
  markNotificationRead,
};
