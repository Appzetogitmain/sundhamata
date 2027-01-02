import { PartIssue, PartsOrderBatch, RefurbishedPhone, RepairJob, Vendor, nextSequence } from '../models/index.js';
import { formatPartsBatchCode } from '../models/PartsOrderBatch.js';
import { formatRefurbishedCode } from '../models/RefurbishedPhone.js';
import { formatRepairCode } from '../models/RepairJob.js';
import {
  VENDOR_SEQUENCE,
  formatVendorCode,
  parseVendorCode,
} from '../models/Vendor.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';
import { verifyVendorPaymentPin } from './settings.service.js';
import { deleteVendorPaymentProofFiles } from './vendorPaymentProof.service.js';

const roundMoney = (v) => Math.round((Number(v) || 0) * 100) / 100;

const PAYMENT_TERM_LABELS = Object.freeze({
  immediate: 'Immediate',
  net_7: 'Net 7 Days',
  net_15: 'Net 15 Days',
  net_30: 'Net 30 Days',
  net_45: 'Net 45 Days',
  net_60: 'Net 60 Days',
});

const PAYMENT_STATUS_LABELS = Object.freeze({
  pending: 'Pending',
  partially_paid: 'Partially Paid',
  paid: 'Paid',
});

const PAYMENT_MODE_LABELS = Object.freeze({
  upi: 'UPI',
  cash: 'Cash',
  bank_transfer: 'Bank Transfer',
  cheque: 'Cheque',
  card: 'Card',
  other: 'Other',
});

export const serializeVendor = (v) => ({
  id: v._id.toString(),
  vendorCode: formatVendorCode(v.vendorNumber),
  vendorNumber: v.vendorNumber,
  name: v.name,
  contactPerson: v.contactPerson ?? null,
  mobile: v.mobile,
  alternateMobile: v.alternateMobile ?? null,
  email: v.email ?? null,
  categories: v.categories ?? [],
  address: {
    line1: v.address?.line1 ?? null,
    line2: v.address?.line2 ?? null,
    city: v.address?.city ?? null,
    state: v.address?.state ?? null,
    pincode: v.address?.pincode ?? null,
  },
  paymentTerms: v.paymentTerms ?? 'immediate',
  paymentTermsLabel: PAYMENT_TERM_LABELS[v.paymentTerms] ?? v.paymentTerms,
  paymentStatus: v.paymentStatus ?? 'pending',
  paymentStatusLabel: PAYMENT_STATUS_LABELS[v.paymentStatus ?? 'pending'] ?? 'Pending',
  paymentProofs: (v.paymentProofs ?? [])
    .slice()
    .reverse()
    .map((p) => ({
      id: p._id?.toString() ?? null,
      path: `/vendor-payment-proofs/${p.key}`,
      contentType: p.contentType,
      size: p.size,
      status: p.status,
      statusLabel: PAYMENT_STATUS_LABELS[p.status] ?? p.status,
      uploadedAt: p.uploadedAt,
    })),
  payments: (v.payments ?? [])
    .map((p, idx) => ({ p, idx }))
    .sort((a, b) => {
      const diff = new Date(b.p.paidAt || 0) - new Date(a.p.paidAt || 0);
      if (diff !== 0) return diff;
      // Tie-break same-timestamp payments by insertion order (newest first)
      return b.idx - a.idx;
    })
    .map(({ p }) => ({
      id: p._id?.toString() ?? null,
      amount: roundMoney(p.amount ?? 0),
      previousBalance: roundMoney(p.previousBalance ?? 0),
      newBalance: roundMoney(p.newBalance ?? 0),
      statusAfter: p.statusAfter ?? 'partially_paid',
      statusAfterLabel: PAYMENT_STATUS_LABELS[p.statusAfter] ?? p.statusAfter,
      mode: p.mode ?? 'upi',
      modeLabel: PAYMENT_MODE_LABELS[p.mode] ?? p.mode,
      reference: p.reference ?? null,
      note: p.note ?? null,
      paidAt: p.paidAt,
      proofPath: p.proofKey ? `/vendor-payment-proofs/${p.proofKey}` : null,
      proofSize: p.proofSize ?? null,
      recordedByName: p.recordedByName ?? null,
    })),
  totalPaid: roundMoney((v.payments ?? []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0)),
  currentBalance: roundMoney(v.currentBalance ?? 0),
  status: v.status ?? 'active',
  notes: v.notes ?? null,
  createdAt: v.createdAt,
  updatedAt: v.updatedAt,
});

