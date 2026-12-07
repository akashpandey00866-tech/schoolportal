const mongoose = require('mongoose');

const otpSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    purpose: {
      type: String,
      enum: ['password_reset', 'password_reset_link', 'password_reset_token'],
      required: true,
      default: 'password_reset',
    },
    otpHash: {
      type: String,
      required: function() { return this.purpose === 'password_reset'; },
    },
    resetToken: {
      type: String,
      required: function() { return this.purpose === 'password_reset_token'; },
      select: false, // Stores SHA-256 hash of opaque reset token; unique sparse index declared below
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    maxAttempts: {
      type: Number,
      default: 5,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expireAfterSeconds: 0 },
    },
    verified: {
      type: Boolean,
      default: false,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    consumed: {
      type: Boolean,
      default: false,
    },
    consumedAt: {
      type: Date,
      default: null,
    },
    lastSentAt: {
      type: Date,
      default: null,
    },
    resendCooldownSeconds: {
      type: Number,
      default: 60,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret.otpHash;
        delete ret.resetToken;
        return ret;
      },
    },
  }
);

otpSchema.index({ email: 1, purpose: 1, createdAt: -1 });
otpSchema.index({ resetToken: 1 }, { unique: true, sparse: true });

/**
 * Hash OTP using bcrypt
 */
async function hashOtp(otp) {
  const bcrypt = require('bcryptjs');
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(otp, salt);
}

/**
 * Verify OTP against stored hash
 */
async function verifyOtp(otpHash, plainOtp) {
  const bcrypt = require('bcryptjs');
  return bcrypt.compare(plainOtp, otpHash);
}

/**
 * Generate a cryptographically secure 6-digit OTP
 */
function generateOtp() {
  const crypto = require('crypto');
  // Generate 6 digits (000000-999999)
  const buffer = crypto.randomBytes(4);
  const num = buffer.readUInt32BE(0);
  return String(num % 1000000).padStart(6, '0');
}

/**
 * Generate a cryptographically secure opaque reset token (64 hex chars)
 */
function generateResetToken() {
  const crypto = require('crypto');
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hash an opaque reset token with SHA-256 before database storage/lookup
 */
function hashResetToken(rawToken) {
  const crypto = require('crypto');
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

module.exports = {
  Otp: mongoose.model('Otp', otpSchema),
  hashOtp,
  verifyOtp,
  generateOtp,
  generateResetToken,
  hashResetToken,
};