const { nonNegativeNumber, rupeesToPaise, paiseToRupees, monetaryError } = require('./moneyService');

/**
 * Centralized Fee Calculation Service
 * Single source of truth for ALL fee arithmetic (backend + frontend compatible)
 * 
 * Used by: feeStructureController, studentFeeController, feePaymentController,
 *          StudentFeeDetails, StudentOnlinePayments, FeeCollection, receiptPdfService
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
  const componentFields = [
    ['tuitionFee', tuitionFee],
    ['admissionFee', admissionFee],
    ['examinationFee', examinationFee],
    ['transportFee', transportFee],
    ['libraryFee', libraryFee],
    ['miscellaneousFee', miscellaneousFee]
  ];
  const components = {};
  let grossPaise = 0;
  for (const [field, rawValue] of componentFields) {
    const paise = rupeesToPaise(rawValue, field);
    components[field] = paiseToRupees(paise, field);
    grossPaise += paise;
  }

  const discountPaise = rupeesToPaise(discountAmount, 'discountAmount');
  const scholarshipPaise = rupeesToPaise(scholarshipAmount, 'scholarshipAmount');
  const concessionPaise = discountPaise + scholarshipPaise;
  if (concessionPaise > grossPaise) {
    throw monetaryError('Total discounts and scholarships cannot exceed the gross fee.', 'CONCESSION_EXCEEDS_GROSS');
  }
  const netPaise = Math.max(0, grossPaise - concessionPaise);
  const paidPaise = rupeesToPaise(paidAmount, 'paidAmount');
  const pendingPaise = Math.max(0, netPaise - paidPaise);

  const grossTotal = paiseToRupees(grossPaise, 'grossTotal');
  const totalConcession = paiseToRupees(concessionPaise, 'totalConcession');
  const netPayable = paiseToRupees(netPaise, 'netPayable');
  const currentPaid = paiseToRupees(paidPaise, 'paidAmount');
  const pendingBalance = paiseToRupees(pendingPaise, 'pendingBalance');

  let status = 'PENDING';
  if (netPaise > 0 && paidPaise >= netPaise) {
    status = 'PAID';
  } else if (paidPaise > 0 && paidPaise < netPaise) {
    status = 'PARTIAL';
  } else if (paidPaise === 0 && dueDate) {
    const today = new Date().toISOString().split('T')[0];
    if (dueDate < today) status = 'OVERDUE';
  }

  return {
    components,
    grossTotal,
    totalConcession,
    discountAmount: paiseToRupees(discountPaise, 'discountAmount'),
    scholarshipAmount: paiseToRupees(scholarshipPaise, 'scholarshipAmount'),
    netPayable,
    paidAmount: currentPaid,
    pendingBalance,
    status
  };
}

/**
 * Apply payment to student fee record - returns updated values
 */
function applyPayment({ netPayable = 0, paidAmount = 0, paymentAmount = 0 }) {
  const netPaise = rupeesToPaise(netPayable, 'netPayable');
  const paidPaise = rupeesToPaise(paidAmount, 'paidAmount');
  const paymentPaise = rupeesToPaise(paymentAmount, 'paymentAmount');
  const newPaidPaise = paidPaise + paymentPaise;
  const newPendingPaise = Math.max(0, netPaise - newPaidPaise);
  let newStatus = 'PENDING';
  if (newPaidPaise >= netPaise && netPaise > 0) {
    newStatus = 'PAID';
  } else if (newPaidPaise > 0) {
    newStatus = 'PARTIAL';
  }
  return {
    newPaidAmount: paiseToRupees(newPaidPaise, 'paidAmount'),
    newPendingBalance: paiseToRupees(newPendingPaise, 'pendingBalance'),
    newStatus,
  };
}

/**
 * Reverse payment from student fee record
 */
function reversePayment({ netPayable = 0, paidAmount = 0, paymentAmount = 0 }) {
  const netPaise = rupeesToPaise(netPayable, 'netPayable');
  const paidPaise = rupeesToPaise(paidAmount, 'paidAmount');
  const paymentPaise = rupeesToPaise(paymentAmount, 'paymentAmount');
  const newPaidPaise = Math.max(0, paidPaise - paymentPaise);
  const newPendingPaise = Math.max(0, netPaise - newPaidPaise);
  let newStatus = 'PENDING';
  if (newPaidPaise >= netPaise && netPaise > 0) {
    newStatus = 'PAID';
  } else if (newPaidPaise > 0) {
    newStatus = 'PARTIAL';
  }
  return {
    newPaidAmount: paiseToRupees(newPaidPaise, 'paidAmount'),
    newPendingBalance: paiseToRupees(newPendingPaise, 'pendingBalance'),
    newStatus,
  };
}

/**
 * Generate sequential receipt number (no collision risk)
 * Format: REC-YYYY-NNNNNN
 *
 * NOTE: This in-memory version is for frontend compatibility only.
 * Backend should use generateReceiptNumberAsync() from accountsCalculationService
 * which uses atomic MongoDB counter for persistence across restarts.
 */
let receiptCounter = 0;
function generateReceiptNumber() {
  const year = new Date().getFullYear();
  receiptCounter = (receiptCounter % 999999) + 1;
  return `REC-${year}-${String(receiptCounter).padStart(6, '0')}`;
}

