// Sundhamata Mobile - Razorpay Checkout loader & payment runner

import { shopService } from '../services/shopService';

const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
let scriptPromise = null;

export const loadRazorpayScript = () => {
  if (typeof window === 'undefined') return Promise.reject(new Error('Browser environment required'));
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Razorpay), { once: true });
      existing.addEventListener('error', () => {
        scriptPromise = null;
        reject(new Error('Could not load Razorpay Checkout. Check your internet connection.'));
      }, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) resolve(window.Razorpay);
      else {
        scriptPromise = null;
        reject(new Error('Razorpay Checkout failed to initialize.'));
      }
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Could not load Razorpay Checkout. Check your internet connection.'));
    };
    document.body.appendChild(script);
  });

  return scriptPromise;
};

/**
 * Initializes a backend Razorpay order, opens Checkout, and verifies the signature on the backend.
 * Resolves with `{ status: 'paid' | 'failed' | 'dismissed' | 'verify_error', order, errorMessage }`.
 */
export const payOrderWithRazorpay = async (orderId, { themeColor = '#b55b1f' } = {}) => {
  const session = await shopService.createOrderPayment(orderId);
  const RazorpayCtor = await loadRazorpayScript();

  return new Promise((resolve) => {
    let settled = false;
    let lastFailure = null;

    const description =
      session.purpose === 'pickup_advance'
        ? `10% Pickup Advance · ${session.orderCode}`
        : `Order Payment · ${session.orderCode}`;

    const rzp = new RazorpayCtor({
      key: session.keyId,
      amount: session.razorpayOrder.amount,
      currency: session.razorpayOrder.currency || 'INR',
      order_id: session.razorpayOrder.id,
      name: 'Sundhamata Mobile',
      description,
      prefill: {
        name: session.prefill?.name || '',
        email: session.prefill?.email || '',
        contact: session.prefill?.contact || '',
      },
      notes: {
        orderCode: session.orderCode,
        orderId: session.orderId,
      },
      theme: { color: themeColor },
      modal: {
        confirm_close: true,
        ondismiss: () => {
          if (settled) return;
          settled = true;
          resolve({
            status: lastFailure ? 'failed' : 'dismissed',
            order: lastFailure?.order ?? null,
            errorMessage:
              lastFailure?.message ??
              'Payment window was closed before completion. You can pay anytime from this page.',
          });
        },
      },
      handler: async (response) => {
        if (settled) return;
        settled = true;
        try {
          const order = await shopService.verifyOrderPayment(orderId, {
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          });
          resolve({ status: 'paid', order, errorMessage: null });
        } catch (err) {
          resolve({
            status: 'verify_error',
            order: null,
            errorMessage:
              err.message ||
              'Payment was submitted, but verification could not finish. Please refresh or contact the store with your payment ID.',
          });
        }
      },
    });

    rzp.on('payment.failed', (resp) => {
      const reason = resp?.error?.description || resp?.error?.reason || 'Payment failed';
      lastFailure = { message: reason, order: null };
      // Record failure silently while keeping the modal open so Razorpay allows in-modal retry.
      shopService
        .reportOrderPaymentFailure(orderId, {
          razorpayOrderId: session.razorpayOrder.id,
          reason,
        })
        .then((updatedOrder) => {
          if (lastFailure) lastFailure.order = updatedOrder;
        })
        .catch(() => {});
    });

    rzp.open();
  });
};
