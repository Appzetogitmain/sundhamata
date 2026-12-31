import { Inquiry, Purchase, RefurbishedPhone, Vendor, nextSequence } from '../models/index.js';
import {
  CHECKLIST_KEYS,
  REFURBISHED_IMAGE_SLOTS,
  REFURBISHED_SEQUENCE,
  formatRefurbishedCode,
  parseRefurbishedCode,
} from '../models/RefurbishedPhone.js';
import { formatVendorCode } from '../models/Vendor.js';
import { deleteRefurbishedImageFiles } from './refurbishedImage.service.js';
import { rememberVariants } from './variant.service.js';
import { rememberBrandAndModels } from './category.service.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';
import { buildSparePartsWhatsAppMessage, buildWhatsAppUrl } from '../utils/whatsapp.js';
import { syncBatchFromSourceReceive } from './partsBatch.service.js';

const roundMoney = (v) => Math.round((Number(v) || 0) * 100) / 100;

const STATUS_LABELS = Object.freeze({
  qc_pending: 'QC Pending',
  refurbishing: 'Refurbishing',
  in_stock: 'In Stock',
  reserved: 'Reserved (Online Order)',
  sold: 'Sold',
  returned: 'Returned',
  scrap: 'Scrap',
});

const CHECKLIST_LABELS = Object.freeze({
  screen: 'Screen & Touch',
  battery: 'Battery',
  camera: 'Front & Rear Camera',
  speakerMic: 'Speaker & Mic',
  biometrics: 'FaceID / Fingerprint',
  chargingPort: 'Charging Port',
  networkSim: 'Network & SIM',
  body: 'Body & Frame',
});

const getIncompleteChecklistLabels = (checklist) =>
  CHECKLIST_KEYS
    .filter((key) => checklist?.[key]?.status !== 'pass')
    .map((key) => CHECKLIST_LABELS[key] ?? key);

const assertAllChecksPassedForInStock = (checklist) => {
  const remaining = getIncompleteChecklistLabels(checklist);
  if (remaining.length > 0) {
    throw ApiError.unprocessable(
      `All quality checks must be marked Pass before setting status to In Stock. Remaining: ${remaining.join(', ')}.`,
      [{ field: 'checklist', message: `Pending/failed checks: ${remaining.join(', ')}` }]
    );
  }
};

const serializePartRequest = (r) => ({
  id: r._id?.toString() ?? null,
  vendorId: r.vendorId?.toString() ?? null,
  vendorCode: r.vendorCode ?? null,
  vendorName: r.vendorName,
  vendorMobile: r.vendorMobile,
  parts: (r.parts ?? []).map((p) => ({
    partId: p.partId?.toString() ?? null,
    name: p.name,
    qty: p.qty,
  })),
  receivedPartIds: (r.receivedPartIds ?? []).map((id) => id.toString()),
  status: r.status ?? 'requested',
  totalVendorAmount: roundMoney(r.totalVendorAmount ?? 0),
  note: r.note ?? null,
  requestedAt: r.requestedAt ?? null,
  receivedAt: r.receivedAt ?? null,
});

const computeRefurbCosts = (incoming = [], existing = []) => {
  const existingById = new Map(existing.map((c) => [c._id?.toString(), c]));
  return incoming.map((c) => {
    const prev = c.id ? existingById.get(String(c.id)) : null;
    const qty = Number(c.qty ?? prev?.qty) || 1;
    const source = c.source ?? prev?.source ?? 'self';
    let status = c.status ?? prev?.status ?? (source === 'vendor' ? 'pending' : 'self');
    if (source === 'self') status = 'self';
    if (source === 'vendor' && status === 'self') status = 'pending';

    const amount = source === 'vendor' && (status === 'pending' || status === 'requested')
      ? 0
      : roundMoney(c.amount ?? prev?.amount ?? 0);
    const vendorCost = source === 'self'
      ? 0
      : roundMoney(c.vendorCost ?? prev?.vendorCost ?? 0);

    return {
      ...(prev?._id ? { _id: prev._id } : {}),
      label: String(c.label).trim(),
      qty,
      amount,
      vendorCost,
      vendorAmount: roundMoney(qty * vendorCost),
      source,
      status,
      vendorId: source === 'vendor' && status !== 'pending' ? prev?.vendorId ?? null : null,
      vendorName: source === 'vendor' && status !== 'pending' ? prev?.vendorName ?? null : null,
      vendorMobile: source === 'vendor' && status !== 'pending' ? prev?.vendorMobile ?? null : null,
      requestedAt: source === 'vendor' && status !== 'pending' ? prev?.requestedAt ?? null : null,
      receivedAt: source === 'vendor' && status === 'received' ? prev?.receivedAt ?? null : null,
      note: c.note ?? prev?.note ?? null,
      at: prev?.at ?? new Date(),
    };
  });
};

