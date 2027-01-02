import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  Cart,
  Customer,
  Order,
  Product,
  Purchase,
  RefurbishedPhone,
  WishlistItem,
  nextSequence,
} from '../models/index.js';
import { ORDER_SEQUENCE, PICKUP_ADVANCE_PERCENT, formatOrderCode, parseOrderCode } from '../models/Order.js';
import { LOYALTY_SOURCES, LOYALTY_TYPES } from '../models/LoyaltyTransaction.js';
import { ApiError } from '../utils/ApiError.js';
import { addMonths } from '../utils/dates.js';
import { calculatePurchasePoints } from '../utils/loyalty.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';
import { runAtomic } from '../utils/transaction.js';
import {
  resolveProductPricing,
  serializePublicProduct,
  serializePublicRefurbished,
} from './catalog.service.js';
import {
  markCouponRedeemed,
  prepareCouponForPurchase,
  restoreCouponOfPurchase,
} from './coupon.service.js';
import { applyPointsChange } from './loyalty.service.js';
import {
  findMatchingVariantIndex,
  recordOrderStockMovement,
  syncProductTotalStock,
} from './inventory.service.js';
import { allocateCostForSale, restoreCostAllocations } from './vendorPurchase.service.js';
import { notifyCustomer } from './push.service.js';
import {
  createRazorpayOrder,
  getRazorpayPublicConfig,
  isRazorpayConfigured,
  toPaise,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from './razorpay.service.js';
import { getSettings } from './settings.service.js';

const roundMoney = (v) => Math.round((Number(v) || 0) * 100) / 100;

const formatPickupDate = (ymd) => {
  if (!ymd) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

const ORDER_STATUS_LABELS = Object.freeze({
  placed: 'Order Placed',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'Out for Delivery',
  ready_for_pickup: 'Ready for Pickup',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
});

const PAYMENT_METHOD_TO_BILL = Object.freeze({
  cod: 'Cash',
  pay_at_store: 'Cash',
  online: 'UPI',
});

export const serializeOrder = (o, { audience = 'admin' } = {}) => ({
  id: o._id.toString(),
  orderCode: formatOrderCode(o.orderNumber),
  orderNumber: o.orderNumber,
  customerId: o.customerId.toString(),
  customer: {
    name: o.customerSnapshot?.name ?? '',
    mobile: o.customerSnapshot?.mobile ?? '',
    email: o.customerSnapshot?.email ?? null,
  },
  fulfillment: o.fulfillment,
  pickupDate: o.fulfillment === 'pickup' ? (o.pickupDate ?? null) : null,
  shippingAddress:
    o.fulfillment === 'delivery'
      ? {
          name: o.shippingAddress?.name ?? null,
          mobile: o.shippingAddress?.mobile ?? null,
          addressLine: o.shippingAddress?.addressLine ?? null,
          city: o.shippingAddress?.city ?? null,
          state: o.shippingAddress?.state ?? null,
          pincode: o.shippingAddress?.pincode ?? null,
        }
      : null,
  items: (o.items ?? []).map((item) => ({
    id: item._id?.toString() ?? null,
    itemType: item.itemType,
    refId: item.refId.toString(),
    category: item.category,
    name: item.name,
    brand: item.brand ?? null,
    model: item.model ?? null,
    variant: item.variant ?? null,
    color: item.color ?? null,
    hsn: item.hsn ?? null,
    imagePath: item.imagePath ?? null,
    grade: item.grade ?? null,
    unitCode: item.unitCode ?? null,
    warrantyMonths: item.warrantyMonths ?? 0,
    qty: item.qty,
    unitPrice: item.unitPrice,
    unitMrp: item.unitMrp ?? null,
    lineTotal: item.lineTotal,
    ...(audience === 'admin'
      ? {
          costAllocations: (item.costAllocations ?? []).map((a) => ({
            vendorPurchaseId: a.vendorPurchaseId ? a.vendorPurchaseId.toString() : null,
            poCode: a.poCode ?? null,
            vendorId: a.vendorId ? a.vendorId.toString() : null,
            itemId: a.itemId ? a.itemId.toString() : null,
            imei: a.imei ?? null,
            qty: a.qty ?? 0,
            unitCost: a.unitCost ?? 0,
            totalCost: a.totalCost ?? 0,
            source: a.source ?? 'none',
          })),
          totalCost: item.totalCost ?? null,
          grossProfit: item.grossProfit ?? null,
        }
      : {}),
  })),
  pricing: {
    subtotal: o.pricing?.subtotal ?? 0,
    couponDiscount: o.pricing?.couponDiscount ?? 0,
    loyaltyDiscount: o.pricing?.loyaltyDiscount ?? 0,
    finalAmount: o.pricing?.finalAmount ?? 0,
    taxRatePercent: o.pricing?.taxRatePercent ?? 18,
    taxAmount: o.pricing?.taxAmount ?? 0,
    baseAmount: o.pricing?.baseAmount ?? 0,
  },
  coupon: o.coupon?.code
    ? {
        code: o.coupon.code,
        discount: o.coupon.discount ?? 0,
      }
    : null,
  loyalty: {
    pointsRedeemed: o.loyalty?.pointsRedeemed ?? 0,
    rupeeValuePerPoint: o.loyalty?.rupeeValuePerPoint ?? null,
    pointsRefunded: o.loyalty?.pointsRefunded ?? 0,
  },
  payment: {
    method: o.payment?.method ?? 'cod',
    status: o.payment?.status ?? 'pending',
    provider: o.payment?.provider ?? null,
    advancePercent: o.payment?.advancePercent ?? 0,
    advanceAmount: o.payment?.advanceAmount ?? 0,
    balanceDueAtStore: o.payment?.balanceDueAtStore ?? 0,
    advanceStatus: o.payment?.advanceStatus ?? 'not_required',
    advanceReference: o.payment?.advanceReference ?? null,
    advancePaidAt: o.payment?.advancePaidAt ?? null,
    paidAmount: o.payment?.paidAmount ?? 0,
    paidAt: o.payment?.paidAt ?? null,
    gatewayOrderId: o.payment?.gatewayOrderId ?? null,
    gatewayPaymentId: o.payment?.gatewayPaymentId ?? null,
    failureReason: o.payment?.failureReason ?? null,
  },
  status: o.status,
  statusLabel: ORDER_STATUS_LABELS[o.status] ?? o.status,
  statusHistory: (o.statusHistory ?? []).map((h) => ({
    status: h.status,
    statusLabel: ORDER_STATUS_LABELS[h.status] ?? h.status,
    note: h.note ?? null,
    at: h.at,
    byRole: h.byRole,
    byName: h.byName ?? null,
  })),
  customerNote: o.customerNote ?? null,
  adminNote: o.adminNote ?? null,
  cancelReason: o.cancelReason ?? null,
  billing: {
    purchaseId: o.purchaseId ? o.purchaseId.toString() : null,
    invoiceNumber: o.invoiceNumber ?? null,
    billedAt: o.billedAt ?? null,
  },
  deliveredAt: o.deliveredAt ?? null,
  cancelledAt: o.cancelledAt ?? null,
  createdAt: o.createdAt,
  updatedAt: o.updatedAt,
});

// ---- Wishlist -----------------------------------------------------------

export const listWishlist = async (customerId) => {
  const rows = await WishlistItem.find({ customerId }).sort({ createdAt: -1 }).lean();
  const productIds = rows.filter((r) => r.itemType === 'product').map((r) => r.refId);
  const refurbIds = rows.filter((r) => r.itemType === 'refurbished').map((r) => r.refId);

  const [products, refurbUnits] = await Promise.all([
    productIds.length ? Product.find({ _id: { $in: productIds } }).lean() : [],
    refurbIds.length ? RefurbishedPhone.find({ _id: { $in: refurbIds } }).lean() : [],
  ]);

  const prodMap = new Map(products.map((p) => [p._id.toString(), p]));
  const refurbMap = new Map(refurbUnits.map((u) => [u._id.toString(), u]));

  const items = rows
    .map((row) => {
      if (row.itemType === 'product') {
        const p = prodMap.get(row.refId.toString());
        if (!p || !p.showInApp) return null;
        return {
          id: row._id.toString(),
          itemType: 'product',
          refId: row.refId.toString(),
          variant: row.variant || '',
          color: row.color || '',
          product: serializePublicProduct(p),
          addedAt: row.createdAt,
        };
      }
      const u = refurbMap.get(row.refId.toString());
      if (!u) return null;
      return {
        id: row._id.toString(),
        itemType: 'refurbished',
        refId: row.refId.toString(),
        variant: u.variant || '',
        color: u.color || '',
        product: serializePublicRefurbished(u),
        addedAt: row.createdAt,
      };
    })
    .filter(Boolean);

  return { items };
};

export const addWishlistItem = async (customerId, { itemType, refId, variant = '', color = '' }) => {
  if (itemType === 'product') {
    const exists = await Product.exists({ _id: refId, showInApp: true });
    if (!exists) throw ApiError.notFound('Product not found');
  } else {
    const exists = await RefurbishedPhone.exists({ _id: refId, status: 'in_stock', showInApp: { $ne: false } });
    if (!exists) throw ApiError.notFound('Refurbished phone is no longer available');
  }

  await WishlistItem.updateOne(
    { customerId, itemType, refId, variant: variant.trim() },
    { $setOnInsert: { customerId, itemType, refId, variant: variant.trim(), color: color.trim() } },
    { upsert: true }
  );
  return listWishlist(customerId);
};

export const removeWishlistItem = async (customerId, { itemType, refId, variant = '' }) => {
  await WishlistItem.deleteOne({ customerId, itemType, refId, variant: variant.trim() });
  return listWishlist(customerId);
};

// ---- Cart (live DB-recalculated prices & stock) -------------------------

const hydrateCart = async (customerId, session = null) => {
  const q = Cart.findOne({ customerId });
  if (session) q.session(session);
  const cart = await q.lean();
  const rawItems = cart?.items ?? [];

  const prodIds = rawItems.filter((i) => i.itemType === 'product').map((i) => i.refId);
  const refIds = rawItems.filter((i) => i.itemType === 'refurbished').map((i) => i.refId);

  const prodQuery = prodIds.length ? Product.find({ _id: { $in: prodIds } }) : null;
  const refQuery = refIds.length ? RefurbishedPhone.find({ _id: { $in: refIds } }) : null;
  if (session && prodQuery) prodQuery.session(session);
  if (session && refQuery) refQuery.session(session);

  const [products, refurbUnits] = await Promise.all([
    prodQuery ? prodQuery.lean() : [],
    refQuery ? refQuery.lean() : [],
  ]);

  const prodMap = new Map(products.map((p) => [p._id.toString(), p]));
  const refurbMap = new Map(refurbUnits.map((u) => [u._id.toString(), u]));

  let subtotal = 0;
  let totalQty = 0;
  let hasUnavailable = false;

  const items = rawItems.map((row) => {
    if (row.itemType === 'product') {
      const p = prodMap.get(row.refId.toString());
      if (!p || !p.showInApp) {
        hasUnavailable = true;
        return {
          id: row._id.toString(),
          itemType: 'product',
          refId: row.refId.toString(),
          category: 'phones',
          name: p?.name ?? 'Removed Product',
          variant: row.variant || null,
          color: row.color || null,
          imagePath: null,
          qty: row.qty,
          maxQty: 0,
          unitPrice: 0,
          unitMrp: null,
          lineTotal: 0,
          available: false,
          issue: 'This product is no longer available',
        };
      }
      const { price, mrp, stockQty, inStock, validVariant } = resolveProductPricing(p, row.variant, row.color);
      const trackStock = p.trackStock !== false;
      const maxQty = trackStock ? stockQty : 20;
      const available = validVariant && inStock && price > 0 && (!trackStock || row.qty <= stockQty);
      const issue = !validVariant
        ? 'Selected variant and color combination is unavailable'
        : !inStock
          ? 'Out of stock'
          : price <= 0
            ? 'Price unavailable'
            : trackStock && row.qty > stockQty
              ? `Only ${stockQty} left in stock`
              : null;
      if (!available) hasUnavailable = true;
      const lineTotal = roundMoney(price * row.qty);
      if (available) subtotal = roundMoney(subtotal + lineTotal);
      totalQty += row.qty;
      const pub = serializePublicProduct(p);
      return {
        id: row._id.toString(),
        itemType: 'product',
        refId: row.refId.toString(),
        category: p.category,
        brand: p.brand ?? null,
        model: p.model ?? null,
        hsn: p.hsn ?? null,
        name: p.name,
        variant: row.variant || null,
        color: row.color || null,
        warrantyMonths: p.warrantyMonths ?? 0,
        imagePath: pub.primaryImage,
        qty: row.qty,
        maxQty,
        unitPrice: price,
        unitMrp: mrp,
        lineTotal,
        available,
        issue,
      };
    }

    const u = refurbMap.get(row.refId.toString());
    if (!u || u.status !== 'in_stock' || u.showInApp === false) {
      hasUnavailable = true;
      return {
        id: row._id.toString(),
        itemType: 'refurbished',
        refId: row.refId.toString(),
        category: 'phones',
        name: u ? `${u.brand} ${u.model} (Refurbished)` : 'Refurbished Phone',
        variant: u?.variant ?? null,
        color: u?.color ?? null,
        unitCode: u ? `RFB-${String(u.unitNumber).padStart(3, '0')}` : null,
        grade: u?.grade ?? null,
        imagePath: u?.images?.front?.key ? `/refurbished-images/${u.images.front.key}` : null,
        qty: 1,
        maxQty: 0,
        unitPrice: 0,
        unitMrp: null,
        lineTotal: 0,
        available: false,
        issue: u?.status === 'reserved' ? 'Currently reserved by another order' : 'This unit has already been sold',
      };
    }

    const price = roundMoney(u.pricing?.sellingPrice ?? 0);
    const mrp = u.pricing?.mrp !== null && u.pricing?.mrp !== undefined ? roundMoney(u.pricing.mrp) : null;
    const available = price > 0;
    const issue = price <= 0 ? 'Price unavailable' : null;
    if (!available) hasUnavailable = true;
    if (available) subtotal = roundMoney(subtotal + price);
    totalQty += 1;
    const pub = serializePublicRefurbished(u);
    return {
      id: row._id.toString(),
      itemType: 'refurbished',
      refId: row.refId.toString(),
      category: 'phones',
      brand: u.brand,
      model: u.model,
      name: pub.name,
      variant: u.variant ?? null,
      color: u.color ?? null,
      grade: u.grade,
      unitCode: pub.unitCode,
      warrantyMonths: u.warrantyMonths ?? 0,
      imagePath: pub.primaryImage,
      qty: 1,
      maxQty: 1,
      unitPrice: price,
      unitMrp: mrp,
      lineTotal: price,
      available,
      issue,
    };
  });

  return {
    items,
    totalQty,
    subtotal,
    hasUnavailable,
  };
};

export const getCart = async (customerId) => hydrateCart(customerId);

export const addCartItem = async (customerId, { itemType, refId, variant = '', color = '', qty = 1 }) => {
  const cleanVariant = variant.trim();
  const cleanColor = color.trim();

  if (itemType === 'product') {
    const product = await Product.findOne({ _id: refId, showInApp: true }).lean();
    if (!product) throw ApiError.notFound('Product not found');
    const { price, stockQty, inStock, validVariant, matchedVariant, matchedColor } = resolveProductPricing(
      product,
      cleanVariant,
      cleanColor
    );
    if (!validVariant) {
      throw ApiError.unprocessable('Selected variant and color combination is not available');
    }
    if (!inStock || price <= 0) throw ApiError.unprocessable('This product is currently out of stock');

    const storedVariant = matchedVariant ?? cleanVariant;
    const storedColor = matchedColor ?? cleanColor;

    let cart = await Cart.findOne({ customerId });
    if (!cart) cart = await Cart.create({ customerId, items: [] });
    const existing = cart.items.find(
      (i) =>
        i.itemType === 'product' &&
        i.refId.toString() === refId &&
        (i.variant || '') === storedVariant &&
        (i.color || '') === storedColor
    );
    const nextQty = (existing?.qty ?? 0) + qty;
    if (product.trackStock !== false && nextQty > stockQty) {
      throw ApiError.unprocessable(`Only ${stockQty} unit(s) available in stock`);
    }
    if (nextQty > 20) throw ApiError.unprocessable('Maximum 20 units per item');
    if (existing) existing.qty = nextQty;
    else cart.items.push({ itemType: 'product', refId, variant: storedVariant, color: storedColor, qty });
    await cart.save();
  } else {
    const unit = await RefurbishedPhone.findOne({
      _id: refId,
      status: 'in_stock',
      showInApp: { $ne: false },
      'pricing.sellingPrice': { $gt: 0 },
    }).lean();
    if (!unit) throw ApiError.notFound('Refurbished phone is no longer available');

    let cart = await Cart.findOne({ customerId });
    if (!cart) cart = await Cart.create({ customerId, items: [] });
    const existing = cart.items.find((i) => i.itemType === 'refurbished' && i.refId.toString() === refId);
    if (!existing) {
      cart.items.push({
        itemType: 'refurbished',
        refId,
        variant: unit.variant || '',
        color: unit.color || '',
        qty: 1,
      });
      await cart.save();
    }
  }

  return hydrateCart(customerId);
};

export const updateCartItem = async (customerId, itemId, { qty }) => {
  const cart = await Cart.findOne({ customerId });
  if (!cart) throw ApiError.notFound('Cart item not found');
  const item = cart.items.id(itemId);
  if (!item) throw ApiError.notFound('Cart item not found');

  if (item.itemType === 'refurbished') {
    if (qty > 1) throw ApiError.unprocessable('Refurbished phones are unique units (quantity must be 1)');
    item.qty = 1;
  } else {
    const product = await Product.findById(item.refId).lean();
    if (!product || !product.showInApp) throw ApiError.unprocessable('This product is no longer available');
    const { stockQty, inStock, validVariant } = resolveProductPricing(product, item.variant, item.color);
    if (!validVariant) {
      throw ApiError.unprocessable('Selected variant and color combination is no longer available');
    }
    if (!inStock) throw ApiError.unprocessable('This product is out of stock');
    if (product.trackStock !== false && qty > stockQty) {
      throw ApiError.unprocessable(`Only ${stockQty} unit(s) available in stock`);
    }
    item.qty = qty;
  }
  await cart.save();
  return hydrateCart(customerId);
};

export const removeCartItem = async (customerId, itemId) => {
  await Cart.updateOne({ customerId }, { $pull: { items: { _id: itemId } } });
  return hydrateCart(customerId);
};

export const clearCart = async (customerId) => {
  await Cart.updateOne({ customerId }, { $set: { items: [] } });
  return hydrateCart(customerId);
};

// ---- Pricing / Discounts Calculation Helper -----------------------------

const computeOrderTotals = async ({ customer, cart, couponCode, pointsToRedeem, session = null }) => {
  const settings = await getSettings();
  const subtotal = roundMoney(cart.subtotal);
  let couponData = null;
  let couponDiscount = 0;

  const cleanCode = couponCode?.trim();
  if (cleanCode) {
    const lines = cart.items.map((i) => ({ category: i.category, amount: i.lineTotal }));
    const prep = await prepareCouponForPurchase({ code: cleanCode, customerId: customer._id, lines }, { session });
    couponData = prep.coupon;
    couponDiscount = roundMoney(Math.min(prep.discount, subtotal));
  }

  const afterCoupon = roundMoney(Math.max(0, subtotal - couponDiscount));
  let loyaltyPointsRedeemed = 0;
  let loyaltyDiscount = 0;
  const rupeeValuePerPoint = settings.loyalty?.rupeeValuePerPoint ?? 1;
  const minRedeem = settings.loyalty?.minRedeemPoints ?? 0;

  if (pointsToRedeem > 0) {
    if (pointsToRedeem < minRedeem) {
      throw ApiError.unprocessable(`Minimum ${minRedeem} points required to redeem`);
    }
    if (pointsToRedeem > (customer.loyaltyPoints ?? 0)) {
      throw ApiError.unprocessable(`You only have ${customer.loyaltyPoints ?? 0} points available`);
    }
    const maxRedeemableRupees = afterCoupon;
    const rawValue = roundMoney(pointsToRedeem * rupeeValuePerPoint);
    if (rawValue > maxRedeemableRupees) {
      loyaltyPointsRedeemed = Math.floor(maxRedeemableRupees / rupeeValuePerPoint);
      loyaltyDiscount = roundMoney(loyaltyPointsRedeemed * rupeeValuePerPoint);
    } else {
      loyaltyPointsRedeemed = pointsToRedeem;
      loyaltyDiscount = rawValue;
    }
  }

  const finalAmount = roundMoney(Math.max(0, afterCoupon - loyaltyDiscount));
  const taxRatePercent = settings.tax?.gstRatePercent ?? 18;
  const baseAmount = roundMoney(finalAmount / (1 + taxRatePercent / 100));
  const taxAmount = roundMoney(finalAmount - baseAmount);

  return {
    couponData,
    subtotal,
    couponDiscount,
    loyaltyPointsRedeemed,
    loyaltyDiscount,
    rupeeValuePerPoint,
    minRedeemPoints: minRedeem,
    finalAmount,
    taxRatePercent,
    baseAmount,
    taxAmount,
  };
};

export const previewOrder = async (customer, { couponCode, pointsToRedeem = 0 }) => {
  const cart = await hydrateCart(customer._id);
  if (!cart.items.length) throw ApiError.unprocessable('Your cart is empty');
  if (cart.hasUnavailable) {
    throw ApiError.unprocessable('Remove unavailable items from your cart before checkout');
  }
  const totals = await computeOrderTotals({ customer, cart, couponCode, pointsToRedeem });
  const pickupAdvanceAmount = roundMoney(totals.finalAmount * (PICKUP_ADVANCE_PERCENT / 100));
  const pickupBalanceDue = roundMoney(Math.max(0, totals.finalAmount - pickupAdvanceAmount));
  return {
    cart,
    pricing: {
      subtotal: totals.subtotal,
      couponDiscount: totals.couponDiscount,
      loyaltyDiscount: totals.loyaltyDiscount,
      finalAmount: totals.finalAmount,
      taxRatePercent: totals.taxRatePercent,
      taxAmount: totals.taxAmount,
      baseAmount: totals.baseAmount,
    },
    pickupAdvance: {
      percent: PICKUP_ADVANCE_PERCENT,
      amount: pickupAdvanceAmount,
      balanceDueAtStore: pickupBalanceDue,
    },
    paymentGateway: getRazorpayPublicConfig(),
    coupon: totals.couponData ? { code: couponCode.trim().toUpperCase(), discount: totals.couponDiscount } : null,
    pointsToRedeem: totals.loyaltyPointsRedeemed,
    availablePoints: customer.loyaltyPoints ?? 0,
    loyalty: {
      rupeeValuePerPoint: totals.rupeeValuePerPoint,
      minRedeemPoints: totals.minRedeemPoints,
    },
  };
};

export const getPaymentGatewayConfig = () => getRazorpayPublicConfig();

const getPayableOnlineAmount = (order) => {
  if (order.payment?.method !== 'online') return 0;
  if (order.fulfillment === 'pickup') return roundMoney(order.payment?.advanceAmount ?? 0);
  return roundMoney(order.pricing?.finalAmount ?? 0);
};

// ---- Create Order (Atomic stock decrement + Refurbished reserve) --------

export const createOrder = async (customer, input) => {
  if (input.fulfillment === 'delivery' && input.paymentMethod === 'online' && !isRazorpayConfigured()) {
    throw new ApiError(503, 'Online payment is not available right now. Please choose Cash on Delivery.');
  }

  const createdOrder = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const cart = await hydrateCart(customer._id, session);
    if (!cart.items.length) throw ApiError.unprocessable('Your cart is empty');
    if (cart.hasUnavailable) {
      throw ApiError.unprocessable('Remove unavailable items from your cart before checkout');
    }

    const freshCustomer = await Customer.findById(customer._id).session(session).lean();
    if (!freshCustomer) throw ApiError.notFound('Customer not found');

    const totals = await computeOrderTotals({
      customer: freshCustomer,
      cart,
      couponCode: input.couponCode,
      pointsToRedeem: input.pointsToRedeem ?? 0,
      session,
    });

    // Reserve refurbished units & decrement tracked product stock atomically
    const pendingStockLogs = [];
    for (const item of cart.items) {
      if (item.itemType === 'refurbished') {
        const reserved = await RefurbishedPhone.findOneAndUpdate(
          { _id: item.refId, status: 'in_stock', showInApp: { $ne: false } },
          { $set: { status: 'reserved' } },
          { session, returnDocument: 'before' }
        ).lean();
        if (!reserved) {
          throw ApiError.conflict(`${item.name} was just reserved or sold. Please remove it from your cart.`);
        }
        onRollback(() => RefurbishedPhone.updateOne({ _id: item.refId }, { $set: { status: 'in_stock' } }));
      } else {
        if (item.costAllocations?.length) {
          await restoreCostAllocations({ costAllocations: item.costAllocations, ctx });
        }
        const prod = await Product.findById(item.refId).session(session).lean();
        if (!prod || !prod.showInApp) {
          throw ApiError.conflict(`${item.name} is no longer available`);
        }
        if (prod.trackStock !== false) {
          const hasVariants = (prod.variantPricing?.length ?? 0) > 0;
          const vpIdx = findMatchingVariantIndex(prod, item.variant, item.color);
          if (hasVariants && vpIdx < 0) {
            throw ApiError.conflict(
              `Selected variant/color combination is unavailable for ${item.name}`
            );
          }
          if (vpIdx >= 0) {
            const path = `variantPricing.${vpIdx}.stockQty`;
            const before = await Product.findOneAndUpdate(
              { _id: item.refId, [path]: { $gte: item.qty } },
              { $inc: { [path]: -item.qty } },
              { session, returnDocument: 'before' }
            ).lean();
            if (!before) throw ApiError.conflict(`Insufficient stock for ${item.name} (${item.variant})`);
            onRollback(async () => {
              await Product.updateOne({ _id: item.refId }, { $inc: { [path]: item.qty } });
              await syncProductTotalStock(item.refId, null);
            });
            await syncProductTotalStock(item.refId, session);
            const prevQty = Number(before.variantPricing[vpIdx]?.stockQty) || 0;
            pendingStockLogs.push({
              product: prod,
              variant: prod.variantPricing[vpIdx]?.variant || item.variant || '',
              color: prod.variantPricing[vpIdx]?.color || item.color || '',
              delta: -item.qty,
              previousQty: prevQty,
              newQty: Math.max(0, prevQty - item.qty),
            });
          } else {
            const before = await Product.findOneAndUpdate(
              { _id: item.refId, stockQty: { $gte: item.qty } },
              { $inc: { stockQty: -item.qty } },
              { session, returnDocument: 'before' }
            ).lean();
            if (!before) throw ApiError.conflict(`Insufficient stock for ${item.name}`);
            onRollback(() => Product.updateOne({ _id: item.refId }, { $inc: { stockQty: item.qty } }));
            const prevQty = Number(before.stockQty) || 0;
            pendingStockLogs.push({
              product: prod,
              variant: item.variant || '',
              color: item.color || '',
              delta: -item.qty,
              previousQty: prevQty,
              newQty: Math.max(0, prevQty - item.qty),
            });
          }
        }
      }
    }

    const orderNumber = await nextSequence(ORDER_SEQUENCE, session);
    const orderCode = formatOrderCode(orderNumber);

    const [doc] = await Order.create(
      [
        {
          orderNumber,
          customerId: customer._id,
          customerSnapshot: {
            name: freshCustomer.name,
            mobile: freshCustomer.mobile,
            email: freshCustomer.email ?? null,
          },
          fulfillment: input.fulfillment,
          pickupDate: input.fulfillment === 'pickup' ? input.pickupDate : null,
          shippingAddress: input.fulfillment === 'delivery' ? input.shippingAddress : {},
          items: cart.items.map((item) => ({
            itemType: item.itemType,
            refId: item.refId,
            category: item.category,
            name: item.name,
            brand: item.brand ?? null,
            model: item.model ?? null,
            variant: item.variant ?? null,
            color: item.color ?? null,
            hsn: item.hsn ?? null,
            imagePath: item.imagePath ?? null,
            grade: item.grade ?? null,
            unitCode: item.unitCode ?? null,
            warrantyMonths: item.warrantyMonths ?? 0,
            qty: item.qty,
            unitPrice: item.unitPrice,
            unitMrp: item.unitMrp ?? null,
            lineTotal: item.lineTotal,
          })),
          pricing: {
            subtotal: totals.subtotal,
            couponDiscount: totals.couponDiscount,
            loyaltyDiscount: totals.loyaltyDiscount,
            finalAmount: totals.finalAmount,
            taxRatePercent: totals.taxRatePercent,
            taxAmount: totals.taxAmount,
            baseAmount: totals.baseAmount,
          },
          coupon: totals.couponData
            ? {
                couponId: totals.couponData._id ?? null,
                code: input.couponCode.trim().toUpperCase(),
                discount: totals.couponDiscount,
              }
            : {},
          loyalty: {
            pointsRedeemed: totals.loyaltyPointsRedeemed,
            rupeeValuePerPoint: totals.rupeeValuePerPoint,
            pointsRefunded: 0,
          },
          payment: (() => {
            const isPickup = input.fulfillment === 'pickup';
            const method = isPickup ? 'online' : input.paymentMethod;
            const advanceAmount = isPickup
              ? roundMoney(totals.finalAmount * (PICKUP_ADVANCE_PERCENT / 100))
              : 0;
            const balanceDueAtStore = isPickup
              ? roundMoney(Math.max(0, totals.finalAmount - advanceAmount))
              : 0;
            const payableNow = isPickup ? advanceAmount : method === 'online' ? totals.finalAmount : 0;
            const zeroPayableOnline = method === 'online' && payableNow <= 0;
            const now = new Date();
            return {
              method,
              status: zeroPayableOnline
                ? isPickup && balanceDueAtStore > 0
                  ? 'partially_paid'
                  : 'paid'
                : 'pending',
              provider: method === 'online' && isRazorpayConfigured() && !zeroPayableOnline ? 'razorpay' : null,
              advancePercent: isPickup ? PICKUP_ADVANCE_PERCENT : 0,
              advanceAmount,
              balanceDueAtStore,
              advanceStatus: isPickup ? (zeroPayableOnline ? 'paid' : 'pending') : 'not_required',
              advanceReference: isPickup ? input.advanceReference?.trim() || null : null,
              advancePaidAt: isPickup && zeroPayableOnline ? now : null,
              paidAmount: 0,
              paidAt: zeroPayableOnline ? now : null,
              gatewayOrderId: null,
              gatewayPaymentId: null,
              failureReason: null,
            };
          })(),
          status: 'placed',
          statusHistory: [
            {
              status: 'placed',
              note:
                input.fulfillment === 'pickup'
                  ? `Store pickup order placed for ${formatPickupDate(input.pickupDate)} (${PICKUP_ADVANCE_PERCENT}% online advance required: ₹${roundMoney(totals.finalAmount * (PICKUP_ADVANCE_PERCENT / 100)).toLocaleString('en-IN')})`
                  : input.paymentMethod === 'online'
                    ? `Home delivery order placed (online payment pending: ₹${totals.finalAmount.toLocaleString('en-IN')})`
                    : 'Home delivery order placed',
              at: new Date(),
              byRole: 'customer',
              byName: freshCustomer.name,
            },
          ],
          customerNote: input.customerNote ?? null,
        },
      ],
      { session }
    );
    onRollback(() => Order.deleteOne({ _id: doc._id }));

    for (const entry of pendingStockLogs) {
      await recordOrderStockMovement({
        ...entry,
        type: 'online_order_out',
        orderId: doc._id,
        orderCode,
        reason: `Online order ${orderCode} placed`,
        actorName: freshCustomer.name,
        ctx,
      });
    }

    // Allocate vendor purchase batch costs (FIFO) for product lines — ex-GST proportional revenue
    const orderSubtotal = Number(doc.pricing?.subtotal) || 0;
    const orderBaseAmount = Number(doc.pricing?.baseAmount) || 0;
    for (let i = 0; i < doc.items.length; i += 1) {
      const item = doc.items[i];
      if (item.itemType !== 'product') continue;
      const itemNetExGst =
        orderSubtotal > 0 ? roundMoney(orderBaseAmount * (item.lineTotal / orderSubtotal)) : 0;
      const costResult = await allocateCostForSale({
        productId: item.refId,
        productName: item.name,
        variant: item.variant ?? '',
        color: item.color ?? '',
        imei: null,
        qty: item.qty,
        netRevenueExGst: itemNetExGst,
        refType: 'order',
        refId: doc._id,
        ctx,
      });
      await Order.updateOne(
        { _id: doc._id },
        {
          $set: {
            [`items.${i}.costAllocations`]: costResult.costAllocations,
            [`items.${i}.totalCost`]: costResult.totalCost,
            [`items.${i}.grossProfit`]: costResult.grossProfit,
          },
        },
        { session }
      );
      doc.items[i].costAllocations = costResult.costAllocations;
      doc.items[i].totalCost = costResult.totalCost;
      doc.items[i].grossProfit = costResult.grossProfit;
    }

    if (totals.couponData) {
      const redeemed = await markCouponRedeemed(
        { coupon: totals.couponData, purchaseId: doc._id, admin: { _id: null } },
        ctx
      );
      if (redeemed?._id && !doc.coupon.couponId) {
        await Order.updateOne({ _id: doc._id }, { $set: { 'coupon.couponId': redeemed._id } }, { session });
        doc.coupon.couponId = redeemed._id;
      }
    }

    if (totals.loyaltyPointsRedeemed > 0) {
      await applyPointsChange(
        {
          customerId: customer._id,
          delta: -totals.loyaltyPointsRedeemed,
          type: LOYALTY_TYPES.REDEEMED,
          source: LOYALTY_SOURCES.REDEMPTION,
          title: `Points Redeemed (${orderCode})`,
          description: `₹${totals.loyaltyDiscount.toLocaleString('en-IN')} off online order ${orderCode}`,
          createdBy: null,
        },
        ctx
      );
    }

    await Cart.updateOne({ customerId: customer._id }, { $set: { items: [] } }, { session });
    return doc.toObject();
  });

  notifyCustomer(customer._id, {
    title: `Order ${formatOrderCode(createdOrder.orderNumber)} Placed`,
    body:
      createdOrder.fulfillment === 'pickup'
        ? `Pay ${PICKUP_ADVANCE_PERCENT}% online advance (₹${createdOrder.payment.advanceAmount.toLocaleString('en-IN')}) to confirm pickup${createdOrder.pickupDate ? ` on ${formatPickupDate(createdOrder.pickupDate)}` : ''}. Balance ₹${createdOrder.payment.balanceDueAtStore.toLocaleString('en-IN')} at store.`
        : createdOrder.payment.method === 'online' && createdOrder.payment.status !== 'paid'
          ? `Complete your online payment of ₹${createdOrder.pricing.finalAmount.toLocaleString('en-IN')} to confirm your order.`
          : `We received your order of ₹${createdOrder.pricing.finalAmount.toLocaleString('en-IN')}. We will confirm shortly.`,
    link: `/orders/${createdOrder._id}`,
    data: { type: 'order', orderId: createdOrder._id.toString(), status: 'placed' },
  });

  return serializeOrder(createdOrder, { audience: 'customer' });
};

