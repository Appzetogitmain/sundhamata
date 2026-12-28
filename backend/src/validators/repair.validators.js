import { z } from 'zod';
import { PART_SOURCES, PART_STATUSES, REPAIR_DEVICES, REPAIR_STATUSES } from '../models/RepairJob.js';
import { objectIdSchema, optionalTextSchema, paginationSchema, searchSchema } from './common.js';

const MAX_AMOUNT = 1_000_000;

const money = (label) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .min(0, `${label} cannot be negative`)
    .max(MAX_AMOUNT, `${label} is too large`)
    .transform((n) => Math.round(n * 100) / 100);

const imeiSchema = z.preprocess(
  (v) => (typeof v === 'string' ? v.replace(/[\s-]/g, '') || null : v ?? null),
  z.string().regex(/^\d{15}$/, 'IMEI must be exactly 15 digits').nullable()
);

const optionalDate = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.coerce.date({ error: 'Enter a valid date' }).nullable()
);

const partInputSchema = z.strictObject({
  id: objectIdSchema.optional(),
  name: z.string({ error: 'Part name is required' }).trim().min(1, 'Part name is required').max(120),
  qty: z.coerce.number().int().min(1).max(100).default(1),
  rate: money('Part rate').default(0),
  vendorCost: money('Vendor cost').default(0).optional(),
  source: z.enum(PART_SOURCES).default('self').optional(),
  status: z.enum(PART_STATUSES).optional(),
});

export const requestPartsSchema = z.strictObject({
  vendorId: objectIdSchema,
  partIds: z.array(objectIdSchema).min(1, 'Select at least one spare part'),
  note: optionalTextSchema(250).optional(),
});

export const receivePartsSchema = z.strictObject({
  requestId: objectIdSchema,
  items: z
    .array(
      z.strictObject({
        partId: objectIdSchema,
        vendorCost: money('Vendor cost'),
        customerPrice: money('Customer price').optional(),
      })
    )
    .default([]),
});

const deviceSchema = z.strictObject({
  type: z.enum(REPAIR_DEVICES).default('mobile'),
  brand: z.string({ error: 'Brand is required' }).trim().min(1, 'Brand is required').max(40),
  model: z.string({ error: 'Model is required' }).trim().min(1, 'Model is required').max(80),
  imei: imeiSchema.optional(),
  serialNumber: optionalTextSchema(30).optional(),
  color: optionalTextSchema(40).optional(),
  condition: optionalTextSchema(250).optional(),
  passcodeNote: optionalTextSchema(60).optional(),
  accessories: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
});

const devicePatchSchema = z.strictObject({
  type: z.enum(REPAIR_DEVICES).optional(),
  brand: z.string().trim().min(1, 'Brand is required').max(40).optional(),
  model: z.string().trim().min(1, 'Model is required').max(80).optional(),
  imei: imeiSchema.optional(),
  serialNumber: optionalTextSchema(30).optional(),
  color: optionalTextSchema(40).optional(),
  condition: optionalTextSchema(250).optional(),
  passcodeNote: optionalTextSchema(60).optional(),
  accessories: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
});

export const createRepairJobSchema = z.strictObject({
  customerId: objectIdSchema,
  device: deviceSchema,
  issue: z.strictObject({
    problem: z.string({ error: 'Problem description is required' }).trim().min(2, 'Describe the problem').max(200),
    details: optionalTextSchema(1000).optional(),
    diagnosis: optionalTextSchema(1000).optional(),
  }),
  assignedTechnician: optionalTextSchema(80).optional(),
  estimate: z
    .strictObject({
      amount: money('Estimate amount').nullable().optional(),
      expectedDate: optionalDate.optional(),
    })
    .optional(),
  parts: z.array(partInputSchema).max(30).default([]),
  labourCharge: money('Labour charge').default(0),
  advancePaid: money('Advance paid').default(0),
  notes: optionalTextSchema(1000).optional(),
});

export const updateRepairJobSchema = z
  .strictObject({
    device: devicePatchSchema.optional(),
    issue: z
      .strictObject({
        problem: z.string().trim().min(2).max(200).optional(),
        details: optionalTextSchema(1000).optional(),
        diagnosis: optionalTextSchema(1000).optional(),
      })
      .optional(),
    assignedTechnician: optionalTextSchema(80).optional(),
    estimate: z
      .strictObject({
        amount: z.preprocess((v) => (v === '' || v === null ? null : v), money('Estimate amount').nullable()).optional(),
        expectedDate: optionalDate.optional(),
        approved: z.boolean().nullable().optional(),
      })
      .optional(),
    parts: z.array(partInputSchema).max(30).optional(),
    labourCharge: money('Labour charge').optional(),
    advancePaid: money('Advance paid').optional(),
    notes: optionalTextSchema(1000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'No changes provided' });

export const updateRepairStatusSchema = z.strictObject({
  status: z.enum(REPAIR_STATUSES),
  note: optionalTextSchema(250).optional(),
});

export const listRepairsQuerySchema = z.object({
  ...paginationSchema,
  search: searchSchema,
  status: z.enum(['all', 'active', ...REPAIR_STATUSES]).default('all'),
});

export const inquiryIdParamsSchema = z.object({
  inquiryId: objectIdSchema,
});

export const problemSuggestionsQuerySchema = z.object({
  search: searchSchema,
  limit: z.coerce.number().int().min(1).max(50).default(15),
});