const computePricing = (pricing = {}, soldPrice = null) => {
  const buyInPrice = roundMoney(pricing.buyInPrice ?? 0);
  const refurbCosts = (pricing.refurbCosts ?? []).map((c) => ({
    id: c._id?.toString() ?? null,
    label: String(c.label).trim(),
    qty: Number(c.qty) || 1,
    amount: roundMoney(c.amount),
    vendorCost: roundMoney(c.vendorCost ?? 0),
    vendorAmount: roundMoney(c.vendorAmount ?? 0),
    source: c.source ?? 'self',
    status: c.status ?? 'self',
    vendorId: c.vendorId ? c.vendorId.toString() : null,
    vendorName: c.vendorName ?? null,
    vendorMobile: c.vendorMobile ?? null,
    requestedAt: c.requestedAt ?? null,
    receivedAt: c.receivedAt ?? null,
    note: c.note ?? null,
    at: c.at ?? new Date(),
  }));
  const refurbTotal = roundMoney(refurbCosts.reduce((sum, c) => sum + c.amount, 0));
  const totalCost = roundMoney(buyInPrice + refurbTotal);
  const sellingPrice = roundMoney(pricing.sellingPrice ?? 0);
  const mrp = pricing.mrp != null ? roundMoney(pricing.mrp) : null;
  const expectedProfit = roundMoney(sellingPrice - totalCost);
  const actualProfit = soldPrice != null ? roundMoney(soldPrice - totalCost) : null;
  return { buyInPrice, refurbCosts, refurbTotal, totalCost, sellingPrice, mrp, expectedProfit, actualProfit };
};

