import { z } from 'zod';
import { PARTS_BATCH_SOURCE_TYPES, PARTS_BATCH_STATUSES } from '../models/PartsOrderBatch.js';
import { objectIdSchema, optionalTextSchema, paginationSchema, searchSchema } from './common.js';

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
});

export const cancelPartsBatchSchema = z.strictObject({
  reason: optionalTextSchema(250).optional(),
});