// ---- Razorpay Online Payments -------------------------------------------

const markOrderPaymentCaptured = async (order, { razorpayOrderId, razorpayPaymentId, actor = 'Razorpay' }) => {
  const isPickup = order.fulfillment === 'pickup';
  const alreadyPaid = isPickup ? order.payment.advanceStatus === 'paid' : order.payment.status === 'paid';

  if (alreadyPaid) {
    if (order.payment.gatewayPaymentId === razorpayPaymentId) {
      return { order, alreadyCaptured: true };
    }
    throw ApiError.conflict('Payment has already been completed for this order.');
  }

  if (order.status === 'cancelled') {
    throw ApiError.conflict('Cannot capture payment for a cancelled order.');
  }

  const now = new Date();
  const payable = getPayableOnlineAmount(order);

  order.payment.provider = 'razorpay';
  order.payment.gatewayOrderId = razorpayOrderId;
  order.payment.gatewayPaymentId = razorpayPaymentId;
  order.payment.paidAmount = payable;
  order.payment.paidAt = order.payment.paidAt ?? now;
  order.payment.failureReason = null;

  let note;
  if (isPickup) {
    const pct = order.payment.advancePercent || PICKUP_ADVANCE_PERCENT;
    order.payment.advanceStatus = 'paid';
    order.payment.advancePaidAt = order.payment.advancePaidAt ?? now;
    order.payment.advanceReference = razorpayPaymentId;
    order.payment.status = order.payment.balanceDueAtStore > 0 ? 'partially_paid' : 'paid';
    note = `${pct}% online pickup advance paid via Razorpay (${razorpayPaymentId})`;
  } else {
    order.payment.status = 'paid';
    note = `Online payment of ₹${payable.toLocaleString('en-IN')} received via Razorpay (${razorpayPaymentId})`;
  }

  order.statusHistory.push({
    status: order.status,
    note,
    at: now,
    byRole: 'system',
    byName: actor,
  });
  await order.save();

  const code = formatOrderCode(order.orderNumber);
  notifyCustomer(order.customerId, {
    title: isPickup ? `Advance Paid: ${code}` : `Payment Received: ${code}`,
    body: isPickup
      ? `Your ${order.payment.advancePercent || PICKUP_ADVANCE_PERCENT}% online advance (₹${payable.toLocaleString('en-IN')}) is confirmed.${order.pickupDate ? ` Pickup scheduled for ${formatPickupDate(order.pickupDate)}.` : ''}`
      : `We received your online payment of ₹${payable.toLocaleString('en-IN')}. Your order is being processed.`,
    link: `/orders/${order._id}`,
    data: { type: 'order', orderId: order._id.toString(), paymentStatus: order.payment.status },
  });

  return { order, alreadyCaptured: false };
};