/**
 * Async version for backend - uses atomic MongoDB counter
 * This persists across restarts and handles concurrency safely
 * @param {Object} studentFeeDoc - StudentFee document with studentEnrollment and studentName
 * @returns {Promise<string>} - Formatted receipt number (e.g., ENR2025001-AKASH-2026-27-001)
 */
async function generateReceiptNumberAsync(studentFeeDoc) {
  // Dynamic import to avoid circular dependency
  const { getNextReceiptNumber } = require('../models/ReceiptCounter');
  return getNextReceiptNumber(studentFeeDoc);
}

/**
 * Generate sequential transaction ID (in-memory version for frontend compatibility)
 * Format: TXN-YYYY-NNNNNN
 *
 * NOTE: This in-memory version is for frontend compatibility only.
 * Backend should use generateTransactionIdAsync() which uses atomic MongoDB counter
 * for persistence across restarts and concurrency safety.
 */
let txnCounter = 0;
function generateTransactionId() {
  const year = new Date().getFullYear();
  txnCounter = (txnCounter % 999999) + 1;
  return `TXN-${year}-${String(txnCounter).padStart(6, '0')}`;
}

/**
 * Async version for backend - uses atomic MongoDB counter
 * This persists across restarts and handles concurrency safely
 * @returns {Promise<string>} - Formatted transaction ID (e.g., TXN-2026-000001)
 */
async function generateTransactionIdAsync() {
  // Dynamic import to avoid circular dependency
  const { getNextTransactionId } = require('../models/TransactionCounter');
  return getNextTransactionId();
}

/**
 * Generate sequential expense number (in-memory version for frontend compatibility)
 * Backend should use generateExpenseNumberAsync() from accountsCalculationService
 */
let expCounter = 0;
function generateExpenseNumber() {
  const year = new Date().getFullYear();
  expCounter = (expCounter % 999999) + 1;
  return `EXP-${year}-${String(expCounter).padStart(6, '0')}`;
}

/**
 * Async version for backend - uses atomic MongoDB counter
 * This persists across restarts and handles concurrency safely
 * @returns {Promise<string>} - Formatted expense number (e.g., EXP-2026-000001)
 */
async function generateExpenseNumberAsync() {
  // Dynamic import to avoid circular dependency
  const { getNextExpenseNumber } = require('../models/ExpenseCounter');
  return getNextExpenseNumber();
}

/**
 * Generate sequential salary slip number (in-memory version for frontend compatibility)
 * Backend should use generateSalarySlipNumberAsync() from accountsCalculationService
 */
let salCounter = 0;
function generateSalarySlipNumber() {
  const year = new Date().getFullYear();
  salCounter = (salCounter % 999999) + 1;
  return `SAL-${year}-${String(salCounter).padStart(6, '0')}`;
}

/**
 * Async version for backend - uses atomic MongoDB counter
 * This persists across restarts and handles concurrency safely
 * @returns {Promise<string>} - Formatted salary slip number (e.g., SAL-2026-000001)
 */
async function generateSalarySlipNumberAsync() {
  // Dynamic import to avoid circular dependency
  const { getNextSalarySlipNumber } = require('../models/SalarySlipCounter');
  return getNextSalarySlipNumber();
}

/**
 * Consistent date formatting for display (Asia/Kolkata)
 */
function formatDateForDisplay(dateString, includeTime = true) {
  if (!dateString) return '—';
  try {
    const date = typeof dateString === 'string' && dateString.length === 10 
      ? new Date(dateString + 'T00:00:00') 
      : new Date(dateString);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      ...(includeTime && {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      })
    });
  } catch {
    return '—';
  }
}

/**
 * Get payment status label for display
 */
function getPaymentStatusLabel(status, pendingBalance) {
  const labels = {
    COMPLETED: 'COMPLETED',
    PENDING: 'PENDING',
    FAILED: 'FAILED',
    CANCELLED: 'CANCELLED',
    REFUNDED: 'REFUNDED',
    CREATED: 'CREATED'
  };
  // For student fee status
  const feeLabels = {
    PAID: 'PAID',
    PARTIAL: 'PARTIAL',
    PENDING: 'PENDING',
    OVERDUE: 'OVERDUE'
  };
  if (feeLabels[status]) return feeLabels[status];
  if (labels[status]) return labels[status];
  return status;
}

/**
 * Get status badge classes
 */
function getStatusStyles(status) {
  const styles = {
    PAID: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
    PARTIAL: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
    PENDING: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
    OVERDUE: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400',
    COMPLETED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
    FAILED: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400',
    CANCELLED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
    REFUNDED: 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
    CREATED: 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400'
  };
  return styles[status] || 'bg-slate-100 text-slate-600';
}

module.exports = {
  calculateFeeBreakdown,
  applyPayment,
  reversePayment,
  generateReceiptNumber,
  generateReceiptNumberAsync,
  generateTransactionId,
  generateTransactionIdAsync,
  generateExpenseNumber,
  generateExpenseNumberAsync,
  generateSalarySlipNumber,
  generateSalarySlipNumberAsync,
  formatDateForDisplay,
  getPaymentStatusLabel,
  getStatusStyles
};