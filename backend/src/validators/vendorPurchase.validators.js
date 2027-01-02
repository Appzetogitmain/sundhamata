import { z } from 'zod';
import { VENDOR_PURCHASE_STATUSES } from '../models/VendorPurchase.js';
import { objectIdSchema, optionalTextSchema, paginationSchema, searchSchema } from './common.js';

const imeiSchema = z.string().trim().regex(/^\d{15}$/, 'Each IMEI must be exactly 15 digits');

const moneySchema = (label) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .min(0, `${label} cannot be negative`)
    .max(10_000_000, `${label} is too large`)
    .transform((n) => Math.round(n * 100) / 100);

const optionalDate = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  z.coerce.date({ error: 'Enter a valid date' }).optional()
);

const createItemSchema = z.strictObject({
  productId: objectIdSchema,
  variant: z.string().trim().max(80).default(''),
  color: z.string().trim().max(40).default(''),
  orderedQty: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(10_000),
  unitCost: moneySchema('Unit cost'),
  gstRatePercent: z.coerce.number().min(0).max(100).default(18),
  sellingPrice: moneySchema('Selling price').optional(),
  showInApp: z.boolean().optional(),
  imeis: z.array(imeiSchema).max(200).default([]),
});

export const createVendorPurchaseSchema = z.strictObject({
  vendorId: objectIdSchema,
  vendorInvoiceNumber: optionalTextSchema(60).optional(),
  purchaseDate: optionalDate,
  items: z.array(createItemSchema).min(1, 'Add at least one product line').max(100),
  notes: optionalTextSchema(500).optional(),
  receiveNow: z.boolean().default(false),
});

export const receiveVendorPurchaseSchema = z.strictObject({
  vendorInvoiceNumber: optionalTextSchema(60).optional(),
  notes: optionalTextSchema(500).optional(),
  items: z
    .array(
      z.strictObject({
        itemId: objectIdSchema,
        qty: z.coerce.number().int().min(1, 'Receive quantity must be at least 1').max(10_000),
        unitCost: moneySchema('Unit cost').optional(),
        gstRatePercent: z.coerce.number().min(0).max(100).optional(),
        sellingPrice: moneySchema('Selling price').optional(),
        showInApp: z.boolean().optional(),
        imeis: z.array(imeiSchema).max(200).default([]),
      })
    )
    .min(1, 'Specify at least one item to receive')
    .max(100),
});

export const cancelVendorPurchaseSchema = z.strictObject({
  reason: optionalTextSchema(250).optional(),
});

export const listVendorPurchasesQuerySchema = z.object({
  ...paginationSchema,
  status: z.enum(['all', ...VENDOR_PURCHASE_STATUSES]).default('all'),
  vendorId: objectIdSchema.optional(),
  search: searchSchema,
});
