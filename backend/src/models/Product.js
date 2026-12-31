import mongoose from 'mongoose';
import { PURCHASE_CATEGORIES } from './Purchase.js';

export const PRODUCT_IMAGE_SLOTS = Object.freeze(['front', 'back', 'infographic']);

const imageSlotSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    uploadedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

const colorImagesSchema = new mongoose.Schema(
  {
    color: { type: String, required: true, trim: true, maxlength: 40 },
    colorKey: { type: String, required: true },
    images: {
      front: { type: imageSlotSchema, default: null },
      back: { type: imageSlotSchema, default: null },
      infographic: { type: imageSlotSchema, default: null },
    },
  },
  { _id: false }
);

/** Case/spacing-insensitive key: "Samsung  galaxy S25" and "samsung Galaxy S25" are one product. */
export const productKeyOf = (name) => String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Case/spacing-insensitive color key for matching per-color photo galleries. */
export const colorKeyOf = (color) => String(color ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

// Product catalog: filled automatically from recorded purchases (and editable in the admin
// panel) so the counter can pick a product instead of typing its full name every time.
const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    nameKey: { type: String, required: true, unique: true },
    category: { type: String, enum: PURCHASE_CATEGORIES, default: 'phones' },
    brand: { type: String, trim: true, maxlength: 40, default: null },
    model: { type: String, trim: true, maxlength: 80, default: null },
    // Optional relational links into the 3-level Category -> Brand -> Model tree
    brandId: { type: mongoose.Schema.Types.ObjectId, ref: 'CatalogBrand', default: null },
    modelId: { type: mongoose.Schema.Types.ObjectId, ref: 'CatalogModel', default: null },
    // HSN / SAC code, filled in on the next sale of this product
    hsn: { type: String, match: /^(\d{4}|\d{6}|\d{8})$/, default: null },
    // Variants / colours this product has been sold in (most recent first), offered as choices
    variants: { type: [String], default: [] },
    colors: { type: [String], default: [] },
    // Price and warranty of the latest sale, suggested for the next one
    lastPrice: { type: Number, min: 0, default: null },
    warrantyMonths: { type: Number, min: 0, default: null },
    timesSold: { type: Number, min: 0, default: 0 },
    lastSoldAt: { type: Date, default: null },
    // Customer App e-commerce storefront fields (explicit publish prevents test/counter items leaking)
    showInApp: { type: Boolean, default: false },
    isFeatured: { type: Boolean, default: false },
    sellingPrice: { type: Number, min: 0, default: null },
    mrp: { type: Number, min: 0, default: null },
    sku: { type: String, trim: true, uppercase: true, maxlength: 40, default: null },
    costPrice: { type: Number, min: 0, default: null },
    lowStockThreshold: { type: Number, min: 0, default: 3 },
    stockQty: { type: Number, min: 0, default: 0 },
    trackStock: { type: Boolean, default: true },
    shortDescription: { type: String, trim: true, maxlength: 500, default: null },
    highlights: { type: [String], default: [] },
    variantPricing: {
      type: [
        new mongoose.Schema(
          {
            variant: { type: String, trim: true, maxlength: 80, default: '' },
            color: { type: String, trim: true, maxlength: 40, default: '' },
            price: { type: Number, required: true, min: 0 },
            mrp: { type: Number, min: 0, default: null },
            stockQty: { type: Number, min: 0, default: 0 },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    // Product catalog photos (GridFS "catalogImages"): default front, back, and detail/infographic
    images: {
      front: { type: imageSlotSchema, default: null },
      back: { type: imageSlotSchema, default: null },
      infographic: { type: imageSlotSchema, default: null },
    },
    // Optional per-color photo galleries (shared across RAM/storage variants of the same color)
    colorImages: { type: [colorImagesSchema], default: [] },
    // "purchase" = learned automatically, "admin" = added on the Products page
    source: { type: String, enum: ['purchase', 'admin'], default: 'purchase' },
  },
  { timestamps: true }
);

productSchema.index({ timesSold: -1, lastSoldAt: -1 });
productSchema.index({ name: 1 });
productSchema.index({ brandId: 1, modelId: 1 });
productSchema.index({ showInApp: 1, category: 1, isFeatured: -1, createdAt: -1 });
productSchema.index({ 'images.front.key': 1 }, { sparse: true });
productSchema.index({ 'images.back.key': 1 }, { sparse: true });
productSchema.index({ 'images.infographic.key': 1 }, { sparse: true });
productSchema.index({ 'colorImages.images.front.key': 1 }, { sparse: true });
productSchema.index({ 'colorImages.images.back.key': 1 }, { sparse: true });
productSchema.index({ 'colorImages.images.infographic.key': 1 }, { sparse: true });

export const Product = mongoose.model('Product', productSchema);
