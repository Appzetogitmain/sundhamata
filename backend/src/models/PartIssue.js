import mongoose from 'mongoose';

export const PART_ISSUE_SEQUENCE = 'partIssueNumber';
export const PART_ISSUE_TYPES = Object.freeze(['return', 'exchange', 'rejection']);
export const PART_ISSUE_STATUSES = Object.freeze(['open', 'resolved', 'cancelled']);
export const PART_ISSUE_REASONS = Object.freeze([
  'damaged',
  'wrong_size',
  'defective',
  'wrong_model',
  'other',
]);

export const PART_ISSUE_REASON_LABELS = Object.freeze({
  damaged: 'Damaged / Broken',
  wrong_size: 'Wrong Size / Does Not Fit',
  defective: 'Defective / Not Working',
  wrong_model: 'Wrong Model',
  other: 'Other',
});

/** 1 → "RET-001" or "EXC-001" */
export const formatPartIssueCode = (n, type = 'return') => {
  if (!n) return null;
  const prefix = type === 'exchange' ? 'EXC' : 'RET';
  return `${prefix}-${String(n).padStart(3, '0')}`;
};

const proofImageSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    uploadedAt: { type: Date, required: true, default: Date.now },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { _id: false }
);

const partIssueSchema = new mongoose.Schema(
  {
    issueNumber: { type: Number, required: true, unique: true, min: 1, immutable: true },
    type: { type: String, enum: PART_ISSUE_TYPES, required: true },
    status: { type: String, enum: PART_ISSUE_STATUSES, default: 'open' },

    batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'PartsOrderBatch', required: true },
    batchCode: { type: String, required: true, trim: true },
    batchItemId: { type: mongoose.Schema.Types.ObjectId, required: true },

    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
    vendorCode: { type: String, trim: true, default: null },
    vendorName: { type: String, required: true, trim: true, maxlength: 100 },
    vendorMobile: { type: String, required: true, trim: true, maxlength: 20 },

    sourceType: { type: String, enum: ['repair', 'refurbished'], required: true },
    sourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    refCode: { type: String, required: true, trim: true, maxlength: 30 },
    deviceLabel: { type: String, required: true, trim: true, maxlength: 160 },

    partId: { type: mongoose.Schema.Types.ObjectId, required: true },
    // When a partial qty is split into its own job/refurbished row, track it here for resolve/convert.
    splitPartId: { type: mongoose.Schema.Types.ObjectId, default: null },
    partName: { type: String, required: true, trim: true, maxlength: 120 },
    newPartName: { type: String, trim: true, maxlength: 120, default: null },
    orderedQty: { type: Number, required: true, min: 1 },
    qty: { type: Number, required: true, min: 1 },

    reason: { type: String, enum: PART_ISSUE_REASONS, required: true },
    note: { type: String, trim: true, maxlength: 300, default: null },
    requeue: { type: Boolean, default: true },
    proofImage: { type: proofImageSchema, default: null },

    oldVendorCost: { type: Number, min: 0, default: 0 },
    oldVendorAmount: { type: Number, min: 0, default: 0 },
    newVendorCost: { type: Number, min: 0, default: null },
    newVendorAmount: { type: Number, min: 0, default: null },
    // Signed impact on vendor payable balance (negative = credit/reduction, positive = extra payable).
    vendorDelta: { type: Number, default: 0 },
    oldCustomerPrice: { type: Number, min: 0, default: 0 },
    newCustomerPrice: { type: Number, min: 0, default: null },
    billedGuardApplied: { type: Boolean, default: false },

    // WhatsApp message generated for the vendor (strictly NO prices).
    whatsappMessage: { type: String, required: true },

    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

partIssueSchema.index({ status: 1, createdAt: -1 });
partIssueSchema.index({ batchId: 1, createdAt: -1 });
partIssueSchema.index({ vendorId: 1, createdAt: -1 });
partIssueSchema.index({ sourceId: 1, createdAt: -1 });
partIssueSchema.index({ 'proofImage.key': 1 }, { sparse: true });

export const PartIssue = mongoose.model('PartIssue', partIssueSchema);
