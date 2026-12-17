function monetaryError(message, errorCode = 'INVALID_MONETARY_VALUE') {
  const err = new Error(message);
  err.statusCode = 400;
  err.errorCode = errorCode;
  return err;
}

// Financial inputs must be scalar, finite, non-negative and limited to two
// decimal places. Integer paise is used at the payment-provider boundary.
function rupeesToPaise(value, fieldName = 'amount', { allowZero = true } = {}) {
  if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'object') {
    throw monetaryError(`${fieldName} must be a valid monetary value.`);
  }
  let text;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw monetaryError(`${fieldName} must be finite.`);
    text = value.toFixed(2);
    // Reject true excess precision while tolerating ordinary IEEE-754
    // artefacts from earlier fee arithmetic.
    if (Math.abs(value - Number(text)) > 1e-8) {
      throw monetaryError(`${fieldName} must have at most two decimal places.`);
    }
  } else {
    text = String(value).trim();
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) {
    throw monetaryError(`${fieldName} must be a non-negative number with at most two decimal places.`);
  }
  const [whole, fraction = ''] = text.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise) || paise > 1_000_000_000_000) {
    throw monetaryError(`${fieldName} exceeds the supported monetary limit.`);
  }
  if (!allowZero && paise === 0) {
    throw monetaryError(`${fieldName} must be greater than zero.`);
  }
  return paise;
}

function paiseToRupees(value, fieldName = 'amount') {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw monetaryError(`${fieldName} must be a non-negative integer paise value.`);
  }
  return value / 100;
}

function nonNegativeNumber(value, fieldName = 'amount') {
  return paiseToRupees(rupeesToPaise(value, fieldName), fieldName);
}

function pendingBalancePaise(fee) {
  const net = rupeesToPaise(fee?.netPayable || 0, 'netPayable');
  const paid = rupeesToPaise(fee?.paidAmount || 0, 'paidAmount');
  return Math.max(0, net - paid);
}

module.exports = {
  monetaryError,
  rupeesToPaise,
  paiseToRupees,
  nonNegativeNumber,
  pendingBalancePaise,
};
