const mongoose = require('mongoose');

const ROLES = [
  'super_admin',
  'admin',
  'teacher',
  'student',
  'accounts_admin',
  'accounts_staff',
];

const userSchema = new mongoose.Schema(
  {
    firebaseUid: {
      type: String,
      trim: true,
      index: { unique: true, sparse: true },
    },
    legacyId: {
      type: String,
      trim: true,
      index: { unique: true, sparse: true },
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true,
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ROLES,
      required: true,
      default: 'student',
    },
    isOwner: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    portalAccess: {
      type: [String],
      default: [],
    },
    permissions: {
      type: [String],
      default: [],
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      default: null,
    },
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Teacher',
      default: null,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    inviteStatus: {
      type: String,
      enum: ['PENDING', 'ACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
    },
    authProvider: {
      type: String,
      enum: ['password', 'google', 'invited'],
      default: 'invited',
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    // Profile fields
    phone: { type: String, default: '' },
    address: { type: String, default: '' },
    dateOfBirth: { type: String, default: '' },
    gender: { type: String, default: 'Not Specified' },
    photoUrl: { type: String, default: '' },
    photoPublicId: { type: String, default: '' },
    // Full Firebase Storage object path. Optional for backward compatibility
    // with records that only have the legacy filename in photoPublicId.
    photoPath: { type: String, default: '' },
    passwordHash: { type: String, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        ret.uid = ret.firebaseUid || ret.legacyId || ret.id;
        ret.name = ret.fullName;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

userSchema.index({ role: 1, isActive: 1 });

module.exports = {
  User: mongoose.model('User', userSchema),
  ROLES,
};
