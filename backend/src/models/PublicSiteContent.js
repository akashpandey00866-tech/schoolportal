const mongoose = require('mongoose');

const publicSiteContentSchema = new mongoose.Schema({
  type: { type: String, required: true, enum: ['overview', 'principal_message', 'facility', 'gallery', 'achievement', 'event', 'admission_info', 'faculty'], index: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  body: { type: String, trim: true, default: '', maxlength: 4000 },
  imageUrl: { type: String, trim: true, default: '', maxlength: 2048 },
  published: { type: Boolean, default: false, index: true },
}, { timestamps: true, toJSON: { virtuals: true, transform: (_doc, ret) => { ret.id = ret._id.toString(); return ret; } } });
publicSiteContentSchema.index({ type: 1, published: 1, createdAt: -1 });
module.exports = mongoose.model('PublicSiteContent', publicSiteContentSchema);
