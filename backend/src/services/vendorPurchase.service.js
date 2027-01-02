import mongoose from 'mongoose';
import {
  Order,
  Product,
  Purchase,
  StockMovement,
  Vendor,
  VendorPurchase,
  nextSequence,
} from '../models/index.js';
import { formatOrderCode } from '../models/Order.js';
import { productKeyOf } from '../models/Product.js';
import { PURCHASE_STATUSES } from '../models/Purchase.js';
import { formatVendorCode } from '../models/Vendor.js';
import {
  VENDOR_PURCHASE_SEQUENCE,
  formatPoCode,
  parsePoCode,
} from '../models/VendorPurchase.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../config/logger.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';
import { runAtomic } from '../utils/transaction.js';
import {
  effectiveStockOf,
  findMatchingVariantIndex,
  syncProductTotalStock,
} from './inventory.service.js';

const roundMoney = (v) => Math.round((Number(v) || 0) * 100) / 100;
const normText = (v) => String(v ?? '').trim().toLowerCase();
const isImei15 = (v) => /^\d{15}$/.test(String(v ?? '').trim());

const computeTaxBreakdown = (qty, unitCost, gstRatePercent) => {
  const subtotal = roundMoney(qty * unitCost);
  const taxAmount = roundMoney(subtotal * (gstRatePercent / 100));
  const total = roundMoney(subtotal + taxAmount);
  return { subtotal, taxAmount, total };
};

const poItemToApi = (item) => {
  const orderedQty = Number(item.orderedQty) || 0;
  const receivedQty = Number(item.receivedQty) || 0;
  const remainingQty = Number(item.remainingQty) || 0;
  return {
    id: item._id.toString(),
    productId: item.productId.toString(),
    productName: item.productName,
    category: item.category || 'phones',
    variant: item.variant || '',
    color: item.color || '',
    hsn: item.hsn ?? null,
    orderedQty,
    receivedQty,
    pendingQty: Math.max(0, orderedQty - receivedQty),
    remainingQty,
    soldQty: Math.max(0, receivedQty - remainingQty),
    unitCost: roundMoney(item.unitCost),
    gstRatePercent: Number(item.gstRatePercent ?? 18),
    orderedSubtotal: roundMoney(item.orderedSubtotal),
    orderedTaxAmount: roundMoney(item.orderedTaxAmount),
    orderedTotal: roundMoney(item.orderedTotal),
    receivedSubtotal: roundMoney(item.receivedSubtotal),
    receivedTaxAmount: roundMoney(item.receivedTaxAmount),
    receivedTotal: roundMoney(item.receivedTotal),
    imeis: (item.imeis ?? []).map((entry) => ({
      imei: entry.imei,
      status: entry.status,
      soldRefType: entry.soldRefType ?? null,
      soldRefId: entry.soldRefId ? entry.soldRefId.toString() : null,
      soldAt: entry.soldAt ?? null,
    })),
    receivedAt: item.receivedAt ?? null,
  };
};

