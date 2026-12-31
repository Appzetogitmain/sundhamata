import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ApiError } from '../utils/ApiError.js';

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';
const TIMEOUT_MS = 10_000;

export const isRazorpayConfigured = () => Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

export const getRazorpayPublicConfig = () => ({
  enabled: isRazorpayConfigured(),
  provider: isRazorpayConfigured() ? 'razorpay' : null,
  keyId: isRazorpayConfigured() ? env.RAZORPAY_KEY_ID : null,
});

export const toPaise = (rupees) => Math.round((Number(rupees) || 0) * 100);

const safeHexEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  if (a.length !== b.length) return false;
  if (!/^[a-f0-9]+$/i.test(a) || !/^[a-f0-9]+$/i.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a.toLowerCase(), 'utf8'), Buffer.from(b.toLowerCase(), 'utf8'));
};

const authHeader = () =>
  `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64')}`;

/**
 * Creates a Razorpay Order for the server-computed amount in paise.
 * Never accepts amounts directly from the client.
 */
export const createRazorpayOrder = async ({ amountPaise, currency = 'INR', receipt, notes = {} }) => {
  if (!isRazorpayConfigured()) {
    throw new ApiError(503, 'Online payment is not configured right now. Please try again later.');
  }
  if (!Number.isInteger(amountPaise) || amountPaise < 100) {
    throw ApiError.unprocessable('Online payment amount must be at least ₹1');
  }

  const safeReceipt = String(receipt || '').slice(0, 40);
  const safeNotes = Object.fromEntries(
    Object.entries(notes)
      .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
      .slice(0, 15)
      .map(([k, v]) => [String(k).slice(0, 40), String(v).slice(0, 250)])
  );

  let res;
  let body;
  try {
    res = await fetch(`${RAZORPAY_API_BASE}/orders`, {
      method: 'POST',
      headers: {
        Authorization: authHeader(),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt: safeReceipt,
        notes: safeNotes,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await res.json().catch(() => null);
  } catch (err) {
    logger.error({ err, receipt: safeReceipt }, 'Razorpay create order request failed');
    throw new ApiError(503, 'Could not connect to the payment gateway right now. Please try again.');
  }

  if (!res.ok || !body?.id) {
    logger.error(
      {
        status: res.status,
        receipt: safeReceipt,
        razorpayCode: body?.error?.code ?? null,
        razorpayDescription: body?.error?.description ?? null,
      },
      'Razorpay order creation failed'
    );
    throw new ApiError(
      res.status >= 500 ? 503 : 502,
      body?.error?.description || 'Could not initialize online payment. Please try again.'
    );
  }

  logger.info(
    { razorpayOrderId: body.id, amountPaise: body.amount, currency: body.currency, receipt: safeReceipt },
    'Razorpay order created'
  );
  return body;
};

/**
 * Verifies the Checkout payment signature using HMAC-SHA256:
 *   HMAC_SHA256(razorpayOrderId + "|" + razorpayPaymentId, RAZORPAY_KEY_SECRET)
 */
export const verifyPaymentSignature = ({ razorpayOrderId, razorpayPaymentId, razorpaySignature }) => {
  if (!isRazorpayConfigured()) return false;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) return false;
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
  return safeHexEqual(expected, razorpaySignature);
};

/**
 * Verifies a Razorpay webhook signature against the raw request body bytes.
 */
export const verifyWebhookSignature = (rawBody, signature) => {
  if (!env.RAZORPAY_WEBHOOK_SECRET || !signature) return false;
  if (!Buffer.isBuffer(rawBody) && typeof rawBody !== 'string') return false;
  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');
  return safeHexEqual(expected, signature);
};
