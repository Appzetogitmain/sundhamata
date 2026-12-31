import mongoose from 'mongoose';

export const HEADER_CATEGORIES = Object.freeze(['mobile', 'laptop', 'accessories']);

export const HEADER_CATEGORY_META = Object.freeze({
  mobile: Object.freeze({ key: 'mobile', label: 'Mobile', description: 'Smartphones & feature phones' }),
  laptop: Object.freeze({ key: 'laptop', label: 'Laptop', description: 'Laptops & notebooks' }),
  accessories: Object.freeze({ key: 'accessories', label: 'Accessories', description: 'Chargers, covers, audio & more' }),
});

export const DEFAULT_BRAND_PRESETS = Object.freeze({
  mobile: Object.freeze([
    'Apple',
    'Samsung',
    'Motorola',
    'OnePlus',
    'Xiaomi',
    'Vivo',
    'Oppo',
    'Realme',
    'Nothing',
    'Google',
  ]),
  laptop: Object.freeze(['Apple', 'HP', 'Dell', 'Lenovo', 'Asus', 'Acer']),
  accessories: Object.freeze(['Apple', 'Samsung', 'boAt', 'JBL', 'Anker', 'Portronics', 'OnePlus']),
});

/** Map sales/product/repair category keys to the 3 header categories (or null for service/other). */
export const toHeaderCategory = (raw) => {
  const key = String(raw ?? '').trim().toLowerCase();
  if (key === 'mobile' || key === 'phones' || key === 'phone') return 'mobile';
  if (key === 'laptop' || key === 'computer') return 'laptop';
  if (key === 'accessories' || key === 'accessory') return 'accessories';
  return null;
};

/** Clean display spacing (e.g. "  Moto   G45 " -> "Moto G45"). */
export const cleanCatalogLabel = (raw) =>
  String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');

/** Case/whitespace-insensitive uniqueness key. */
export const catalogKeyOf = (raw) =>
  cleanCatalogLabel(raw)
    .toLowerCase();

const catalogBrandSchema = new mongoose.Schema(
  {
    category: { type: String, enum: HEADER_CATEGORIES, required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    normalizedKey: { type: String, required: true },
    sortOrder: { type: Number, default: 100 },
    isActive: { type: Boolean, default: true },
    usageCount: { type: Number, min: 0, default: 0 },
    source: { type: String, enum: ['default', 'admin', 'auto'], default: 'admin' },
  },
  { timestamps: true }
);

catalogBrandSchema.index({ category: 1, normalizedKey: 1 }, { unique: true });
catalogBrandSchema.index({ category: 1, isActive: 1, sortOrder: 1, name: 1 });

export const CatalogBrand = mongoose.model('CatalogBrand', catalogBrandSchema);
