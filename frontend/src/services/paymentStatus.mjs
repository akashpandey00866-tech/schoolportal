// Keep order creation and authorization distinct from captured payment.
export function paymentDisplayStatus(status) {
  const value = String(status || '').toUpperCase();
  if (['COMPLETED', 'SUCCESS'].includes(value)) return 'SUCCESSFUL';
  if (['FAILED', 'UNSUCCESSFUL'].includes(value)) return 'FAILED';
  // Refund and cancellation are separate financial events and must not be
  // presented as failed charges.
  if (value === 'REFUNDED' || value === 'CANCELLED') return value;
  return 'PENDING';
}