export const serializeVendorPurchase = (doc) => {
  const items = (doc.items ?? []).map(poItemToApi);
  const orderedUnits = items.reduce((s, it) => s + it.orderedQty, 0);
  const receivedUnits = items.reduce((s, it) => s + it.receivedQty, 0);
  const remainingUnits = items.reduce((s, it) => s + it.remainingQty, 0);
  const pendingUnits = items.reduce((s, it) => s + it.pendingQty, 0);
  const soldUnits = Math.max(0, receivedUnits - remainingUnits);
  const remainingStockValue = roundMoney(items.reduce((s, it) => s + it.remainingQty * it.unitCost, 0));

  return {
    id: doc._id.toString(),
    poNumber: doc.poNumber,
    poCode: formatPoCode(doc.poNumber),
    vendorId: doc.vendorId.toString(),
    vendorCode: doc.vendorCode ?? null,
    vendorName: doc.vendorName,
    vendorMobile: doc.vendorMobile,
    vendorInvoiceNumber: doc.vendorInvoiceNumber ?? null,
    purchaseDate: doc.purchaseDate,
    status: doc.status,
    items,
    itemCount: items.length,
    orderedUnits,
    receivedUnits,
    pendingUnits,
    remainingUnits,
    soldUnits,
    remainingStockValue,
    orderedSubtotal: roundMoney(doc.orderedSubtotal),
    orderedTaxAmount: roundMoney(doc.orderedTaxAmount),
    orderedTotal: roundMoney(doc.orderedTotal),
    receivedSubtotal: roundMoney(doc.receivedSubtotal),
    receivedTaxAmount: roundMoney(doc.receivedTaxAmount),
    receivedTotal: roundMoney(doc.receivedTotal),
    notes: doc.notes ?? null,
    billImage: doc.billImage?.key
      ? {
          key: doc.billImage.key,
          path: `/vendor-purchase-bills/${doc.billImage.key}`,
          contentType: doc.billImage.contentType,
          size: doc.billImage.size,
          uploadedAt: doc.billImage.uploadedAt,
        }
      : null,
    receivedAt: doc.receivedAt ?? null,
    cancelledAt: doc.cancelledAt ?? null,
    cancelReason: doc.cancelReason ?? null,
    createdBy: doc.createdBy ? doc.createdBy.toString() : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
};

const recomputePoTotals = (po) => {
  po.orderedSubtotal = roundMoney(po.items.reduce((s, it) => s + (Number(it.orderedSubtotal) || 0), 0));
  po.orderedTaxAmount = roundMoney(po.items.reduce((s, it) => s + (Number(it.orderedTaxAmount) || 0), 0));
  po.orderedTotal = roundMoney(po.items.reduce((s, it) => s + (Number(it.orderedTotal) || 0), 0));
  po.receivedSubtotal = roundMoney(po.items.reduce((s, it) => s + (Number(it.receivedSubtotal) || 0), 0));
  po.receivedTaxAmount = roundMoney(po.items.reduce((s, it) => s + (Number(it.receivedTaxAmount) || 0), 0));
  po.receivedTotal = roundMoney(po.items.reduce((s, it) => s + (Number(it.receivedTotal) || 0), 0));
};

const assertUniqueImeisAvailable = async (imeis, { session = null } = {}) => {
  if (!imeis.length) return;
  const seen = new Set();
  for (const imei of imeis) {
    if (seen.has(imei)) {
      throw ApiError.conflict(`Duplicate IMEI ${imei} in this stock receipt.`);
    }
    seen.add(imei);
  }
  const conflict = await VendorPurchase.findOne(
    {
      status: { $ne: 'cancelled' },
      items: {
        $elemMatch: {
          imeis: { $elemMatch: { imei: { $in: imeis }, status: 'in_stock' } },
        },
      },
    },
    { poNumber: 1, 'items.imeis': 1 }
  )
    .session(session)
    .lean();

  if (conflict) {
    const matched = conflict.items
      .flatMap((it) => it.imeis ?? [])
      .find((em) => em.status === 'in_stock' && seen.has(em.imei));
    throw ApiError.conflict(
      `IMEI ${matched?.imei ?? ''} is already in stock under ${formatPoCode(conflict.poNumber)}.`
    );
  }
};

const receiveVendorPurchaseInCtx = async (poId, { items, vendorInvoiceNumber, notes }, admin, ctx) => {
  const { session, onRollback } = ctx;
  const po = await VendorPurchase.findById(poId).session(session);
  if (!po) throw ApiError.notFound('Purchase order not found.');
  if (po.status === 'cancelled') {
    throw ApiError.conflict('Cannot receive stock on a cancelled purchase order.');
  }
  if (po.status === 'received') {
    throw ApiError.conflict('All items on this purchase order are already received.');
  }

  const prevSnapshot = po.toObject();
  const poCode = formatPoCode(po.poNumber);
  const now = new Date();
  const allNewImeis = [];

  for (const reqLine of items) {
    const item = po.items.id(reqLine.itemId);
    if (!item) {
      throw ApiError.notFound(`Purchase order line ${reqLine.itemId} not found.`);
    }
    const pendingQty = item.orderedQty - item.receivedQty;
    if (reqLine.qty > pendingQty) {
      throw ApiError.unprocessable(
        `Cannot receive ${reqLine.qty} unit(s) for ${item.productName}; only ${pendingQty} pending.`
      );
    }
    const lineImeis = (reqLine.imeis ?? []).map((v) => String(v).trim()).filter(Boolean);
    if (lineImeis.length > reqLine.qty) {
      throw ApiError.unprocessable(
        `You entered ${lineImeis.length} IMEI(s) for ${item.productName}, which exceeds receiving qty ${reqLine.qty}.`
      );
    }
    allNewImeis.push(...lineImeis);
  }

  await assertUniqueImeisAvailable(allNewImeis, { session });

  let receiptTotal = 0;

  for (const reqLine of items) {
    const item = po.items.id(reqLine.itemId);
    const qty = reqLine.qty;
    const unitCost = reqLine.unitCost !== undefined ? roundMoney(reqLine.unitCost) : roundMoney(item.unitCost);
    const gstRate = reqLine.gstRatePercent !== undefined ? Number(reqLine.gstRatePercent) : Number(item.gstRatePercent ?? 18);

    const prevReceivedQty = item.receivedQty;
    const prevReceivedSubtotal = Number(item.receivedSubtotal) || 0;
    const newReceipt = computeTaxBreakdown(qty, unitCost, gstRate);

    // Weighted-average unitCost across received batches on the same line if price changed on partial delivery
    const nextReceivedQty = prevReceivedQty + qty;
    const blendedUnitCost =
      prevReceivedQty > 0 && prevReceivedSubtotal >= 0
        ? roundMoney((prevReceivedSubtotal + newReceipt.subtotal) / nextReceivedQty)
        : unitCost;

    item.unitCost = blendedUnitCost;
    item.gstRatePercent = gstRate;
    item.receivedQty = nextReceivedQty;
    item.remainingQty = (Number(item.remainingQty) || 0) + qty;
    item.receivedSubtotal = roundMoney(prevReceivedSubtotal + newReceipt.subtotal);
    item.receivedTaxAmount = roundMoney((Number(item.receivedTaxAmount) || 0) + newReceipt.taxAmount);
    item.receivedTotal = roundMoney((Number(item.receivedTotal) || 0) + newReceipt.total);
    if (!item.receivedAt) item.receivedAt = now;

    // Keep ordered totals aligned when line cost/GST is refined during receipt
    const orderedRecalc = computeTaxBreakdown(item.orderedQty, item.unitCost, item.gstRatePercent);
    item.orderedSubtotal = orderedRecalc.subtotal;
    item.orderedTaxAmount = orderedRecalc.taxAmount;
    item.orderedTotal = orderedRecalc.total;

    for (const imei of reqLine.imeis ?? []) {
      item.imeis.push({
        imei: String(imei).trim(),
        status: 'in_stock',
        soldRefType: null,
        soldRefId: null,
        soldAt: null,
      });
    }

    receiptTotal = roundMoney(receiptTotal + newReceipt.total);

    // Stock-in to Product + weighted-average costPrice + StockMovement ledger
    const product = await Product.findById(item.productId).session(session).lean();
    if (!product) {
      throw ApiError.notFound(`Product "${item.productName}" no longer exists in catalog.`);
    }

    const prevTotalStock = effectiveStockOf(product);
    const prevCostPrice = Number(product.costPrice) || 0;
    const nextCostPrice =
      prevCostPrice > 0 && prevTotalStock > 0
        ? roundMoney((prevTotalStock * prevCostPrice + qty * unitCost) / (prevTotalStock + qty))
        : unitCost;

    const vpIdx = findMatchingVariantIndex(product, item.variant, item.color);
    let previousQty;
    let newQty;
    let loggedVariant = item.variant || '';
    let loggedColor = item.color || '';

    if (vpIdx >= 0) {
      const path = `variantPricing.${vpIdx}.stockQty`;
      const setPatch = { costPrice: nextCostPrice };
      const rollbackSet = { costPrice: product.costPrice ?? null };
      if (reqLine.sellingPrice !== undefined) {
        const sp = roundMoney(reqLine.sellingPrice);
        setPatch[`variantPricing.${vpIdx}.price`] = sp;
        rollbackSet[`variantPricing.${vpIdx}.price`] = product.variantPricing[vpIdx]?.price ?? 0;
        if (!product.sellingPrice) {
          setPatch.sellingPrice = sp;
          rollbackSet.sellingPrice = product.sellingPrice ?? null;
        }
      }
      if (reqLine.showInApp !== undefined) {
        setPatch.showInApp = Boolean(reqLine.showInApp);
        rollbackSet.showInApp = Boolean(product.showInApp);
      }
      const before = await Product.findOneAndUpdate(
        { _id: product._id },
        { $inc: { [path]: qty }, $set: setPatch },
        { session, returnDocument: 'before' }
      ).lean();
      onRollback(async () => {
        await Product.updateOne(
          { _id: product._id },
          { $inc: { [path]: -qty }, $set: rollbackSet }
        );
        await syncProductTotalStock(product._id, null);
      });
      await syncProductTotalStock(product._id, session);
      previousQty = Number(before?.variantPricing?.[vpIdx]?.stockQty) || 0;
      newQty = previousQty + qty;
      loggedVariant = product.variantPricing[vpIdx]?.variant || loggedVariant;
      loggedColor = product.variantPricing[vpIdx]?.color || loggedColor;
    } else {
      const setPatch = { costPrice: nextCostPrice };
      const rollbackSet = { costPrice: product.costPrice ?? null };
      if (reqLine.sellingPrice !== undefined) {
        setPatch.sellingPrice = roundMoney(reqLine.sellingPrice);
        rollbackSet.sellingPrice = product.sellingPrice ?? null;
      }
      if (reqLine.showInApp !== undefined) {
        setPatch.showInApp = Boolean(reqLine.showInApp);
        rollbackSet.showInApp = Boolean(product.showInApp);
      }
      const before = await Product.findOneAndUpdate(
        { _id: product._id },
        { $inc: { stockQty: qty }, $set: setPatch },
        { session, returnDocument: 'before' }
      ).lean();
      onRollback(() =>
        Product.updateOne(
          { _id: product._id },
          { $inc: { stockQty: -qty }, $set: rollbackSet }
        )
      );
      previousQty = Number(before?.stockQty) || 0;
      newQty = previousQty + qty;
    }

    const [movement] = await StockMovement.create(
      [
        {
          productId: product._id,
          productName: product.name,
          category: product.category || 'phones',
          variant: loggedVariant,
          color: loggedColor,
          type: 'purchase_in',
          delta: qty,
          previousQty,
          newQty,
          unitCost,
          reason: `Vendor Purchase ${poCode} (${po.vendorName})`,
          referenceType: 'vendor_purchase',
          referenceId: po._id,
          invoiceNumber: vendorInvoiceNumber || po.vendorInvoiceNumber || poCode,
          createdBy: admin._id,
          createdByName: admin.name ?? null,
        },
      ],
      { session }
    );
    onRollback(() => StockMovement.deleteOne({ _id: movement._id }));
  }

  if (vendorInvoiceNumber !== undefined && vendorInvoiceNumber !== null && vendorInvoiceNumber !== '') {
    po.vendorInvoiceNumber = vendorInvoiceNumber;
  }
  if (notes !== undefined && notes !== null && notes !== '') {
    po.notes = notes;
  }
  if (!po.receivedAt) po.receivedAt = now;

  recomputePoTotals(po);
  const allReceived = po.items.every((it) => it.receivedQty >= it.orderedQty);
  po.status = allReceived ? 'received' : 'partially_received';
  po.updatedBy = admin._id;

  await po.save({ session });
  onRollback(() =>
    VendorPurchase.replaceOne({ _id: po._id }, prevSnapshot)
  );

  if (receiptTotal > 0) {
    await Vendor.updateOne(
      { _id: po.vendorId },
      { $inc: { currentBalance: receiptTotal } },
      { session }
    );
    onRollback(() =>
      Vendor.updateOne({ _id: po.vendorId }, { $inc: { currentBalance: -receiptTotal } })
    );
  }

  return { po: po.toObject(), receiptTotal };
};

export const createVendorPurchase = async (input, admin) => {
  const result = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const vendor = await Vendor.findById(input.vendorId).session(session).lean();
    if (!vendor) throw ApiError.notFound('Vendor not found.');

    const productIds = [...new Set(input.items.map((it) => it.productId))];
    const products = await Product.find({ _id: { $in: productIds } }).session(session).lean();
    const productMap = new Map(products.map((p) => [p._id.toString(), p]));

    for (const line of input.items) {
      if (!productMap.has(line.productId)) {
        throw ApiError.notFound('One or more selected products were not found in the catalog.');
      }
      const lineImeis = (line.imeis ?? []).filter(Boolean);
      if (lineImeis.length > line.orderedQty) {
        const prod = productMap.get(line.productId);
        throw ApiError.unprocessable(
          `IMEI count (${lineImeis.length}) exceeds ordered qty (${line.orderedQty}) for ${prod?.name ?? 'product'}.`
        );
      }
    }

    const poNumber = await nextSequence(VENDOR_PURCHASE_SEQUENCE, session);

    const poItems = input.items.map((line) => {
      const prod = productMap.get(line.productId);
      const totals = computeTaxBreakdown(line.orderedQty, line.unitCost, line.gstRatePercent);
      return {
        productId: prod._id,
        productName: prod.name,
        category: prod.category || 'phones',
        variant: String(line.variant ?? '').trim(),
        color: String(line.color ?? '').trim(),
        hsn: prod.hsn ?? null,
        orderedQty: line.orderedQty,
        receivedQty: 0,
        remainingQty: 0,
        unitCost: roundMoney(line.unitCost),
        gstRatePercent: Number(line.gstRatePercent ?? 18),
        orderedSubtotal: totals.subtotal,
        orderedTaxAmount: totals.taxAmount,
        orderedTotal: totals.total,
        receivedSubtotal: 0,
        receivedTaxAmount: 0,
        receivedTotal: 0,
        imeis: [],
        receivedAt: null,
      };
    });

    const orderedSubtotal = roundMoney(poItems.reduce((s, it) => s + it.orderedSubtotal, 0));
    const orderedTaxAmount = roundMoney(poItems.reduce((s, it) => s + it.orderedTaxAmount, 0));
    const orderedTotal = roundMoney(poItems.reduce((s, it) => s + it.orderedTotal, 0));

    const [created] = await VendorPurchase.create(
      [
        {
          poNumber,
          vendorId: vendor._id,
          vendorCode: formatVendorCode(vendor.vendorNumber),
          vendorName: vendor.name,
          vendorMobile: vendor.mobile,
          vendorInvoiceNumber: input.vendorInvoiceNumber || null,
          purchaseDate: input.purchaseDate ?? new Date(),
          status: 'ordered',
          items: poItems,
          orderedSubtotal,
          orderedTaxAmount,
          orderedTotal,
          receivedSubtotal: 0,
          receivedTaxAmount: 0,
          receivedTotal: 0,
          notes: input.notes || null,
          createdBy: admin._id,
        },
      ],
      { session }
    );
    onRollback(() => VendorPurchase.deleteOne({ _id: created._id }));

    if (input.receiveNow) {
      const receiveItems = created.items.map((poItem, idx) => ({
        itemId: poItem._id.toString(),
        qty: input.items[idx].orderedQty,
        ...(input.items[idx].sellingPrice !== undefined
          ? { sellingPrice: input.items[idx].sellingPrice }
          : {}),
        ...(input.items[idx].showInApp !== undefined
          ? { showInApp: input.items[idx].showInApp }
          : {}),
        imeis: input.items[idx].imeis ?? [],
      }));
      const received = await receiveVendorPurchaseInCtx(
        created._id,
        {
          items: receiveItems,
          vendorInvoiceNumber: input.vendorInvoiceNumber,
          notes: input.notes,
        },
        admin,
        ctx
      );
      return received;
    }

    return { po: created.toObject(), receiptTotal: 0 };
  });

  logger.info(
    {
      vendorPurchaseId: result.po._id.toString(),
      poCode: formatPoCode(result.po.poNumber),
      status: result.po.status,
      receiveNow: Boolean(input.receiveNow),
      receiptTotal: result.receiptTotal,
      adminId: admin.id,
    },
    'Vendor purchase created'
  );

  return {
    purchaseOrder: serializeVendorPurchase(result.po),
    receiptTotal: result.receiptTotal,
  };
};

