import mongoose from 'mongoose';

export const VENDOR_PURCHASE_SEQUENCE = 'vendorPurchaseNumber';
export const VENDOR_PURCHASE_STATUSES = Object.freeze([
  'ordered',
  'partially_received',
  'received',
  'cancelled',
]);

/** 1 → "PO-001", 1234 → "PO-1234" */
export const formatPoCode = (n) => (n ? `PO-${String(n).padStart(3, '0')}` : null);

/** "PO-004", "po 4", "#4" → 4; anything else → null */
export const parsePoCode = (text) => {
  const m = /^\s*(?:po[\s-]*|#)(\d{1,9})\s*$/i.exec(text ?? '');
  return m ? Number(m[1]) : null;
};

const poImeiSchema = new mongoose.Schema(
  {
    imei: { type: String, required: true, match: /^\d{15}$/ },
    status: { type: String, enum: ['in_stock', 'sold'], default: 'in_stock' },
    soldRefType: { type: String, enum: ['purchase', 'order', null], default: null },
    soldRefId: { type: mongoose.Schema.Types.ObjectId, default: null },
    soldAt: { type: Date, default: null },
  },
  { _id: false }
);

const poItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, trim: true, default: 'phones' },
    variant: { type: String, trim: true, maxlength: 80, default: '' },
    color: { type: String, trim: true, maxlength: 40, default: '' },
    hsn: { type: String, trim: true, default: null },

    orderedQty: { type: Number, required: true, min: 1 },
    receivedQty: { type: Number, required: true, min: 0, default: 0 },
    // Unsold units still available for FIFO / IMEI cost allocation across Sales & E-commerce
    remainingQty: { type: Number, required: true, min: 0, default: 0 },

    // Ex-GST unit cost (profit calculations compare ex-GST revenue vs ex-GST unitCost)
    unitCost: { type: Number, required: true, min: 0 },
    gstRatePercent: { type: Number, min: 0, max: 100, default: 18 },
    orderedSubtotal: { type: Number, min: 0, default: 0 },
    orderedTaxAmount: { type: Number, min: 0, default: 0 },
    orderedTotal: { type: Number, min: 0, default: 0 },
    receivedSubtotal: { type: Number, min: 0, default: 0 },
    receivedTaxAmount: { type: Number, min: 0, default: 0 },
    receivedTotal: { type: Number, min: 0, default: 0 },

    imeis: { type: [poImeiSchema], default: [] },
    receivedAt: { type: Date, default: null },
  },
  { _id: true }
);

const vendorPurchaseSchema = new mongoose.Schema(
  {
    poNumber: { type: Number, required: true, unique: true, min: 1, immutable: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
    vendorCode: { type: String, trim: true, default: null },
    vendorName: { type: String, required: true, trim: true, maxlength: 100 },
    vendorMobile: { type: String, required: true, trim: true, maxlength: 20 },

    vendorInvoiceNumber: { type: String, trim: true, maxlength: 60, default: null },
    purchaseDate: { type: Date, required: true, default: Date.now },
    status: { type: String, enum: VENDOR_PURCHASE_STATUSES, default: 'ordered' },

    items: { type: [poItemSchema], required: true },

    orderedSubtotal: { type: Number, min: 0, default: 0 },
    orderedTaxAmount: { type: Number, min: 0, default: 0 },
    orderedTotal: { type: Number, min: 0, default: 0 },
    receivedSubtotal: { type: Number, min: 0, default: 0 },
    receivedTaxAmount: { type: Number, min: 0, default: 0 },
    receivedTotal: { type: Number, min: 0, default: 0 },

    notes: { type: String, trim: true, maxlength: 500, default: null },
    billImage: {
      key: { type: String },
      fileId: { type: mongoose.Schema.Types.ObjectId },
      contentType: { type: String },
      size: { type: Number },
      uploadedAt: { type: Date },
      uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    },
    receivedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, trim: true, maxlength: 250, default: null },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

vendorPurchaseSchema.index({ status: 1, createdAt: -1 });
vendorPurchaseSchema.index({ vendorId: 1, createdAt: -1 });
vendorPurchaseSchema.index({ 'items.productId': 1, 'items.remainingQty': 1 });
vendorPurchaseSchema.index({ 'items.imeis.imei': 1 }, { sparse: true });
vendorPurchaseSchema.index({ 'billImage.key': 1 }, { sparse: true });

export const VendorPurchase = mongoose.model('VendorPurchase', vendorPurchaseSchema);
