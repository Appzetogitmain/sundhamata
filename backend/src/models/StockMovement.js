import mongoose from 'mongoose';

export const STOCK_MOVEMENT_TYPES = Object.freeze([
  'purchase_in',
  'sale_out',
  'sale_cancel_in',
  'online_order_out',
  'online_order_in',
  'adjustment_in',
  'adjustment_out',
  'damage_out',
  'return_in',
]);

// Append-only audit ledger of every inventory quantity change (sales, online orders, manual restocks, audits).
const stockMovementSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, trim: true, default: 'phones' },
    variant: { type: String, trim: true, default: '' },
    color: { type: String, trim: true, default: '' },
    type: { type: String, enum: STOCK_MOVEMENT_TYPES, required: true },
    // Positive = stock added, negative = stock deducted
    delta: { type: Number, required: true },
    previousQty: { type: Number, required: true, min: 0 },
    newQty: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, min: 0, default: null },
    reason: { type: String, trim: true, maxlength: 300, default: null },
    referenceType: { type: String, enum: ['purchase', 'order', 'vendor_purchase', 'manual', null], default: null },
    referenceId: { type: mongoose.Schema.Types.ObjectId, default: null },
    invoiceNumber: { type: String, trim: true, maxlength: 50, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    createdByName: { type: String, trim: true, maxlength: 80, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

stockMovementSchema.index({ createdAt: -1 });
stockMovementSchema.index({ productId: 1, createdAt: -1 });
stockMovementSchema.index({ type: 1, createdAt: -1 });
stockMovementSchema.index({ referenceType: 1, referenceId: 1 });

export const StockMovement = mongoose.model('StockMovement', stockMovementSchema);
