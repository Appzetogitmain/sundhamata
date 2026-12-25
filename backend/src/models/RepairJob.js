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

/** 1 → "REP-001", 1234 → "REP-1234" */
export const formatRepairCode = (n) => (n ? `REP-${String(n).padStart(3, '0')}` : null);

/** "REP-004", "rep 4", "rep004", "#4" → 4; anything else → null */
export const parseRepairCode = (text) => {
  const m = /^\s*(?:rep[\s-]*|#)(\d{1,9})\s*$/i.exec(text ?? '');
  return m ? Number(m[1]) : null;
};

const partSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    qty: { type: Number, required: true, min: 1, max: 100, default: 1 },
    rate: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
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
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, immutable: true },
    // Optional link to the customer inquiry this job card was created from (1:1)
    inquiryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Inquiry', default: null },

    device: {
      type: { type: String, enum: REPAIR_DEVICES, default: 'mobile' },
      brand: { type: String, required: true, trim: true, maxlength: 40 },
      model: { type: String, required: true, trim: true, maxlength: 80 },
      imei: { type: String, match: /^\d{15}$/, default: null },
      serialNumber: { type: String, trim: true, uppercase: true, maxlength: 30, default: null },
      color: { type: String, trim: true, maxlength: 40, default: null },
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
    labourCharge: { type: Number, min: 0, default: 0 },
    advancePaid: { type: Number, min: 0, default: 0 },

    // Internal staff notes (never exposed to customers)
    notes: { type: String, trim: true, maxlength: 1000, default: null },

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
repairJobSchema.index({ customerId: 1, createdAt: -1 });
repairJobSchema.index({ 'device.imei': 1 }, { sparse: true });
repairJobSchema.index(
  { inquiryId: 1 },
  { unique: true, partialFilterExpression: { inquiryId: { $type: 'objectId' } } }
);
repairJobSchema.index({ purchaseId: 1 }, { sparse: true });

export const RepairJob = mongoose.model('RepairJob', repairJobSchema);
