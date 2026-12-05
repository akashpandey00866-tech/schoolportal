/**
 * Centralized Fee Calculation Service (Frontend)
 * Mirrors backend feeCalculationService for consistent calculations
 * Import this instead of duplicating logic in components
 */

export function calculateFeeBreakdown({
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
  const components = {
    tuitionFee: Number(tuitionFee || 0),
    admissionFee: Number(admissionFee || 0),
    examinationFee: Number(examinationFee || 0),
    transportFee: Number(transportFee || 0),
    libraryFee: Number(libraryFee || 0),
    miscellaneousFee: Number(miscellaneousFee || 0)
  };

  const grossTotal = Object.values(components).reduce((s, v) => s + v, 0);
  const totalConcession = Number(discountAmount || 0) + Number(scholarshipAmount || 0);
  const netPayable = Math.max(0, grossTotal - totalConcession);
  const currentPaid = Number(paidAmount || 0);
  const pendingBalance = Math.max(0, netPayable - currentPaid);

  let status = 'PENDING';
  if (netPayable > 0 && currentPaid >= netPayable) {
    status = 'PAID';
  } else if (currentPaid > 0 && currentPaid < netPayable) {
    status = 'PARTIAL';
  } else if (currentPaid === 0 && dueDate) {
    const today = new Date().toISOString().split('T')[0];
    if (dueDate < today) status = 'OVERDUE';
  }

  return {
    components,
    grossTotal,
    totalConcession,
    discountAmount: Number(discountAmount || 0),
    scholarshipAmount: Number(scholarshipAmount || 0),
    netPayable,
    paidAmount: currentPaid,
    pendingBalance,
    status
  };
}

/**
 * Apply payment to student fee record - returns updated values
 */
export function applyPayment({ netPayable, paidAmount, paymentAmount }) {
  const newPaidAmount = Number(paidAmount || 0) + Number(paymentAmount || 0);
  const newPendingBalance = Math.max(0, Number(netPayable || 0) - newPaidAmount);
  let newStatus = 'PENDING';
  if (newPaidAmount >= Number(netPayable || 0) && Number(netPayable || 0) > 0) {
    newStatus = 'PAID';
  } else if (newPaidAmount > 0) {
    newStatus = 'PARTIAL';
  }
  return { newPaidAmount, newPendingBalance, newStatus };
}

/**
 * Format currency for display
 */
export function formatCurrency(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`;
}

/**
 * Consistent date formatting for display (Asia/Kolkata)
 */
export function formatDateForDisplay(dateString, includeTime = true) {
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
export function getPaymentStatusLabel(status, pendingBalance) {
  const feeLabels = {
    PAID: 'PAID',
    PARTIAL: 'PARTIAL',
    PENDING: 'PENDING',
    OVERDUE: 'OVERDUE'
  };
  const paymentLabels = {
    COMPLETED: 'COMPLETED',
    PENDING: 'PENDING',
    FAILED: 'FAILED',
    CANCELLED: 'CANCELLED',
    REFUNDED: 'REFUNDED',
    CREATED: 'CREATED'
  };
  if (feeLabels[status]) return feeLabels[status];
  if (paymentLabels[status]) return paymentLabels[status];
  return status;
}

/**
 * Get status badge classes
 */
export function getStatusStyles(status) {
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

/**
 * Payment method label mapping
 */
export const PAYMENT_METHOD_LABELS = {
  cash: 'Cash',
  upi: 'UPI',
  bank_transfer: 'Bank Transfer',
  cheque: 'Cheque',
  razorpay: 'Razorpay',
  other: 'Other'
};

export function getPaymentMethodLabel(method) {
  return PAYMENT_METHOD_LABELS[method] || method;
}

/**
 * Fee frequency labels
 */
export const FREQUENCY_LABELS = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  'half-yearly': 'Half-Yearly',
  annual: 'Annual',
  'one-time': 'One-Time'
};

export function getFrequencyLabel(freq) {
  return FREQUENCY_LABELS[freq] || freq;
}

/**
 * Check if fee is overdue
 */
export function isOverdue(dueDate, status) {
  if (!dueDate || status === 'PAID') return false;
  const today = new Date().toISOString().split('T')[0];
  return dueDate < today;
}

/**
 * Calculate overdue days
 */
export function getOverdueDays(dueDate) {
  if (!dueDate) return 0;
  const today = new Date();
  const due = new Date(dueDate + 'T00:00:00');
  const diff = today - due;
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}