export const createVendor = async (input, admin) => {
  const vendorNumber = await nextSequence(VENDOR_SEQUENCE);

  try {
    const doc = await Vendor.create({
      vendorNumber,
      name: input.name,
      contactPerson: input.contactPerson ?? null,
      mobile: input.mobile,
      alternateMobile: input.alternateMobile ?? null,
      email: input.email ?? null,
      categories: [...new Set(input.categories ?? [])],
      address: {
        line1: input.address?.line1 ?? null,
        line2: input.address?.line2 ?? null,
        city: input.address?.city ?? null,
        state: input.address?.state ?? null,
        pincode: input.address?.pincode ?? null,
      },
      paymentTerms: input.paymentTerms ?? 'immediate',
      paymentStatus: input.paymentStatus ?? 'pending',
      currentBalance: 0,
      status: input.status ?? 'active',
      notes: input.notes ?? null,
      createdBy: admin._id,
      updatedBy: admin._id,
    });
    return serializeVendor(doc.toObject());
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.mobile) {
      throw ApiError.conflict('A vendor with this mobile number already exists');
    }
    throw err;
  }
};

export const listVendors = async ({ page = 1, limit = 20, search, status = 'all', category = 'all' }) => {
  const filter = {};
  if (status !== 'all') filter.status = status;
  if (category !== 'all') filter.categories = category;
  if (search) {
    const regex = containsRegex(search);
    const vendorNumber = parseVendorCode(search);
    filter.$or = [
      ...(vendorNumber ? [{ vendorNumber }] : []),
      { name: regex },
      { contactPerson: regex },
      { mobile: regex },
      { email: regex },
      { 'address.city': regex },
    ];
  }

  const { skip } = buildPagination({ page, limit });
  const [items, total, counts, balanceAgg] = await Promise.all([
    Vendor.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Vendor.countDocuments(filter),
    Vendor.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Vendor.aggregate([
      { $match: { currentBalance: { $gt: 0 } } },
      {
        $group: {
          _id: null,
          totalPayables: { $sum: '$currentBalance' },
          withBalanceCount: { $sum: 1 },
        },
      },
    ]),
  ]);

  const byStatus = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  byStatus.all = counts.reduce((sum, c) => sum + c.count, 0);

  const totalPayables = roundMoney(balanceAgg[0]?.totalPayables ?? 0);
  const withBalanceCount = balanceAgg[0]?.withBalanceCount ?? 0;

  return {
    ...paginated(items.map(serializeVendor), { page, limit }, total),
    counts: byStatus,
    summary: {
      activeVendors: byStatus.active ?? 0,
      totalPayables,
      withBalanceCount,
    },
  };
};

export const getVendor = async (id) => {
  const vendor = await Vendor.findById(id).lean();
  if (!vendor) throw ApiError.notFound('Vendor not found');
  return serializeVendor(vendor);
};

export const updateVendor = async (id, patch, admin) => {
  const vendor = await Vendor.findById(id);
  if (!vendor) throw ApiError.notFound('Vendor not found');

  const currentPaymentStatus = vendor.paymentStatus ?? 'pending';
  const paymentStatusChanged =
    patch.paymentStatus !== undefined && patch.paymentStatus !== currentPaymentStatus;
  if (paymentStatusChanged) {
    await verifyVendorPaymentPin(patch.paymentPin);
    vendor.paymentStatus = patch.paymentStatus;
  }

  for (const field of [
    'name',
    'contactPerson',
    'mobile',
    'alternateMobile',
    'email',
    'paymentTerms',
    'status',
    'notes',
  ]) {
    if (patch[field] !== undefined) vendor[field] = patch[field];
  }
  if (patch.categories !== undefined) {
    vendor.categories = [...new Set(patch.categories)];
  }
  if (patch.currentBalance !== undefined) vendor.currentBalance = roundMoney(patch.currentBalance);
  if (patch.address) {
    for (const [k, v] of Object.entries(patch.address)) {
      if (v !== undefined) vendor.address[k] = v;
    }
  }
  vendor.updatedBy = admin._id;

  try {
    await vendor.save();
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.mobile) {
      throw ApiError.conflict('A vendor with this mobile number already exists');
    }
    throw err;
  }
  return serializeVendor(vendor.toObject());
};

