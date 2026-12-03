const mongoose = require('mongoose');

const assignedClassSchema = new mongoose.Schema(
  {
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    isClassTeacher: { type: Boolean, default: false },
  },
  { _id: false }
);

const teacherSchema = new mongoose.Schema(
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
    employeeCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      unique: true,
    },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    phone: { type: String, default: '' },
    designation: { type: String, default: '' },
    department: { type: String, default: '' },
    basicSalary: { type: Number, default: 0, min: 0 },
    assignedSubjects: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Subject' }],
    assignedClasses: {
      type: [assignedClassSchema],
      default: [],
    },
    address: { type: String, default: '' },
    dateOfBirth: { type: String, default: '' },
    gender: { type: String, default: 'Not Specified' },
    dateOfJoining: { type: String, default: '' },
    photoUrl: { type: String, default: '' },
    photoPublicId: { type: String, default: '' },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        ret.employeeId = ret.employeeCode;
        ret.name = ret.fullName;
        return ret;
      },
    },
  }
);

teacherSchema.index({ status: 1 });

module.exports = mongoose.model('Teacher', teacherSchema);
