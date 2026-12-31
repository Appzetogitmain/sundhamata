import { z } from 'zod';
import {
  VENDOR_CATEGORIES,
  VENDOR_PAYMENT_MODES,
  VENDOR_PAYMENT_STATUSES,
  VENDOR_PAYMENT_TERMS,
  VENDOR_STATUSES,
} from '../models/Vendor.js';
import {
  mobileSchema,
  optionalEmailSchema,
  optionalPincodeSchema,
  optionalTextSchema,
  paginationSchema,
  searchSchema,
} from './common.js';
import { normalizeIndianMobile } from '../utils/mobile.js';

const MAX_AMOUNT = 100_000_000;

const emptyToNull = (v) => (v === '' || v === undefined ? null : v);

const signedMoney = (label) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .min(-MAX_AMOUNT, `${label} is too small`)
    .max(MAX_AMOUNT, `${label} is too large`)
    .transform((n) => Math.round(n * 100) / 100);

const optionalMobileSchema = z.preprocess(
  (v) => (typeof v === 'string' ? emptyToNull(v.trim()) : emptyToNull(v)),
  z
    .string()
    .transform((value, ctx) => {
      const normalized = normalizeIndianMobile(value);
      if (!normalized) {
        ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit alternate mobile number' });
        return z.NEVER;
      }
      return normalized;
    })
    .nullable()
);

const addressSchema = z.strictObject({
  line1: optionalTextSchema(150).optional(),
  line2: optionalTextSchema(150).optional(),
  city: optionalTextSchema(60).optional(),
  state: optionalTextSchema(60).optional(),
  pincode: optionalPincodeSchema.optional(),
});

export const createVendorSchema = z.strictObject({
  name: z.string({ error: 'Vendor name is required' }).trim().min(2, 'Vendor name must be at least 2 characters').max(100),
  contactPerson: optionalTextSchema(80).optional(),
  mobile: mobileSchema,
  alternateMobile: optionalMobileSchema.optional(),
  email: optionalEmailSchema.optional(),
  categories: z.array(z.enum(VENDOR_CATEGORIES)).max(VENDOR_CATEGORIES.length).default([]),
  address: addressSchema.optional(),
  paymentTerms: z.enum(VENDOR_PAYMENT_TERMS).default('immediate'),
  paymentStatus: z.enum(VENDOR_PAYMENT_STATUSES).default('pending'),
  status: z.enum(VENDOR_STATUSES).default('active'),
  notes: optionalTextSchema(1000).optional(),
});

export const updateVendorSchema = z
  .strictObject({
    name: z.string().trim().min(2, 'Vendor name must be at least 2 characters').max(100).optional(),
    contactPerson: optionalTextSchema(80).optional(),
    mobile: mobileSchema.optional(),
    alternateMobile: optionalMobileSchema.optional(),
    email: optionalEmailSchema.optional(),
    categories: z.array(z.enum(VENDOR_CATEGORIES)).max(VENDOR_CATEGORIES.length).optional(),
    address: addressSchema.optional(),
    paymentTerms: z.enum(VENDOR_PAYMENT_TERMS).optional(),
    paymentStatus: z.enum(VENDOR_PAYMENT_STATUSES).optional(),
    paymentPin: z.string().trim().regex(/^\d{4,8}$/, 'Secret PIN must be 4 to 8 digits').optional(),
    currentBalance: signedMoney('Current balance').optional(),
    status: z.enum(VENDOR_STATUSES).optional(),
    notes: optionalTextSchema(1000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'No changes provided' });

export const listVendorsQuerySchema = z.object({
  ...paginationSchema,
  search: searchSchema,
  status: z.enum(['all', ...VENDOR_STATUSES]).default('all'),
  category: z.enum(['all', ...VENDOR_CATEGORIES]).default('all'),
});

export const listVendorImportsQuerySchema = z.object({
  ...paginationSchema,
  sourceType: z.enum(['all', 'repair', 'refurbished']).default('all'),
  status: z.enum(['all', 'requested', 'partial', 'received']).default('all'),
  search: searchSchema,
});

export const recordVendorPaymentSchema = z.strictObject({
  amount: z.coerce
    .number({ error: 'Enter the payment amount' })
    .positive('Payment amount must be greater than 0')
    .max(MAX_AMOUNT, 'Amount is too large')
    .transform((n) => Math.round(n * 100) / 100),
  mode: z.enum(VENDOR_PAYMENT_MODES).default('upi'),
  reference: optionalTextSchema(80).optional(),
  note: optionalTextSchema(300).optional(),
  paidAt: z.coerce.date().optional(),
  paymentPin: z.string().trim().regex(/^\d{4,8}$/, 'Secret PIN must be 4 to 8 digits'),
});