export const recordVendorPayment = async (id, input, admin) => {
  await verifyVendorPaymentPin(input.paymentPin);

  const vendor = await Vendor.findById(id);
  if (!vendor) throw ApiError.notFound('Vendor not found');

  const previousBalance = roundMoney(vendor.currentBalance ?? 0);
  if (previousBalance <= 0) {
    throw ApiError.unprocessable('No payable balance due for this vendor.');
  }
  const amount = roundMoney(input.amount);
  if (amount > previousBalance) {
    throw ApiError.unprocessable(
      `Payment amount (₹${amount.toLocaleString('en-IN')}) cannot exceed current payable balance (₹${previousBalance.toLocaleString('en-IN')}).`
    );
  }

  const newBalance = roundMoney(Math.max(0, previousBalance - amount));
  const statusAfter = newBalance === 0 ? 'paid' : 'partially_paid';

  vendor.currentBalance = newBalance;
  vendor.paymentStatus = statusAfter;
  vendor.payments.push({
    amount,
    previousBalance,
    newBalance,
    statusAfter,
    mode: input.mode ?? 'upi',
    reference: input.reference?.trim() || null,
    note: input.note?.trim() || null,
    paidAt: input.paidAt ?? new Date(),
    recordedBy: admin._id,
    recordedByName: admin.name ?? null,
  });
  vendor.updatedBy = admin._id;
  await vendor.save();

  const createdPayment = vendor.payments[vendor.payments.length - 1];
  const serialized = serializeVendor(vendor.toObject());
  const payment = serialized.payments.find((p) => p.id === createdPayment._id.toString()) ?? null;
  return { vendor: serialized, payment };
};

export const deleteVendor = async (id) => {
  const vendor = await Vendor.findById(id).lean();
  if (!vendor) throw ApiError.notFound('Vendor not found');
  await Vendor.deleteOne({ _id: vendor._id });
  await deleteVendorPaymentProofFiles((vendor.paymentProofs ?? []).map((p) => p.fileId));
  return { deleted: true, vendorCode: formatVendorCode(vendor.vendorNumber) };
};

/**
 * Lists all spare-part imports / requests linked to a specific vendor across
 * Repair Jobs (REP-xxx) and Refurbished Phones (RFB-xxx), covering both direct
 * single-job requests and consolidated WhatsApp batches (WPO-xxx).
 */
