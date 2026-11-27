const mongoose = require('mongoose');

const schoolSettingSchema = new mongoose.Schema(
  {
    singletonKey: { type: String, default: 'default', unique: true },
    schoolName: { type: String, required: true, default: 'St. Xavier Public Senior Secondary School' },
    affiliationCode: { type: String, default: '' },
    schoolCode: { type: String, default: '' },
    address: { type: String, default: '' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    website: { type: String, default: '' },
    logoUrl: { type: String, default: '' },
    passingPercentage: { type: Number, default: 33, min: 0, max: 100 },
    enableRankDisplay: { type: Boolean, default: true },
    principalName: { type: String, default: '' },
    principalSignatureText: { type: String, default: 'Authorized Signatory / Principal' },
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

module.exports = mongoose.model('SchoolSetting', schoolSettingSchema);
