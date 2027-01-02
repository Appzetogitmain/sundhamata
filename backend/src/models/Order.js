import mongoose from 'mongoose';

export const ORDER_SEQUENCE = 'orderCode';
export const PICKUP_ADVANCE_PERCENT = 10;
export const ORDER_FULFILLMENT = Object.freeze(['delivery', 'pickup']);
export const ORDER_PAYMENT_METHODS = Object.freeze(['cod', 'pay_at_store', 'online']);
export const ORDER_PAYMENT_STATUSES = Object.freeze(['pending', 'partially_paid', 'paid', 'failed', 'refunded']);
export const ORDER_ADVANCE_STATUSES = Object.freeze(['not_required', 'pending', 'paid', 'refunded']);
export const ORDER_STATUSES = Object.freeze([
  'placed',
  'confirmed',
  'packed',
  'shipped',
  'ready_for_pickup',
  'delivered',
  'cancelled',
]);

export const formatOrderCode = (n) => (n ? `ORD-${String(n).padStart(3, '0')}` : null);

export const parseOrderCode = (text) => {
  const m = /^\s*(?:ord[\s-]*|#)(\d{1,9})\s*$/i.exec(text ?? '');
  return m ? Number(m[1]) : null;
};

const orderItemSchema = new mongoose.Schema(
  {
    itemType: { type: String, enum: ['product', 'refurbished'], required: true },
    refId: { type: mongoose.Schema.Types.ObjectId, required: true },
    category: { type: String, trim: true, default: 'phones' },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    brand: { type: String, trim: true, default: null },
    model: { type: String, trim: true, default: null },
    variant: { type: String, trim: true, default: null },
    color: { type: String, trim: true, default: null },
    hsn: { type: String, trim: true, default: null },
    imagePath: { type: String, trim: true, default: null },
    grade: { type: String, trim: true, default: null },
    unitCode: { type: String, trim: true, default: null },
    warrantyMonths: { type: Number, min: 0, default: 0 },
    qty: { type: Number, required: true, min: 1, max: 20 },
    unitPrice: { type: Number, required: true, min: 0 },
    unitMrp: { type: Number, min: 0, default: null },
    lineTotal: { type: Number, required: true, min: 0 },
    costAllocations: {
      type: [
        new mongoose.Schema(
          {
            vendorPurchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'VendorPurchase', default: null },
            poCode: { type: String, trim: true, default: null },
            vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null },
            itemId: { type: mongoose.Schema.Types.ObjectId, default: null },
            imei: { type: String, default: null },
            qty: { type: Number, required: true, min: 1 },
            unitCost: { type: Number, required: true, min: 0 },
            totalCost: { type: Number, required: true, min: 0 },
            source: { type: String, enum: ['imei', 'fifo', 'product_cost', 'none'], default: 'none' },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    totalCost: { type: Number, min: 0, default: null },
    grossProfit: { type: Number, default: null },
  },
  { _id: true }
);

const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    note: { type: String, trim: true, maxlength: 300, default: null },
    at: { type: Date, default: Date.now },
    byRole: { type: String, enum: ['customer', 'admin', 'system'], default: 'system' },
    byName: { type: String, trim: true, default: null },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: Number, required: true, unique: true, min: 1, immutable: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, immutable: true },
    customerSnapshot: {
      name: { type: String, required: true, trim: true },
      mobile: { type: String, required: true, trim: true },
      email: { type: String, trim: true, default: null },
    },
    fulfillment: { type: String, enum: ORDER_FULFILLMENT, required: true, default: 'delivery' },
    // Customer-chosen pickup date ("YYYY-MM-DD") for Store Pickup orders
    pickupDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null },
    shippingAddress: {
      name: { type: String, trim: true, maxlength: 80, default: null },
      mobile: { type: String, trim: true, maxlength: 20, default: null },
      addressLine: { type: String, trim: true, maxlength: 250, default: null },
      city: { type: String, trim: true, maxlength: 80, default: null },
      state: { type: String, trim: true, maxlength: 80, default: null },
      pincode: { type: String, match: /^\d{6}$/, default: null },
    },
    items: { type: [orderItemSchema], required: true },
    pricing: {
      subtotal: { type: Number, required: true, min: 0 },
      couponDiscount: { type: Number, min: 0, default: 0 },
      loyaltyDiscount: { type: Number, min: 0, default: 0 },
      finalAmount: { type: Number, required: true, min: 0 },
      taxRatePercent: { type: Number, min: 0, max: 100, default: 18 },
      taxAmount: { type: Number, min: 0, default: 0 },
      baseAmount: { type: Number, min: 0, default: 0 },
    },
    coupon: {
      couponId: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', default: null },
      code: { type: String, trim: true, uppercase: true, default: null },
      discount: { type: Number, min: 0, default: 0 },
    },
    loyalty: {
      pointsRedeemed: { type: Number, min: 0, default: 0 },
      rupeeValuePerPoint: { type: Number, min: 0, default: null },
      pointsRefunded: { type: Number, min: 0, default: 0 },
    },
    payment: {
      method: { type: String, enum: ORDER_PAYMENT_METHODS, required: true, default: 'cod' },
      status: { type: String, enum: ORDER_PAYMENT_STATUSES, required: true, default: 'pending' },
      provider: { type: String, enum: ['razorpay', null], default: null },
      // Store pickup requires a 10% online booking advance of finalAmount; remainder paid at store counter
      advancePercent: { type: Number, min: 0, max: 100, default: 0 },
      advanceAmount: { type: Number, min: 0, default: 0 },
      balanceDueAtStore: { type: Number, min: 0, default: 0 },
      advanceStatus: { type: String, enum: ORDER_ADVANCE_STATUSES, default: 'not_required' },
      advanceReference: { type: String, trim: true, maxlength: 80, default: null },
      advancePaidAt: { type: Date, default: null },
      paidAmount: { type: Number, min: 0, default: 0 },
      paidAt: { type: Date, default: null },
      gatewayOrderId: { type: String, trim: true, default: null },
      gatewayPaymentId: { type: String, trim: true, default: null },
      failureReason: { type: String, trim: true, maxlength: 300, default: null },
    },
    status: { type: String, enum: ORDER_STATUSES, required: true, default: 'placed' },
    statusHistory: { type: [statusHistorySchema], default: [] },
    customerNote: { type: String, trim: true, maxlength: 400, default: null },
    adminNote: { type: String, trim: true, maxlength: 500, default: null },
    cancelReason: { type: String, trim: true, maxlength: 300, default: null },
    // Linked Sales Purchase bill once admin generates the GST invoice
    purchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', default: null },
    invoiceNumber: { type: String, trim: true, default: null },
    billedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true }
);

orderSchema.index({ customerId: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ 'items.costAllocations.vendorPurchaseId': 1 }, { sparse: true });

export const Order = mongoose.model('Order', orderSchema);