export const serializeRefurbished = (u) => {
  const p = computePricing(u.pricing, u.soldPrice);
  const checklist = {};
  for (const key of CHECKLIST_KEYS) {
    checklist[key] = {
      status: u.checklist?.[key]?.status ?? 'pending',
      note: u.checklist?.[key]?.note ?? null,
    };
  }
  return {
    id: u._id.toString(),
    unitCode: formatRefurbishedCode(u.unitNumber),
    unitNumber: u.unitNumber,
    brand: u.brand,
    model: u.model,
    variant: u.variant ?? null,
    color: u.color ?? null,
    imei: u.imei,
    serialNumber: u.serialNumber ?? null,
    grade: u.grade,
    batteryHealth: u.batteryHealth ?? null,
    conditionNotes: u.conditionNotes ?? null,
    accessories: u.accessories ?? [],
    warrantyMonths: u.warrantyMonths ?? 0,
    checklist,
    source: {
      type: u.source?.type ?? 'customer_buyback',
      sellerName: u.source?.sellerName ?? null,
      sellerMobile: u.source?.sellerMobile ?? null,
      buyDate: u.source?.buyDate ?? null,
      referenceNote: u.source?.referenceNote ?? null,
      payoutMode: u.source?.payoutMode ?? null,
      exchangePurchaseId: u.source?.exchangePurchaseId ? u.source.exchangePurchaseId.toString() : null,
      exchangeInvoiceNumber: u.source?.exchangeInvoiceNumber ?? null,
      exchangeIdProofNote: u.source?.exchangeIdProofNote ?? null,
      inquiryId: u.source?.inquiryId ? u.source.inquiryId.toString() : null,
    },
    pricing: p,
    showInApp: u.showInApp !== false,
    partRequests: (u.partRequests ?? []).map(serializePartRequest),
    status: u.status,
    statusLabel: STATUS_LABELS[u.status] ?? u.status,
    notes: u.notes ?? null,
    images: Object.fromEntries(
      REFURBISHED_IMAGE_SLOTS.map((slot) => {
        const img = u.images?.[slot];
        return [
          slot,
          img?.key
            ? {
                key: img.key,
                path: `/refurbished-images/${img.key}`,
                contentType: img.contentType,
                size: img.size,
                uploadedAt: img.uploadedAt,
              }
            : null,
        ];
      })
    ),
    sale: {
      purchaseId: u.purchaseId ? u.purchaseId.toString() : null,
      invoiceNumber: u.invoiceNumber ?? null,
      soldAt: u.soldAt ?? null,
      soldPrice: u.soldPrice ?? null,
      isSold: Boolean(u.purchaseId),
    },
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
};

export const createRefurbished = async (input, admin) => {
  const initialStatus = input.status ?? 'qc_pending';
  if (initialStatus === 'in_stock') {
    throw ApiError.unprocessable(
      'All quality checks must be marked Pass before setting status to In Stock. Create the unit as QC Pending or Refurbishing first.',
      [{ field: 'status', message: 'Complete quality checks before marking In Stock' }]
    );
  }
  const unitNumber = await nextSequence(REFURBISHED_SEQUENCE);
  const refurbCosts = computeRefurbCosts(input.pricing?.refurbCosts ?? []);

  try {
    const doc = await RefurbishedPhone.create({
      unitNumber,
      brand: input.brand,
      model: input.model,
      variant: input.variant ?? null,
      color: input.color ?? null,
      imei: input.imei,
      serialNumber: input.serialNumber ?? null,
      grade: input.grade,
      batteryHealth: input.batteryHealth ?? null,
      conditionNotes: input.conditionNotes ?? null,
      accessories: input.accessories ?? [],
      warrantyMonths: input.warrantyMonths ?? 3,
      source: {
        type: input.source?.type ?? 'customer_buyback',
        sellerName: input.source?.sellerName ?? null,
        sellerMobile: input.source?.sellerMobile ?? null,
        buyDate: input.source?.buyDate ?? new Date(),
        referenceNote: input.source?.referenceNote ?? null,
        payoutMode: input.source?.payoutMode ?? null,
        exchangeIdProofNote: input.source?.exchangeIdProofNote ?? null,
      },
      pricing: {
        buyInPrice: roundMoney(input.pricing.buyInPrice),
        refurbCosts,
        sellingPrice: roundMoney(input.pricing.sellingPrice ?? 0),
        mrp: input.pricing.mrp != null ? roundMoney(input.pricing.mrp) : null,
      },
      showInApp: input.showInApp ?? true,
      status: input.status ?? 'qc_pending',
      notes: input.notes ?? null,
      createdBy: admin._id,
      updatedBy: admin._id,
    });
    await rememberVariants([doc.variant]);
    await rememberBrandAndModels([{ category: 'mobile', brand: doc.brand, model: doc.model }]);
    return serializeRefurbished(doc.toObject());
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.imei) {
      throw ApiError.conflict('A refurbished phone with this IMEI already exists');
    }
    throw err;
  }
};

