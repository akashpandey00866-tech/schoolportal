const mongoose = require('mongoose');

const publicAnnouncementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    summary: { type: String, required: true, trim: true, maxlength: 1000 },
    publishedAt: { type: Date, default: Date.now },
    isPublished: { type: Boolean, default: false },
  },
  { timestamps: true, toJSON: { virtuals: true, transform: (_doc, ret) => { ret.id = ret._id.toString(); return ret; } } }
);
publicAnnouncementSchema.index({ isPublished: 1, publishedAt: -1 });
module.exports = mongoose.model('PublicAnnouncement', publicAnnouncementSchema);
