const mongoose = require('mongoose');

const feeReceiptSchema = new mongoose.Schema(
  {
    receiptNumber: { type: String, required: true, unique: true, trim: true },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FeePayment',
      required: true,
      unique: true,
    },
    studentFeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentFee', required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    legacyStudentId: { type: String, default: null },
    studentSnapshot: {
      name: { type: String, default: '' },
      enrollmentNumber: { type: String, default: '' },
      className: { type: String, default: '' },
      sectionName: { type: String, default: '' },
    },
    amount: { type: Number, required: true, min: 0.01 },
    paymentMethod: { type: String, required: true },
    paymentDate: { type: String, required: true },
    transactionId: { type: String, required: true },
    razorpayPaymentId: { type: String, default: null },
    issuedAt: { type: String, default: () => new Date().toISOString() },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    status: {
      type: String,
      enum: ['ISSUED', 'CANCELLED', 'REFUNDED'],
      default: 'ISSUED',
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

feeReceiptSchema.index({ studentId: 1, issuedAt: -1 });

module.exports = mongoose.model('FeeReceipt', feeReceiptSchema);
