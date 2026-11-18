/**
 * Financial Calculation Service for Accounts Department
 * Strictly handles all server-side financial arithmetic, balance validations,
 * salary deductions, and unique reference number generators.
 */

function calculateFeeBreakdown({
  tuitionFee = 0,
  admissionFee = 0,
  examinationFee = 0,
  transportFee = 0,
  libraryFee = 0,
  miscellaneousFee = 0,
  discountAmount = 0,
  scholarshipAmount = 0,
  paidAmount = 0,
  dueDate = ''
}) {
  const grossTotal =
    Number(tuitionFee || 0) +
    Number(admissionFee || 0) +
    Number(examinationFee || 0) +
    Number(transportFee || 0) +
    Number(libraryFee || 0) +
    Number(miscellaneousFee || 0);

  const totalConcession = Number(discountAmount || 0) + Number(scholarshipAmount || 0);
  const netPayable = Math.max(0, grossTotal - totalConcession);
  const currentPaid = Number(paidAmount || 0);
  const pendingBalance = Math.max(0, netPayable - currentPaid);

  let status = 'PENDING';
  if (currentPaid >= netPayable && netPayable > 0) {
    status = 'PAID';
  } else if (currentPaid > 0 && currentPaid < netPayable) {
    status = 'PARTIAL';
  } else if (currentPaid === 0 && dueDate) {
    const today = new Date().toISOString().split('T')[0];
    if (dueDate < today) {
      status = 'OVERDUE';
    }
  }

  return {
    grossTotal,
    totalConcession,
    netPayable,
    paidAmount: currentPaid,
    pendingBalance,
    status
  };
}

function calculateSalaryNet({ basicSalary = 0, allowances = 0, deductions = 0 }) {
  const basic = Number(basicSalary || 0);
  const allow = Number(allowances || 0);
  const deduct = Number(deductions || 0);
  const netSalary = Math.max(0, basic + allow - deduct);

  return {
    basicSalary: basic,
    allowances: allow,
    deductions: deduct,
    netSalary
  };
}

function generateReceiptNumber() {
  const year = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `REC-${year}-${rand}`;
}

function generateTransactionId() {
  const year = new Date().getFullYear();
  const rand = Math.floor(10000 + Math.random() * 90000);
  return `TXN-${year}-${rand}`;
}

function generateExpenseNumber() {
  const year = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `EXP-${year}-${rand}`;
}

function generateSalarySlipNumber() {
  const year = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `SAL-${year}-${rand}`;
}

module.exports = {
  calculateFeeBreakdown,
  calculateSalaryNet,
  generateReceiptNumber,
  generateTransactionId,
  generateExpenseNumber,
  generateSalarySlipNumber
};
