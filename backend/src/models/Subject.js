const mongoose = require('mongoose');

const subjectSchema = new mongoose.Schema(
  {
    legacyId: {
      type: String,
      trim: true,
      index: { unique: true, sparse: true },
    },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: true,
    },
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },
    maxTheoryMarks: { type: Number, default: 80, min: 0 },
    maxPracticalMarks: { type: Number, default: 20, min: 0 },
    totalMaxMarks: { type: Number, default: 100, min: 1 },
    passingMarks: { type: Number, default: 33, min: 0 },
    isCompulsory: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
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

subjectSchema.index({ classId: 1, code: 1, sessionId: 1 }, { unique: true });
subjectSchema.index({ classId: 1, isActive: 1 });
subjectSchema.index({ sessionId: 1, isActive: 1 });

module.exports = mongoose.model('Subject', subjectSchema);
