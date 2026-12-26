const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  notificationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Notification', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  readAt: { type: Date, default: Date.now },
});
schema.index({ notificationId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('NotificationRead', schema);