export const createOrderPaymentSession = async (customer, orderId) => {
  if (!isRazorpayConfigured()) {
    throw new ApiError(503, 'Online payment is not configured right now. Please try again later.');
  }

  const order = await Order.findOne({ _id: orderId, customerId: customer._id });
  if (!order) throw ApiError.notFound('Order not found');
  if (order.status === 'cancelled') throw ApiError.conflict('Cancelled orders cannot be paid online');
  if (order.purchaseId) throw ApiError.conflict('Order is already billed and completed');
  if (order.payment.method !== 'online') {
    throw ApiError.unprocessable('This order does not use online payment');
  }

  const isPickup = order.fulfillment === 'pickup';
  if (isPickup ? order.payment.advanceStatus === 'paid' : order.payment.status === 'paid') {
    throw ApiError.conflict('Payment has already been completed for this order');
  }

  const amountRupees = getPayableOnlineAmount(order);
  const amountPaise = toPaise(amountRupees);
  if (amountPaise < 100) {
    throw ApiError.unprocessable('Online payment amount must be at least ₹1');
  }

  const orderCode = formatOrderCode(order.orderNumber);
  const purpose = isPickup ? 'pickup_advance' : 'order_payment';
  const receipt = `${orderCode}-${Date.now().toString(36)}`;

  const rzpOrder = await createRazorpayOrder({
    amountPaise,
    currency: 'INR',
    receipt,
    notes: {
      orderId: order._id.toString(),
      orderCode,
      fulfillment: order.fulfillment,
      purpose,
      customerId: customer._id.toString(),
    },
  });

  order.payment.provider = 'razorpay';
  order.payment.gatewayOrderId = rzpOrder.id;
  order.payment.failureReason = null;
  await order.save();

  const { keyId } = getRazorpayPublicConfig();
  return {
    keyId,
    razorpayOrder: {
      id: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      receipt: rzpOrder.receipt ?? receipt,
    },
    orderId: order._id.toString(),
    orderCode,
    fulfillment: order.fulfillment,
    purpose,
    amountRupees,
    prefill: {
      name: order.customerSnapshot?.name || customer.name || '',
      email: order.customerSnapshot?.email || customer.email || '',
      contact: (order.customerSnapshot?.mobile || customer.mobile || '').replace(/^\+91/, ''),
    },
  };
};

