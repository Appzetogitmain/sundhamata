import mongoose from 'mongoose';

export const DEFAULT_VARIANT_PRESETS = Object.freeze([
  '4GB/64GB',
  '4GB/128GB',
  '6GB/64GB',
  '6GB/128GB',
  '8GB/128GB',
  '8GB/256GB',
  '12GB/256GB',
  '12GB/512GB',
  '16GB/512GB',
  '16GB/1TB',
  '64GB',
  '128GB',
  '256GB',
  '512GB',
  '1TB',
]);

/** Clean spacing for display while preserving readable casing (e.g. "8GB / 128GB" -> "8GB/128GB"). */
export const cleanVariantLabel = (raw) =>
  String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, '/');

/** Duplicate-detection key: ignores case and whitespace around separators. */
export const variantKeyOf = (raw) =>
  cleanVariantLabel(raw)
    .replace(/\s*\+\s*/g, '+')
    .replace(/\s+/g, '')
    .toLowerCase();

const variantOptionSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 60 },
    normalizedKey: { type: String, required: true, unique: true },
    sortOrder: { type: Number, default: 100 },
    isActive: { type: Boolean, default: true },
    usageCount: { type: Number, min: 0, default: 0 },
    source: { type: String, enum: ['default', 'admin', 'auto'], default: 'admin' },
  },
  { timestamps: true }
);

variantOptionSchema.index({ isActive: 1, sortOrder: 1, usageCount: -1, label: 1 });

export const VariantOption = mongoose.model('VariantOption', variantOptionSchema);