export const listRefurbished = async ({ page = 1, limit = 20, search, status = 'all', grade = 'all', source = 'all' }) => {
  const filter = {};
  if (status !== 'all') filter.status = status;
  if (grade !== 'all') filter.grade = grade;
  if (source !== 'all') filter['source.type'] = source;
  if (search) {
    const regex = containsRegex(search);
    const unitNumber = parseRefurbishedCode(search);
    filter.$or = [
      ...(unitNumber ? [{ unitNumber }] : []),
      { brand: regex },
      { model: regex },
      { imei: regex },
      { 'source.sellerName': regex },
      { 'source.sellerMobile': regex },
      { 'source.exchangeInvoiceNumber': regex },
      { invoiceNumber: regex },
    ];
  }

  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const { skip } = buildPagination({ page, limit });
  const [items, total, counts, inStockDocs, soldDocs, sourceTotals] = await Promise.all([
    RefurbishedPhone.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    RefurbishedPhone.countDocuments(filter),
    RefurbishedPhone.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    RefurbishedPhone.find({ status: 'in_stock' }, { pricing: 1 }).lean(),
    RefurbishedPhone.find({ status: 'sold', soldAt: { $gte: startOfMonth } }, { pricing: 1, soldPrice: 1 }).lean(),
    RefurbishedPhone.aggregate([
      {
        $group: {
          _id: '$source.type',
          count: { $sum: 1 },
          totalBuyIn: { $sum: '$pricing.buyInPrice' },
        },
      },
    ]),
  ]);

  const byStatus = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  byStatus.all = counts.reduce((sum, c) => sum + c.count, 0);

  const bySource = Object.fromEntries(sourceTotals.map((s) => [s._id, s.count]));
  const totalBySource = Object.fromEntries(sourceTotals.map((s) => [s._id, roundMoney(s.totalBuyIn)]));

  const stockValue = roundMoney(inStockDocs.reduce((sum, d) => sum + computePricing(d.pricing).totalCost, 0));
  const soldThisMonth = soldDocs.length;
  const profitThisMonth = roundMoney(
    soldDocs.reduce((sum, d) => sum + (computePricing(d.pricing, d.soldPrice).actualProfit ?? 0), 0)
  );

  return {
    ...paginated(items.map(serializeRefurbished), { page, limit }, total),
    counts: byStatus,
    sourceCounts: bySource,
    summary: {
      stockValue,
      soldThisMonth,
      profitThisMonth,
      buybackTotal: totalBySource.customer_buyback ?? 0,
      exchangeCreditTotal: totalBySource.exchange ?? 0,
    },
  };
};

export const getRefurbished = async (id) => {
  const unit = await RefurbishedPhone.findById(id).lean();
  if (!unit) throw ApiError.notFound('Refurbished phone not found');
  return serializeRefurbished(unit);
};

export const updateRefurbished = async (id, patch, admin) => {
  const unit = await RefurbishedPhone.findById(id);
  if (!unit) throw ApiError.notFound('Refurbished phone not found');
  if (unit.status === 'sold' && patch.status && patch.status !== 'sold') {
    throw ApiError.conflict('Sold phones cannot change status unless their bill is deleted');
  }

  for (const field of ['brand', 'model', 'variant', 'color', 'imei', 'serialNumber', 'grade', 'batteryHealth', 'conditionNotes', 'accessories', 'warrantyMonths', 'notes']) {
    if (patch[field] !== undefined) unit[field] = patch[field];
  }
  if (patch.status !== undefined && unit.status !== 'sold') unit.status = patch.status;
  if (patch.checklist) {
    for (const key of CHECKLIST_KEYS) {
      if (patch.checklist[key]) {
        unit.checklist[key] = {
          status: patch.checklist[key].status,
          note: patch.checklist[key].note ?? null,
        };
      }
    }
  }
  if (unit.status === 'in_stock' && (patch.status === 'in_stock' || patch.checklist)) {
    assertAllChecksPassedForInStock(unit.checklist);
  }
  if (patch.source) {
    for (const [k, v] of Object.entries(patch.source)) {
      if (v !== undefined) unit.source[k] = v;
    }
  }
  if (patch.showInApp !== undefined) unit.showInApp = patch.showInApp;
  if (patch.pricing) {
    if (patch.pricing.buyInPrice !== undefined) unit.pricing.buyInPrice = roundMoney(patch.pricing.buyInPrice);
    if (patch.pricing.sellingPrice !== undefined) unit.pricing.sellingPrice = roundMoney(patch.pricing.sellingPrice);
    if (patch.pricing.mrp !== undefined) {
      unit.pricing.mrp = patch.pricing.mrp != null ? roundMoney(patch.pricing.mrp) : null;
    }
    if (patch.pricing.refurbCosts !== undefined) {
      unit.pricing.refurbCosts = computeRefurbCosts(patch.pricing.refurbCosts, unit.pricing.refurbCosts ?? []);
    }
  }
  unit.updatedBy = admin._id;

  try {
    await unit.save();
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.imei) {
      throw ApiError.conflict('A refurbished phone with this IMEI already exists');
    }
    throw err;
  }
  if (patch.variant !== undefined) await rememberVariants([unit.variant]);
  if (patch.brand !== undefined || patch.model !== undefined) {
    await rememberBrandAndModels([{ category: 'mobile', brand: unit.brand, model: unit.model }]);
  }
  return serializeRefurbished(unit.toObject());
};

