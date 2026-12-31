import { z } from 'zod';
import { PURCHASE_CATEGORIES } from '../models/Purchase.js';
import { optionalHsnSchema, optionalTextSchema, paginationSchema, searchSchema } from './common.js';

const nameSchema = z.string({ error: 'Product name is required' }).trim().min(2, 'Product name is required').max(120);
const optionalMoney = z.preprocess(
  (v) => (v === '' || v === undefined ? null : v),
  z.coerce.number().min(0, 'Price cannot be negative').max(10_000_000).nullable()
);

const variantPricingItemSchema = z.strictObject({
  variant: z.string().trim().max(80).default(''),
  color: z.string().trim().max(40).default(''),
  price: z.coerce.number().min(0, 'Price cannot be negative').max(10_000_000),
  mrp: optionalMoney.optional(),
  stockQty: z.coerce.number().int().min(0).max(100_000).default(0),
});

const productFields = {
  category: z.enum(PURCHASE_CATEGORIES),
  brand: optionalTextSchema(40),
  model: optionalTextSchema(80),
  hsn: optionalHsnSchema,
  lastPrice: optionalMoney,
  warrantyMonths: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.coerce.number().int().min(0).max(120).nullable()
  ),
  showInApp: z.boolean(),
  isFeatured: z.boolean(),
  sellingPrice: optionalMoney,
  mrp: optionalMoney,
  sku: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toUpperCase() || null : v === undefined ? null : v),
    z.string().max(40).nullable()
  ),
  costPrice: optionalMoney,
  lowStockThreshold: z.coerce.number().int().min(0).max(10_000),
  stockQty: z.coerce.number().int().min(0).max(100_000),
  trackStock: z.boolean(),
  shortDescription: optionalTextSchema(500),
  highlights: z.array(z.string().trim().min(1).max(160)).max(12),
  variantPricing: z.array(variantPricingItemSchema).max(30),
};

export const listProductsQuerySchema = z.object({
  ...paginationSchema,
  search: searchSchema,
  category: z.enum(['all', ...PURCHASE_CATEGORIES]).default('all'),
  assigned: z.enum(['all', 'assigned', 'unassigned']).default('all'),
  published: z.enum(['all', 'live', 'hidden']).default('all'),
});

export const createProductSchema = z.strictObject({
  name: nameSchema,
  category: productFields.category.default('phones'),
  brand: productFields.brand.optional(),
  model: productFields.model.optional(),
  hsn: productFields.hsn.optional(),
  lastPrice: productFields.lastPrice.optional(),
  warrantyMonths: productFields.warrantyMonths.optional(),
  showInApp: productFields.showInApp.optional(),
  isFeatured: productFields.isFeatured.optional(),
  sellingPrice: productFields.sellingPrice.optional(),
  mrp: productFields.mrp.optional(),
  sku: productFields.sku.optional(),
  costPrice: productFields.costPrice.optional(),
  lowStockThreshold: productFields.lowStockThreshold.optional(),
  stockQty: productFields.stockQty.optional(),
  trackStock: productFields.trackStock.optional(),
  shortDescription: productFields.shortDescription.optional(),
  highlights: productFields.highlights.optional(),
  variantPricing: productFields.variantPricing.optional(),
});

export const updateProductSchema = z
  .strictObject({
    name: nameSchema.optional(),
    category: productFields.category.optional(),
    brand: productFields.brand.optional(),
    model: productFields.model.optional(),
    hsn: productFields.hsn.optional(),
    lastPrice: productFields.lastPrice.optional(),
    warrantyMonths: productFields.warrantyMonths.optional(),
    showInApp: productFields.showInApp.optional(),
    isFeatured: productFields.isFeatured.optional(),
    sellingPrice: productFields.sellingPrice.optional(),
    mrp: productFields.mrp.optional(),
    sku: productFields.sku.optional(),
    costPrice: productFields.costPrice.optional(),
    lowStockThreshold: productFields.lowStockThreshold.optional(),
    stockQty: productFields.stockQty.optional(),
    trackStock: productFields.trackStock.optional(),
    shortDescription: productFields.shortDescription.optional(),
    highlights: productFields.highlights.optional(),
    variantPricing: productFields.variantPricing.optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, { message: 'Provide at least one field to update' });