export const receiveVendorPurchase = async (id, input, admin) => {
  const result = await runAtomic(async (ctx) =>
    receiveVendorPurchaseInCtx(id, input, admin, ctx)
  );

  logger.info(
    {
      vendorPurchaseId: id,
      poCode: formatPoCode(result.po.poNumber),
      status: result.po.status,
      receiptTotal: result.receiptTotal,
      adminId: admin.id,
    },
    'Vendor purchase received'
  );

  return {
    purchaseOrder: serializeVendorPurchase(result.po),
    receiptTotal: result.receiptTotal,
  };
};

export const cancelVendorPurchase = async (id, { reason } = {}, admin) => {
  const updated = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const po = await VendorPurchase.findById(id).session(session);
    if (!po) throw ApiError.notFound('Purchase order not found.');
    if (po.status === 'cancelled') throw ApiError.conflict('Purchase order is already cancelled.');
    if (Number(po.receivedTotal) > 0 || po.items.some((it) => it.receivedQty > 0)) {
      throw ApiError.conflict(
        'Cannot cancel a purchase order after stock has been received.'
      );
    }

    po.status = 'cancelled';
    po.cancelledAt = new Date();
    po.cancelReason = reason || null;
    po.updatedBy = admin._id;
    await po.save({ session });
    onRollback(() =>
      VendorPurchase.updateOne(
        { _id: po._id },
        { $set: { status: 'ordered', cancelledAt: null, cancelReason: null } }
      )
    );
    return po.toObject();
  });

  logger.info(
    { vendorPurchaseId: id, poCode: formatPoCode(updated.poNumber), adminId: admin.id },
    'Vendor purchase cancelled'
  );

  return serializeVendorPurchase(updated);
};