export const deleteRefurbished = async (id) => {
  const unit = await RefurbishedPhone.findById(id).lean();
  if (!unit) throw ApiError.notFound('Refurbished phone not found');
  if (unit.purchaseId || unit.status === 'sold') {
    throw ApiError.conflict('Cannot delete a refurbished phone that has already been sold');
  }
  if (unit.source?.exchangePurchaseId) {
    const activeSale = await Purchase.exists({
      _id: unit.source.exchangePurchaseId,
      status: 'Purchased',
    });
    if (activeSale) {
      throw ApiError.conflict(
        `Cannot delete ${formatRefurbishedCode(unit.unitNumber)}: it is linked to active exchange sale ${unit.source.exchangeInvoiceNumber || ''}. Cancel or delete that sale first.`
      );
    }
  }
  await RefurbishedPhone.deleteOne({ _id: unit._id });
  const fileIds = REFURBISHED_IMAGE_SLOTS.map((s) => unit.images?.[s]?.fileId).filter(Boolean);
  if (fileIds.length) await deleteRefurbishedImageFiles(fileIds);
  return { deleted: true, unitCode: formatRefurbishedCode(unit.unitNumber) };
};

export const requestRefurbishedParts = async (id, { vendorId, partIds, note }, admin) => {
  const [unit, vendor] = await Promise.all([
    RefurbishedPhone.findById(id),
    Vendor.findById(vendorId).lean(),
  ]);
  if (!unit) throw ApiError.notFound('Refurbished phone not found');
  if (!vendor) throw ApiError.notFound('Vendor not found');
  if (unit.status === 'sold') {
    throw ApiError.conflict('Cannot request parts for a sold refurbished phone.');
  }

  const idSet = new Set(partIds.map(String));
  const selected = [];
  const now = new Date();

  for (const part of unit.pricing.refurbCosts) {
    const pid = part._id?.toString();
    if (!idSet.has(pid)) continue;
    if (part.status === 'received') {
      throw ApiError.conflict(`Part "${part.label}" has already been received.`);
    }
    part.source = 'vendor';
    part.status = 'requested';
    part.vendorId = vendor._id;
    part.vendorName = vendor.name;
    part.vendorMobile = vendor.mobile;
    part.requestedAt = now;
    selected.push({ partId: part._id, name: part.label, qty: part.qty || 1 });
  }

  if (selected.length === 0) {
    throw ApiError.unprocessable('No valid pending spare parts were selected.');
  }

  unit.partRequests.push({
    vendorId: vendor._id,
    vendorCode: formatVendorCode(vendor.vendorNumber),
    vendorName: vendor.name,
    vendorMobile: vendor.mobile,
    parts: selected,
    receivedPartIds: [],
    status: 'requested',
    totalVendorAmount: 0,
    note: note ?? null,
    requestedAt: now,
    requestedBy: admin._id,
  });
  unit.updatedBy = admin._id;
  await unit.save();

  const unitCode = formatRefurbishedCode(unit.unitNumber);
  const deviceLabel = [unit.brand, unit.model, unit.variant].filter(Boolean).join(' ').trim() || 'Refurbished Phone';
  const message = buildSparePartsWhatsAppMessage({
    vendorName: vendor.contactPerson || vendor.name,
    refCode: unitCode,
    deviceLabel,
    parts: selected,
    note: note ?? null,
  });
  const whatsappUrl = buildWhatsAppUrl(vendor.mobile, message);

  return {
    unit: serializeRefurbished(unit.toObject()),
    request: serializePartRequest(unit.partRequests[unit.partRequests.length - 1]),
    whatsappMessage: message,
    whatsappUrl,
  };
};

