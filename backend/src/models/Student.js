const mongoose = require('mongoose');

const studentHistorySchema = new mongoose.Schema(
  {
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    assignedAt: { type: String, default: () => new Date().toISOString() },
    promotedAt: { type: String, default: null },
    status: { type: String, default: 'admitted' },
    approvedBy: { type: String, default: null },
  },
  { _id: false }
);

const studentSchema = new mongoose.Schema(
  {
    legacyId: {
      type: String,
      trim: true,
      index: { unique: true, sparse: true },
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: { unique: true, sparse: true },
    },
    enrollmentNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      unique: true,
    },
    rollNumber: { type: String, trim: true, default: '' },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    dob: { type: String, default: '' },
    gender: { type: String, default: 'Not Specified' },
    guardianName: { type: String, default: '' },
    guardianPhone: { type: String, default: '' },
    address: { type: String, default: '' },
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: true,
    },
    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      default: null,
    },
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'graduated'],
      default: 'active',
    },
    history: {
      type: [studentHistorySchema],
      default: [],
    },
    // Profile fields
    admissionDate: { type: String, default: '' },
    parentOccupation: { type: String, default: '' },
    parentEmail: { type: String, default: '' },
    emergencyContact: { type: String, default: '' },
    bloodGroup: { type: String, default: '' },
    photoUrl: { type: String, default: '' },
    photoPublicId: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        // Legacy compatibility aliases for read responses during transition
        ret.currentClassId = ret.classId;
        ret.currentSectionId = ret.sectionId;
        ret.currentSessionId = ret.sessionId;
        return ret;
      },
    },
  }
);

studentSchema.index({ classId: 1, sectionId: 1, sessionId: 1, status: 1 });

module.exports = mongoose.model('Student', studentSchema);
