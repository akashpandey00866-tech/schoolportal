import api from './api';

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
  onSuccess,
  onError,
}) {
  try {
    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      throw new Error('Unable to load Razorpay Checkout SDK. Check your internet connection.');
    }

    const orderRes = await api.post('/accounts/razorpay/orders', {
      studentFeeId,
      ...(amount !== undefined ? { amount: Number(amount) } : {}),
    });

    if (!orderRes.data?.success) {
      throw new Error(orderRes.data?.message || 'Could not initialize payment order.');
    }

    const { order, keyId } = orderRes.data.data;

    const options = {
      key: keyId || import.meta.env.VITE_RAZORPAY_KEY_ID,
      amount: order.amount,
      currency: order.currency || 'INR',
      name: 'St. Xavier Senior Secondary School',
      description: `School Fee Payment (${order.receipt || studentFeeId})`,
      order_id: order.id,
      prefill: {
        name: studentName || '',
        email: email || '',
        contact: contact || '',
      },
      theme: { color: '#4f46e5' },
      handler: async (response) => {
        try {
          const verifyRes = await api.post('/accounts/razorpay/verify', {
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
          if (verifyRes.data?.success) {
            onSuccess && onSuccess(verifyRes.data.data);
          } else {
            onError && onError(new Error(verifyRes.data?.message || 'Payment verification failed.'));
          }
        } catch (err) {
          onError && onError(err);
        }
      },
      modal: {
        ondismiss: () => {
          onError && onError(new Error('Payment cancelled before completion.'));
        },
      },
    };

    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', (resp) => {
      onError && onError(new Error(resp?.error?.description || 'Payment failed at gateway.'));
    });
    rzp.open();
  } catch (err) {
    onError && onError(err);
  }
}
