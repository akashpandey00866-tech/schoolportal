const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  _id: { type: String, maxlength: 45 },
  active: { type: Boolean, default: true },
  reason: { type: String, maxlength: 160, default: '' },
  changedAt: { type: Date, default: Date.now },
  changedBy: { type: String, maxlength: 80, default: '' },
}, { versionKey: false });
module.exports = mongoose.model('BlockedIp', schema);
