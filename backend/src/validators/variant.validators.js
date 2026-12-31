import { z } from 'zod';
import { searchSchema } from './common.js';

const labelSchema = z
  .string({ error: 'Variant label is required' })
  .trim()
  .min(1, 'Variant label is required')
  .max(60, 'Variant label must be at most 60 characters');

const sortOrderSchema = z.coerce.number().int().min(0).max(9999);

export const listVariantsQuerySchema = z.object({
  search: searchSchema,
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const createVariantSchema = z.strictObject({
  label: labelSchema,
  sortOrder: sortOrderSchema.optional(),
  isActive: z.boolean().optional(),
});

export const updateVariantSchema = z
  .strictObject({
    label: labelSchema.optional(),
    sortOrder: sortOrderSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, { message: 'Provide at least one field to update' });
