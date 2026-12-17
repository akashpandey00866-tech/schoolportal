const mongoose = require('mongoose');

// A prospect is intentionally kept separate from Student. Only an approved
// admission should create a student, portal user, or financial record.
const admissionInquirySchema = new mongoose.Schema(
  {
    studentName: { type: String, required: true, trim: true, maxlength: 120 },
    guardianName: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    email: { type: String, lowercase: true, trim: true, default: '', maxlength: 160 },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    className: { type: String, trim: true, default: '', maxlength: 80 },
    message: { type: String, trim: true, default: '', maxlength: 1000 },
    consent: { type: Boolean, required: true },
    status: { type: String, enum: ['new', 'contacted', 'closed'], default: 'new' },
  },
  { timestamps: true, toJSON: { virtuals: true, transform: (_doc, ret) => { ret.id = ret._id.toString(); return ret; } } }
);

admissionInquirySchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('AdmissionInquiry', admissionInquirySchema);
