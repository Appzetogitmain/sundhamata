import mongoose from 'mongoose';

export const VENDOR_CATEGORIES = Object.freeze([
  'phones',
  'accessories',
  'spare_parts',
  'refurbished',
  'services',
  'other',
]);

export const VENDOR_PAYMENT_TERMS = Object.freeze([
  'immediate',
  'net_7',
  'net_15',
  'net_30',
  'net_45',
  'net_60',
]);

export const VENDOR_STATUSES = Object.freeze(['active', 'inactive']);

export const VENDOR_PAYMENT_STATUSES = Object.freeze(['pending', 'partially_paid', 'paid']);

export const VENDOR_PAYMENT_MODES = Object.freeze([
  'upi',
  'cash',
  'bank_transfer',
  'cheque',
  'card',
  'other',
]);

export const VENDOR_SEQUENCE = 'vendorCode';

/** 1 → "VND-001", 1234 → "VND-1234" */
export const formatVendorCode = (n) => (n ? `VND-${String(n).padStart(3, '0')}` : null);

/** "VND-004", "vnd 4", "vnd004", "#4" → 4; anything else → null */
export const parseVendorCode = (text) => {
  const m = /^\s*(?:vnd[\s-]*|#)(\d{1,9})\s*$/i.exec(text ?? '');
  return m ? Number(m[1]) : null;
};

const addressSchema = new mongoose.Schema(
  {
    line1: { type: String, trim: true, maxlength: 150, default: null },
    line2: { type: String, trim: true, maxlength: 150, default: null },
    city: { type: String, trim: true, maxlength: 60, default: null },
    state: { type: String, trim: true, maxlength: 60, default: null },
    pincode: { type: String, trim: true, maxlength: 6, default: null },
  },
  { _id: false }
);

const paymentProofSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    status: { type: String, enum: VENDOR_PAYMENT_STATUSES, required: true },
    uploadedAt: { type: Date, required: true, default: Date.now },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { _id: true }
);

const vendorPaymentSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0.01 },
    previousBalance: { type: Number, required: true },
    newBalance: { type: Number, required: true },
    statusAfter: { type: String, enum: VENDOR_PAYMENT_STATUSES, required: true },
    mode: { type: String, enum: VENDOR_PAYMENT_MODES, default: 'upi' },
    reference: { type: String, trim: true, maxlength: 80, default: null },
    note: { type: String, trim: true, maxlength: 300, default: null },
    paidAt: { type: Date, required: true, default: Date.now },
    proofId: { type: mongoose.Schema.Types.ObjectId, default: null },
    proofKey: { type: String, default: null },
    proofContentType: { type: String, default: null },
    proofSize: { type: Number, default: null },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    recordedByName: { type: String, trim: true, maxlength: 80, default: null },
  },
  { _id: true }
);

const vendorSchema = new mongoose.Schema(
  {
    vendorNumber: { type: Number, required: true, unique: true, min: 1, immutable: true },

    name: { type: String, required: true, trim: true, maxlength: 100 },
    contactPerson: { type: String, trim: true, maxlength: 80, default: null },
    mobile: { type: String, required: true, unique: true, trim: true },
    alternateMobile: { type: String, trim: true, default: null },
    email: { type: String, trim: true, lowercase: true, maxlength: 254, default: null },

    categories: {
      type: [{ type: String, enum: VENDOR_CATEGORIES }],
      default: [],
    },

    address: { type: addressSchema, default: () => ({}) },

    paymentTerms: { type: String, enum: VENDOR_PAYMENT_TERMS, default: 'immediate' },
    paymentStatus: { type: String, enum: VENDOR_PAYMENT_STATUSES, default: 'pending' },
    paymentProofs: { type: [paymentProofSchema], default: [] },
    payments: { type: [vendorPaymentSchema], default: [] },
    currentBalance: { type: Number, default: 0 },

    status: { type: String, enum: VENDOR_STATUSES, default: 'active' },
    notes: { type: String, trim: true, maxlength: 1000, default: null },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

vendorSchema.index({ status: 1, createdAt: -1 });
vendorSchema.index({ name: 1 });
vendorSchema.index({ 'paymentProofs.key': 1 }, { sparse: true });

export const Vendor = mongoose.model('Vendor', vendorSchema);
