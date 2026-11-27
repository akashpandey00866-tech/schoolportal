const mongoose = require('mongoose');

const discountSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    name: { type: String, required: true, trim: true, unique: true },
    type: { type: String, enum: ['percentage', 'fixed'], required: true },
    value: { type: Number, required: true, min: 0 },
    isScholarship: { type: Boolean, default: false },
    eligibilityCriteria: { type: String, default: '' },
    validFrom: { type: String, default: '' },
    validTo: { type: String, default: '' },
    requiresApproval: { type: Boolean, default: false },
    description: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedAt: { type: String, default: null },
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

discountSchema.index({ isActive: 1, isScholarship: 1 });

module.exports = mongoose.model('Discount', discountSchema);
