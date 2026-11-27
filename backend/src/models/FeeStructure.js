const mongoose = require('mongoose');

const feeStructureSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    name: { type: String, required: true, trim: true },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    legacyClassId: { type: String, default: null },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    legacySessionId: { type: String, default: null },
    academicYear: { type: String, required: true, trim: true },
    tuitionFee: { type: Number, default: 0, min: 0 },
    admissionFee: { type: Number, default: 0, min: 0 },
    examinationFee: { type: Number, default: 0, min: 0 },
    transportFee: { type: Number, default: 0, min: 0 },
    libraryFee: { type: Number, default: 0, min: 0 },
    miscellaneousFee: { type: Number, default: 0, min: 0 },
    grossTotal: { type: Number, default: 0, min: 0 },
    frequency: {
      type: String,
      enum: ['monthly', 'quarterly', 'half-yearly', 'annual', 'one-time'],
      default: 'annual',
    },
    effectiveFrom: { type: String, default: '' },
    effectiveTo: { type: String, default: '' },
    dueDate: { type: String, default: '' },
    description: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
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

feeStructureSchema.index({ classId: 1, sessionId: 1, isActive: 1 });

module.exports = mongoose.model('FeeStructure', feeStructureSchema);
