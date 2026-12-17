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
} = require('./feeCalculationService');

const { getNextReceiptNumber } = require('../models/ReceiptCounter');
const { rupeesToPaise, paiseToRupees, monetaryError } = require('./moneyService');

function calculateSalaryNet({ basicSalary = 0, allowances = 0, deductions = 0 }) {
  // Validate all payroll inputs as non-negative, finite, two-decimal amounts
  // before computing the ledger amount in exact integer paise.
  const basicPaise = rupeesToPaise(basicSalary, 'basicSalary');
  const allowPaise = rupeesToPaise(allowances, 'allowances');
  const deductPaise = rupeesToPaise(deductions, 'deductions');
  if (deductPaise > basicPaise + allowPaise) {
    throw monetaryError('deductions cannot exceed basic salary plus allowances.', 'SALARY_DEDUCTIONS_EXCEED_GROSS');
  }
  const netPaise = basicPaise + allowPaise - deductPaise;

  return {
    basicSalary: paiseToRupees(basicPaise, 'basicSalary'),
    allowances: paiseToRupees(allowPaise, 'allowances'),
    deductions: paiseToRupees(deductPaise, 'deductions'),
    netSalary: paiseToRupees(netPaise, 'netSalary'),
  };
}

module.exports = {
  calculateFeeBreakdown,
  applyPayment,
  reversePayment,
  calculateSalaryNet,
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
