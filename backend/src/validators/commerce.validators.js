import { z } from 'zod';
import { ORDER_ADVANCE_STATUSES, ORDER_FULFILLMENT, ORDER_PAYMENT_STATUSES, ORDER_STATUSES } from '../models/Order.js';
import { REFURBISHED_GRADES } from '../models/RefurbishedPhone.js';
import { objectIdSchema, optionalTextSchema, paginationSchema, searchSchema } from './common.js';

export const catalogProductsQuerySchema = z.object({
  ...paginationSchema,
  category: z.enum(['all', 'phones', 'laptop', 'accessories']).default('all'),
  brandId: objectIdSchema.optional(),
  modelId: objectIdSchema.optional(),
  search: searchSchema,
  featured: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  sort: z.enum(['featured', 'price_asc', 'price_desc', 'newest']).default('featured'),
});

export const catalogRefurbishedQuerySchema = z.object({
  ...paginationSchema,
  brand: z.string().trim().max(40).optional(),
  grade: z.enum(['all', ...REFURBISHED_GRADES]).default('all'),
  search: searchSchema,
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
});

export const wishlistBodySchema = z.strictObject({
  itemType: z.enum(['product', 'refurbished']),
  refId: objectIdSchema,
  variant: z.string().trim().max(80).default(''),
  color: z.string().trim().max(40).default(''),
});

export const addCartItemSchema = z.strictObject({
  itemType: z.enum(['product', 'refurbished']),
  refId: objectIdSchema,
  variant: z.string().trim().max(80).default(''),
  color: z.string().trim().max(40).default(''),
  qty: z.coerce.number().int().min(1).max(20).default(1),
});

export const updateCartItemSchema = z.strictObject({
  qty: z.coerce.number().int().min(1).max(20),
});

const shippingAddressSchema = z.strictObject({
  name: z.string().trim().min(1, 'Recipient name is required').max(80),
  mobile: z.string().trim().min(10, 'Enter a valid mobile number').max(20),
  addressLine: z.string().trim().min(4, 'Enter delivery address').max(250),
  city: z.string().trim().min(1, 'City is required').max(80),
  state: optionalTextSchema(80).optional(),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
});

export const orderPreviewSchema = z.strictObject({
  couponCode: z.string().trim().max(40).optional(),
  pointsToRedeem: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

const todayDateInIST = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

const isValidCalendarDate = (ymd) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd ?? '');
  if (!m) return false;
  const [, y, mo, d] = m.map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
};

export const createOrderSchema = z
  .strictObject({
    fulfillment: z.enum(ORDER_FULFILLMENT).default('delivery'),
    pickupDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a valid pickup date').optional(),
    shippingAddress: shippingAddressSchema.optional(),
    paymentMethod: z.enum(['cod', 'pay_at_store', 'online']).default('cod'),
    advanceReference: optionalTextSchema(80).optional(),
    advanceAcknowledged: z.boolean().optional(),
    couponCode: z.string().trim().max(40).optional(),
    pointsToRedeem: z.coerce.number().int().min(0).max(1_000_000).default(0),
    customerNote: optionalTextSchema(400).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.fulfillment === 'delivery' && !v.shippingAddress) {
      ctx.addIssue({ code: 'custom', path: ['shippingAddress'], message: 'Enter delivery address' });
    }
    if (v.fulfillment === 'pickup') {
      if (!v.pickupDate || !isValidCalendarDate(v.pickupDate)) {
        ctx.addIssue({ code: 'custom', path: ['pickupDate'], message: 'Choose a valid pickup date' });
      } else if (v.pickupDate < todayDateInIST()) {
        ctx.addIssue({ code: 'custom', path: ['pickupDate'], message: 'Pickup date cannot be in the past' });
      }
      if (v.advanceAcknowledged !== true) {
        ctx.addIssue({
          code: 'custom',
          path: ['advanceAcknowledged'],
          message: 'Confirm the 10% online booking advance payment to place a Store Pickup order',
        });
      }
    }
  });

export const cancelOrderSchema = z.strictObject({
  reason: optionalTextSchema(300).optional(),
});

export const verifyOrderPaymentSchema = z.strictObject({
  razorpayOrderId: z.string().trim().min(1, 'Razorpay order ID is required').max(100),
  razorpayPaymentId: z.string().trim().min(1, 'Razorpay payment ID is required').max(100),
  razorpaySignature: z.string().trim().min(1, 'Razorpay signature is required').max(200),
});

export const recordOrderPaymentFailureSchema = z.strictObject({
  razorpayOrderId: z.string().trim().max(100).optional(),
  reason: optionalTextSchema(300).optional(),
});

export const adminListOrdersQuerySchema = z.object({
  ...paginationSchema,
  status: z.enum(['all', ...ORDER_STATUSES]).default('all'),
  fulfillment: z.enum(['all', ...ORDER_FULFILLMENT]).default('all'),
  search: searchSchema,
});

export const adminUpdateOrderStatusSchema = z.strictObject({
  status: z.enum(ORDER_STATUSES),
  paymentStatus: z.enum(ORDER_PAYMENT_STATUSES).optional(),
  advanceStatus: z.enum(ORDER_ADVANCE_STATUSES).optional(),
  advanceReference: optionalTextSchema(80).optional(),
  adminNote: optionalTextSchema(500).optional(),
  note: optionalTextSchema(300).optional(),
});

export const adminConvertOrderBillSchema = z.strictObject({
  invoiceNumber: z.string().trim().min(1, 'Invoice number is required').max(50),
  paymentMethod: z.enum(['UPI', 'Cash', 'Card', 'Credit Card', 'Debit Card', 'Other']).optional(),
});

export const createSavedAddressSchema = z.strictObject({
  label: z.enum(['Home', 'Work', 'Other']).default('Home'),
  name: z.string().trim().min(1, 'Recipient name is required').max(80),
  mobile: z.string().trim().min(10, 'Enter a valid 10-digit mobile number').max(20),
  addressLine: z.string().trim().min(4, 'Enter full street address').max(250),
  city: z.string().trim().min(1, 'City is required').max(80),
  state: optionalTextSchema(80).optional(),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
  isDefault: z.boolean().optional(),
});

export const updateSavedAddressSchema = createSavedAddressSchema
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, { message: 'Provide at least one field to update' });