export const verifyOrderPayment = async (
  customer,
  orderId,
  { razorpayOrderId, razorpayPaymentId, razorpaySignature }
) => {
  const order = await Order.findOne({ _id: orderId, customerId: customer._id });
  if (!order) throw ApiError.notFound('Order not found');

  const isPickup = order.fulfillment === 'pickup';
  const alreadyPaid = isPickup ? order.payment.advanceStatus === 'paid' : order.payment.status === 'paid';
  if (alreadyPaid && order.payment.gatewayPaymentId === razorpayPaymentId) {
    return serializeOrder(order.toObject(), { audience: 'customer' });
  }

  if (order.status === 'cancelled') throw ApiError.conflict('Cannot verify payment for a cancelled order');
  if (order.payment.method !== 'online') {
    throw ApiError.unprocessable('This order does not use online payment');
  }
  if (!order.payment.gatewayOrderId || order.payment.gatewayOrderId !== razorpayOrderId) {
    throw ApiError.unprocessable('Razorpay order ID does not match this order');
  }

  const valid = verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature });
  if (!valid) {
    logger.warn(
      { orderId: order._id.toString(), razorpayOrderId, razorpayPaymentId },
      'Razorpay payment signature verification failed'
    );
    throw ApiError.unprocessable('Payment verification failed: invalid signature');
  }

  const { order: updated } = await markOrderPaymentCaptured(order, {
    razorpayOrderId,
    razorpayPaymentId,
  });
  return serializeOrder(updated.toObject(), { audience: 'customer' });
};

