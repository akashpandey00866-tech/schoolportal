const mongoose = require('mongoose');

const financialTransactionSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    transactionId: { type: String, required: true, unique: true, trim: true },
    type: {
      type: String,
      enum: [
        'FEE_PAYMENT',
        'FEE_REVERSAL',
        'EXPENSE',
        'EXPENSE_REVERSAL',
        'SALARY_PAYMENT',
        'DISCOUNT_ADJUSTMENT',
        'REFUND',
      ],
      required: true,
    },
    direction: { type: String, enum: ['CREDIT', 'DEBIT'], required: true },
    referenceModel: {
      type: String,
      enum: ['FeePayment', 'Expense', 'StaffSalary', 'StudentFee', null],
      default: null,
    },
    referenceId: { type: mongoose.Schema.Types.ObjectId, default: null },
    receiptNumber: { type: String, default: '' },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    legacyStudentId: { type: String, default: null },
    studentFeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentFee', default: null },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', default: null },
    amount: { type: Number, required: true, min: 0 },
    paymentMethod: { type: String, default: '' },
    paymentDate: { type: String, default: '' },
    transactionRef: { type: String, default: '' },
    gatewayOrderId: { type: String, default: null },
    gatewayPaymentId: { type: String, default: null },
    financialYear: { type: String, default: '' },
    remarks: { type: String, default: '' },
    status: {
      type: String,
      enum: ['COMPLETED', 'REVERSED', 'FAILED', 'REFUNDED'],
      default: 'COMPLETED',
    },
    processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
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

financialTransactionSchema.index({ type: 1, paymentDate: -1 });
financialTransactionSchema.index({ referenceId: 1 });

// Financial ledger is append-only
function blockLedgerMutation() {
  throw new Error('FinancialTransaction ledger entries are immutable and append-only.');
}
financialTransactionSchema.pre('updateOne', blockLedgerMutation);
financialTransactionSchema.pre('updateMany', blockLedgerMutation);
financialTransactionSchema.pre('findOneAndUpdate', blockLedgerMutation);
financialTransactionSchema.pre('deleteOne', blockLedgerMutation);
financialTransactionSchema.pre('deleteMany', blockLedgerMutation);
financialTransactionSchema.pre('findOneAndDelete', blockLedgerMutation);

module.exports = mongoose.model('FinancialTransaction', financialTransactionSchema);
