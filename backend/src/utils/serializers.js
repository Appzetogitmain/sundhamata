// Explicit allow-list serializers: only fields listed here ever leave the API.
import { ROLE_LABELS } from '../config/permissions.js';
import { toHeaderCategory } from '../models/CatalogBrand.js';
import { THEME_COLOR_KEYS, welcomeVouchersOf } from '../models/StoreSettings.js';
import {
  formatTicketCode,
  RESOLUTION_TYPE_LABELS,
  SLA_TRACKED_STATUSES,
  TICKET_CATEGORY_LABELS,
} from '../models/Ticket.js';
import { getLoyaltyTier, pointsToRupees } from './loyalty.js';
import { resolveProductHighlights } from './productHighlights.js';

/** Date → "YYYY-MM-DD" (calendar dates are stored at 00:00 UTC) */
const toDateOnly = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

const idOf = (value) => (value?._id ?? value)?.toString() ?? null;
const isPopulated = (value) => Boolean(value && typeof value === 'object' && value.name !== undefined);

const tierOf = (points) => {
  const tier = getLoyaltyTier(points);
  return { key: tier.key, label: tier.label };
};

export const serializeCustomer = (c) => ({
  id: idOf(c),
  customerCode: c.customerCode,
  name: c.name,
  mobile: c.mobile,
  interest: c.interest,
  budget: c.budget ?? null,
  email: c.email ?? null,
  address: c.address ?? null,
  city: c.city ?? null,
  pincode: c.pincode ?? null,
  profileImage: c.profileImage ?? null,
  dob: toDateOnly(c.dob),
  isMarried: c.isMarried ?? null,
  anniversaryDate: toDateOnly(c.anniversaryDate),
  gender: c.gender ?? null,
  // Blue tick: uses the app and has bought at the store
  isVerified: Boolean(c.verifiedAt),
  verifiedAt: c.verifiedAt ?? null,
  // Path relative to the API base URL (random key, changes when the photo is replaced)
  photo: c.photo?.key ? { path: `/customer-photos/${c.photo.key}`, uploadedAt: c.photo.uploadedAt ?? null } : null,
  loyaltyPoints: c.loyaltyPoints,
  loyaltyTier: tierOf(c.loyaltyPoints),
  memberSince: c.createdAt,
  isActive: c.isActive,
});

export const serializeAdminCustomer = (c, stats = {}) => ({
  ...serializeCustomer(c),
  mobileVerified: Boolean(c.mobileVerifiedAt),
  lastLoginAt: c.lastLoginAt ?? null,
  registrationSource: c.registrationSource,
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
  stats: {
    totalPurchases: stats.totalPurchases ?? 0,
    totalSpent: stats.totalSpent ?? 0,
    lastPurchaseDate: stats.lastPurchaseDate ?? null,
  },
});

export const serializeAdmin = (a) => {
  const initials = a.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
  return {
    id: idOf(a),
    name: a.name,
    email: a.email,
    mobile: a.mobile ?? null,
    role: a.role,
    roleLabel: ROLE_LABELS[a.role] ?? a.role,
    avatarInitials: initials,
    lastLoginAt: a.lastLoginAt ?? null,
  };
};

const warrantyStatus = (purchase, now = new Date()) => {
  if (!purchase.warranty?.validUntil) return null;
  if (purchase.status === 'Cancelled') return 'Void';
  return purchase.warranty.validUntil >= now ? 'Active' : 'Expired';
};

/**
 * @param {object} p Purchase document (optionally with customerId / createdBy populated)
 * @param {{ audience?: 'admin'|'customer' }} [options]
 */
