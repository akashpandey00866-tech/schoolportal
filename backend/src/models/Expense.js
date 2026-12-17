const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    expenseNumber: { type: String, required: true, unique: true, trim: true },
    category: {
      type: String,
      enum: [
        'staff_salary', 'electricity_bill', 'water_bill', 'maintenance',
        'stationery', 'transportation', 'internet', 'examination_expenses',
        'events_and_functions', 'infrastructure', 'miscellaneous',
      ],
      required: true,
    },
    amount: { type: Number, required: true, min: 0.01 },
    expenseDate: { type: String, required: true },
    paymentMethod: {
      type: String,
      enum: ['cash', 'upi', 'bank_transfer', 'cheque', 'other'],
      required: true,
    },
    paidTo: { type: String, required: true, trim: true },
    invoiceNumber: { type: String, default: '' },
    attachmentUrl: { type: String, default: '' },
    description: { type: String, default: '' },
    financialYear: { type: String, required: true },
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    approvalStatus: {
      type: String,
      enum: ['APPROVED', 'PENDING', 'REJECTED'],
      default: 'APPROVED',
    },
    transactionId: { type: String, default: null },
    status: { type: String, enum: ['ACTIVE', 'DELETED'], default: 'ACTIVE' },
    isDeleted: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdByName: { type: String, default: '' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedAt: { type: String, default: null },
    deletionReason: { type: String, default: null },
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

expenseSchema.index({ expenseDate: -1, category: 1, isDeleted: 1 });
expenseSchema.index({ financialYear: 1, expenseDate: -1, isDeleted: 1 });
expenseSchema.index({ category: 1, expenseDate: -1, isDeleted: 1 });
expenseSchema.index({ paymentMethod: 1, expenseDate: -1, isDeleted: 1 });
expenseSchema.index({ sessionId: 1, expenseDate: -1, isDeleted: 1 });
expenseSchema.index({ createdBy: 1, expenseDate: -1 });

module.exports = mongoose.model('Expense', expenseSchema);
