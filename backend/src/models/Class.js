const mongoose = require('mongoose');

const classSchema = new mongoose.Schema(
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
    gradeLevel: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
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

classSchema.index({ gradeLevel: 1 });
classSchema.index({ isActive: 1, gradeLevel: 1 });

module.exports = mongoose.model('Class', classSchema);