// ---- Cost Allocation Engine (IMEI exact match + FIFO) -------------------

const variantMatchRank = (candVariant, candColor, reqVariant, reqColor) => {
  const cv = normText(candVariant);
  const cc = normText(candColor);
  const rv = normText(reqVariant);
  const rc = normText(reqColor);
  if (cv === rv && cc === rc) return 1;
  if (cv === rv && (!rc || !cc)) return 2;
  if (!cv && !cc) return 3;
  return 99;
};

/**
 * Allocates purchase batch cost for a sold product line across VendorPurchase batches.
 * Priority:
 *  1. Exact 15-digit IMEI match (when qty === 1 and IMEI is in stock in a received PO)
 *  2. FIFO across oldest received batch lines matching productId + variant/color
 *  3. Fallback to Product.costPrice (source: 'product_cost') or 0 (source: 'none')
 * Never throws for missing batch cost so counter billing and online checkout are never blocked.
 */
export const allocateCostForSale = async ({
  productId = null,
  productName = '',
  variant = '',
  color = '',
  imei = null,
  qty = 1,
  netRevenueExGst = 0,
  refType,
  refId,
  ctx,
}) => {
  const { session, onRollback } = ctx;
  const requestedQty = Math.max(1, Number(qty) || 1);
  const cleanImei = String(imei ?? '').trim();
  const costAllocations = [];
  let unallocated = requestedQty;
  const now = new Date();

  let productDoc = null;
  if (productId && mongoose.isValidObjectId(productId)) {
    productDoc = await Product.findById(productId).session(session).lean();
  }
  if (!productDoc && productName) {
    const nameKey = productKeyOf(productName);
    if (nameKey) productDoc = await Product.findOne({ nameKey }).session(session).lean();
  }

  // Step 1: Exact IMEI match (1-to-1) for single-unit serialized sales
  if (requestedQty === 1 && isImei15(cleanImei)) {
    const imeiPo = await VendorPurchase.findOne({
      status: { $in: ['partially_received', 'received'] },
      items: {
        $elemMatch: {
          remainingQty: { $gte: 1 },
          imeis: { $elemMatch: { imei: cleanImei, status: 'in_stock' } },
        },
      },
    })
      .session(session)
      .lean();

    if (imeiPo) {
      const matchedItem = imeiPo.items.find(
        (it) =>
          it.remainingQty >= 1 &&
          (it.imeis ?? []).some((em) => em.imei === cleanImei && em.status === 'in_stock')
      );
      if (matchedItem) {
        const updatedPo = await VendorPurchase.findOneAndUpdate(
          {
            _id: imeiPo._id,
            items: {
              $elemMatch: {
                _id: matchedItem._id,
                remainingQty: { $gte: 1 },
                imeis: { $elemMatch: { imei: cleanImei, status: 'in_stock' } },
              },
            },
          },
          {
            $inc: { 'items.$[it].remainingQty': -1 },
            $set: {
              'items.$[it].imeis.$[em].status': 'sold',
              'items.$[it].imeis.$[em].soldRefType': refType,
              'items.$[it].imeis.$[em].soldRefId': refId,
              'items.$[it].imeis.$[em].soldAt': now,
            },
          },
          {
            session,
            arrayFilters: [{ 'it._id': matchedItem._id }, { 'em.imei': cleanImei }],
            returnDocument: 'after',
          }
        ).lean();

        if (updatedPo) {
          onRollback(() =>
            VendorPurchase.updateOne(
              { _id: imeiPo._id },
              {
                $inc: { 'items.$[it].remainingQty': 1 },
                $set: {
                  'items.$[it].imeis.$[em].status': 'in_stock',
                  'items.$[it].imeis.$[em].soldRefType': null,
                  'items.$[it].imeis.$[em].soldRefId': null,
                  'items.$[it].imeis.$[em].soldAt': null,
                },
              },
              {
                arrayFilters: [{ 'it._id': matchedItem._id }, { 'em.imei': cleanImei }],
              }
            )
          );
          const unitCost = roundMoney(matchedItem.unitCost);
          costAllocations.push({
            vendorPurchaseId: imeiPo._id,
            poCode: formatPoCode(imeiPo.poNumber),
            vendorId: imeiPo.vendorId,
            itemId: matchedItem._id,
            imei: cleanImei,
            qty: 1,
            unitCost,
            totalCost: unitCost,
            source: 'imei',
          });
          unallocated = 0;
        }
      }
    }
  }

  // Step 2: FIFO batch allocation across received PO lines for this product
  if (unallocated > 0 && productDoc?._id) {
    const candidatePos = await VendorPurchase.find({
      status: { $in: ['partially_received', 'received'] },
      items: {
        $elemMatch: {
          productId: productDoc._id,
          remainingQty: { $gt: 0 },
        },
      },
    })
      .sort({ receivedAt: 1, createdAt: 1, _id: 1 })
      .session(session)
      .lean();

    const candidates = [];
    for (const po of candidatePos) {
      for (const item of po.items) {
        if (item.productId.toString() !== productDoc._id.toString()) continue;
        if ((Number(item.remainingQty) || 0) <= 0) continue;
        const rank = variantMatchRank(item.variant, item.color, variant, color);
        if (rank >= 99) continue;
        const inStockImeis = (item.imeis ?? []).filter((em) => em.status === 'in_stock').length;
        const untaggedQty = Math.max(0, (Number(item.remainingQty) || 0) - inStockImeis);
        const fifoTime = new Date(item.receivedAt || po.receivedAt || po.createdAt).getTime();
        candidates.push({ po, item, rank, untaggedQty, fifoTime });
      }
    }

    // Best variant match first, prefer untagged units when FIFO runs without IMEI, then oldest batch
    candidates.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      const aHasUntagged = a.untaggedQty > 0 ? 0 : 1;
      const bHasUntagged = b.untaggedQty > 0 ? 0 : 1;
      if (aHasUntagged !== bHasUntagged) return aHasUntagged - bHasUntagged;
      if (a.fifoTime !== b.fifoTime) return a.fifoTime - b.fifoTime;
      return a.po.poNumber - b.po.poNumber;
    });

    for (const cand of candidates) {
      if (unallocated <= 0) break;
      const maxFromCand = Number(cand.item.remainingQty) || 0;
      const take = Math.min(unallocated, maxFromCand);
      if (take <= 0) continue;

      const updatedPo = await VendorPurchase.findOneAndUpdate(
        {
          _id: cand.po._id,
          items: {
            $elemMatch: {
              _id: cand.item._id,
              remainingQty: { $gte: take },
            },
          },
        },
        { $inc: { 'items.$[it].remainingQty': -take } },
        {
          session,
          arrayFilters: [{ 'it._id': cand.item._id }],
          returnDocument: 'after',
        }
      ).lean();

      if (updatedPo) {
        onRollback(() =>
          VendorPurchase.updateOne(
            { _id: cand.po._id },
            { $inc: { 'items.$[it].remainingQty': take } },
            { arrayFilters: [{ 'it._id': cand.item._id }] }
          )
        );
        const unitCost = roundMoney(cand.item.unitCost);
        costAllocations.push({
          vendorPurchaseId: cand.po._id,
          poCode: formatPoCode(cand.po.poNumber),
          vendorId: cand.po.vendorId,
          itemId: cand.item._id,
          imei: null,
          qty: take,
          unitCost,
          totalCost: roundMoney(take * unitCost),
          source: 'fifo',
        });
        unallocated -= take;
      }
    }
  }

  // Step 3: Fallback so billing/checkout is never blocked
  if (unallocated > 0) {
    const fallbackCost = Number(productDoc?.costPrice) > 0 ? roundMoney(productDoc.costPrice) : 0;
    costAllocations.push({
      vendorPurchaseId: null,
      poCode: null,
      vendorId: null,
      itemId: null,
      imei: null,
      qty: unallocated,
      unitCost: fallbackCost,
      totalCost: roundMoney(unallocated * fallbackCost),
      source: fallbackCost > 0 ? 'product_cost' : 'none',
    });
  }

  const totalCost = roundMoney(costAllocations.reduce((s, a) => s + a.totalCost, 0));
  const grossProfit = roundMoney((Number(netRevenueExGst) || 0) - totalCost);

  return { costAllocations, totalCost, grossProfit };
};

