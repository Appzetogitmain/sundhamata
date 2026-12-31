import { z } from 'zod';
import { STOCK_MOVEMENT_TYPES } from '../models/StockMovement.js';
import { objectIdSchema, optionalTextSchema, paginationSchema, searchSchema } from './common.js';

const optionalMoney = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  z.coerce.number().min(0, 'Cost cannot be negative').max(10_000_000).nullable()
);

export const listInventoryQuerySchema = z.object({
  ...paginationSchema,
  search: searchSchema,
  category: z.enum(['all', 'phones', 'laptop', 'accessories']).default('all'),
  stockStatus: z.enum(['all', 'in_stock', 'low_stock', 'out_of_stock', 'untracked']).default('all'),
  sort: z.enum(['qty_asc', 'qty_desc', 'name', 'value_desc', 'sold_desc']).default('qty_asc'),
});

export const adjustInventorySchema = z
  .strictObject({
    type: z.enum(['purchase_in', 'adjustment_in', 'adjustment_out', 'damage_out', 'return_in', 'set']),
    qty: z.coerce.number().int('Quantity must be a whole number').min(0).max(100_000),
    variant: z.string().trim().max(80).default(''),
    color: z.string().trim().max(40).default(''),
    unitCost: optionalMoney.optional(),
    reason: optionalTextSchema(300).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type !== 'set' && v.qty < 1) {
      ctx.addIssue({ code: 'custom', path: ['qty'], message: 'Quantity must be at least 1' });
    }
  });

export const updateInventorySettingsSchema = z
  .strictObject({
    sku: z.preprocess(
      (v) => (typeof v === 'string' ? v.trim().toUpperCase() || null : v === undefined ? undefined : v),
      z.string().max(40, 'SKU must be at most 40 characters').nullable().optional()
    ),
    costPrice: optionalMoney.optional(),
    lowStockThreshold: z.coerce.number().int().min(0).max(10_000).optional(),
    trackStock: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, { message: 'Provide at least one field to update' });

export const listStockMovementsQuerySchema = z.object({
  ...paginationSchema,
  productId: objectIdSchema.optional(),
  type: z.enum(['all', ...STOCK_MOVEMENT_TYPES]).default('all'),
  search: searchSchema,
});