export const serializePurchase = (p, { audience = 'admin' } = {}) => {
  const base = {
    id: idOf(p),
    invoiceNumber: p.invoiceNumber,
    // The bill this product is on (older purchases are a one-product bill of their own)
    order: {
      id: p.order?.id ? idOf(p.order.id) : idOf(p),
      lineNo: p.order?.lineNo ?? 1,
      lineCount: p.order?.lineCount ?? 1,
    },
    customerId: idOf(p.customerId),
    repairJobId: p.repairJobId ? idOf(p.repairJobId) : null,
    repair: p.repair
      ? {
          jobCode: p.repair.jobCode,
          parts: (p.repair.parts ?? []).map((part) => ({
            name: part.name,
            qty: part.qty ?? 1,
            rate: part.rate ?? 0,
            amount: part.amount ?? 0,
          })),
          partsTotal: p.repair.partsTotal ?? 0,
          labourCharge: p.repair.labourCharge ?? 0,
          advancePaid: p.repair.advancePaid ?? 0,
          balanceDue: p.repair.balanceDue ?? 0,
        }
      : null,
    refurbishedPhoneId: p.refurbishedPhoneId ? idOf(p.refurbishedPhoneId) : null,
    refurbished: p.refurbished
      ? {
          unitCode: p.refurbished.unitCode,
          grade: p.refurbished.grade ?? null,
          batteryHealth: p.refurbished.batteryHealth ?? null,
        }
      : null,
    exchangeRefurbishedPhoneId: p.exchangeRefurbishedPhoneId ? idOf(p.exchangeRefurbishedPhoneId) : null,
    exchange: p.exchange
      ? {
          refurbishedPhoneId: idOf(p.exchange.refurbishedPhoneId),
          unitCode: p.exchange.unitCode,
          brand: p.exchange.brand,
          model: p.exchange.model,
          variant: p.exchange.variant ?? null,
          color: p.exchange.color ?? null,
          imei: p.exchange.imei,
          grade: p.exchange.grade ?? null,
          batteryHealth: p.exchange.batteryHealth ?? null,
          conditionNotes: p.exchange.conditionNotes ?? null,
          exchangeValue: p.exchange.exchangeValue ?? 0,
          netPayable: p.exchange.netPayable ?? 0,
        }
      : null,
    onlineOrder: p.onlineOrder?.orderId
      ? {
          orderId: idOf(p.onlineOrder.orderId),
          orderCode: p.onlineOrder.orderCode,
          fulfillment: p.onlineOrder.fulfillment,
          pickupDate: p.onlineOrder.pickupDate ?? null,
          advancePercent: p.onlineOrder.advancePercent ?? 0,
          advanceAmount: p.onlineOrder.advanceAmount ?? 0,
        }
      : null,
    category: p.category,
    product: {
      name: p.product.name,
      brand: p.product.brand ?? null,
      model: p.product.model ?? null,
      variant: p.product.variant ?? null,
      color: p.product.color ?? null,
      hsn: p.product.hsn ?? null,
      imei: p.product.imei ?? null,
      serialNumber: p.product.serialNumber ?? null,
      quantity: p.product.quantity ?? 1,
    },
    purchaseDate: p.purchaseDate,
    payment: {
      method: p.payment.method,
      status: p.payment.status,
      // Bought on finance (loan): lender, down payment and EMI plan
      finance: p.payment.finance
        ? {
            company: p.payment.finance.company,
            downPayment: p.payment.finance.downPayment,
            loanAmount: p.payment.finance.loanAmount,
            emiAmount: p.payment.finance.emiAmount,
            tenureMonths: p.payment.finance.tenureMonths,
            firstEmiDate: toDateOnly(p.payment.finance.firstEmiDate),
            loanNumber: p.payment.finance.loanNumber ?? null,
          }
        : null,
    },
    pricing: {
      purchaseAmount: p.pricing.purchaseAmount,
      discount: p.pricing.discount,
      couponDiscount: p.pricing.couponDiscount ?? 0,
      loyaltyDiscount: p.pricing.loyaltyDiscount ?? 0,
      finalAmount: p.pricing.finalAmount,
      taxRatePercent: p.pricing.taxRatePercent,
      taxAmount: p.pricing.taxAmount,
      baseAmount: p.pricing.baseAmount,
    },
    loyalty: {
      pointsEarned: p.loyalty?.pointsEarned ?? 0,
      pointsRedeemed: p.loyalty?.pointsRedeemed ?? 0,
      pointsRefunded: p.loyalty?.pointsRefunded ?? 0,
      pointsReversed: p.loyalty?.pointsReversed ?? 0,
      reversalShortfall: p.loyalty?.reversalShortfall ?? 0,
    },
    warranty: p.warranty?.validUntil
      ? {
          months: p.warranty.months ?? null,
          type: p.warranty.type,
          validUntil: p.warranty.validUntil,
          coverage: p.warranty.coverage,
          status: warrantyStatus(p),
        }
      : null,
    coupon: p.coupon?.code ? { code: p.coupon.code } : null,
    notes: p.notes ?? null,
    // Path relative to the API base URL (public, unguessable key).
    productImage: p.productImage?.key
      ? { path: `/product-images/${p.productImage.key}`, contentType: p.productImage.contentType, size: p.productImage.size }
      : null,
    // Metadata only; the file is fetched through the bill download endpoints.
    bill: p.bill?.fileId
      ? {
          filename: p.bill.filename,
          contentType: p.bill.contentType,
          size: p.bill.size,
          uploadedAt: p.bill.uploadedAt,
        }
      : null,
    status: p.status,
    cancelReason: p.cancelReason ?? null,
    cancelledAt: p.cancelledAt ?? null,
    billedBy: isPopulated(p.createdBy) ? p.createdBy.name : null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };

  if (audience !== 'admin') return base;

  return {
    ...base,
    customer: isPopulated(p.customerId)
      ? {
          id: idOf(p.customerId),
          name: p.customerId.name,
          mobile: p.customerId.mobile,
          customerCode: p.customerId.customerCode,
        }
      : null,
    loyalty: { ...base.loyalty, pointsPerHundredRupees: p.loyalty?.pointsPerHundredRupees ?? null },
    costAllocations: (p.costAllocations ?? []).map((a) => ({
      vendorPurchaseId: a.vendorPurchaseId ? idOf(a.vendorPurchaseId) : null,
      poCode: a.poCode ?? null,
      vendorId: a.vendorId ? idOf(a.vendorId) : null,
      itemId: a.itemId ? idOf(a.itemId) : null,
      imei: a.imei ?? null,
      qty: a.qty ?? 0,
      unitCost: a.unitCost ?? 0,
      totalCost: a.totalCost ?? 0,
      source: a.source ?? 'none',
    })),
    totalCost: p.totalCost ?? null,
    grossProfit: p.grossProfit ?? null,
    createdBy: isPopulated(p.createdBy) ? { id: idOf(p.createdBy), name: p.createdBy.name } : idOf(p.createdBy),
  };
};

