import mongoose from 'mongoose';
import { HEADER_CATEGORIES } from './CatalogBrand.js';

const catalogModelSchema = new mongoose.Schema(
  {
    category: { type: String, enum: HEADER_CATEGORIES, required: true },
    brandId: { type: mongoose.Schema.Types.ObjectId, ref: 'CatalogBrand', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    normalizedKey: { type: String, required: true },
    hsn: { type: String, match: /^(\d{4}|\d{6}|\d{8})$/, default: null },
    defaultWarrantyMonths: { type: Number, min: 0, max: 120, default: null },
    sortOrder: { type: Number, default: 100 },
    isActive: { type: Boolean, default: true },
    usageCount: { type: Number, min: 0, default: 0 },
    source: { type: String, enum: ['default', 'admin', 'auto'], default: 'admin' },
  },
  { timestamps: true }
);

catalogModelSchema.index({ brandId: 1, normalizedKey: 1 }, { unique: true });
catalogModelSchema.index({ category: 1, brandId: 1, isActive: 1, sortOrder: 1, name: 1 });

export const CatalogModel = mongoose.model('CatalogModel', catalogModelSchema);
