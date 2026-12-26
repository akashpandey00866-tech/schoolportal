import api from './api';
import { isFeatureEnabled } from '../config';

let sdkPromise = null;

export function loadRazorpayScript() {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(true);
  }
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
  return sdkPromise;
}

/**
 * Initiates a server-verified Razorpay Checkout payment for a StudentFee record.
 * All amount calculation and signature verification happens on the backend.
 */
export async function payFeeWithRazorpay({
  studentFeeId,
  amount,
  studentName,
  email,
  contact,
  confirmDevelopmentLivePayment,
  onSuccess,
  onError,
  onPending,
}) {
  try {
    if (!isFeatureEnabled('enableRazorpay')) {
      throw new Error('Online fee payments are currently disabled.');
    }

    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      throw new Error('Unable to load Razorpay Checkout SDK. Check your internet connection.');
    }

    const orderRes = await api.post('/accounts/razorpay/orders', {
      studentFeeId,
      ...(confirmDevelopmentLivePayment ? { confirmDevelopmentLivePayment: true } : {}),
      ...(amount !== undefined ? { amount: Number(amount) } : {}),
    });

    if (!orderRes.data?.success) {
      throw new Error(orderRes.data?.message || 'Could not initialize payment order.');
    }

    const payload = orderRes.data.data || {};
    const orderId = payload.orderId || payload.order?.id;
    const orderAmount = payload.amount ?? payload.order?.amount;
    const currency = payload.currency || payload.order?.currency || 'INR';
    const receiptNumber = payload.receiptNumber || payload.order?.receipt || studentFeeId;
    const keyId = payload.keyId;

    if (!orderId || !orderAmount) {
      throw new Error('Incomplete Razorpay order response from server: missing orderId or amount.');
    }
    const schoolFeePaise = Math.round(Number(amount) * 100);
    const platformFeePaise = Math.floor(schoolFeePaise / 50 + 0.5);
    if (!Number.isSafeInteger(schoolFeePaise) || payload.schoolFeePaise !== schoolFeePaise ||
        payload.platformFeePaise !== platformFeePaise || orderAmount !== schoolFeePaise + platformFeePaise) {
      throw new Error('The payment total changed. Please review the amount and try again.');
    }
    if (!keyId) {
      throw new Error('Backend did not return a valid Razorpay Key ID. Checkout cannot proceed.');
    }

    let handled = false;
    const options = {
      key: keyId,
      amount: orderAmount,
      currency,
      name: 'St. Xavier Senior Secondary School',
      description: `School Fee Payment (${receiptNumber})`,
      order_id: orderId,
      prefill: {
        name: studentName || payload.studentName || '',
        email: email || '',
        contact: contact || '',
      },
      theme: { color: '#4f46e5' },
      handler: async (response) => {
        handled = true;
        try {
          const verifyRes = await api.post('/accounts/razorpay/verify', {
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
          if (verifyRes.data?.success) {
            onSuccess && onSuccess(verifyRes.data.data, verifyRes.data.receipt);
          } else {
            onError && onError(new Error(verifyRes.data?.message || 'Payment verification failed.'));
          }
        } catch (err) {
          if (err.response?.data?.errorCode === 'RAZORPAY_INVALID_SIGNATURE') {
            onPending && onPending({ orderId, allowCheck: false, message: 'Payment signature verification failed. Do not pay again; contact the school with your order ID.' });
          } else {
            onPending && onPending({ orderId, message: 'Payment confirmation is pending. Do not pay again; check the order status.' });
          }
        }
      },
      modal: {
        ondismiss: () => {
          if (!handled) onPending && onPending({ orderId, message: 'Checkout closed before confirmation. Check the payment status before trying again.' });
        },
      },
    };

    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', (resp) => {
      handled = true;
      onError && onError(new Error(resp?.error?.description || 'Payment failed at gateway.'));
    });
    rzp.open();
  } catch (err) {
    onError && onError(err);
  }
}

/**
 * Attempt to reconcile a payment by order ID.
 * Useful when user returns to app after payment or after network error during verification.
 * Calls the backend reconciliation endpoint which fetches authoritative status from Razorpay.
 */
export async function reconcilePayment(orderId) {
  try {
    const res = await api.post(`/accounts/razorpay/reconcile/${orderId}`);
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.message || err.message || 'Reconciliation failed.');
  }
}
