const mongoose = require('mongoose');

const feePaymentSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true },
    receiptNumber: { type: String, required: true, trim: true },
    transactionId: { type: String, required: true, trim: true },
    studentFeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentFee', required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    legacyStudentId: { type: String, default: null },
    studentName: { type: String, default: '' },
    studentEnrollment: { type: String, default: '' },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    legacyClassId: { type: String, default: null },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    amount: { type: Number, required: true, min: 0.01 },
    // Exact provider-side value used for order/payment reconciliation.
    amountPaise: { type: Number, min: 1 },
    platformFeePaise: { type: Number, min: 0 },
    gatewayAmountPaise: { type: Number, min: 1 },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    paymentMethod: {
      type: String,
      enum: ['cash', 'upi', 'bank_transfer', 'cheque', 'razorpay', 'other'],
      required: true,
    },
    paymentDate: { type: String, required: true },
    transactionRef: { type: String, default: '' },
    remarks: { type: String, default: '' },
    idempotencyKey: { type: String, trim: true },
    gatewayProvider: { type: String, enum: ['manual', 'razorpay'], default: 'manual' },
    razorpayOrderId: { type: String, trim: true },
    razorpayPaymentId: { type: String, trim: true },
    razorpaySignatureVerified: { type: Boolean, default: false },
    previousPaidAmount: { type: Number, default: 0 },
    newPaidAmount: { type: Number, default: 0 },
    totalFee: { type: Number, default: 0 },
    newPendingBalance: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['CREATED', 'PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REFUNDED'],
      default: 'COMPLETED',
    },
    collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    collectedByName: { type: String, default: '' },
    cancellationReason: { type: String, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelledAt: { type: String, default: null },
    refundId: { type: String, default: null },
    refundedAmount: { type: Number, default: 0 },
    refundOperation: {
      receipt: { type: String },
      reason: { type: String },
      requestedBy: { type: String },
      requestedAt: { type: Date },
    },
    // Actual payment completion timestamp (for Razorpay: payment capture time; for manual: verification time)
    paymentTimestamp: { type: String, default: null },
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

feePaymentSchema.index({ legacyId: 1 }, { unique: true, sparse: true });
feePaymentSchema.index({ receiptNumber: 1 }, { unique: true });
feePaymentSchema.index({ studentId: 1, paymentDate: -1 });
feePaymentSchema.index({ status: 1, paymentDate: -1 });
feePaymentSchema.index({ studentId: 1, status: 1, paymentDate: -1 });
feePaymentSchema.index({ classId: 1, sessionId: 1, paymentDate: -1 });
feePaymentSchema.index({ sessionId: 1, paymentDate: -1 });
feePaymentSchema.index({ paymentMethod: 1, paymentDate: -1 });
feePaymentSchema.index({ collectedBy: 1, paymentDate: -1 });
feePaymentSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

// Partial indexes support positive predicates. Keep every non-reversed
// schema status covered, including new ones added later.
feePaymentSchema.index(
  { transactionId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: feePaymentSchema.path('status').enumValues.filter(value => !['CANCELLED', 'REFUNDED'].includes(value)) } } }
);

// Partial unique indexes for Razorpay IDs - only enforce uniqueness for non-null, non-empty values
feePaymentSchema.index(
  { razorpayOrderId: 1 },
  { unique: true, partialFilterExpression: { razorpayOrderId: { $type: 'string', $gt: '' } } }
);
feePaymentSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string', $gt: '' } } }
);

// Support both branches of the student history lookup in newest-first order.
feePaymentSchema.index({ studentId: 1, createdAt: -1 });
feePaymentSchema.index({ legacyStudentId: 1, createdAt: -1 }, {
  partialFilterExpression: { legacyStudentId: { $type: 'string' } },
});

module.exports = mongoose.model('FeePayment', feePaymentSchema);