/**
 * @param {object} t LoyaltyTransaction (optionally with purchaseId / customerId populated)
 */
export const serializeLoyaltyTransaction = (t, { audience = 'admin' } = {}) => {
  const purchase = t.purchaseId && typeof t.purchaseId === 'object' && t.purchaseId.invoiceNumber ? t.purchaseId : null;
  const base = {
    id: idOf(t),
    type: t.type,
    source: t.source,
    points: t.points,
    direction: t.points > 0 ? 'credit' : 'debit',
    title: t.title,
    description: t.description ?? null,
    reason: t.reason ?? null,
    purchaseId: idOf(t.purchaseId),
    invoiceNumber: purchase?.invoiceNumber ?? null,
    balanceAfter: t.balanceAfter,
    createdAt: t.createdAt,
  };
  if (audience !== 'admin') return base;

  return {
    ...base,
    customerId: idOf(t.customerId),
    customer: isPopulated(t.customerId)
      ? { id: idOf(t.customerId), name: t.customerId.name, mobile: t.customerId.mobile, customerCode: t.customerId.customerCode }
      : null,
    createdBy: isPopulated(t.createdBy) ? { id: idOf(t.createdBy), name: t.createdBy.name } : idOf(t.createdBy),
  };
};

export const serializeLoyaltyBalance = (points, settings) => ({
  balance: points,
  tier: tierOf(points),
  estimatedValue: pointsToRupees(points, settings.loyalty.rupeeValuePerPoint),
  rupeeValuePerPoint: settings.loyalty.rupeeValuePerPoint,
  pointsPerHundredRupees: settings.loyalty.pointsPerHundredRupees,
  minRedeemPoints: settings.loyalty.minRedeemPoints,
  expiryMonths: settings.loyalty.expiryMonths,
});

