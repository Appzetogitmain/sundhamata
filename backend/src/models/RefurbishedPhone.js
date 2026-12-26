import mongoose from 'mongoose';

export const REFURBISHED_GRADES = Object.freeze(['A', 'B', 'C']);
export const REFURBISHED_STATUSES = Object.freeze([
  'qc_pending',
  'refurbishing',
  'in_stock',
  'sold',
  'returned',
  'scrap',
]);
export const REFURBISHED_SOURCES = Object.freeze(['customer_buyback', 'exchange', 'dealer', 'other']);
export const CHECKLIST_KEYS = Object.freeze([
  'screen',
  'battery',
  'camera',
  'speakerMic',
  'biometrics',
  'chargingPort',
  'networkSim',
  'body',
]);

export const REFURBISHED_SEQUENCE = 'refurbishedCode';

/** 1 → "RFB-001", 1234 → "RFB-1234" */
export const formatRefurbishedCode = (n) => (n ? `RFB-${String(n).padStart(3, '0')}` : null);

/** "RFB-004", "rfb 4", "rfb004", "#4" → 4; anything else → null */
export const parseRefurbishedCode = (text) => {
  const m = /^\s*(?:rfb[\s-]*|#)(\d{1,9})\s*$/i.exec(text ?? '');
  return m ? Number(m[1]) : null;
};

const refurbCostSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 120 },
    amount: { type: Number, required: true, min: 0 },
    note: { type: String, trim: true, maxlength: 250, default: null },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const checklistItemSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['pass', 'fail', 'pending'], default: 'pending' },
    note: { type: String, trim: true, maxlength: 200, default: null },
  },
  { _id: false }
);

const refurbishedPhoneSchema = new mongoose.Schema(
  {
    unitNumber: { type: Number, required: true, unique: true, min: 1, immutable: true },

    brand: { type: String, required: true, trim: true, maxlength: 40 },
    model: { type: String, required: true, trim: true, maxlength: 80 },
    variant: { type: String, trim: true, maxlength: 80, default: null },
    color: { type: String, trim: true, maxlength: 40, default: null },
    imei: { type: String, required: true, unique: true, match: /^\d{15}$/ },
    serialNumber: { type: String, trim: true, uppercase: true, maxlength: 30, default: null },

    grade: { type: String, enum: REFURBISHED_GRADES, default: 'B' },
    batteryHealth: { type: Number, min: 0, max: 100, default: null },
    conditionNotes: { type: String, trim: true, maxlength: 500, default: null },
    accessories: { type: [String], default: [] },
    warrantyMonths: { type: Number, min: 0, max: 60, default: 3 },

    checklist: {
      screen: { type: checklistItemSchema, default: () => ({ status: 'pending' }) },
      battery: { type: checklistItemSchema, default: () => ({ status: 'pending' }) },
      camera: { type: checklistItemSchema, default: () => ({ status: 'pending' }) },
      speakerMic: { type: checklistItemSchema, default: () => ({ status: 'pending' }) },
      biometrics: { type: checklistItemSchema, default: () => ({ status: 'pending' }) },
      chargingPort: { type: checklistItemSchema, default: () => ({ status: 'pending' }) },
      networkSim: { type: checklistItemSchema, default: () => ({ status: 'pending' }) },
      body: { type: checklistItemSchema, default: () => ({ status: 'pending' }) },
    },

    source: {
      type: { type: String, enum: REFURBISHED_SOURCES, default: 'customer_buyback' },
      sellerName: { type: String, trim: true, maxlength: 80, default: null },
      sellerMobile: { type: String, trim: true, maxlength: 20, default: null },
      buyDate: { type: Date, default: Date.now },
      referenceNote: { type: String, trim: true, maxlength: 200, default: null },
    },

    pricing: {
      buyInPrice: { type: Number, required: true, min: 0 },
      refurbCosts: { type: [refurbCostSchema], default: [] },
      sellingPrice: { type: Number, min: 0, default: 0 },
    },

    status: { type: String, enum: REFURBISHED_STATUSES, default: 'qc_pending' },
    notes: { type: String, trim: true, maxlength: 1000, default: null },

    // Linked Sales invoice (Purchase) once sold through the existing Sales module
    purchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', default: null },
    invoiceNumber: { type: String, trim: true, default: null },
    soldAt: { type: Date, default: null },
    soldPrice: { type: Number, min: 0, default: null },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

refurbishedPhoneSchema.index({ status: 1, createdAt: -1 });
refurbishedPhoneSchema.index({ brand: 1, model: 1 });
refurbishedPhoneSchema.index({ purchaseId: 1 }, { sparse: true });

export const RefurbishedPhone = mongoose.model('RefurbishedPhone', refurbishedPhoneSchema);
