import { RefurbishedPhone, nextSequence } from '../models/index.js';
import {
  CHECKLIST_KEYS,
  REFURBISHED_SEQUENCE,
  formatRefurbishedCode,
  parseRefurbishedCode,
} from '../models/RefurbishedPhone.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';

const roundMoney = (v) => Math.round((Number(v) || 0) * 100) / 100;

const STATUS_LABELS = Object.freeze({
  qc_pending: 'QC Pending',
  refurbishing: 'Refurbishing',
  in_stock: 'In Stock',
  sold: 'Sold',
  returned: 'Returned',
  scrap: 'Scrap',
});

const computePricing = (pricing = {}, soldPrice = null) => {
  const buyInPrice = roundMoney(pricing.buyInPrice ?? 0);
  const refurbCosts = (pricing.refurbCosts ?? []).map((c) => ({
    label: String(c.label).trim(),
    amount: roundMoney(c.amount),
    note: c.note ?? null,
    at: c.at ?? new Date(),
  }));
  const refurbTotal = roundMoney(refurbCosts.reduce((sum, c) => sum + c.amount, 0));
  const totalCost = roundMoney(buyInPrice + refurbTotal);
  const sellingPrice = roundMoney(pricing.sellingPrice ?? 0);
  const expectedProfit = roundMoney(sellingPrice - totalCost);
  const actualProfit = soldPrice != null ? roundMoney(soldPrice - totalCost) : null;
  return { buyInPrice, refurbCosts, refurbTotal, totalCost, sellingPrice, expectedProfit, actualProfit };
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
    },
    pricing: p,
    status: u.status,
    statusLabel: STATUS_LABELS[u.status] ?? u.status,
    notes: u.notes ?? null,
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
  const unitNumber = await nextSequence(REFURBISHED_SEQUENCE);
  const refurbCosts = (input.pricing?.refurbCosts ?? []).map((c) => ({
    label: c.label.trim(),
    amount: roundMoney(c.amount),
    note: c.note ?? null,
    at: new Date(),
  }));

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
      },
      pricing: {
        buyInPrice: roundMoney(input.pricing.buyInPrice),
        refurbCosts,
        sellingPrice: roundMoney(input.pricing.sellingPrice ?? 0),
      },
      status: input.status ?? 'qc_pending',
      notes: input.notes ?? null,
      createdBy: admin._id,
      updatedBy: admin._id,
    });
    return serializeRefurbished(doc.toObject());
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.imei) {
      throw ApiError.conflict('A refurbished phone with this IMEI already exists');
    }
    throw err;
  }
};

export const listRefurbished = async ({ page = 1, limit = 20, search, status = 'all', grade = 'all' }) => {
  const filter = {};
  if (status !== 'all') filter.status = status;
  if (grade !== 'all') filter.grade = grade;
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
      { invoiceNumber: regex },
    ];
  }

  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const { skip } = buildPagination({ page, limit });
  const [items, total, counts, inStockDocs, soldDocs] = await Promise.all([
    RefurbishedPhone.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    RefurbishedPhone.countDocuments(filter),
    RefurbishedPhone.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    RefurbishedPhone.find({ status: 'in_stock' }, { pricing: 1 }).lean(),
    RefurbishedPhone.find({ status: 'sold', soldAt: { $gte: startOfMonth } }, { pricing: 1, soldPrice: 1 }).lean(),
  ]);

  const byStatus = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  byStatus.all = counts.reduce((sum, c) => sum + c.count, 0);

  const stockValue = roundMoney(inStockDocs.reduce((sum, d) => sum + computePricing(d.pricing).totalCost, 0));
  const soldThisMonth = soldDocs.length;
  const profitThisMonth = roundMoney(
    soldDocs.reduce((sum, d) => sum + (computePricing(d.pricing, d.soldPrice).actualProfit ?? 0), 0)
  );

  return {
    ...paginated(items.map(serializeRefurbished), { page, limit }, total),
    counts: byStatus,
    summary: { stockValue, soldThisMonth, profitThisMonth },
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
  if (patch.source) {
    for (const [k, v] of Object.entries(patch.source)) {
      if (v !== undefined) unit.source[k] = v;
    }
  }
  if (patch.pricing) {
    if (patch.pricing.buyInPrice !== undefined) unit.pricing.buyInPrice = roundMoney(patch.pricing.buyInPrice);
    if (patch.pricing.sellingPrice !== undefined) unit.pricing.sellingPrice = roundMoney(patch.pricing.sellingPrice);
    if (patch.pricing.refurbCosts !== undefined) {
      unit.pricing.refurbCosts = patch.pricing.refurbCosts.map((c) => ({
        label: c.label.trim(),
        amount: roundMoney(c.amount),
        note: c.note ?? null,
        at: new Date(),
      }));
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
  return serializeRefurbished(unit.toObject());
};

export const deleteRefurbished = async (id) => {
  const unit = await RefurbishedPhone.findById(id).lean();
  if (!unit) throw ApiError.notFound('Refurbished phone not found');
  if (unit.purchaseId || unit.status === 'sold') {
    throw ApiError.conflict('Cannot delete a refurbished phone that has already been sold');
  }
  await RefurbishedPhone.deleteOne({ _id: unit._id });
  return { deleted: true, unitCode: formatRefurbishedCode(unit.unitNumber) };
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
