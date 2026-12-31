import { z } from 'zod';
import {
  PART_SOURCES,
  PART_STATUSES,
  PAYOUT_MODES,
  REFURBISHED_GRADES,
  REFURBISHED_SOURCES,
  REFURBISHED_STATUSES,
} from '../models/RefurbishedPhone.js';
import { objectIdSchema, optionalTextSchema, paginationSchema, searchSchema } from './common.js';

const MAX_AMOUNT = 1_000_000;

const money = (label) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .min(0, `${label} cannot be negative`)
    .max(MAX_AMOUNT, `${label} is too large`)
    .transform((n) => Math.round(n * 100) / 100);

const imeiSchema = z.preprocess(
  (v) => (typeof v === 'string' ? v.replace(/[\s-]/g, '') : v),
  z.string({ error: 'IMEI is required' }).regex(/^\d{15}$/, 'IMEI must be exactly 15 digits')
);

const optionalDate = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.coerce.date({ error: 'Enter a valid date' }).nullable()
);

const refurbCostSchema = z.strictObject({
  id: objectIdSchema.optional(),
  label: z.string({ error: 'Cost label is required' }).trim().min(1).max(120),
  qty: z.coerce.number().int().min(1).max(100).default(1).optional(),
  amount: money('Cost amount').default(0),
  vendorCost: money('Vendor cost').default(0).optional(),
  source: z.enum(PART_SOURCES).default('self').optional(),
  status: z.enum(PART_STATUSES).optional(),
  note: optionalTextSchema(250).optional(),
});

const checklistEntrySchema = z.strictObject({
  status: z.enum(['pass', 'fail', 'pending']),
  note: optionalTextSchema(200).optional(),
});

const checklistSchema = z.strictObject({
  screen: checklistEntrySchema.optional(),
  battery: checklistEntrySchema.optional(),
  camera: checklistEntrySchema.optional(),
  speakerMic: checklistEntrySchema.optional(),
  biometrics: checklistEntrySchema.optional(),
  chargingPort: checklistEntrySchema.optional(),
  networkSim: checklistEntrySchema.optional(),
  body: checklistEntrySchema.optional(),
});

const sourceSchema = z.strictObject({
  type: z.enum(REFURBISHED_SOURCES).default('customer_buyback'),
  sellerName: optionalTextSchema(80).optional(),
  sellerMobile: optionalTextSchema(20).optional(),
  buyDate: optionalDate.optional(),
  referenceNote: optionalTextSchema(200).optional(),
  payoutMode: z
    .preprocess(
      (v) => (v === '' || v === undefined ? null : v),
      z.enum(PAYOUT_MODES, { error: `Payout mode must be one of: ${PAYOUT_MODES.join(', ')}` }).nullable()
    )
    .optional(),
  exchangeIdProofNote: optionalTextSchema(200).optional(),
});

export const createRefurbishedSchema = z.strictObject({
  brand: z.string({ error: 'Brand is required' }).trim().min(1, 'Brand is required').max(40),
  model: z.string({ error: 'Model is required' }).trim().min(1, 'Model is required').max(80),
  variant: optionalTextSchema(80).optional(),
  color: optionalTextSchema(40).optional(),
  imei: imeiSchema,
  serialNumber: optionalTextSchema(30).optional(),
  grade: z.enum(REFURBISHED_GRADES).default('B'),
  batteryHealth: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : v),
    z.coerce.number().min(0).max(100).nullable()
  ).optional(),
  conditionNotes: optionalTextSchema(500).optional(),
  accessories: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  warrantyMonths: z.coerce.number().int().min(0).max(60).default(3),
  source: sourceSchema.optional(),
  pricing: z.strictObject({
    buyInPrice: money('Buy-in price'),
    refurbCosts: z.array(refurbCostSchema).max(30).default([]),
    sellingPrice: money('Selling price').default(0),
    mrp: z.preprocess((v) => (v === '' || v === undefined ? null : v), money('MRP').nullable()).optional(),
  }),
  showInApp: z.boolean().optional(),
  status: z.enum(REFURBISHED_STATUSES.filter((s) => s !== 'sold' && s !== 'reserved')).default('qc_pending'),
  notes: optionalTextSchema(1000).optional(),
});

export const updateRefurbishedSchema = z
  .strictObject({
    brand: z.string().trim().min(1).max(40).optional(),
    model: z.string().trim().min(1).max(80).optional(),
    variant: optionalTextSchema(80).optional(),
    color: optionalTextSchema(40).optional(),
    imei: imeiSchema.optional(),
    serialNumber: optionalTextSchema(30).optional(),
    grade: z.enum(REFURBISHED_GRADES).optional(),
    batteryHealth: z.preprocess(
      (v) => (v === '' || v === null ? null : v),
      z.coerce.number().min(0).max(100).nullable()
    ).optional(),
    conditionNotes: optionalTextSchema(500).optional(),
    accessories: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
    warrantyMonths: z.coerce.number().int().min(0).max(60).optional(),
    checklist: checklistSchema.optional(),
    source: sourceSchema.partial().optional(),
    pricing: z
      .strictObject({
        buyInPrice: money('Buy-in price').optional(),
        refurbCosts: z.array(refurbCostSchema).max(30).optional(),
        sellingPrice: money('Selling price').optional(),
        mrp: z.preprocess((v) => (v === '' || v === undefined ? null : v), money('MRP').nullable()).optional(),
      })
      .optional(),
    showInApp: z.boolean().optional(),
    status: z.enum(REFURBISHED_STATUSES.filter((s) => s !== 'sold')).optional(),
    notes: optionalTextSchema(1000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'No changes provided' });

export const listRefurbishedQuerySchema = z.object({
  ...paginationSchema,
  search: searchSchema,
  status: z.enum(['all', ...REFURBISHED_STATUSES]).default('all'),
  grade: z.enum(['all', ...REFURBISHED_GRADES]).default('all'),
  source: z.enum(['all', ...REFURBISHED_SOURCES]).default('all'),
});
