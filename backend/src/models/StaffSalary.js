const mongoose = require('mongoose');

const staffSalarySchema = new mongoose.Schema(
  {
    legacyId: { type: String, trim: true, index: { unique: true, sparse: true } },
    slipNumber: { type: String, required: true, unique: true, trim: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', default: null },
    legacyTeacherId: { type: String, default: null },
    employeeName: { type: String, required: true, trim: true },
    designation: { type: String, default: '' },
    department: { type: String, default: '' },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 2000 },
    financialYear: { type: String, required: true },
    basicSalary: { type: Number, required: true, min: 0 },
    allowances: { type: Number, default: 0, min: 0 },
    deductions: { type: Number, default: 0, min: 0 },
    netSalary: { type: Number, required: true, min: 0 },
    paymentMethod: {
      type: String,
      enum: ['cash', 'upi', 'bank_transfer', 'cheque', 'other'],
      required: true,
    },
    paymentDate: { type: String, required: true },
    bankAccountNumber: { type: String, default: '' },
    remarks: { type: String, default: '' },
    transactionId: { type: String, default: null },
    status: { type: String, enum: ['PAID', 'PENDING', 'CANCELLED'], default: 'PAID' },
    processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    processedByName: { type: String, default: '' },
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

staffSalarySchema.index(
  { teacherId: 1, month: 1, year: 1 },
  { unique: true, partialFilterExpression: { teacherId: { $type: 'objectId' } } }
);
staffSalarySchema.index({ financialYear: 1, paymentDate: -1, status: 1 });
staffSalarySchema.index({ status: 1, paymentDate: -1 });
staffSalarySchema.index({ teacherId: 1, status: 1, paymentDate: -1 });
staffSalarySchema.index({ month: 1, year: 1, status: 1 });

module.exports = mongoose.model('StaffSalary', staffSalarySchema);