const PUBLIC_STORE_FIELDS = [
  'storeName',
  'tagline',
  'legalName',
  'tradeName',
  'gstin',
  'cin',
  'pan',
  'address',
  'city',
  'state',
  'pincode',
  'contactNumber',
  'supportNumber',
  'whatsappNumber',
  'email',
  'workingHours',
  'googleMapsUrl',
];

export const serializePublicStore = (s) => ({
  ...Object.fromEntries(PUBLIC_STORE_FIELDS.map((key) => [key, s[key] ?? null])),
  loyalty: {
    pointsPerHundredRupees: s.loyalty.pointsPerHundredRupees,
    rupeeValuePerPoint: s.loyalty.rupeeValuePerPoint,
    minRedeemPoints: s.loyalty.minRedeemPoints,
    expiryMonths: s.loyalty.expiryMonths,
  },
  // Public on purpose: both apps need their colours before anyone signs in.
  theme: Object.fromEntries(
    Object.entries(THEME_COLOR_KEYS).map(([app, keys]) => [
      app,
      Object.fromEntries(keys.map((k) => [k, s.theme?.[app]?.[k] ?? null])),
    ])
  ),
});

export const serializeSettings = (s) => ({
  ...serializePublicStore(s),
  tax: { gstRatePercent: s.tax?.gstRatePercent ?? 18 },
  offers: { welcomeVouchers: welcomeVouchersOf(s) },
  security: { hasVendorPaymentPin: Boolean(s.security?.vendorPaymentPinHash) },
  updatedAt: s.updatedAt,
});

/**
 * @param {object} c Coupon document. Status: "active" | "redeemed" | "expired" (derived).
 */
export const serializeCoupon = (c, now = new Date()) => ({
  id: idOf(c),
  code: c.code,
  // Voucher code from the poster ("WELCOME6D") and its name, for welcome vouchers
  campaignCode: c.campaignCode ?? null,
  title: c.title ?? null,
  kind: c.kind,
  offerId: c.offerId ? idOf(c.offerId) : null,
  discount: {
    type: c.discount.type,
    value: c.discount.value,
    maxAmount: c.discount.maxAmount ?? null,
    itemName: c.discount.itemName ?? null,
  },
  // Product categories it applies to (empty = the whole bill)
  appliesTo: c.appliesTo ?? [],
  minBillAmount: c.minBillAmount ?? 0,
  expiresAt: c.expiresAt,
  status: c.status === 'redeemed' ? 'redeemed' : new Date(c.expiresAt) <= now ? 'expired' : 'active',
  redeemedAt: c.redeemedAt ?? null,
  purchaseId: c.purchaseId ? idOf(c.purchaseId) : null,
  // Used by scanning at the counter: { amount, discount }
  counterSale: c.counterSale ? { amount: c.counterSale.amount, discount: c.counterSale.discount } : null,
  createdAt: c.createdAt,
});

const serializeCatalogSlot = (img) =>
  img?.key
    ? { key: img.key, path: `/catalog-images/${img.key}`, contentType: img.contentType, size: img.size, uploadedAt: img.uploadedAt }
    : null;

