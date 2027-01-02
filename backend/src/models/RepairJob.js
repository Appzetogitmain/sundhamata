import mongoose from 'mongoose';

export const REPAIR_DEVICES = Object.freeze(['mobile', 'computer', 'tablet', 'other']);
export const REPAIR_STATUSES = Object.freeze([
  'received',
  'diagnosis',
  'approved',
  'repairing',
  'ready',
  'delivered',
  'cancelled',
]);
export const ACTIVE_REPAIR_STATUSES = Object.freeze([
  'received',
  'diagnosis',
  'approved',
  'repairing',
  'ready',
]);

export const REPAIR_SEQUENCE = 'repairJobNumber';
export const REPAIR_QUEUE_SEQUENCE = 'repairQueueNumber';

/** 1 → "REP-001", 1234 → "REP-1234" */
export const formatRepairCode = (n) => (n ? `REP-${String(n).padStart(3, '0')}` : null);

/** "REP-004", "rep 4", "rep004", "#4" → 4; anything else → null */
export const parseRepairCode = (text) => {
  const m = /^\s*(?:rep[\s-]*|#)(\d{1,9})\s*$/i.exec(text ?? '');
  return m ? Number(m[1]) : null;
};

export const PART_SOURCES = Object.freeze(['self', 'vendor']);
export const PART_STATUSES = Object.freeze(['pending', 'requested', 'received', 'exchange_pending', 'self']);
export const REPAIR_SUBMITTED_BY = Object.freeze(['customer', 'third_party']);
export const REPAIR_TYPES = Object.freeze(['repair', 'inspection', 'warranty']);
export const DATA_BACKUP_STATUSES = Object.freeze(['done', 'not_done', 'na']);
export const ADVANCE_PAYMENT_MODES = Object.freeze(['cash', 'upi', 'other']);
export const REPAIR_IMAGE_SLOTS = Object.freeze(['front', 'back', 'extra']);
export const MAX_REPAIR_EXTRA_IMAGES = 10;

const repairImageSlotSchema = new mongoose.Schema(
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

const partSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    qty: { type: Number, required: true, min: 1, max: 100, default: 1 },
    // Customer price per unit (used for billing totals)
    rate: { type: Number, required: true, min: 0, default: 0 },
    amount: { type: Number, required: true, min: 0, default: 0 },
    // Vendor cost per unit (separate from customer price; added to vendor payable balance on receipt)
    vendorCost: { type: Number, min: 0, default: 0 },
    vendorAmount: { type: Number, min: 0, default: 0 },
    source: { type: String, enum: PART_SOURCES, default: 'self' },
    status: { type: String, enum: PART_STATUSES, default: 'self' },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null },
    vendorName: { type: String, trim: true, maxlength: 100, default: null },
    vendorMobile: { type: String, trim: true, maxlength: 20, default: null },
    requestedAt: { type: Date, default: null },
    receivedAt: { type: Date, default: null },
  },
  { _id: true }
);