export const recordOrderPaymentFailure = async (customer, orderId, { razorpayOrderId, reason } = {}) => {
  const order = await Order.findOne({ _id: orderId, customerId: customer._id });
  if (!order) throw ApiError.notFound('Order not found');

  const isPickup = order.fulfillment === 'pickup';
  const alreadyPaid = isPickup ? order.payment.advanceStatus === 'paid' : order.payment.status === 'paid';
  if (alreadyPaid || order.status === 'cancelled') {
    return serializeOrder(order.toObject(), { audience: 'customer' });
  }
  if (razorpayOrderId && order.payment.gatewayOrderId && order.payment.gatewayOrderId !== razorpayOrderId) {
    throw ApiError.unprocessable('Razorpay order ID does not match this order');
  }

  const message = reason?.trim() || 'Payment was not completed';
  order.payment.provider = 'razorpay';
  order.payment.status = 'failed';
  order.payment.failureReason = message;
  order.statusHistory.push({
    status: order.status,
    note: `Online payment failed: ${message}`,
    at: new Date(),
    byRole: 'system',
    byName: 'Razorpay',
  });
  await order.save();
  return serializeOrder(order.toObject(), { audience: 'customer' });
};

export const handleRazorpayWebhook = async (rawBody, signature) => {
  if (!env.RAZORPAY_WEBHOOK_SECRET) {
    throw new ApiError(503, 'Razorpay webhook secret is not configured');
  }
  if (!signature) {
    throw ApiError.badRequest('Missing X-Razorpay-Signature header');
  }
  if (!verifyWebhookSignature(rawBody, signature)) {
    throw ApiError.unauthorized('Invalid Razorpay webhook signature');
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw ApiError.badRequest('Malformed webhook payload');
  }

  const event = payload?.event ?? null;
  const paymentEntity = payload?.payload?.payment?.entity;
  if (!paymentEntity?.order_id) {
    return { received: true, event, handled: false };
  }

  const order = await Order.findOne({ 'payment.gatewayOrderId': paymentEntity.order_id });
  if (!order) {
    logger.warn({ event, razorpayOrderId: paymentEntity.order_id }, 'Razorpay webhook order not found');
    return { received: true, event, handled: false };
  }

  if (event === 'payment.captured') {
    const expectedPaise = toPaise(getPayableOnlineAmount(order));
    if (paymentEntity.currency !== 'INR' || Number(paymentEntity.amount) !== expectedPaise) {
      logger.error(
        {
          orderId: order._id.toString(),
          razorpayOrderId: paymentEntity.order_id,
          expectedPaise,
          receivedAmount: paymentEntity.amount,
          currency: paymentEntity.currency,
        },
        'Razorpay webhook amount or currency mismatch'
      );
      return { received: true, event, handled: false };
    }
    if (order.status === 'cancelled') {
      logger.warn(
        { orderId: order._id.toString(), razorpayPaymentId: paymentEntity.id },
        'Razorpay payment captured for cancelled order; manual refund required'
      );
      return { received: true, event, handled: false };
    }
    await markOrderPaymentCaptured(order, {
      razorpayOrderId: paymentEntity.order_id,
      razorpayPaymentId: paymentEntity.id,
      actor: 'Razorpay Webhook',
    });
    return { received: true, event, handled: true };
  }

  if (event === 'payment.failed') {
    const isPickup = order.fulfillment === 'pickup';
    const alreadyPaid = isPickup ? order.payment.advanceStatus === 'paid' : order.payment.status === 'paid';
    if (!alreadyPaid && order.status !== 'cancelled') {
      const reason = paymentEntity.error_description || 'Payment failed at gateway';
      order.payment.provider = 'razorpay';
      order.payment.status = 'failed';
      order.payment.failureReason = reason.slice(0, 300);
      order.statusHistory.push({
        status: order.status,
        note: `Online payment failed: ${order.payment.failureReason}`,
        at: new Date(),
        byRole: 'system',
        byName: 'Razorpay Webhook',
      });
      await order.save();
    }
    return { received: true, event, handled: true };
  }

  return { received: true, event, handled: false };
};

