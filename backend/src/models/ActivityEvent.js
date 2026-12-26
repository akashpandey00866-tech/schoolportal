const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  type: { type: String, enum: ['page_view', 'click'], required: true },
  page: { type: String, required: true, maxlength: 80 },
  action: { type: String, maxlength: 40, default: '' },
  ip: { type: String, required: true, maxlength: 45 },
  userId: { type: String, maxlength: 80, default: '' },
  userName: { type: String, maxlength: 100, default: '' },
  role: { type: String, maxlength: 30, default: 'visitor' },
  device: { type: String, enum: ['mobile', 'tablet', 'desktop', 'unknown'], default: 'unknown' },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
}, { versionKey: false });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ createdAt: -1 });
schema.index({ ip: 1, createdAt: -1 });
module.exports = mongoose.model('ActivityEvent', schema);