/** Product catalog entry (suggestions on Record Purchase, Products page) */
export const serializeProduct = (p) => ({
  id: idOf(p),
  name: p.name,
  category: p.category,
  brand: p.brand ?? null,
  model: p.model ?? null,
  headerCategory: toHeaderCategory(p.category),
  brandId: p.brandId ? idOf(p.brandId) : null,
  modelId: p.modelId ? idOf(p.modelId) : null,
  hsn: p.hsn ?? null,
  variants: p.variants ?? [],
  colors: p.colors ?? [],
  lastPrice: p.lastPrice ?? null,
  warrantyMonths: p.warrantyMonths ?? null,
  showInApp: Boolean(p.showInApp),
  isFeatured: Boolean(p.isFeatured),
  sellingPrice: p.sellingPrice ?? null,
  mrp: p.mrp ?? null,
  sku: p.sku ?? null,
  costPrice: p.costPrice ?? null,
  lowStockThreshold: p.lowStockThreshold ?? 3,
  stockQty: p.stockQty ?? 0,
  totalStock: (p.variantPricing?.length ?? 0) > 0
    ? p.variantPricing.reduce((sum, vp) => sum + (Number(vp.stockQty) || 0), 0)
    : (p.stockQty ?? 0),
  trackStock: p.trackStock !== false,
  stockStatus: (() => {
    if (p.category === 'service' || p.trackStock === false) return 'untracked';
    const qty = (p.variantPricing?.length ?? 0) > 0
      ? p.variantPricing.reduce((sum, vp) => sum + (Number(vp.stockQty) || 0), 0)
      : (p.stockQty ?? 0);
    if (qty <= 0) return 'out_of_stock';
    if (qty <= (p.lowStockThreshold ?? 3)) return 'low_stock';
    return 'in_stock';
  })(),
  shortDescription: p.shortDescription ?? null,
  highlights: p.highlights ?? [],
  effectiveHighlights: resolveProductHighlights(p),
  variantPricing: (p.variantPricing ?? []).map((vp) => ({
    variant: vp.variant ?? '',
    color: vp.color ?? '',
    price: vp.price,
    mrp: vp.mrp ?? null,
    stockQty: vp.stockQty ?? 0,
  })),
  timesSold: p.timesSold ?? 0,
  lastSoldAt: p.lastSoldAt ?? null,
  images: {
    front: serializeCatalogSlot(p.images?.front),
    back: serializeCatalogSlot(p.images?.back),
    infographic: serializeCatalogSlot(p.images?.infographic),
  },
  colorImages: (p.colorImages ?? []).map((entry) => ({
    color: entry.color,
    colorKey: entry.colorKey,
    images: {
      front: serializeCatalogSlot(entry.images?.front),
      back: serializeCatalogSlot(entry.images?.back),
      infographic: serializeCatalogSlot(entry.images?.infographic),
    },
  })),
  source: p.source,
});

const serializeAttachment = (a) => ({
  key: a.key,
  filename: a.filename,
  contentType: a.contentType,
  size: a.size,
  path: `/ticket-attachments/${a.key}`,
  uploadedAt: a.uploadedAt,
});

/**
 * Helpdesk & Complaints ticket serializer.
 * Internal staff notes (`isInternal: true`) are strictly omitted when audience !== 'admin'.
 */