// ---- Cancel & Restock Helper --------------------------------------------

const cancelOrderInternal = async ({ orderId, reason, actorRole, actorName, adminId = null, requireOwnerId = null }) => {
  const result = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const filter = { _id: orderId };
    if (requireOwnerId) filter.customerId = requireOwnerId;
    const order = await Order.findOne(filter).session(session);
    if (!order) throw ApiError.notFound('Order not found');
    if (order.status === 'cancelled') throw ApiError.conflict('Order is already cancelled');
    if (order.status === 'delivered') throw ApiError.conflict('Delivered orders cannot be cancelled');
    if (order.purchaseId) {
      throw ApiError.conflict(`Order is already billed (${order.invoiceNumber}). Cancel or delete the sale bill instead.`);
    }
    if (requireOwnerId && !['placed', 'confirmed'].includes(order.status)) {
      throw ApiError.conflict('Order can only be cancelled before it is packed or shipped');
    }

    const prevStatus = order.status;
    order.status = 'cancelled';
    order.cancelReason = reason ?? null;
    order.cancelledAt = new Date();
    if (order.payment?.advanceStatus === 'paid') {
      order.payment.advanceStatus = 'refunded';
      order.payment.status = 'refunded';
    } else if (order.payment?.method === 'online' && order.payment?.status === 'paid') {
      order.payment.status = 'refunded';
    }
    if (adminId) order.updatedBy = adminId;
    order.statusHistory.push({
      status: 'cancelled',
      note: reason || `Cancelled by ${actorRole}`,
      at: new Date(),
      byRole: actorRole,
      byName: actorName,
    });
    await order.save({ session });
    onRollback(() => Order.updateOne({ _id: order._id }, { $set: { status: prevStatus, cancelledAt: null } }));

    // Restock products & un-reserve refurbished units
    for (const item of order.items) {
      if (item.itemType === 'refurbished') {
        await RefurbishedPhone.updateOne(
          { _id: item.refId, status: 'reserved' },
          { $set: { status: 'in_stock' } },
          { session }
        );
        onRollback(() => RefurbishedPhone.updateOne({ _id: item.refId, status: 'in_stock' }, { $set: { status: 'reserved' } }));
      } else {
        if (item.costAllocations?.length) {
          await restoreCostAllocations({ costAllocations: item.costAllocations, ctx });
        }
        const prod = await Product.findById(item.refId).session(session).lean();
        if (prod && prod.trackStock !== false) {
          const vpIdx = findMatchingVariantIndex(prod, item.variant, item.color);
          const orderCode = formatOrderCode(order.orderNumber);
          if (vpIdx >= 0) {
            const path = `variantPricing.${vpIdx}.stockQty`;
            const before = await Product.findOneAndUpdate(
              { _id: item.refId },
              { $inc: { [path]: item.qty } },
              { session, returnDocument: 'before' }
            ).lean();
            onRollback(async () => {
              await Product.updateOne({ _id: item.refId }, { $inc: { [path]: -item.qty } });
              await syncProductTotalStock(item.refId, null);
            });
            await syncProductTotalStock(item.refId, session);
            const prevQty = Number(before?.variantPricing?.[vpIdx]?.stockQty) || 0;
            await recordOrderStockMovement({
              product: prod,
              variant: prod.variantPricing[vpIdx]?.variant || item.variant || '',
              color: prod.variantPricing[vpIdx]?.color || item.color || '',
              type: 'online_order_in',
              delta: item.qty,
              previousQty: prevQty,
              newQty: prevQty + item.qty,
              orderId: order._id,
              orderCode,
              reason: reason || `Online order ${orderCode} cancelled`,
              actorName,
              adminId,
              ctx,
            });
          } else {
            const before = await Product.findOneAndUpdate(
              { _id: item.refId },
              { $inc: { stockQty: item.qty } },
              { session, returnDocument: 'before' }
            ).lean();
            onRollback(() => Product.updateOne({ _id: item.refId }, { $inc: { stockQty: -item.qty } }));
            const prevQty = Number(before?.stockQty) || 0;
            await recordOrderStockMovement({
              product: prod,
              variant: item.variant || '',
              color: item.color || '',
              type: 'online_order_in',
              delta: item.qty,
              previousQty: prevQty,
              newQty: prevQty + item.qty,
              orderId: order._id,
              orderCode,
              reason: reason || `Online order ${orderCode} cancelled`,
              actorName,
              adminId,
              ctx,
            });
          }
        }
      }
    }

    if (order.coupon?.couponId) {
      await restoreCouponOfPurchase({ coupon: { couponId: order.coupon.couponId } }, ctx);
    }

    if ((order.loyalty?.pointsRedeemed ?? 0) > 0 && !(order.loyalty?.pointsRefunded ?? 0)) {
      await applyPointsChange(
        {
          customerId: order.customerId,
          delta: order.loyalty.pointsRedeemed,
          type: LOYALTY_TYPES.ADJUSTMENT,
          source: LOYALTY_SOURCES.REDEMPTION_REFUND,
          title: `Points Refunded (${formatOrderCode(order.orderNumber)})`,
          description: `Returned from cancelled order ${formatOrderCode(order.orderNumber)}`,
          createdBy: adminId,
        },
        ctx
      );
      order.loyalty.pointsRefunded = order.loyalty.pointsRedeemed;
      await order.save({ session });
    }

    return order.toObject();
  });

  if (actorRole === 'admin') {
    notifyCustomer(result.customerId, {
      title: `Order ${formatOrderCode(result.orderNumber)} Cancelled`,
      body: reason ? `Reason: ${reason}` : 'Your order has been cancelled.',
      link: `/orders/${result._id}`,
      data: { type: 'order', orderId: result._id.toString(), status: 'cancelled' },
    });
  }
  return serializeOrder(result, { audience: actorRole === 'admin' ? 'admin' : 'customer' });
};

// ---- Customer Orders ----------------------------------------------------

