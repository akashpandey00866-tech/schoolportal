const mongoose = require('mongoose');

const studentFeeSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    legacyStudentId: { type: String, default: null },
    feeStructureId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeeStructure', default: null },
    legacyFeeStructureId: { type: String, default: null },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    legacySessionId: { type: String, default: null },
    academicYear: { type: String, required: true, trim: true },
    studentName: { type: String, default: '' },
    studentEnrollment: { type: String, default: '' },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    legacyClassId: { type: String, default: null },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    legacySectionId: { type: String, default: null },
    tuitionFee: { type: Number, default: 0, min: 0 },
    admissionFee: { type: Number, default: 0, min: 0 },
    examinationFee: { type: Number, default: 0, min: 0 },
    transportFee: { type: Number, default: 0, min: 0 },
    libraryFee: { type: Number, default: 0, min: 0 },
    miscellaneousFee: { type: Number, default: 0, min: 0 },
    appliedDiscountIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Discount' }],
    discountAmount: { type: Number, default: 0, min: 0 },
    scholarshipAmount: { type: Number, default: 0, min: 0 },
    grossTotal: { type: Number, default: 0, min: 0 },
    netPayable: { type: Number, default: 0, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    pendingBalance: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['PENDING', 'PARTIAL', 'PAID', 'OVERDUE'],
      default: 'PENDING',
    },
    dueDate: { type: String, default: '' },
    frequency: { type: String, default: 'annual' },
    notes: { type: String, default: '' },
    lastPaymentDate: { type: String, default: null },
    lastPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeePayment', default: null },
    orphanReconciliationStatus: { type: String, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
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

studentFeeSchema.index(
  { studentId: 1, feeStructureId: 1, sessionId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      studentId: { $type: 'objectId' },
      feeStructureId: { $type: 'objectId' },
      sessionId: { $type: 'objectId' },
    },
  }
);
studentFeeSchema.index({ status: 1, classId: 1 });
studentFeeSchema.index({ studentId: 1, status: 1 });
studentFeeSchema.index({ sessionId: 1, classId: 1, status: 1 });
studentFeeSchema.index({ classId: 1, sectionId: 1, sessionId: 1, status: 1 });

// Support both branches of the student history lookup in newest-first order.
studentFeeSchema.index({ studentId: 1, createdAt: -1 });
studentFeeSchema.index({ legacyStudentId: 1, createdAt: -1 }, {
  partialFilterExpression: { legacyStudentId: { $type: 'string' } },
});

module.exports = mongoose.model('StudentFee', studentFeeSchema);
