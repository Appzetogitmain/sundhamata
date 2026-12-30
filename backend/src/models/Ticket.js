import mongoose from 'mongoose';

export const TICKET_CATEGORIES = Object.freeze([
  'order_delivery',
  'payment_refund',
  'product_defect',
  'warranty_repair',
  'return_replacement',
  'loyalty_coupon',
  'general',
]);

export const TICKET_CATEGORY_LABELS = Object.freeze({
  order_delivery: 'Order & Delivery',
  payment_refund: 'Payment & Refund',
  product_defect: 'Product Defect',
  warranty_repair: 'Warranty & Repair',
  return_replacement: 'Return & Replacement',
  loyalty_coupon: 'Loyalty & Coupon',
  general: 'General Query',
});

export const TICKET_PRIORITIES = Object.freeze(['low', 'normal', 'high', 'urgent']);

export const TICKET_STATUSES = Object.freeze([
  'open',
  'in_progress',
  'waiting_customer',
  'resolved',
  'closed',
  'reopened',
]);

export const ACTIVE_TICKET_STATUSES = Object.freeze(['open', 'in_progress', 'waiting_customer', 'reopened']);
export const SLA_TRACKED_STATUSES = Object.freeze(['open', 'in_progress', 'reopened']);

export const TICKET_CHANNELS = Object.freeze(['customer_app', 'walk_in', 'phone', 'whatsapp', 'email']);

export const RESOLUTION_TYPES = Object.freeze([
  'refund',
  'replacement',
  'repair',
  'store_credit',
  'points_adjusted',
  'info_only',
  'rejected',
  'other',
]);

export const RESOLUTION_TYPE_LABELS = Object.freeze({
  refund: 'Refund Issued',
  replacement: 'Replacement Given',
  repair: 'Repaired / Serviced',
  store_credit: 'Store Credit',
  points_adjusted: 'Loyalty Points Adjusted',
  info_only: 'Information Provided',
  rejected: 'Rejected / Not Eligible',
  other: 'Other',
});

/** SLA hours per priority level */
export const TICKET_SLA_HOURS = Object.freeze({
  urgent: 4,
  high: 12,
  normal: 24,
  low: 48,
});

/** Customers can reopen a resolved ticket within this many days */
export const REOPEN_WINDOW_DAYS = 7;

export const TICKET_SEQUENCE = 'ticketNumber';

/** 1 → "TKT-001", 1234 → "TKT-1234" */
export const formatTicketCode = (n) => (n ? `TKT-${String(n).padStart(3, '0')}` : null);

/** "TKT-004", "tkt 4", "tkt004", "#4" → 4; anything else → null */
export const parseTicketCode = (text) => {
  const m = /^\s*(?:tkt[\s-]*|#)(\d{1,9})\s*$/i.exec(text ?? '');
  return m ? Number(m[1]) : null;
};

const attachmentSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    filename: { type: String, trim: true, maxlength: 200, default: 'attachment' },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    uploadedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    senderType: { type: String, enum: ['customer', 'staff', 'system'], required: true },
    senderId: { type: mongoose.Schema.Types.ObjectId, default: null },
    senderName: { type: String, trim: true, maxlength: 80, default: null },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    isInternal: { type: Boolean, default: false },
    attachments: { type: [attachmentSchema], default: [] },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { _id: true }
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: TICKET_STATUSES, required: true },
    note: { type: String, trim: true, maxlength: 300, default: null },
    at: { type: Date, required: true, default: Date.now },
    byType: { type: String, enum: ['customer', 'staff', 'system'], default: 'staff' },
    byId: { type: mongoose.Schema.Types.ObjectId, default: null },
    byName: { type: String, trim: true, maxlength: 80, default: null },
  },
  { _id: false }
);

const ticketSchema = new mongoose.Schema(
  {
    ticketNumber: { type: Number, required: true, unique: true, min: 1, immutable: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, immutable: true },
    channel: { type: String, enum: TICKET_CHANNELS, default: 'customer_app' },

    // Optional links to single-vendor store records (ready for future online Order link too)
    purchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', default: null },
    repairJobId: { type: mongoose.Schema.Types.ObjectId, ref: 'RepairJob', default: null },
    refurbishedPhoneId: { type: mongoose.Schema.Types.ObjectId, ref: 'RefurbishedPhone', default: null },
    invoiceNumber: { type: String, trim: true, maxlength: 40, default: null },
    imei: { type: String, trim: true, maxlength: 20, default: null },

    category: { type: String, enum: TICKET_CATEGORIES, required: true, default: 'general' },
    priority: { type: String, enum: TICKET_PRIORITIES, required: true, default: 'normal' },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },

    status: { type: String, enum: TICKET_STATUSES, required: true, default: 'open' },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },

    slaDueAt: { type: Date, required: true },
    firstResponseAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },

    resolution: {
      type: { type: String, enum: RESOLUTION_TYPES, default: null },
      summary: { type: String, trim: true, maxlength: 1000, default: null },
      referenceNo: { type: String, trim: true, maxlength: 80, default: null },
      resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
      resolvedByName: { type: String, trim: true, maxlength: 80, default: null },
    },

    feedback: {
      rating: { type: Number, min: 1, max: 5, default: null },
      comment: { type: String, trim: true, maxlength: 500, default: null },
      submittedAt: { type: Date, default: null },
    },

    attachments: { type: [attachmentSchema], default: [] },
    messages: { type: [messageSchema], default: [] },
    statusHistory: { type: [statusHistorySchema], default: [] },

    createdByType: { type: String, enum: ['customer', 'staff'], default: 'customer' },
    createdById: { type: mongoose.Schema.Types.ObjectId, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

ticketSchema.index({ customerId: 1, createdAt: -1 });
ticketSchema.index({ status: 1, slaDueAt: 1 });
ticketSchema.index({ assignedTo: 1, status: 1 });
ticketSchema.index({ category: 1, createdAt: -1 });
ticketSchema.index({ 'attachments.key': 1 }, { sparse: true });
ticketSchema.index({ 'messages.attachments.key': 1 }, { sparse: true });

export const Ticket = mongoose.model('Ticket', ticketSchema);