export const listCustomerOrders = async (customerId, { page = 1, limit = 20 } = {}) => {
  const { skip } = buildPagination({ page, limit });
  const [rows, total] = await Promise.all([
    Order.find({ customerId }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Order.countDocuments({ customerId }),
  ]);
  return paginated(rows.map((r) => serializeOrder(r, { audience: 'customer' })), { page, limit }, total);
};

export const getCustomerOrder = async (customerId, id) => {
  const order = await Order.findOne({ _id: id, customerId }).lean();
  if (!order) throw ApiError.notFound('Order not found');
  return serializeOrder(order, { audience: 'customer' });
};

export const cancelCustomerOrder = async (customer, id, { reason }) =>
  cancelOrderInternal({
    orderId: id,
    reason,
    actorRole: 'customer',
    actorName: customer.name,
    requireOwnerId: customer._id,
  });

// ---- Admin Orders -------------------------------------------------------

export const listAdminOrders = async ({ page = 1, limit = 20, status = 'all', fulfillment = 'all', search }) => {
  const filter = {};
  if (status !== 'all') filter.status = status;
  if (fulfillment !== 'all') filter.fulfillment = fulfillment;
  if (search) {
    const regex = containsRegex(search);
    const num = parseOrderCode(search);
    filter.$or = [
      ...(num ? [{ orderNumber: num }] : []),
      { 'customerSnapshot.name': regex },
      { 'customerSnapshot.mobile': regex },
      { invoiceNumber: regex },
      { 'items.name': regex },
    ];
  }
  const { skip } = buildPagination({ page, limit });
  const [rows, total, counts] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Order.countDocuments(filter),
    Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);

  const byStatus = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  byStatus.all = counts.reduce((sum, c) => sum + c.count, 0);

  return {
    ...paginated(rows.map((r) => serializeOrder(r, { audience: 'admin' })), { page, limit }, total),
    counts: byStatus,
  };
};

export const getAdminOrder = async (id) => {
  const order = await Order.findById(id).lean();
  if (!order) throw ApiError.notFound('Order not found');
  return serializeOrder(order);
};

export const updateAdminOrderStatus = async (id, { status, paymentStatus, advanceStatus, advanceReference, adminNote, note }, admin) => {
  if (status === 'cancelled') {
    return cancelOrderInternal({
      orderId: id,
      reason: note || adminNote || 'Cancelled by store',
      actorRole: 'admin',
      actorName: admin.name,
      adminId: admin._id,
    });
  }

  const order = await Order.findById(id);
  if (!order) throw ApiError.notFound('Order not found');
  if (order.status === 'cancelled') throw ApiError.conflict('Cancelled orders cannot be reopened');
  if (status === 'delivered' && !order.purchaseId) {
    throw ApiError.conflict('Generate the GST sales bill first before marking this order as Delivered.');
  }

  const changed = order.status !== status;
  const advanceChanged = advanceStatus !== undefined && advanceStatus !== order.payment.advanceStatus;
  if (changed) {
    order.status = status;
    if (status === 'delivered') order.deliveredAt = new Date();
    order.statusHistory.push({
      status,
      note:
        note ??
        (advanceChanged && advanceStatus === 'paid'
          ? `${order.payment.advancePercent || PICKUP_ADVANCE_PERCENT}% online pickup advance verified`
          : null),
      at: new Date(),
      byRole: 'admin',
      byName: admin.name,
    });
  }
  if (advanceStatus !== undefined) {
    order.payment.advanceStatus = advanceStatus;
    if (advanceStatus === 'paid') {
      order.payment.advancePaidAt = order.payment.advancePaidAt ?? new Date();
      if (order.payment.status === 'pending') order.payment.status = 'partially_paid';
    } else if (advanceStatus === 'pending') {
      order.payment.advancePaidAt = null;
      if (order.payment.status === 'partially_paid') order.payment.status = 'pending';
    }
    if (!changed && advanceChanged) {
      order.statusHistory.push({
        status: order.status,
        note:
          note ||
          (advanceStatus === 'paid'
            ? `${order.payment.advancePercent || PICKUP_ADVANCE_PERCENT}% online pickup advance verified`
            : `Pickup advance status updated to ${advanceStatus}`),
        at: new Date(),
        byRole: 'admin',
        byName: admin.name,
      });
    }
  }
  if (advanceReference !== undefined) order.payment.advanceReference = advanceReference;
  if (paymentStatus !== undefined) order.payment.status = paymentStatus;
  if (adminNote !== undefined) order.adminNote = adminNote;
  order.updatedBy = admin._id;
  await order.save();

  const code = formatOrderCode(order.orderNumber);
  if (changed) {
    notifyCustomer(order.customerId, {
      title: `Order ${code}: ${ORDER_STATUS_LABELS[status] ?? status}`,
      body: note || `Your order is now ${ORDER_STATUS_LABELS[status] ?? status}.`,
      link: `/orders/${order._id}`,
      data: { type: 'order', orderId: order._id.toString(), status },
    });
  } else if (advanceChanged && advanceStatus === 'paid') {
    notifyCustomer(order.customerId, {
      title: `Advance Verified: ${code}`,
      body: `We received your ${order.payment.advancePercent || PICKUP_ADVANCE_PERCENT}% online advance (₹${order.payment.advanceAmount.toLocaleString('en-IN')}).${order.pickupDate ? ` Pickup scheduled for ${formatPickupDate(order.pickupDate)}.` : ''}`,
      link: `/orders/${order._id}`,
      data: { type: 'order', orderId: order._id.toString(), advanceStatus: 'paid' },
    });
  }

  return serializeOrder(order.toObject());
};

export const linkOnlineOrderToPurchase = async ({
  onlineOrderId,
  customerId,
  purchaseId,
  lineIds = [],
  lineFinals = [],
  invoiceNumber,
  admin,
  ctx,
}) => {
  const { session, onRollback } = ctx;
  const order = await Order.findById(onlineOrderId).session(session);
  if (!order) throw ApiError.notFound('Linked online order not found');
  if (order.customerId.toString() !== customerId.toString()) {
    throw ApiError.unprocessable('Online order belongs to a different customer', [
      { field: 'onlineOrderId', message: 'Online order belongs to a different customer' },
    ]);
  }
  if (order.status === 'cancelled') throw ApiError.conflict('Cannot bill a cancelled order');
  if (order.purchaseId) {
    throw ApiError.conflict(`Order ${formatOrderCode(order.orderNumber)} is already billed (${order.invoiceNumber}).`);
  }

  const now = new Date();
  const prevOrder = {
    purchaseId: order.purchaseId,
    invoiceNumber: order.invoiceNumber,
    billedAt: order.billedAt,
    status: order.status,
    deliveredAt: order.deliveredAt,
    paymentStatus: order.payment.status,
    advanceStatus: order.payment.advanceStatus,
    advancePaidAt: order.payment.advancePaidAt,
    balanceDueAtStore: order.payment.balanceDueAtStore,
    historyLength: order.statusHistory.length,
  };

  for (let idx = 0; idx < order.items.length; idx += 1) {
    const item = order.items[idx];
    if (item.itemType === 'refurbished') {
      const targetPurchaseId = lineIds[idx] ?? purchaseId;
      const soldPrice = lineFinals[idx] ?? item.lineTotal;
      const refUnit = await RefurbishedPhone.findOneAndUpdate(
        { _id: item.refId, status: { $in: ['reserved', 'in_stock'] } },
        {
          $set: {
            status: 'sold',
            purchaseId: targetPurchaseId,
            invoiceNumber,
            soldAt: now,
            soldPrice,
          },
        },
        { session, returnDocument: 'before' }
      ).lean();
      if (refUnit) {
        onRollback(() =>
          RefurbishedPhone.updateOne(
            { _id: item.refId },
            { $set: { status: refUnit.status, purchaseId: null, invoiceNumber: null, soldAt: null, soldPrice: null } }
          )
        );
      }
    }
  }

  order.purchaseId = purchaseId;
  order.invoiceNumber = invoiceNumber;
  order.billedAt = now;
  order.payment.status = 'paid';
  if (order.fulfillment === 'pickup' && order.payment.advanceAmount > 0) {
    order.payment.advanceStatus = 'paid';
    order.payment.advancePaidAt = order.payment.advancePaidAt ?? now;
    order.payment.balanceDueAtStore = 0;
  }
  if (order.status !== 'delivered') {
    order.status = 'delivered';
    order.deliveredAt = now;
    order.statusHistory.push({
      status: 'delivered',
      note: `Billed as ${invoiceNumber}`,
      at: now,
      byRole: 'admin',
      byName: admin.name,
    });
  }
  order.updatedBy = admin._id;
  await order.save({ session });
  onRollback(() =>
    Order.updateOne(
      { _id: order._id },
      {
        $set: {
          purchaseId: prevOrder.purchaseId,
          invoiceNumber: prevOrder.invoiceNumber,
          billedAt: prevOrder.billedAt,
          status: prevOrder.status,
          deliveredAt: prevOrder.deliveredAt,
          'payment.status': prevOrder.paymentStatus,
          'payment.advanceStatus': prevOrder.advanceStatus,
          'payment.advancePaidAt': prevOrder.advancePaidAt,
          'payment.balanceDueAtStore': prevOrder.balanceDueAtStore,
        },
        ...(order.statusHistory.length > prevOrder.historyLength
          ? { $pop: { statusHistory: 1 } }
          : {}),
      }
    )
  );

  return {
    orderId: order._id,
    orderCode: formatOrderCode(order.orderNumber),
    fulfillment: order.fulfillment,
    pickupDate: order.fulfillment === 'pickup' ? (order.pickupDate ?? null) : null,
    advancePercent: order.fulfillment === 'pickup' ? (order.payment?.advancePercent ?? PICKUP_ADVANCE_PERCENT) : 0,
    advanceAmount: order.fulfillment === 'pickup' ? (order.payment?.advanceAmount ?? 0) : 0,
  };
};