export const getVendorImports = async (
  id,
  { page = 1, limit = 25, sourceType = 'all', status = 'all', search } = {}
) => {
  const vendor = await Vendor.findById(id, { _id: 1, currentBalance: 1 }).lean();
  if (!vendor) throw ApiError.notFound('Vendor not found');
  const vendorIdStr = vendor._id.toString();

  const [repairJobs, refurbUnits] = await Promise.all([
    RepairJob.find(
      { 'partRequests.vendorId': vendor._id },
      { jobNumber: 1, device: 1, customerId: 1, parts: 1, partRequests: 1 }
    )
      .populate('customerId', 'name')
      .lean(),
    RefurbishedPhone.find(
      { 'partRequests.vendorId': vendor._id },
      { unitNumber: 1, brand: 1, model: 1, variant: 1, 'pricing.refurbCosts': 1, partRequests: 1 }
    ).lean(),
  ]);

  const batchIds = new Set();
  for (const j of repairJobs) {
    for (const r of j.partRequests ?? []) {
      if (r.vendorId?.toString() === vendorIdStr && r.batchId) batchIds.add(r.batchId.toString());
    }
  }
  for (const u of refurbUnits) {
    for (const r of u.partRequests ?? []) {
      if (r.vendorId?.toString() === vendorIdStr && r.batchId) batchIds.add(r.batchId.toString());
    }
  }

  const batchCodeMap = new Map();
  if (batchIds.size > 0) {
    const batches = await PartsOrderBatch.find(
      { _id: { $in: [...batchIds] } },
      { batchNumber: 1 }
    ).lean();
    for (const b of batches) {
      batchCodeMap.set(b._id.toString(), formatPartsBatchCode(b.batchNumber));
    }
  }

  const allRecords = [];
  const repairJobSet = new Set();
  const refurbUnitSet = new Set();
  let totalImportValue = 0;
  let receivedPartsCount = 0;
  let notReceivedPartsCount = 0;
  let waitingPartsCount = 0;

  const issues = await PartIssue.find(
    { vendorId: vendor._id },
    { batchId: 1, sourceType: 1, sourceId: 1, partId: 1, qty: 1, orderedQty: 1, type: 1, status: 1 }
  ).lean();
  const issueByKey = new Map();
  for (const iss of issues) {
    const k = `${iss.batchId?.toString() || ''}:${iss.sourceType}:${iss.sourceId.toString()}:${iss.partId.toString()}`;
    const prev = issueByKey.get(k) ?? { returnedQty: 0, openExchangeQty: 0, rejected: false };
    if (iss.type === 'rejection') prev.rejected = true;
    else if (iss.type === 'return') prev.returnedQty += Number(iss.qty) || 0;
    else if (iss.type === 'exchange' && iss.status === 'open') prev.openExchangeQty += Number(iss.qty) || 0;
    issueByKey.set(k, prev);
  }

  for (const job of repairJobs) {
    const partsById = new Map((job.parts ?? []).map((p) => [p._id?.toString(), p]));
    const refCode = formatRepairCode(job.jobNumber);
    const deviceLabel = [job.device?.brand, job.device?.model].filter((x) => x && x !== '—').join(' ').trim() || 'Device';
    const customerName = job.customerId?.name ?? null;

    for (const req of job.partRequests ?? []) {
      if (req.vendorId?.toString() !== vendorIdStr) continue;
      repairJobSet.add(job._id.toString());
      const receivedSet = new Set((req.receivedPartIds ?? []).map((pid) => pid.toString()));
      const reqStatus = req.status ?? 'requested';
      const batchId = req.batchId ? req.batchId.toString() : null;

      const mappedParts = (req.parts ?? []).map((rp) => {
        const pid = rp.partId?.toString();
        const isReceived = receivedSet.has(pid);
        const live = partsById.get(pid);
        const qty = Number(rp.qty) || 1;
        const issueKey = `${batchId || ''}:repair:${job._id.toString()}:${pid}`;
        const issInfo = issueByKey.get(issueKey);
        const matchesThisVendor = isReceived && live?.vendorId?.toString() === vendorIdStr;
        let pStatus = isReceived ? 'received' : reqStatus === 'requested' ? 'requested' : 'not_received';
        if (issInfo?.rejected) pStatus = 'rejected';
        else if (issInfo && issInfo.returnedQty >= qty) pStatus = 'returned';
        else if (issInfo?.openExchangeQty > 0) pStatus = 'exchange_pending';
        if (pStatus === 'received') receivedPartsCount += 1;
        else if (pStatus === 'not_received' || pStatus === 'rejected' || pStatus === 'returned') notReceivedPartsCount += 1;
        else waitingPartsCount += 1;

        return {
          partId: pid,
          name: rp.name,
          qty: rp.qty || 1,
          status: pStatus,
          vendorCost: matchesThisVendor ? roundMoney(live?.vendorCost ?? 0) : 0,
          vendorAmount: matchesThisVendor ? roundMoney(live?.vendorAmount ?? 0) : 0,
          customerPrice: matchesThisVendor ? roundMoney(live?.rate ?? 0) : 0,
          receivedAt: matchesThisVendor ? (live?.receivedAt ?? req.receivedAt ?? null) : null,
        };
      });

      const totalVendorAmount = roundMoney(req.totalVendorAmount ?? 0);
      totalImportValue = roundMoney(totalImportValue + totalVendorAmount);

      allRecords.push({
        id: req._id?.toString(),
        sourceType: 'repair',
        sourceId: job._id.toString(),
        refCode,
        deviceLabel,
        customerName,
        batchId,
        batchCode: batchId ? (batchCodeMap.get(batchId) ?? null) : null,
        status: reqStatus,
        totalVendorAmount,
        note: req.note ?? null,
        requestedAt: req.requestedAt ?? null,
        receivedAt: req.receivedAt ?? null,
        parts: mappedParts,
      });
    }
  }

  for (const unit of refurbUnits) {
    const partsById = new Map((unit.pricing?.refurbCosts ?? []).map((p) => [p._id?.toString(), p]));
    const refCode = formatRefurbishedCode(unit.unitNumber);
    const deviceLabel = [unit.brand, unit.model, unit.variant].filter((x) => x && x !== '—').join(' ').trim() || 'Refurbished Phone';

    for (const req of unit.partRequests ?? []) {
      if (req.vendorId?.toString() !== vendorIdStr) continue;
      refurbUnitSet.add(unit._id.toString());
      const receivedSet = new Set((req.receivedPartIds ?? []).map((pid) => pid.toString()));
      const reqStatus = req.status ?? 'requested';
      const batchId = req.batchId ? req.batchId.toString() : null;

      const mappedParts = (req.parts ?? []).map((rp) => {
        const pid = rp.partId?.toString();
        const isReceived = receivedSet.has(pid);
        const live = partsById.get(pid);
        const qty = Number(rp.qty) || 1;
        const issueKey = `${batchId || ''}:refurbished:${unit._id.toString()}:${pid}`;
        const issInfo = issueByKey.get(issueKey);
        const matchesThisVendor = isReceived && live?.vendorId?.toString() === vendorIdStr;
        let pStatus = isReceived ? 'received' : reqStatus === 'requested' ? 'requested' : 'not_received';
        if (issInfo?.rejected) pStatus = 'rejected';
        else if (issInfo && issInfo.returnedQty >= qty) pStatus = 'returned';
        else if (issInfo?.openExchangeQty > 0) pStatus = 'exchange_pending';
        if (pStatus === 'received') receivedPartsCount += 1;
        else if (pStatus === 'not_received' || pStatus === 'rejected' || pStatus === 'returned') notReceivedPartsCount += 1;
        else waitingPartsCount += 1;

        return {
          partId: pid,
          name: rp.name,
          qty,
          status: pStatus,
          vendorCost: matchesThisVendor ? roundMoney(live?.vendorCost ?? 0) : 0,
          vendorAmount: matchesThisVendor ? roundMoney(live?.vendorAmount ?? 0) : 0,
          customerPrice: matchesThisVendor ? roundMoney((live?.amount ?? 0) / qty) : 0,
          receivedAt: matchesThisVendor ? (live?.receivedAt ?? req.receivedAt ?? null) : null,
        };
      });

      const totalVendorAmount = roundMoney(req.totalVendorAmount ?? 0);
      totalImportValue = roundMoney(totalImportValue + totalVendorAmount);

      allRecords.push({
        id: req._id?.toString(),
        sourceType: 'refurbished',
        sourceId: unit._id.toString(),
        refCode,
        deviceLabel,
        customerName: null,
        batchId,
        batchCode: batchId ? (batchCodeMap.get(batchId) ?? null) : null,
        status: reqStatus,
        totalVendorAmount,
        note: req.note ?? null,
        requestedAt: req.requestedAt ?? null,
        receivedAt: req.receivedAt ?? null,
        parts: mappedParts,
      });
    }
  }

  allRecords.sort((a, b) => new Date(b.requestedAt || 0) - new Date(a.requestedAt || 0));

  let filtered = allRecords;
  if (sourceType !== 'all') filtered = filtered.filter((r) => r.sourceType === sourceType);
  if (status !== 'all') filtered = filtered.filter((r) => r.status === status);
  if (search) {
    const q = search.trim().toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.refCode?.toLowerCase().includes(q) ||
        r.deviceLabel?.toLowerCase().includes(q) ||
        r.customerName?.toLowerCase().includes(q) ||
        r.batchCode?.toLowerCase().includes(q) ||
        r.parts.some((p) => p.name?.toLowerCase().includes(q))
    );
  }

  const total = filtered.length;
  const { skip } = buildPagination({ page, limit });
  return {
    ...paginated(filtered.slice(skip, skip + limit), { page, limit }, total),
    summary: {
      totalImportsCount: allRecords.length,
      totalImportValue,
      currentBalance: roundMoney(vendor.currentBalance ?? 0),
      receivedPartsCount,
      notReceivedPartsCount,
      waitingPartsCount,
      repairJobsCount: repairJobSet.size,
      refurbishedUnitsCount: refurbUnitSet.size,
    },
  };
};
