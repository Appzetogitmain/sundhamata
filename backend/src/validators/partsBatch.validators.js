import { z } from 'zod';
import { PART_ISSUE_REASONS } from '../models/PartIssue.js';
import { PARTS_BATCH_SOURCE_TYPES, PARTS_BATCH_STATUSES } from '../models/PartsOrderBatch.js';
import { objectIdSchema, optionalTextSchema, paginationSchema, searchSchema } from './common.js';

const proofKeySchema = z.string().regex(/^[a-f0-9]{32}$/, 'Invalid proof photo key');

export const pendingPartsQuerySchema = z.object({
  sourceType: z.enum(['all', ...PARTS_BATCH_SOURCE_TYPES]).default('all'),
});

export const createPartsBatchSchema = z.strictObject({
  vendorId: objectIdSchema,
  items: z
    .array(
      z.strictObject({
        sourceType: z.enum(PARTS_BATCH_SOURCE_TYPES),
        sourceId: objectIdSchema,
        partId: objectIdSchema,
      })
    )
    .min(1, 'Select at least one spare part to request')
    .max(200),
  note: optionalTextSchema(250).optional(),
});

export const listPartsBatchesQuerySchema = z.object({
  ...paginationSchema,
  status: z.enum(['all', 'active', 'history', ...PARTS_BATCH_STATUSES]).default('all'),
  search: searchSchema,
});

export const receivePartsBatchSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        itemId: objectIdSchema,
        vendorCost: z.coerce.number().min(0, 'Vendor cost cannot be negative').max(10_000_000),
        customerPrice: z.coerce.number().min(0, 'Price cannot be negative').max(10_000_000).optional(),
      })
    )
    .max(200)
    .default([]),
  rejections: z
    .array(
      z.strictObject({
        itemId: objectIdSchema,
        reason: z.enum(PART_ISSUE_REASONS),
        note: optionalTextSchema(300).optional(),
        proofKey: proofKeySchema.optional(),
        requeue: z.boolean().default(true),
      })
    )
    .max(200)
    .default([]),
});

export const cancelPartsBatchSchema = z.strictObject({
  reason: optionalTextSchema(250).optional(),
});

export const batchItemParamsSchema = z.object({
  id: objectIdSchema,
  itemId: objectIdSchema,
});

export const createPartReturnSchema = z.strictObject({
  qty: z.coerce.number().int().min(1).max(100).optional(),
  reason: z.enum(PART_ISSUE_REASONS),
  note: optionalTextSchema(300).optional(),
  proofKey: proofKeySchema.optional(),
  requeue: z.boolean().default(true),
});

export const createPartExchangeSchema = z.strictObject({
  qty: z.coerce.number().int().min(1).max(100).optional(),
  reason: z.enum(PART_ISSUE_REASONS),
  note: optionalTextSchema(300).optional(),
  proofKey: proofKeySchema.optional(),
});

export const resolveExchangeSchema = z.strictObject({
  newVendorCost: z.coerce.number().min(0, 'New vendor cost cannot be negative').max(10_000_000),
  newCustomerPrice: z.coerce.number().min(0, 'New customer price cannot be negative').max(10_000_000).optional(),
  newPartName: optionalTextSchema(120).optional(),
  note: optionalTextSchema(300).optional(),
});

export const convertExchangeToReturnSchema = z.strictObject({
  requeue: z.boolean().default(true),
  note: optionalTextSchema(300).optional(),
});

export const listPartIssuesQuerySchema = z.object({
  ...paginationSchema,
  filter: z.enum(['all', 'open_exchanges', 'returns', 'rejections', 'resolved']).default('all'),
  search: searchSchema,
  vendorId: objectIdSchema.optional(),
});