export const unlinkOnlineOrderPurchase = async ({ purchaseIds, ctx }) => {
  const { session } = ctx;
  const linkedOrders = await Order.find({ purchaseId: { $in: purchaseIds } }).session(session);
  for (const order of linkedOrders) {
    order.purchaseId = null;
    order.invoiceNumber = null;
    order.billedAt = null;
    if (order.status === 'delivered') {
      const prior = [...(order.statusHistory ?? [])]
        .reverse()
        .find((h) => h.status !== 'delivered' && h.status !== 'cancelled');
      order.status = prior?.status ?? (order.fulfillment === 'pickup' ? 'ready_for_pickup' : 'shipped');
      order.deliveredAt = null;
    }
    await order.save({ session });
  }
};

/** Converts an online Order into a real GST Purchase bill (marks reserved refurbished units as sold & credits earned loyalty points). */
export const convertOrderToBill = async (id, { invoiceNumber, paymentMethod }, admin) => {
  const settings = await getSettings();
  const pointsPerHundred = settings.loyalty?.pointsPerHundredRupees ?? 1;
  const taxRatePercent = settings.tax?.gstRatePercent ?? 18;
  const billInvoice = invoiceNumber.trim();

  const updatedOrder = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const order = await Order.findById(id).session(session);
    if (!order) throw ApiError.notFound('Order not found');
    if (order.status === 'cancelled') throw ApiError.conflict('Cannot bill a cancelled order');
    if (order.purchaseId) throw ApiError.conflict(`Order is already billed (${order.invoiceNumber})`);

    const duplicate = await Purchase.exists({ invoiceNumber: billInvoice })
      .collation({ locale: 'en', strength: 2 })
      .session(session);
    if (duplicate) throw ApiError.conflict(`Invoice number ${billInvoice} already exists`);

    const now = new Date();
    const orderId = order._id;
    const lineCount = order.items.length;
    const subtotal = order.pricing.subtotal || 1;
    const totalCoupon = order.pricing.couponDiscount ?? 0;
    const totalLoyalty = order.pricing.loyaltyDiscount ?? 0;
    const method = paymentMethod || PAYMENT_METHOD_TO_BILL[order.payment.method] || 'Cash';

    const purchaseIds = [];
    for (let idx = 0; idx < lineCount; idx += 1) {
      const item = order.items[idx];
      const share = item.lineTotal / subtotal;
      const lineCoupon = roundMoney(totalCoupon * share);
      const lineLoyalty = roundMoney(totalLoyalty * share);
      const lineFinal = roundMoney(Math.max(0, item.lineTotal - lineCoupon - lineLoyalty));
      const baseAmount = roundMoney(lineFinal / (1 + taxRatePercent / 100));
      const taxAmount = roundMoney(lineFinal - baseAmount);
      const linePoints = calculatePurchasePoints(lineFinal, pointsPerHundred);

      const [pDoc] = await Purchase.create(
        [
          {
            customerId: order.customerId,
            invoiceNumber: billInvoice,
            order: { id: orderId, lineNo: idx + 1, lineCount },
            category: item.category || 'phones',
            product: {
              name: item.name,
              brand: item.brand ?? null,
              model: item.model ?? null,
              variant: item.variant ?? null,
              color: item.color ?? null,
              hsn: item.hsn ?? null,
              quantity: item.qty,
            },
            purchaseDate: now,
            payment: { method, status: 'Paid', finance: null },
            pricing: {
              purchaseAmount: item.lineTotal,
              discount: 0,
              couponDiscount: lineCoupon,
              loyaltyDiscount: lineLoyalty,
              finalAmount: lineFinal,
              taxRatePercent,
              taxAmount,
              baseAmount,
            },
            loyalty: {
              pointsEarned: linePoints,
              pointsRedeemed: idx === 0 ? order.loyalty?.pointsRedeemed ?? 0 : 0,
              rupeeValuePerPoint: order.loyalty?.rupeeValuePerPoint ?? null,
              pointsPerHundredRupees: pointsPerHundred,
            },
            warranty: {
              months: item.warrantyMonths > 0 ? item.warrantyMonths : null,
              validUntil: item.warrantyMonths > 0 ? addMonths(now, item.warrantyMonths) : null,
            },
            notes:
              order.fulfillment === 'pickup'
                ? `Store Pickup · Online Order ${formatOrderCode(order.orderNumber)}${order.pickupDate ? ` · Pickup Date: ${formatPickupDate(order.pickupDate)}` : ''}`
                : `Online Order ${formatOrderCode(order.orderNumber)}`,
            onlineOrder: {
              orderId: order._id,
              orderCode: formatOrderCode(order.orderNumber),
              fulfillment: order.fulfillment,
              pickupDate: order.fulfillment === 'pickup' ? (order.pickupDate ?? null) : null,
              advancePercent: order.fulfillment === 'pickup' ? (order.payment?.advancePercent ?? PICKUP_ADVANCE_PERCENT) : 0,
              advanceAmount: order.fulfillment === 'pickup' ? (order.payment?.advanceAmount ?? 0) : 0,
            },
            createdBy: admin._id,
            updatedBy: admin._id,
          },
        ],
        { session }
      );
      purchaseIds.push(pDoc._id);
      onRollback(() => Purchase.deleteOne({ _id: pDoc._id }));

      if (item.itemType === 'refurbished') {
        const refUnit = await RefurbishedPhone.findOneAndUpdate(
          { _id: item.refId, status: { $in: ['reserved', 'in_stock'] } },
          {
            $set: {
              status: 'sold',
              purchaseId: pDoc._id,
              invoiceNumber: billInvoice,
              soldAt: now,
              soldPrice: lineFinal,
            },
          },
          { session, returnDocument: 'before' }
        ).lean();
        if (refUnit) {
          onRollback(() =>
            RefurbishedPhone.updateOne(
              { _id: item.refId },
              { $set: { status: refUnit.status, purchaseId: null, invoiceNumber: null, soldAt: null, soldPrice: null } }
            )
          );
        }
      }
    }

    const totalEarned = calculatePurchasePoints(order.pricing.finalAmount, pointsPerHundred);
    if (totalEarned > 0) {
      await applyPointsChange(
        {
          customerId: order.customerId,
          delta: totalEarned,
          type: LOYALTY_TYPES.EARNED,
          source: LOYALTY_SOURCES.PURCHASE,
          title: `Purchase Reward (${billInvoice})`,
          description: `Earned on order ${formatOrderCode(order.orderNumber)}`,
          purchaseId: purchaseIds[0],
          createdBy: admin._id,
        },
        ctx
      );
    }

    order.purchaseId = purchaseIds[0];
    order.invoiceNumber = billInvoice;
    order.billedAt = now;
    order.payment.status = 'paid';
    if (order.fulfillment === 'pickup' && order.payment.advanceAmount > 0) {
      order.payment.advanceStatus = 'paid';
      order.payment.advancePaidAt = order.payment.advancePaidAt ?? now;
      order.payment.balanceDueAtStore = 0;
    }
    if (order.status !== 'delivered') {
      order.status = 'delivered';
      order.deliveredAt = now;
      order.statusHistory.push({
        status: 'delivered',
        note: `Billed as ${billInvoice}`,
        at: now,
        byRole: 'admin',
        byName: admin.name,
      });
    }
    order.updatedBy = admin._id;
    await order.save({ session });
    return order.toObject();
  });

  notifyCustomer(updatedOrder.customerId, {
    title: `Invoice Ready: ${billInvoice}`,
    body: `Your order ${formatOrderCode(updatedOrder.orderNumber)} is delivered and your GST bill is available in My Purchases.`,
    link: `/purchases/${updatedOrder.purchaseId}`,
    data: { type: 'purchase', purchaseId: updatedOrder.purchaseId.toString() },
  });

  return serializeOrder(updatedOrder);
};
