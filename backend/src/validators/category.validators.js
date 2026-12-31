import { z } from 'zod';
import { HEADER_CATEGORIES } from '../models/CatalogBrand.js';
import { objectIdSchema, optionalHsnSchema, searchSchema } from './common.js';

const boolQuery = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => v === 'true');

const sortOrderSchema = z.coerce.number().int().min(0).max(9999);
const optionalWarrantySchema = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  z.coerce.number().int().min(0).max(120).nullable()
);

const brandNameSchema = z
  .string({ error: 'Brand name is required' })
  .trim()
  .min(1, 'Brand name is required')
  .max(60, 'Brand name must be at most 60 characters');

const modelNameSchema = z
  .string({ error: 'Model name is required' })
  .trim()
  .min(1, 'Model name is required')
  .max(80, 'Model name must be at most 80 characters');

export const categoryTreeQuerySchema = z.object({
  category: z.enum(HEADER_CATEGORIES).optional(),
  includeInactive: boolQuery,
});

export const listBrandsQuerySchema = z.object({
  category: z.enum(HEADER_CATEGORIES).optional(),
  search: searchSchema,
  includeInactive: boolQuery,
});

export const createBrandSchema = z.strictObject({
  category: z.enum(HEADER_CATEGORIES, { error: `Choose one of: ${HEADER_CATEGORIES.join(', ')}` }),
  name: brandNameSchema,
  sortOrder: sortOrderSchema.optional(),
  isActive: z.boolean().optional(),
});

export const updateBrandSchema = z
  .strictObject({
    name: brandNameSchema.optional(),
    sortOrder: sortOrderSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, { message: 'Provide at least one field to update' });

export const deleteBrandQuerySchema = z.object({
  cascade: boolQuery,
});

export const listModelsQuerySchema = z.object({
  category: z.enum(HEADER_CATEGORIES).optional(),
  brandId: objectIdSchema.optional(),
  search: searchSchema,
  includeInactive: boolQuery,
});

export const createModelSchema = z
  .strictObject({
    brandId: objectIdSchema,
    name: modelNameSchema.optional(),
    names: z.array(modelNameSchema).min(1).max(100).optional(),
    hsn: optionalHsnSchema.optional(),
    defaultWarrantyMonths: optionalWarrantySchema.optional(),
    sortOrder: sortOrderSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Boolean(v.name) || Boolean(v.names?.length), {
    message: 'Provide a model name or a list of model names',
    path: ['name'],
  });

export const updateModelSchema = z
  .strictObject({
    brandId: objectIdSchema.optional(),
    name: modelNameSchema.optional(),
    hsn: optionalHsnSchema.optional(),
    defaultWarrantyMonths: optionalWarrantySchema.optional(),
    sortOrder: sortOrderSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, { message: 'Provide at least one field to update' });