export const receiveRefurbishedParts = async (id, { requestId, items }, admin) => {
  const unit = await RefurbishedPhone.findById(id);
  if (!unit) throw ApiError.notFound('Refurbished phone not found');

  const reqEntry = unit.partRequests.id(requestId);
  if (!reqEntry) throw ApiError.notFound('Spare parts request not found');
  if (reqEntry.status !== 'requested') {
    throw ApiError.conflict('This spare parts request has already been processed.');
  }

  const itemMap = new Map(items.map((it) => [String(it.partId), it]));
  const requestedIds = new Set(reqEntry.parts.map((p) => p.partId.toString()));
  const now = new Date();
  let totalVendorAmount = 0;
  const receivedIds = [];

  for (const part of unit.pricing.refurbCosts) {
    const pid = part._id?.toString();
    if (!requestedIds.has(pid)) continue;

    const checked = itemMap.get(pid);
    if (checked) {
      const qty = Number(part.qty) || 1;
      const vendorCost = roundMoney(checked.vendorCost);
      const vendorAmount = roundMoney(qty * vendorCost);
      const customerUnitPrice =
        checked.customerPrice !== undefined ? roundMoney(checked.customerPrice) : vendorCost;

      part.status = 'received';
      part.vendorCost = vendorCost;
      part.vendorAmount = vendorAmount;
      part.amount = roundMoney(qty * customerUnitPrice);
      part.receivedAt = now;
      totalVendorAmount = roundMoney(totalVendorAmount + vendorAmount);
      receivedIds.push(part._id);
    } else {
      // Unchecked part: reset back to pending so it can be requested from another vendor
      part.status = 'pending';
      part.vendorId = null;
      part.vendorName = null;
      part.vendorMobile = null;
      part.requestedAt = null;
    }
  }

  reqEntry.receivedPartIds = receivedIds;
  reqEntry.totalVendorAmount = totalVendorAmount;
  reqEntry.receivedAt = now;
  reqEntry.receivedBy = admin._id;
  reqEntry.status =
    receivedIds.length === 0
      ? 'partial'
      : receivedIds.length === reqEntry.parts.length
      ? 'received'
      : 'partial';

  unit.updatedBy = admin._id;
  await unit.save();

  if (totalVendorAmount > 0) {
    await Vendor.updateOne(
      { _id: reqEntry.vendorId },
      { $inc: { currentBalance: totalVendorAmount } }
    );
  }

  if (reqEntry.batchId) {
    const syncUpdates = reqEntry.parts.map((rp) => {
      const checked = itemMap.get(rp.partId.toString());
      if (!checked) return { partId: rp.partId, received: false };
      const qty = Number(rp.qty) || 1;
      const vendorCost = roundMoney(checked.vendorCost);
      const customerPrice =
        checked.customerPrice !== undefined ? roundMoney(checked.customerPrice) : vendorCost;
      return {
        partId: rp.partId,
        received: true,
        vendorCost,
        vendorAmount: roundMoney(qty * vendorCost),
        customerPrice,
      };
    });
    await syncBatchFromSourceReceive({
      batchId: reqEntry.batchId,
      sourceType: 'refurbished',
      sourceId: unit._id,
      updates: syncUpdates,
      addedVendorAmount: totalVendorAmount,
      adminId: admin._id,
    });
  }

  return {
    unit: serializeRefurbished(unit.toObject()),
    receivedCount: receivedIds.length,
    unreceivedCount: reqEntry.parts.length - receivedIds.length,
    addedToVendorBalance: totalVendorAmount,
  };
};

