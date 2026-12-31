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
    homePalette: { type: String, enum: ['emerald','plum','ocean','copper'], default: 'emerald' },
    homeLayout: { type: String, enum: ['split','editorial','panorama'], default: 'split' },
    aboutLayout: { type: String, enum: ['split','editorial','panorama'], default: 'editorial' },
    galleryLayout: { type: String, enum: ['panorama','grid'], default: 'panorama' },
    siteDepth: { type: Boolean, default: true },
    homeTitle: { type: String, default: '', maxlength: 60 },
    homeAccent: { type: String, default: '', maxlength: 60 },
    homeHidden: { type: [String], default: [] },
    tagline: { type: String, default: '' },
    coverImageUrl: { type: String, default: '' },
    introduction: { type: String, default: '' }, history: { type: String, default: '' }, vision: { type: String, default: '' }, mission: { type: String, default: '' },
    principalMessage: { type: String, default: '' }, establishmentYear: { type: String, default: '' }, schoolTimings: { type: String, default: '' }, workingDays: { type: String, default: '' },
    recognitionDetails: { type: String, default: '' }, locationUrl: { type: String, default: '' }, socialLinks: { type: Map, of: String, default: {} }, admissionInformation: { type: String, default: '' },
    publicProfilePublished: { type: Boolean, default: false },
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