export const serializeTicket = (t, { audience = 'admin' } = {}) => {
  const isAdmin = audience === 'admin';
  const now = Date.now();
  const slaBreached = Boolean(
    t.slaDueAt && SLA_TRACKED_STATUSES.includes(t.status) && new Date(t.slaDueAt).getTime() < now
  );

  const customerPopulated = isPopulated(t.customerId);
  const assigneePopulated = isPopulated(t.assignedTo);
  const purchasePopulated = Boolean(t.purchaseId && typeof t.purchaseId === 'object' && t.purchaseId.invoiceNumber);
  const repairPopulated = Boolean(t.repairJobId && typeof t.repairJobId === 'object' && t.repairJobId.jobNumber);
  const refPopulated = Boolean(
    t.refurbishedPhoneId && typeof t.refurbishedPhoneId === 'object' && t.refurbishedPhoneId.unitCode
  );

  const visibleMessages = (t.messages ?? [])
    .filter((m) => isAdmin || !m.isInternal)
    .map((m) => ({
      id: idOf(m),
      senderType: m.senderType,
      senderName: m.senderName ?? (m.senderType === 'staff' ? 'Support Team' : 'Customer'),
      body: m.body,
      ...(isAdmin ? { isInternal: Boolean(m.isInternal) } : {}),
      attachments: (m.attachments ?? []).map(serializeAttachment),
      createdAt: m.createdAt,
    }));

  const base = {
    id: idOf(t),
    ticketNumber: t.ticketNumber,
    ticketCode: formatTicketCode(t.ticketNumber),
    channel: t.channel,
    category: t.category,
    categoryLabel: TICKET_CATEGORY_LABELS[t.category] ?? t.category,
    priority: t.priority,
    subject: t.subject,
    description: t.description,
    status: t.status,
    invoiceNumber: t.invoiceNumber ?? (purchasePopulated ? t.purchaseId.invoiceNumber : null),
    imei: t.imei ?? null,
    purchaseId: idOf(t.purchaseId),
    purchase: purchasePopulated
      ? {
          id: idOf(t.purchaseId),
          invoiceNumber: t.purchaseId.invoiceNumber,
          category: t.purchaseId.category,
          productName: t.purchaseId.product?.name ?? null,
          imei: t.purchaseId.product?.imei ?? null,
          purchaseDate: t.purchaseId.purchaseDate,
          finalAmount: t.purchaseId.pricing?.finalAmount ?? null,
          status: t.purchaseId.status,
        }
      : null,
    repairJobId: idOf(t.repairJobId),
    repairJob: repairPopulated
      ? {
          id: idOf(t.repairJobId),
          jobNumber: t.repairJobId.jobNumber,
          jobCode: `REP-${String(t.repairJobId.jobNumber).padStart(3, '0')}`,
          status: t.repairJobId.status,
          brand: t.repairJobId.device?.brand ?? null,
          model: t.repairJobId.device?.model ?? null,
          problem: t.repairJobId.issue?.problem ?? null,
        }
      : null,
    refurbishedPhoneId: idOf(t.refurbishedPhoneId),
    refurbishedPhone: refPopulated
      ? {
          id: idOf(t.refurbishedPhoneId),
          unitCode: t.refurbishedPhoneId.unitCode,
          brand: t.refurbishedPhoneId.brand,
          model: t.refurbishedPhoneId.model,
          grade: t.refurbishedPhoneId.grade ?? null,
        }
      : null,
    slaDueAt: t.slaDueAt,
    slaBreached,
    firstResponseAt: t.firstResponseAt ?? null,
    resolvedAt: t.resolvedAt ?? null,
    closedAt: t.closedAt ?? null,
    resolution: t.resolution?.type
      ? {
          type: t.resolution.type,
          typeLabel: RESOLUTION_TYPE_LABELS[t.resolution.type] ?? t.resolution.type,
          summary: t.resolution.summary,
          referenceNo: t.resolution.referenceNo ?? null,
          resolvedByName: t.resolution.resolvedByName ?? null,
        }
      : null,
    feedback: t.feedback?.rating
      ? {
          rating: t.feedback.rating,
          comment: t.feedback.comment ?? null,
          submittedAt: t.feedback.submittedAt ?? null,
        }
      : null,
    attachments: (t.attachments ?? []).map(serializeAttachment),
    messages: visibleMessages,
    statusHistory: (t.statusHistory ?? []).map((h) => ({
      status: h.status,
      note: h.note ?? null,
      at: h.at,
      byType: h.byType ?? 'staff',
      byName: h.byName ?? null,
    })),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };

  if (!isAdmin) return base;

  return {
    ...base,
    customerId: idOf(t.customerId),
    customer: customerPopulated
      ? {
          id: idOf(t.customerId),
          name: t.customerId.name,
          mobile: t.customerId.mobile,
          customerCode: t.customerId.customerCode,
          email: t.customerId.email ?? null,
          city: t.customerId.city ?? null,
        }
      : null,
    assignedToId: idOf(t.assignedTo),
    assignedTo: assigneePopulated
      ? {
          id: idOf(t.assignedTo),
          name: t.assignedTo.name,
          role: t.assignedTo.role,
        }
      : null,
  };
};