/** Atomic helper called from purchase.service.js when selling a refurbished phone. */
export const linkRefurbishedToPurchase = async ({ refurbishedPhoneId, purchaseId, invoiceNumber, soldPrice, ctx }) => {
  const { session, onRollback } = ctx;
  const unit = await RefurbishedPhone.findById(refurbishedPhoneId).session(session);
  if (!unit) throw ApiError.notFound('Refurbished phone not found');
  if (unit.purchaseId || unit.status === 'sold') {
    throw ApiError.conflict(`Refurbished unit ${formatRefurbishedCode(unit.unitNumber)} is already sold (${unit.invoiceNumber}).`);
  }
  const previous = {
    status: unit.status,
    purchaseId: unit.purchaseId,
    invoiceNumber: unit.invoiceNumber,
    soldAt: unit.soldAt,
    soldPrice: unit.soldPrice,
  };
  unit.status = 'sold';
  unit.purchaseId = purchaseId;
  unit.invoiceNumber = invoiceNumber;
  unit.soldAt = new Date();
  unit.soldPrice = roundMoney(soldPrice);
  await unit.save({ session });
  onRollback(() => RefurbishedPhone.updateOne({ _id: unit._id }, { $set: previous }));
  return {
    unitCode: formatRefurbishedCode(unit.unitNumber),
    grade: unit.grade,
    batteryHealth: unit.batteryHealth ?? null,
  };
};

/** Revert refurbished phone to in_stock when its Sales bill is permanently deleted. */
export const unlinkRefurbishedPurchase = async ({ purchaseIds, ctx }) => {
  const { session } = ctx;
  await RefurbishedPhone.updateMany(
    { purchaseId: { $in: purchaseIds } },
    { $set: { status: 'in_stock', purchaseId: null, invoiceNumber: null, soldAt: null, soldPrice: null } },
    { session }
  );
};

/**
 * Atomic helper called from purchase.service.js when recording an Exchange sale.
 * Creates a RefurbishedPhone in qc_pending with source.type = 'exchange', linked
 * to the originating trade-in bill (distinct from resale purchaseId).
 */