/**
 * Restores PO remainingQty and resets sold IMEIs back to 'in_stock' on sale/order cancellation or deletion.
 */
export const restoreCostAllocations = async ({ costAllocations = [], ctx }) => {
  const { session, onRollback } = ctx;
  for (const alloc of costAllocations ?? []) {
    if (!alloc?.vendorPurchaseId || !alloc?.itemId) continue;
    const qty = Math.max(1, Number(alloc.qty) || 1);

    if (alloc.source === 'imei' && alloc.imei) {
      await VendorPurchase.updateOne(
        { _id: alloc.vendorPurchaseId },
        {
          $inc: { 'items.$[it].remainingQty': qty },
          $set: {
            'items.$[it].imeis.$[em].status': 'in_stock',
            'items.$[it].imeis.$[em].soldRefType': null,
            'items.$[it].imeis.$[em].soldRefId': null,
            'items.$[it].imeis.$[em].soldAt': null,
          },
        },
        {
          session,
          arrayFilters: [{ 'it._id': alloc.itemId }, { 'em.imei': alloc.imei }],
        }
      );
      onRollback(() =>
        VendorPurchase.updateOne(
          { _id: alloc.vendorPurchaseId },
          {
            $inc: { 'items.$[it].remainingQty': -qty },
            $set: {
              'items.$[it].imeis.$[em].status': 'sold',
            },
          },
          {
            arrayFilters: [{ 'it._id': alloc.itemId }, { 'em.imei': alloc.imei }],
          }
        )
      );
    } else if (alloc.source === 'fifo') {
      await VendorPurchase.updateOne(
        { _id: alloc.vendorPurchaseId },
        { $inc: { 'items.$[it].remainingQty': qty } },
        {
          session,
          arrayFilters: [{ 'it._id': alloc.itemId }],
        }
      );
      onRollback(() =>
        VendorPurchase.updateOne(
          { _id: alloc.vendorPurchaseId },
          { $inc: { 'items.$[it].remainingQty': -qty } },
          { arrayFilters: [{ 'it._id': alloc.itemId }] }
        )
      );
    }
  }
};

