const mongoose = require('mongoose');

const promotionRequestSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', default: null },
    legacyTeacherId: { type: String, default: null },
    teacherName: { type: String, default: '' },
    teacherEmail: { type: String, default: '' },
    currentSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    targetSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    currentClassId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    currentSectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    targetClassId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    targetSectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    studentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Student' }],
    legacyStudentIds: { type: [String], default: [] },
    reason: { type: String, default: 'Annual Academic Promotion' },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedByEmail: { type: String, default: null },
    reviewedAt: { type: String, default: null },
    rejectionReason: { type: String, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        return ret;
      },
    },
  }
);

promotionRequestSchema.index({ status: 1, createdAt: -1 });
promotionRequestSchema.index({ teacherId: 1, status: 1, createdAt: -1 });
promotionRequestSchema.index({ currentSessionId: 1, targetSessionId: 1, status: 1 });
promotionRequestSchema.index({ currentClassId: 1, targetClassId: 1, status: 1 });

module.exports = mongoose.model('PromotionRequest', promotionRequestSchema);