const partRequestItemSchema = new mongoose.Schema(
  {
    partId: { type: mongoose.Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    qty: { type: Number, required: true, min: 1, default: 1 },
  },
  { _id: false }
);

const partRequestSchema = new mongoose.Schema(
  {
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
    vendorCode: { type: String, trim: true, default: null },
    vendorName: { type: String, required: true, trim: true, maxlength: 100 },
    vendorMobile: { type: String, required: true, trim: true, maxlength: 20 },
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'PartsOrderBatch', default: null },
    parts: { type: [partRequestItemSchema], default: [] },
    receivedPartIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    status: { type: String, enum: ['requested', 'partial', 'received'], default: 'requested' },
    totalVendorAmount: { type: Number, min: 0, default: 0 },
    note: { type: String, trim: true, maxlength: 250, default: null },
    requestedAt: { type: Date, default: Date.now },
    receivedAt: { type: Date, default: null },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { _id: true }
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: REPAIR_STATUSES, required: true },
    note: { type: String, trim: true, maxlength: 250, default: null },
    at: { type: Date, required: true, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { _id: false }
);

const repairJobSchema = new mongoose.Schema(
  {
    jobNumber: { type: Number, required: true, unique: true, min: 1, immutable: true },
    queueNumber: { type: String, trim: true, maxlength: 30, default: null },
    branch: { type: String, trim: true, maxlength: 80, default: null },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, immutable: true },
    // Optional link to the customer inquiry this job card was created from (1:1)
    inquiryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Inquiry', default: null },

    // Intake / send-for-repair details shown on the Acknowledgement Receipt slip
    alternateMobile: { type: String, trim: true, maxlength: 20, default: null },
    contactEmail: { type: String, trim: true, lowercase: true, maxlength: 254, default: null },
    submittedBy: { type: String, enum: REPAIR_SUBMITTED_BY, default: 'customer' },
    idReference: { type: String, trim: true, maxlength: 80, default: null },
    repairType: { type: String, enum: REPAIR_TYPES, default: 'repair' },
    dataBackup: { type: String, enum: [...DATA_BACKUP_STATUSES, null], default: null },
    advancePaymentMode: { type: String, enum: [...ADVANCE_PAYMENT_MODES, null], default: null },

    device: {
      type: { type: String, enum: REPAIR_DEVICES, default: 'mobile' },
      brand: { type: String, required: true, trim: true, maxlength: 40 },
      model: { type: String, required: true, trim: true, maxlength: 80 },
      imei: { type: String, match: /^\d{15}$/, default: null },
      serialNumber: { type: String, trim: true, uppercase: true, maxlength: 30, default: null },
      color: { type: String, trim: true, maxlength: 40, default: null },
      purchaseDate: { type: Date, default: null },
      condition: { type: String, trim: true, maxlength: 250, default: null },
      // Admin-only unlock/pattern note (never sent to customer audience)
      passcodeNote: { type: String, trim: true, maxlength: 60, default: null },
      accessories: { type: [String], default: [] },
    },

    issue: {
      problem: { type: String, required: true, trim: true, maxlength: 200 },
      details: { type: String, trim: true, maxlength: 1000, default: null },
      diagnosis: { type: String, trim: true, maxlength: 1000, default: null },
    },

    assignedTechnician: { type: String, trim: true, maxlength: 80, default: null },

    status: { type: String, enum: REPAIR_STATUSES, default: 'received' },
    statusHistory: { type: [statusHistorySchema], default: [] },

    estimate: {
      amount: { type: Number, min: 0, default: null },
      expectedDate: { type: Date, default: null },
      approved: { type: Boolean, default: null },
      approvedAt: { type: Date, default: null },
    },

    parts: { type: [partSchema], default: [] },
    partRequests: { type: [partRequestSchema], default: [] },
    labourCharge: { type: Number, min: 0, default: 0 },
    advancePaid: { type: Number, min: 0, default: 0 },

    // Internal staff notes (never exposed to customers)
    notes: { type: String, trim: true, maxlength: 1000, default: null },

    // Intake device photos (GridFS "repairImages"): mandatory front & back, optional extra(s)
    // `extra` is kept for backwards compatibility with earlier single-extra records;
    // new additional photos are appended to `extras`.
    images: {
      front: { type: repairImageSlotSchema, default: null },
      back: { type: repairImageSlotSchema, default: null },
      extra: { type: repairImageSlotSchema, default: null },
      extras: { type: [repairImageSlotSchema], default: [] },
    },

    // Linked Sales invoice (Purchase) once billed through the existing Sales module
    purchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', default: null },
    invoiceNumber: { type: String, trim: true, default: null },
    billedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

repairJobSchema.index({ status: 1, createdAt: -1 });
repairJobSchema.index(
  { queueNumber: 1 },
  {
    name: 'queueNumber_unique_ci',
    unique: true,
    partialFilterExpression: { queueNumber: { $type: 'string' } },
    collation: { locale: 'en', strength: 2 },
  }
);
repairJobSchema.index({ customerId: 1, createdAt: -1 });
repairJobSchema.index({ 'device.imei': 1 }, { sparse: true });
repairJobSchema.index(
  { inquiryId: 1 },
  { unique: true, partialFilterExpression: { inquiryId: { $type: 'objectId' } } }
);
repairJobSchema.index({ purchaseId: 1 }, { sparse: true });
repairJobSchema.index({ 'partRequests.vendorId': 1 }, { sparse: true });
repairJobSchema.index({ 'images.front.key': 1 }, { sparse: true });
repairJobSchema.index({ 'images.back.key': 1 }, { sparse: true });
repairJobSchema.index({ 'images.extra.key': 1 }, { sparse: true });
repairJobSchema.index({ 'images.extras.key': 1 }, { sparse: true });

export const RepairJob = mongoose.model('RepairJob', repairJobSchema);
