const mongoose = require('mongoose');

const examinationSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    code: { type: String, required: true, uppercase: true, trim: true },
    title: { type: String, required: true, trim: true },
    weightage: { type: Number, default: 0, min: 0 },
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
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

examinationSchema.index({ sessionId: 1, code: 1 }, { unique: true });
examinationSchema.index({ sessionId: 1, isActive: 1 });
examinationSchema.index({ isActive: 1, startDate: -1 });

module.exports = mongoose.model('Examination', examinationSchema);