// ---- Queries & Profit Analytics -----------------------------------------

export const listVendorPurchases = async ({
  page = 1,
  limit = 20,
  status = 'all',
  vendorId,
  search,
} = {}) => {
  const filter = {};
  if (status && status !== 'all') filter.status = status;
  if (vendorId) filter.vendorId = vendorId;
  if (search) {
    const regex = containsRegex(search);
    const poNum = parsePoCode(search);
    filter.$or = [
      ...(poNum ? [{ poNumber: poNum }] : []),
      { vendorName: regex },
      { vendorCode: regex },
      { vendorInvoiceNumber: regex },
      { 'items.productName': regex },
      { 'items.imeis.imei': regex },
    ];
  }

  const { skip } = buildPagination({ page, limit });
  const [rows, total, counts] = await Promise.all([
    VendorPurchase.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    VendorPurchase.countDocuments(filter),
    VendorPurchase.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);

  const byStatus = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  byStatus.all = counts.reduce((sum, c) => sum + c.count, 0);

  return {
    ...paginated(rows.map(serializeVendorPurchase), { page, limit }, total),
    counts: byStatus,
  };
};

const computeChannelAnalyticsForPo = async (poObjectId) => {
  const poIdStr = poObjectId.toString();

  const [counterDocs, orderDocs] = await Promise.all([
    Purchase.find(
      {
        status: PURCHASE_STATUSES.PURCHASED,
        'costAllocations.vendorPurchaseId': poObjectId,
      },
      {
        invoiceNumber: 1,
        product: 1,
        pricing: 1,
        purchaseDate: 1,
        costAllocations: 1,
      }
    )
      .sort({ purchaseDate: -1 })
      .lean(),
    Order.find(
      {
        status: { $ne: 'cancelled' },
        'items.costAllocations.vendorPurchaseId': poObjectId,
      },
      {
        orderNumber: 1,
        items: 1,
        pricing: 1,
        createdAt: 1,
      }
    )
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const counterSales = { units: 0, revenueExGst: 0, revenueTotal: 0, cost: 0, profit: 0 };
  const ecommerceSales = { units: 0, revenueExGst: 0, revenueTotal: 0, cost: 0, profit: 0 };
  const salesLog = [];

  for (const p of counterDocs) {
    const matched = (p.costAllocations ?? []).filter(
      (a) => a.vendorPurchaseId && a.vendorPurchaseId.toString() === poIdStr
    );
    if (!matched.length) continue;
    const lineQty = Math.max(1, Number(p.product?.quantity) || 1);
    const allocQty = matched.reduce((s, a) => s + (Number(a.qty) || 0), 0);
    const allocCost = roundMoney(matched.reduce((s, a) => s + (Number(a.totalCost) || 0), 0));
    const share = Math.min(1, allocQty / lineQty);
    const revExGst = roundMoney((Number(p.pricing?.baseAmount) || 0) * share);
    const revTotal = roundMoney((Number(p.pricing?.finalAmount) || 0) * share);
    const profit = roundMoney(revExGst - allocCost);

    counterSales.units += allocQty;
    counterSales.revenueExGst = roundMoney(counterSales.revenueExGst + revExGst);
    counterSales.revenueTotal = roundMoney(counterSales.revenueTotal + revTotal);
    counterSales.cost = roundMoney(counterSales.cost + allocCost);
    counterSales.profit = roundMoney(counterSales.profit + profit);

    salesLog.push({
      channel: 'counter',
      refId: p._id.toString(),
      code: p.invoiceNumber,
      productName: p.product?.name ?? 'Product',
      qty: allocQty,
      revenueExGst: revExGst,
      cost: allocCost,
      profit,
      source: matched[0]?.source ?? 'fifo',
      imei: matched.find((m) => m.imei)?.imei ?? null,
      date: p.purchaseDate,
    });
  }

  for (const o of orderDocs) {
    const subtotal = Number(o.pricing?.subtotal) || 0;
    const orderBase = Number(o.pricing?.baseAmount) || 0;
    const orderFinal = Number(o.pricing?.finalAmount) || 0;
    const orderCode = formatOrderCode(o.orderNumber);

    for (const item of o.items ?? []) {
      const matched = (item.costAllocations ?? []).filter(
        (a) => a.vendorPurchaseId && a.vendorPurchaseId.toString() === poIdStr
      );
      if (!matched.length) continue;
      const itemQty = Math.max(1, Number(item.qty) || 1);
      const allocQty = matched.reduce((s, a) => s + (Number(a.qty) || 0), 0);
      const allocCost = roundMoney(matched.reduce((s, a) => s + (Number(a.totalCost) || 0), 0));
      const itemShare = subtotal > 0 ? (Number(item.lineTotal) || 0) / subtotal : 0;
      const qtyShare = Math.min(1, allocQty / itemQty);
      const revExGst = roundMoney(orderBase * itemShare * qtyShare);
      const revTotal = roundMoney(orderFinal * itemShare * qtyShare);
      const profit = roundMoney(revExGst - allocCost);

      ecommerceSales.units += allocQty;
      ecommerceSales.revenueExGst = roundMoney(ecommerceSales.revenueExGst + revExGst);
      ecommerceSales.revenueTotal = roundMoney(ecommerceSales.revenueTotal + revTotal);
      ecommerceSales.cost = roundMoney(ecommerceSales.cost + allocCost);
      ecommerceSales.profit = roundMoney(ecommerceSales.profit + profit);

      salesLog.push({
        channel: 'ecommerce',
        refId: o._id.toString(),
        code: orderCode,
        productName: item.name ?? 'Product',
        qty: allocQty,
        revenueExGst: revExGst,
        cost: allocCost,
        profit,
        source: matched[0]?.source ?? 'fifo',
        imei: null,
        date: o.createdAt,
      });
    }
  }

  salesLog.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const totalRevenueExGst = roundMoney(counterSales.revenueExGst + ecommerceSales.revenueExGst);
  const totalSoldCost = roundMoney(counterSales.cost + ecommerceSales.cost);
  const totalGrossProfit = roundMoney(counterSales.profit + ecommerceSales.profit);
  const marginPercent =
    totalRevenueExGst > 0 ? roundMoney((totalGrossProfit / totalRevenueExGst) * 100) : 0;

  return {
    counterSales,
    ecommerceSales,
    totalUnitsSold: counterSales.units + ecommerceSales.units,
    totalRevenueExGst,
    totalSoldCost,
    totalGrossProfit,
    marginPercent,
    salesLog: salesLog.slice(0, 100),
  };
};

export const getVendorPurchase = async (id) => {
  const po = await VendorPurchase.findById(id).lean();
  if (!po) throw ApiError.notFound('Purchase order not found.');

  const serialized = serializeVendorPurchase(po);
  const productIds = [...new Set(po.items.map((it) => it.productId.toString()))];
  const [analytics, products] = await Promise.all([
    computeChannelAnalyticsForPo(po._id),
    productIds.length
      ? Product.find(
          { _id: { $in: productIds } },
          { sellingPrice: 1, mrp: 1, showInApp: 1, stockQty: 1, variantPricing: 1 }
        ).lean()
      : [],
  ]);
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));
  serialized.items = serialized.items.map((it) => {
    const prod = productMap.get(it.productId);
    if (!prod) return { ...it, catalogInfo: null };
    const hasVariantPricing = (prod.variantPricing?.length ?? 0) > 0;
    const vpIdx = findMatchingVariantIndex(prod, it.variant, it.color);
    const matchedVp = vpIdx >= 0 ? prod.variantPricing[vpIdx] : null;
    const sellingPrice =
      matchedVp?.price !== undefined && matchedVp?.price !== null
        ? roundMoney(matchedVp.price)
        : prod.sellingPrice !== null && prod.sellingPrice !== undefined
          ? roundMoney(prod.sellingPrice)
          : null;
    const mrp =
      matchedVp?.mrp !== undefined && matchedVp?.mrp !== null
        ? roundMoney(matchedVp.mrp)
        : prod.mrp !== null && prod.mrp !== undefined
          ? roundMoney(prod.mrp)
          : null;
    return {
      ...it,
      catalogInfo: {
        sellingPrice,
        mrp,
        showInApp: Boolean(prod.showInApp),
        hasVariantPricing,
        variantMatched: !hasVariantPricing || vpIdx >= 0,
        stockQty: matchedVp ? Number(matchedVp.stockQty) || 0 : effectiveStockOf(prod),
      },
    };
  });

  return {
    purchaseOrder: serialized,
    analytics: {
      totalUnitsReceived: serialized.receivedUnits,
      totalUnitsRemaining: serialized.remainingUnits,
      remainingStockValue: serialized.remainingStockValue,
      ...analytics,
    },
  };
};

export const getVendorPurchaseSummary = async () => {
  const [allPos, counterDocs, orderDocs] = await Promise.all([
    VendorPurchase.find({}, { status: 1, items: 1, receivedSubtotal: 1, receivedTotal: 1 }).lean(),
    Purchase.find(
      {
        status: PURCHASE_STATUSES.PURCHASED,
        'costAllocations.vendorPurchaseId': { $ne: null },
      },
      { product: 1, pricing: 1, costAllocations: 1 }
    ).lean(),
    Order.find(
      {
        status: { $ne: 'cancelled' },
        'items.costAllocations.vendorPurchaseId': { $ne: null },
      },
      { items: 1, pricing: 1 }
    ).lean(),
  ]);

  let openPoCount = 0;
  let orderedCount = 0;
  let partiallyReceivedCount = 0;
  let receivedCount = 0;
  let cancelledCount = 0;
  let pendingReceiptUnits = 0;
  let totalReceivedSpend = 0;
  let totalReceivedSubtotal = 0;
  let totalRemainingStockValue = 0;

  for (const po of allPos) {
    if (po.status === 'ordered') {
      orderedCount += 1;
      openPoCount += 1;
    } else if (po.status === 'partially_received') {
      partiallyReceivedCount += 1;
      openPoCount += 1;
    } else if (po.status === 'received') {
      receivedCount += 1;
    } else if (po.status === 'cancelled') {
      cancelledCount += 1;
    }

    if (po.status !== 'cancelled') {
      totalReceivedSpend = roundMoney(totalReceivedSpend + (Number(po.receivedTotal) || 0));
      totalReceivedSubtotal = roundMoney(totalReceivedSubtotal + (Number(po.receivedSubtotal) || 0));
      for (const it of po.items ?? []) {
        pendingReceiptUnits += Math.max(0, (Number(it.orderedQty) || 0) - (Number(it.receivedQty) || 0));
        totalRemainingStockValue = roundMoney(
          totalRemainingStockValue + (Number(it.remainingQty) || 0) * (Number(it.unitCost) || 0)
        );
      }
    }
  }

  const counterSales = { units: 0, revenueExGst: 0, cost: 0, profit: 0 };
  for (const p of counterDocs) {
    const matched = (p.costAllocations ?? []).filter((a) => a.vendorPurchaseId);
    if (!matched.length) continue;
    const lineQty = Math.max(1, Number(p.product?.quantity) || 1);
    const allocQty = matched.reduce((s, a) => s + (Number(a.qty) || 0), 0);
    const allocCost = roundMoney(matched.reduce((s, a) => s + (Number(a.totalCost) || 0), 0));
    const share = Math.min(1, allocQty / lineQty);
    const revExGst = roundMoney((Number(p.pricing?.baseAmount) || 0) * share);
    counterSales.units += allocQty;
    counterSales.revenueExGst = roundMoney(counterSales.revenueExGst + revExGst);
    counterSales.cost = roundMoney(counterSales.cost + allocCost);
    counterSales.profit = roundMoney(counterSales.profit + (revExGst - allocCost));
  }

  const ecommerceSales = { units: 0, revenueExGst: 0, cost: 0, profit: 0 };
  for (const o of orderDocs) {
    const subtotal = Number(o.pricing?.subtotal) || 0;
    const orderBase = Number(o.pricing?.baseAmount) || 0;
    for (const item of o.items ?? []) {
      const matched = (item.costAllocations ?? []).filter((a) => a.vendorPurchaseId);
      if (!matched.length) continue;
      const itemQty = Math.max(1, Number(item.qty) || 1);
      const allocQty = matched.reduce((s, a) => s + (Number(a.qty) || 0), 0);
      const allocCost = roundMoney(matched.reduce((s, a) => s + (Number(a.totalCost) || 0), 0));
      const itemShare = subtotal > 0 ? (Number(item.lineTotal) || 0) / subtotal : 0;
      const qtyShare = Math.min(1, allocQty / itemQty);
      const revExGst = roundMoney(orderBase * itemShare * qtyShare);
      ecommerceSales.units += allocQty;
      ecommerceSales.revenueExGst = roundMoney(ecommerceSales.revenueExGst + revExGst);
      ecommerceSales.cost = roundMoney(ecommerceSales.cost + allocCost);
      ecommerceSales.profit = roundMoney(ecommerceSales.profit + (revExGst - allocCost));
    }
  }

  const totalRevenueExGst = roundMoney(counterSales.revenueExGst + ecommerceSales.revenueExGst);
  const totalGrossProfit = roundMoney(counterSales.profit + ecommerceSales.profit);
  const marginPercent =
    totalRevenueExGst > 0 ? roundMoney((totalGrossProfit / totalRevenueExGst) * 100) : 0;

  return {
    totalPoCount: allPos.length,
    openPoCount,
    orderedCount,
    partiallyReceivedCount,
    receivedCount,
    cancelledCount,
    pendingReceiptUnits,
    totalReceivedSpend,
    totalReceivedSubtotal,
    totalRemainingStockValue,
    counterSales,
    ecommerceSales,
    totalRevenueExGst,
    totalGrossProfit,
    marginPercent,
  };
};
