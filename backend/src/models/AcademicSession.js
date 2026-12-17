const mongoose = require('mongoose');

const academicSessionSchema = new mongoose.Schema(
  {
    legacyId: {
      type: String,
      trim: true,
      index: { unique: true, sparse: true },
    },
    name: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    startDate: { type: String, default: '' },
    endDate: { type: String, default: '' },
    isActive: { type: Boolean, default: false },
    isArchived: { type: Boolean, default: false },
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

academicSessionSchema.index({ isActive: 1 });
academicSessionSchema.index({ isArchived: 1, isActive: 1 });
academicSessionSchema.index({ startDate: -1, endDate: -1 });

module.exports = mongoose.model('AcademicSession', academicSessionSchema);
