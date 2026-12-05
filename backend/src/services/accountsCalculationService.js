/**
 * Financial Calculation Service for Accounts Department
 * Strictly handles all server-side financial arithmetic, balance validations,
 * salary deductions, and unique reference number generators.
 * 
 * Fee calculations now delegated to feeCalculationService for single source of truth.
 */

const {
  calculateFeeBreakdown,
  applyPayment,
  reversePayment,
  generateReceiptNumber,
  generateTransactionId,
  generateExpenseNumber,
  generateSalarySlipNumber,
  formatDateForDisplay,
  getPaymentStatusLabel,
  getStatusStyles
} = require('./feeCalculationService');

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

module.exports = {
  calculateFeeBreakdown,
  applyPayment,
  reversePayment,
  calculateSalaryNet,
  generateReceiptNumber,
  generateTransactionId,
  generateExpenseNumber,
  generateSalarySlipNumber,
  formatDateForDisplay,
  getPaymentStatusLabel,
  getStatusStyles
};
