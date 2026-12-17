const mongoose = require('mongoose');

const sectionSchema = new mongoose.Schema(
  {
    legacyId: {
      type: String,
      trim: true,
      index: { unique: true, sparse: true },
    },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: true,
    },
    name: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    roomNumber: { type: String, default: '' },
    classTeacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Teacher',
      default: null,
    },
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

sectionSchema.index({ classId: 1, name: 1 }, { unique: true });
sectionSchema.index({ classId: 1, isActive: 1 });
sectionSchema.index({ classTeacherId: 1, isActive: 1 });

module.exports = mongoose.model('Section', sectionSchema);