export const createExchangeUnitFromPurchase = async ({
  exchange,
  customer,
  purchaseId,
  invoiceNumber,
  billTotal,
  admin,
  ctx,
}) => {
  const { session, onRollback } = ctx;
  const exchangeValue = roundMoney(exchange.exchangeValue);
  if (exchangeValue > billTotal) {
    throw ApiError.unprocessable(
      'Exchange value cannot exceed the bill total. Use Customer Buyback if paying the customer back.',
      [{ field: 'exchange.exchangeValue', message: 'Exchange value cannot exceed the bill total' }]
    );
  }

  const existingImei = await RefurbishedPhone.findOne({ imei: exchange.imei }, { unitNumber: 1 })
    .session(session)
    .lean();
  if (existingImei) {
    throw ApiError.conflict(
      `An old phone with IMEI ${exchange.imei} already exists (${formatRefurbishedCode(existingImei.unitNumber)}).`
    );
  }

  if (exchange.inquiryId) {
    const inq = await Inquiry.findById(exchange.inquiryId).session(session).lean();
    if (!inq) throw ApiError.notFound('Linked exchange inquiry not found');
    if (inq.category !== 'mobile' || !inq.exchange) {
      throw ApiError.unprocessable('Linked inquiry is not an exchange inquiry');
    }
    if (inq.status === 'new') {
      await Inquiry.updateOne(
        { _id: inq._id },
        { $set: { status: 'contacted', updatedBy: admin._id } },
        { session }
      );
      onRollback(() => Inquiry.updateOne({ _id: inq._id }, { $set: { status: 'new' } }));
    }
  }

  const unitNumber = await nextSequence(REFURBISHED_SEQUENCE, session);
  const [created] = await RefurbishedPhone.create(
    [
      {
        unitNumber,
        brand: exchange.brand,
        model: exchange.model,
        variant: exchange.variant ?? null,
        color: exchange.color ?? null,
        imei: exchange.imei,
        grade: exchange.grade ?? 'B',
        batteryHealth: exchange.batteryHealth ?? null,
        conditionNotes: exchange.conditionNotes ?? null,
        accessories: exchange.accessories ?? [],
        warrantyMonths: 3,
        source: {
          type: 'exchange',
          sellerName: customer.name,
          sellerMobile: customer.mobile,
          buyDate: new Date(),
          referenceNote: `Exchanged against bill ${invoiceNumber}`,
          payoutMode: null,
          exchangePurchaseId: purchaseId,
          exchangeInvoiceNumber: invoiceNumber,
          exchangeIdProofNote: exchange.idProofNote ?? null,
          inquiryId: exchange.inquiryId ?? null,
        },
        pricing: {
          buyInPrice: exchangeValue,
          refurbCosts: [],
          sellingPrice: 0,
        },
        status: 'qc_pending',
        createdBy: admin._id,
        updatedBy: admin._id,
      },
    ],
    { session }
  );
  onRollback(() => RefurbishedPhone.deleteOne({ _id: created._id }));

  return {
    refurbishedPhoneId: created._id,
    unitCode: formatRefurbishedCode(created.unitNumber),
    brand: created.brand,
    model: created.model,
    variant: created.variant ?? null,
    color: created.color ?? null,
    imei: created.imei,
    grade: created.grade,
    batteryHealth: created.batteryHealth ?? null,
    conditionNotes: created.conditionNotes ?? null,
    exchangeValue,
    netPayable: roundMoney(Math.max(0, billTotal - exchangeValue)),
  };
};

/**
 * Guard & revert exchanged RefurbishedPhone when its originating Sales bill is cancelled.
 * Blocks if the exchanged unit has already been resold.
 */
export const revertExchangeUnitsOnCancel = async ({ purchaseIds, ctx }) => {
  const { session, onRollback } = ctx;
  const units = await RefurbishedPhone.find({ 'source.exchangePurchaseId': { $in: purchaseIds } })
    .session(session)
    .lean();
  for (const unit of units) {
    if (unit.purchaseId || unit.status === 'sold') {
      throw ApiError.conflict(
        `Cannot cancel this bill: exchanged phone ${formatRefurbishedCode(unit.unitNumber)} has already been resold (${unit.invoiceNumber || ''}).`
      );
    }
    const prevStatus = unit.status;
    await RefurbishedPhone.updateOne(
      { _id: unit._id },
      { $set: { status: 'returned' } },
      { session }
    );
    onRollback(() => RefurbishedPhone.updateOne({ _id: unit._id }, { $set: { status: prevStatus } }));
  }
};

/**
 * Guard & remove exchanged RefurbishedPhone when its originating Sales bill is permanently deleted.
 * Returns image fileIds so the caller can clean them up after commit.
 */
export const deleteExchangeUnitsForDeletedPurchase = async ({ purchaseIds, ctx }) => {
  const { session, onRollback } = ctx;
  const units = await RefurbishedPhone.find({ 'source.exchangePurchaseId': { $in: purchaseIds } })
    .session(session)
    .lean();
  const imageFileIds = [];
  for (const unit of units) {
    if (unit.purchaseId || unit.status === 'sold') {
      throw ApiError.conflict(
        `Cannot delete this bill: exchanged phone ${formatRefurbishedCode(unit.unitNumber)} has already been resold (${unit.invoiceNumber || ''}).`
      );
    }
    await RefurbishedPhone.deleteOne({ _id: unit._id }, { session });
    onRollback(() => RefurbishedPhone.collection.insertOne(unit));
    for (const slot of REFURBISHED_IMAGE_SLOTS) {
      if (unit.images?.[slot]?.fileId) imageFileIds.push(unit.images[slot].fileId);
    }
  }
  return imageFileIds;
};
