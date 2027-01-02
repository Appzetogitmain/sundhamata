import mongoose from 'mongoose';

export const PARTS_BATCH_SEQUENCE = 'partsOrderBatchNumber';
export const PARTS_BATCH_STATUSES = Object.freeze(['requested', 'partial', 'received', 'cancelled']);
export const PARTS_BATCH_ITEM_STATUSES = Object.freeze([
  'requested',
  'received',
  'returned_pending',
  'rejected',
  'returned',
]);
export const PARTS_BATCH_SOURCE_TYPES = Object.freeze(['repair', 'refurbished']);

/** 1 → "WPO-001", 1234 → "WPO-1234" */
export const formatPartsBatchCode = (n) => (n ? `WPO-${String(n).padStart(3, '0')}` : null);

/** "WPO-004", "wpo 4", "#4" → 4; anything else → null */
export const parsePartsBatchCode = (text) => {
  const m = /^\s*(?:wpo[\s-]*|#)(\d{1,9})\s*$/i.exec(text ?? '');
  return m ? Number(m[1]) : null;
};

const batchItemSchema = new mongoose.Schema(
  {
    sourceType: { type: String, enum: PARTS_BATCH_SOURCE_TYPES, required: true },
    sourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    refCode: { type: String, required: true, trim: true, maxlength: 30 },
    deviceLabel: { type: String, required: true, trim: true, maxlength: 160 },
    partId: { type: mongoose.Schema.Types.ObjectId, required: true },
    partRequestId: { type: mongoose.Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    qty: { type: Number, required: true, min: 1, default: 1 },
    status: { type: String, enum: PARTS_BATCH_ITEM_STATUSES, default: 'requested' },
    vendorCost: { type: Number, min: 0, default: 0 },
    vendorAmount: { type: Number, min: 0, default: 0 },
    customerPrice: { type: Number, min: 0, default: 0 },
    returnedQty: { type: Number, min: 0, default: 0 },
    exchangedQty: { type: Number, min: 0, default: 0 },
    rejectedReason: { type: String, trim: true, maxlength: 40, default: null },
    adjustmentAmount: { type: Number, default: 0 },
    lastIssueId: { type: mongoose.Schema.Types.ObjectId, ref: 'PartIssue', default: null },
    receivedAt: { type: Date, default: null },
  },
  { _id: true }
);

const partsOrderBatchSchema = new mongoose.Schema(
  {
    batchNumber: { type: Number, required: true, unique: true, min: 1, immutable: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
    vendorCode: { type: String, trim: true, default: null },
    vendorName: { type: String, required: true, trim: true, maxlength: 100 },
    vendorMobile: { type: String, required: true, trim: true, maxlength: 20 },
    vendorContactPerson: { type: String, trim: true, maxlength: 80, default: null },
    items: { type: [batchItemSchema], default: [] },
    status: { type: String, enum: PARTS_BATCH_STATUSES, default: 'requested' },
    totalVendorAmount: { type: Number, min: 0, default: 0 },
    note: { type: String, trim: true, maxlength: 250, default: null },
    messageText: { type: String, required: true },
    requestedAt: { type: Date, default: Date.now },
    receivedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

partsOrderBatchSchema.index({ status: 1, createdAt: -1 });
partsOrderBatchSchema.index({ vendorId: 1, createdAt: -1 });
partsOrderBatchSchema.index({ 'items.sourceId': 1 });

export const PartsOrderBatch = mongoose.model('PartsOrderBatch', partsOrderBatchSchema);
