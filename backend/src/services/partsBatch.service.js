import mongoose from 'mongoose';
import {
  PartIssue,
  PartsOrderBatch,
  RefurbishedPhone,
  RepairJob,
  Vendor,
  nextSequence,
} from '../models/index.js';
import {
  PART_ISSUE_REASON_LABELS,
  PART_ISSUE_SEQUENCE,
  formatPartIssueCode,
} from '../models/PartIssue.js';
import { ACTIVE_REPAIR_STATUSES, formatRepairCode } from '../models/RepairJob.js';
import { formatRefurbishedCode } from '../models/RefurbishedPhone.js';
import { formatVendorCode } from '../models/Vendor.js';
import {
  PARTS_BATCH_SEQUENCE,
  formatPartsBatchCode,
  parsePartsBatchCode,
} from '../models/PartsOrderBatch.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';
import { runAtomic } from '../utils/transaction.js';
import {
  buildConsolidatedSparePartsMessage,
  buildPartIssueWhatsAppMessage,
  buildWhatsAppUrl,
} from '../utils/whatsapp.js';
import { resolveProofByKey } from './partIssueProof.service.js';
import { serializePartIssue } from './partIssue.service.js';

const roundMoney = (v) => Math.round((Number(v) || 0) * 100) / 100;
const WHATSAPP_URL_WARN_LENGTH = 2000;

const deviceLabelOfRepair = (job) =>
  [job.device?.brand, job.device?.model].filter((x) => x && x !== '—').join(' ').trim() || 'Device';

const deviceLabelOfRefurbished = (unit) =>
  [unit.brand, unit.model, unit.variant].filter((x) => x && x !== '—').join(' ').trim() || 'Refurbished Phone';

const serializeBatch = (b, openExMap = new Map()) => {
  const whatsappUrl = buildWhatsAppUrl(b.vendorMobile, b.messageText || '');
  const uniqueJobs = new Set((b.items ?? []).map((i) => `${i.sourceType}:${i.sourceId.toString()}`)).size;
  const receivedCount = (b.items ?? []).filter((i) => i.status === 'received').length;
  const requestedCount = (b.items ?? []).filter((i) => i.status === 'requested').length;
  const returnedCount = (b.items ?? []).filter(
    (i) => i.status === 'returned_pending' || i.status === 'returned' || i.status === 'rejected'
  ).length;

  return {
    id: b._id.toString(),
    batchCode: formatPartsBatchCode(b.batchNumber),
    batchNumber: b.batchNumber,
    vendorId: b.vendorId.toString(),
    vendorCode: b.vendorCode ?? null,
    vendorName: b.vendorName,
    vendorMobile: b.vendorMobile,
    vendorContactPerson: b.vendorContactPerson ?? null,
    status: b.status,
    jobCount: uniqueJobs,
    partCount: (b.items ?? []).length,
    receivedCount,
    requestedCount,
    returnedCount,
    totalVendorAmount: b.totalVendorAmount ?? 0,
    note: b.note ?? null,
    messageText: b.messageText,
    whatsappUrl,
    urlTooLong: Boolean(whatsappUrl && whatsappUrl.length > WHATSAPP_URL_WARN_LENGTH),
    items: (b.items ?? []).map((it) => ({
      id: it._id.toString(),
      sourceType: it.sourceType,
      sourceId: it.sourceId.toString(),
      refCode: it.refCode,
      deviceLabel: it.deviceLabel,
      partId: it.partId.toString(),
      partRequestId: it.partRequestId.toString(),
      name: it.name,
      qty: it.qty,
      status: it.status,
      vendorCost: it.vendorCost ?? 0,
      vendorAmount: it.vendorAmount ?? 0,
      customerPrice: it.customerPrice ?? 0,
      returnedQty: it.returnedQty ?? 0,
      exchangedQty: it.exchangedQty ?? 0,
      openExchangeQty: openExMap.get(it._id.toString()) ?? 0,
      rejectedReason: it.rejectedReason ?? null,
      adjustmentAmount: it.adjustmentAmount ?? 0,
      lastIssueId: it.lastIssueId ? it.lastIssueId.toString() : null,
      receivedAt: it.receivedAt ?? null,
    })),
    requestedAt: b.requestedAt,
    receivedAt: b.receivedAt ?? null,
    cancelledAt: b.cancelledAt ?? null,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
};

// ---- Pending Queue ------------------------------------------------------

export const listPendingParts = async ({ sourceType = 'all' } = {}) => {
  const groups = [];
  let repairParts = 0;
  let repairJobs = 0;
  let refurbishedParts = 0;
  let refurbishedUnits = 0;

  if (sourceType === 'all' || sourceType === 'repair') {
    const jobs = await RepairJob.find({
      status: { $in: ACTIVE_REPAIR_STATUSES },
      parts: { $elemMatch: { source: 'vendor', status: 'pending' } },
    })
      .populate('customerId', 'name mobile')
      .sort({ createdAt: 1 })
      .lean();

    for (const job of jobs) {
      const pending = (job.parts ?? []).filter((p) => p.source === 'vendor' && p.status === 'pending');
      if (!pending.length) continue;
      repairJobs += 1;
      repairParts += pending.length;
      groups.push({
        sourceType: 'repair',
        sourceId: job._id.toString(),
        refCode: formatRepairCode(job.jobNumber),
        deviceLabel: deviceLabelOfRepair(job),
        status: job.status,
        customerName: job.customerId?.name ?? null,
        createdAt: job.createdAt,
        parts: pending.map((p) => ({
          partId: p._id.toString(),
          name: p.name,
          qty: p.qty || 1,
        })),
      });
    }
  }

  if (sourceType === 'all' || sourceType === 'refurbished') {
    const units = await RefurbishedPhone.find({
      status: { $ne: 'sold' },
      'pricing.refurbCosts': { $elemMatch: { source: 'vendor', status: 'pending' } },
    })
      .sort({ createdAt: 1 })
      .lean();

    for (const unit of units) {
      const pending = (unit.pricing?.refurbCosts ?? []).filter(
        (p) => p.source === 'vendor' && p.status === 'pending'
      );
      if (!pending.length) continue;
      refurbishedUnits += 1;
      refurbishedParts += pending.length;
      groups.push({
        sourceType: 'refurbished',
        sourceId: unit._id.toString(),
        refCode: formatRefurbishedCode(unit.unitNumber),
        deviceLabel: deviceLabelOfRefurbished(unit),
        status: unit.status,
        customerName: null,
        createdAt: unit.createdAt,
        parts: pending.map((p) => ({
          partId: p._id.toString(),
          name: p.label,
          qty: p.qty || 1,
        })),
      });
    }
  }

  return {
    groups,
    counts: {
      totalParts: repairParts + refurbishedParts,
      totalJobs: repairJobs + refurbishedUnits,
      repairParts,
      repairJobs,
      refurbishedParts,
      refurbishedUnits,
    },
  };
};

// ---- Create Consolidated Batch ------------------------------------------

export const createPartsBatch = async ({ vendorId, items, note }, admin) => {
  // Deduplicate exact (sourceType, sourceId, partId) selections
  const seen = new Set();
  const grouped = new Map();
  for (const item of items) {
    const key = `${item.sourceType}:${item.sourceId}:${item.partId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const groupKey = `${item.sourceType}:${item.sourceId}`;
    if (!grouped.has(groupKey)) {
      grouped.set(groupKey, { sourceType: item.sourceType, sourceId: item.sourceId, partIds: [] });
    }
    grouped.get(groupKey).partIds.push(String(item.partId));
  }

  const created = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const vendor = await Vendor.findById(vendorId).session(session).lean();
    if (!vendor) throw ApiError.notFound('Vendor not found');

    const batchId = new mongoose.Types.ObjectId();
    const batchNumber = await nextSequence(PARTS_BATCH_SEQUENCE, session);
    const batchCode = formatPartsBatchCode(batchNumber);
    const now = new Date();
    const cleanNote = note?.trim() || null;

    const batchItems = [];
    const messageGroups = [];

    for (const group of grouped.values()) {
      const partIdSet = new Set(group.partIds);

      if (group.sourceType === 'repair') {
        const job = await RepairJob.findById(group.sourceId).populate('customerId', 'name').session(session);
        if (!job) throw ApiError.notFound('One of the selected repair job cards was not found');
        const prevParts = job.parts.map((p) => p.toObject());
        const prevReqLen = job.partRequests.length;
        const selected = [];

        for (const part of job.parts) {
          const pid = part._id?.toString();
          if (!partIdSet.has(pid)) continue;
          if (part.status !== 'pending' || part.source !== 'vendor') {
            throw ApiError.conflict(`Part "${part.name}" on ${formatRepairCode(job.jobNumber)} is no longer pending.`);
          }
          part.status = 'requested';
          part.vendorId = vendor._id;
          part.vendorName = vendor.name;
          part.vendorMobile = vendor.mobile;
          part.requestedAt = now;
          selected.push({ partId: part._id, name: part.name, qty: part.qty || 1 });
        }

        if (!selected.length) {
          throw ApiError.unprocessable(`No valid pending parts found on ${formatRepairCode(job.jobNumber)}`);
        }

        const reqId = new mongoose.Types.ObjectId();
        job.partRequests.push({
          _id: reqId,
          vendorId: vendor._id,
          vendorCode: formatVendorCode(vendor.vendorNumber),
          vendorName: vendor.name,
          vendorMobile: vendor.mobile,
          batchId,
          parts: selected,
          receivedPartIds: [],
          status: 'requested',
          totalVendorAmount: 0,
          note: cleanNote,
          requestedAt: now,
          requestedBy: admin._id,
        });
        job.updatedBy = admin._id;
        await job.save({ session });
        onRollback(() =>
          RepairJob.updateOne(
            { _id: job._id },
            {
              $set: { parts: prevParts },
              $pull: { partRequests: { _id: reqId } },
            }
          ).catch(() => prevReqLen)
        );

        const refCode = formatRepairCode(job.jobNumber);
        const deviceLabel = deviceLabelOfRepair(job);
        const customerName = job.customerId?.name ?? null;
        messageGroups.push({ refCode, deviceLabel, customerName, parts: selected });
        for (const s of selected) {
          batchItems.push({
            sourceType: 'repair',
            sourceId: job._id,
            refCode,
            deviceLabel,
            partId: s.partId,
            partRequestId: reqId,
            name: s.name,
            qty: s.qty,
            status: 'requested',
          });
        }
      } else {
        const unit = await RefurbishedPhone.findById(group.sourceId).session(session);
        if (!unit) throw ApiError.notFound('One of the selected refurbished phones was not found');
        const prevCosts = unit.pricing.refurbCosts.map((p) => p.toObject());
        const selected = [];

        for (const part of unit.pricing.refurbCosts) {
          const pid = part._id?.toString();
          if (!partIdSet.has(pid)) continue;
          if (part.status !== 'pending' || part.source !== 'vendor') {
            throw ApiError.conflict(`Part "${part.label}" on ${formatRefurbishedCode(unit.unitNumber)} is no longer pending.`);
          }
          part.status = 'requested';
          part.vendorId = vendor._id;
          part.vendorName = vendor.name;
          part.vendorMobile = vendor.mobile;
          part.requestedAt = now;
          selected.push({ partId: part._id, name: part.label, qty: part.qty || 1 });
        }

        if (!selected.length) {
          throw ApiError.unprocessable(`No valid pending parts found on ${formatRefurbishedCode(unit.unitNumber)}`);
        }

        const reqId = new mongoose.Types.ObjectId();
        unit.partRequests.push({
          _id: reqId,
          vendorId: vendor._id,
          vendorCode: formatVendorCode(vendor.vendorNumber),
          vendorName: vendor.name,
          vendorMobile: vendor.mobile,
          batchId,
          parts: selected,
          receivedPartIds: [],
          status: 'requested',
          totalVendorAmount: 0,
          note: cleanNote,
          requestedAt: now,
          requestedBy: admin._id,
        });
        unit.updatedBy = admin._id;
        await unit.save({ session });
        onRollback(() =>
          RefurbishedPhone.updateOne(
            { _id: unit._id },
            {
              $set: { 'pricing.refurbCosts': prevCosts },
              $pull: { partRequests: { _id: reqId } },
            }
          )
        );

        const refCode = formatRefurbishedCode(unit.unitNumber);
        const deviceLabel = deviceLabelOfRefurbished(unit);
        messageGroups.push({ refCode, deviceLabel, parts: selected });
        for (const s of selected) {
          batchItems.push({
            sourceType: 'refurbished',
            sourceId: unit._id,
            refCode,
            deviceLabel,
            partId: s.partId,
            partRequestId: reqId,
            name: s.name,
            qty: s.qty,
            status: 'requested',
          });
        }
      }
    }

    const messageText = buildConsolidatedSparePartsMessage({
      vendorName: vendor.contactPerson || vendor.name,
      batchCode,
      groups: messageGroups,
      note: cleanNote,
    });

    const [batchDoc] = await PartsOrderBatch.create(
      [
        {
          _id: batchId,
          batchNumber,
          vendorId: vendor._id,
          vendorCode: formatVendorCode(vendor.vendorNumber),
          vendorName: vendor.name,
          vendorMobile: vendor.mobile,
          vendorContactPerson: vendor.contactPerson ?? null,
          items: batchItems,
          status: 'requested',
          totalVendorAmount: 0,
          note: cleanNote,
          messageText,
          requestedAt: now,
          requestedBy: admin._id,
        },
      ],
      { session }
    );
    onRollback(() => PartsOrderBatch.deleteOne({ _id: batchId }));

    return batchDoc.toObject();
  });

  const batch = serializeBatch(created);
  return {
    batch,
    whatsappMessage: batch.messageText,
    whatsappUrl: batch.whatsappUrl,
    urlTooLong: batch.urlTooLong,
  };
};

// ---- List / Get Batches -------------------------------------------------

export const listPartsBatches = async ({ page = 1, limit = 25, status = 'all', search }) => {
  const filter = {};
  if (status === 'active') {
    filter.status = { $in: ['requested', 'partial'] };
    filter.items = { $elemMatch: { status: 'requested' } };
  } else if (status === 'history') {
    filter.$or = [
      { status: { $in: ['received', 'cancelled'] } },
      { items: { $not: { $elemMatch: { status: 'requested' } } } },
    ];
  } else if (status !== 'all') {
    filter.status = status;
  }

  if (search) {
    const regex = containsRegex(search);
    const num = parsePartsBatchCode(search);
    const searchClause = {
      $or: [
        ...(num ? [{ batchNumber: num }] : []),
        { vendorName: regex },
        { vendorMobile: regex },
        { 'items.refCode': regex },
        { 'items.name': regex },
      ],
    };
    if (filter.$or) {
      const existingOr = filter.$or;
      delete filter.$or;
      filter.$and = [{ $or: existingOr }, searchClause];
    } else {
      filter.$or = searchClause.$or;
    }
  }

  const { skip } = buildPagination({ page, limit });
  const [rows, total, agg, activeCount] = await Promise.all([
    PartsOrderBatch.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    PartsOrderBatch.countDocuments(filter),
    PartsOrderBatch.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    PartsOrderBatch.countDocuments({
      status: { $in: ['requested', 'partial'] },
      items: { $elemMatch: { status: 'requested' } },
    }),
  ]);

  const counts = Object.fromEntries(agg.map((a) => [a._id, a.count]));
  counts.all = agg.reduce((sum, a) => sum + a.count, 0);
  counts.active = activeCount;
  counts.history = Math.max(0, counts.all - activeCount);

  const batchIds = rows.map((b) => b._id);
  const openExRows = batchIds.length
    ? await PartIssue.find(
        { batchId: { $in: batchIds }, type: 'exchange', status: 'open' },
        { batchItemId: 1, qty: 1 }
      ).lean()
    : [];
  const openExMap = new Map();
  for (const r of openExRows) {
    const k = r.batchItemId.toString();
    openExMap.set(k, (openExMap.get(k) ?? 0) + (Number(r.qty) || 0));
  }

  return {
    ...paginated(rows.map((b) => serializeBatch(b, openExMap)), { page, limit }, total),
    counts,
  };
};

export const getPartsBatch = async (id) => {
  const batch = await PartsOrderBatch.findById(id).lean();
  if (!batch) throw ApiError.notFound('WhatsApp parts batch not found');
  const openExRows = await PartIssue.find(
    { batchId: batch._id, type: 'exchange', status: 'open' },
    { batchItemId: 1, qty: 1 }
  ).lean();
  const openExMap = new Map();
  for (const r of openExRows) {
    const k = r.batchItemId.toString();
    openExMap.set(k, (openExMap.get(k) ?? 0) + (Number(r.qty) || 0));
  }
  return serializeBatch(batch, openExMap);
};

// ---- Receive Across Multiple Jobs in One Submit -------------------------

const recomputeBatchStatus = (batch) => {
  const stillRequested = batch.items.filter((i) => i.status === 'requested').length;
  const receivedCount = batch.items.filter((i) => i.status === 'received').length;
  if (stillRequested === 0) {
    if (receivedCount === batch.items.length && receivedCount > 0) return 'received';
    if (receivedCount > 0) return 'partial';
    return 'cancelled';
  }
  return receivedCount > 0 ? 'partial' : 'requested';
};

export const receivePartsBatch = async (id, { items = [], rejections = [] }, admin) => {
  // Pre-validate all rejection proof photos (mandatory for reason === 'damaged') before opening tx.
  const proofMap = new Map();
  for (const rej of rejections) {
    const proof = await resolveProofByKey(rej.proofKey, admin, {
      required: rej.reason === 'damaged',
    });
    proofMap.set(String(rej.itemId), proof);
  }

  const result = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const batch = await PartsOrderBatch.findById(id).session(session);
    if (!batch) throw ApiError.notFound('WhatsApp parts batch not found');
    if (batch.status === 'received' || batch.status === 'cancelled') {
      throw ApiError.conflict(`Batch ${formatPartsBatchCode(batch.batchNumber)} has already been closed.`);
    }

    const pendingBatchItems = batch.items.filter((i) => i.status === 'requested');
    if (!pendingBatchItems.length) {
      throw ApiError.conflict('No pending requested parts left in this batch.');
    }

    const checkedMap = new Map(items.map((it) => [String(it.itemId), it]));
    const rejectMap = new Map(rejections.map((r) => [String(r.itemId), r]));
    for (const itemId of checkedMap.keys()) {
      if (rejectMap.has(itemId)) {
        throw ApiError.unprocessable('A part cannot be marked both received and rejected.');
      }
    }

    const bySource = new Map();
    for (const bi of pendingBatchItems) {
      const key = `${bi.sourceType}:${bi.sourceId.toString()}:${bi.partRequestId.toString()}`;
      if (!bySource.has(key)) {
        bySource.set(key, {
          sourceType: bi.sourceType,
          sourceId: bi.sourceId,
          partRequestId: bi.partRequestId,
          batchItems: [],
        });
      }
      bySource.get(key).batchItems.push(bi);
    }

    const now = new Date();
    const batchCode = formatPartsBatchCode(batch.batchNumber);
    let totalVendorAdded = 0;
    let receivedCount = 0;
    let returnedCount = 0;
    let rejectedCount = 0;
    const createdIssues = [];

    const createRejectionIssue = async (bi, rej) => {
      const issueNumber = await nextSequence(PART_ISSUE_SEQUENCE, session);
      const issueCode = formatPartIssueCode(issueNumber, 'rejection');
      const reasonLabel = PART_ISSUE_REASON_LABELS[rej.reason] ?? rej.reason;
      const whatsappMessage = buildPartIssueWhatsAppMessage({
        vendorName: batch.vendorContactPerson || batch.vendorName,
        issueCode,
        batchCode,
        type: 'rejection',
        refCode: bi.refCode,
        deviceLabel: bi.deviceLabel,
        partName: bi.name,
        qty: bi.qty,
        reasonLabel,
        note: rej.note ?? null,
      });
      const issueId = new mongoose.Types.ObjectId();
      const [issueDoc] = await PartIssue.create(
        [
          {
            _id: issueId,
            issueNumber,
            type: 'rejection',
            status: 'resolved',
            batchId: batch._id,
            batchCode,
            batchItemId: bi._id,
            vendorId: batch.vendorId,
            vendorCode: batch.vendorCode ?? null,
            vendorName: batch.vendorName,
            vendorMobile: batch.vendorMobile,
            sourceType: bi.sourceType,
            sourceId: bi.sourceId,
            refCode: bi.refCode,
            deviceLabel: bi.deviceLabel,
            partId: bi.partId,
            partName: bi.name,
            orderedQty: bi.qty,
            qty: bi.qty,
            reason: rej.reason,
            note: rej.note?.trim() || null,
            requeue: rej.requeue !== false,
            proofImage: proofMap.get(bi._id.toString()) ?? null,
            oldVendorCost: 0,
            oldVendorAmount: 0,
            vendorDelta: 0,
            oldCustomerPrice: 0,
            whatsappMessage,
            resolvedAt: now,
            resolvedBy: admin._id,
            createdBy: admin._id,
            updatedBy: admin._id,
          },
        ],
        { session }
      );
      onRollback(() => PartIssue.deleteOne({ _id: issueId }));
      bi.status = 'rejected';
      bi.rejectedReason = rej.reason;
      bi.returnedQty = bi.qty;
      bi.lastIssueId = issueId;
      createdIssues.push(issueDoc.toObject());
      rejectedCount += 1;
    };

    for (const group of bySource.values()) {
      let groupVendorTotal = 0;
      const groupReceivedPartIds = [];

      if (group.sourceType === 'repair') {
        const job = await RepairJob.findById(group.sourceId).session(session);
        if (job) {
          const prevParts = job.parts.map((p) => p.toObject());
          const prevReqs = job.partRequests.map((r) => r.toObject());

          for (const bi of group.batchItems) {
            const part = job.parts.id(bi.partId);
            const checked = checkedMap.get(bi._id.toString());
            const rejected = rejectMap.get(bi._id.toString());
            if (checked) {
              const qty = Number(bi.qty) || 1;
              const vendorCost = roundMoney(checked.vendorCost);
              const vendorAmount = roundMoney(qty * vendorCost);
              const customerPrice =
                checked.customerPrice !== undefined ? roundMoney(checked.customerPrice) : vendorCost;

              bi.status = 'received';
              bi.vendorCost = vendorCost;
              bi.vendorAmount = vendorAmount;
              bi.customerPrice = customerPrice;
              bi.receivedAt = now;

              if (part && part.status === 'requested') {
                part.status = 'received';
                part.vendorCost = vendorCost;
                part.vendorAmount = vendorAmount;
                part.rate = customerPrice;
                part.amount = roundMoney(qty * customerPrice);
                part.receivedAt = now;
              }

              groupVendorTotal = roundMoney(groupVendorTotal + vendorAmount);
              groupReceivedPartIds.push(bi.partId);
              receivedCount += 1;
            } else if (rejected) {
              await createRejectionIssue(bi, rejected);
              if (part && part.status === 'requested') {
                if (rejected.requeue !== false) {
                  part.status = 'pending';
                  part.vendorId = null;
                  part.vendorName = null;
                  part.vendorMobile = null;
                  part.requestedAt = null;
                } else {
                  part.deleteOne();
                }
              }
            } else {
              bi.status = 'returned_pending';
              if (part && part.status === 'requested') {
                part.status = 'pending';
                part.vendorId = null;
                part.vendorName = null;
                part.vendorMobile = null;
                part.requestedAt = null;
              }
              returnedCount += 1;
            }
          }

          const reqEntry = job.partRequests.id(group.partRequestId);
          if (reqEntry) {
            reqEntry.receivedPartIds = [
              ...new Set([
                ...(reqEntry.receivedPartIds ?? []).map(String),
                ...groupReceivedPartIds.map(String),
              ]),
            ].map((s) => new mongoose.Types.ObjectId(s));
            reqEntry.totalVendorAmount = roundMoney((reqEntry.totalVendorAmount ?? 0) + groupVendorTotal);
            reqEntry.receivedAt = now;
            reqEntry.receivedBy = admin._id;
            reqEntry.status =
              reqEntry.receivedPartIds.length === reqEntry.parts.length ? 'received' : 'partial';
          }
          job.updatedBy = admin._id;
          await job.save({ session });
          onRollback(() =>
            RepairJob.updateOne({ _id: job._id }, { $set: { parts: prevParts, partRequests: prevReqs } })
          );
        }
      } else {
        const unit = await RefurbishedPhone.findById(group.sourceId).session(session);
        if (unit) {
          const prevCosts = unit.pricing.refurbCosts.map((p) => p.toObject());
          const prevReqs = unit.partRequests.map((r) => r.toObject());

          for (const bi of group.batchItems) {
            const part = unit.pricing.refurbCosts.id(bi.partId);
            const checked = checkedMap.get(bi._id.toString());
            const rejected = rejectMap.get(bi._id.toString());
            if (checked) {
              const qty = Number(bi.qty) || 1;
              const vendorCost = roundMoney(checked.vendorCost);
              const vendorAmount = roundMoney(qty * vendorCost);
              const customerPrice =
                checked.customerPrice !== undefined ? roundMoney(checked.customerPrice) : vendorCost;

              bi.status = 'received';
              bi.vendorCost = vendorCost;
              bi.vendorAmount = vendorAmount;
              bi.customerPrice = customerPrice;
              bi.receivedAt = now;

              if (part && part.status === 'requested') {
                part.status = 'received';
                part.vendorCost = vendorCost;
                part.vendorAmount = vendorAmount;
                part.amount = roundMoney(qty * customerPrice);
                part.receivedAt = now;
              }

              groupVendorTotal = roundMoney(groupVendorTotal + vendorAmount);
              groupReceivedPartIds.push(bi.partId);
              receivedCount += 1;
            } else if (rejected) {
              await createRejectionIssue(bi, rejected);
              if (part && part.status === 'requested') {
                if (rejected.requeue !== false) {
                  part.status = 'pending';
                  part.vendorId = null;
                  part.vendorName = null;
                  part.vendorMobile = null;
                  part.requestedAt = null;
                } else {
                  part.deleteOne();
                }
              }
            } else {
              bi.status = 'returned_pending';
              if (part && part.status === 'requested') {
                part.status = 'pending';
                part.vendorId = null;
                part.vendorName = null;
                part.vendorMobile = null;
                part.requestedAt = null;
              }
              returnedCount += 1;
            }
          }

          const reqEntry = unit.partRequests.id(group.partRequestId);
          if (reqEntry) {
            reqEntry.receivedPartIds = [
              ...new Set([
                ...(reqEntry.receivedPartIds ?? []).map(String),
                ...groupReceivedPartIds.map(String),
              ]),
            ].map((s) => new mongoose.Types.ObjectId(s));
            reqEntry.totalVendorAmount = roundMoney((reqEntry.totalVendorAmount ?? 0) + groupVendorTotal);
            reqEntry.receivedAt = now;
            reqEntry.receivedBy = admin._id;
            reqEntry.status =
              reqEntry.receivedPartIds.length === reqEntry.parts.length ? 'received' : 'partial';
          }
          unit.updatedBy = admin._id;
          await unit.save({ session });
          onRollback(() =>
            RefurbishedPhone.updateOne(
              { _id: unit._id },
              { $set: { 'pricing.refurbCosts': prevCosts, partRequests: prevReqs } }
            )
          );
        }
      }

      totalVendorAdded = roundMoney(totalVendorAdded + groupVendorTotal);
    }

    if (totalVendorAdded > 0) {
      await Vendor.updateOne(
        { _id: batch.vendorId },
        { $inc: { currentBalance: totalVendorAdded } },
        { session }
      );
      onRollback(() =>
        Vendor.updateOne({ _id: batch.vendorId }, { $inc: { currentBalance: -totalVendorAdded } })
      );
    }

    batch.totalVendorAmount = roundMoney((batch.totalVendorAmount ?? 0) + totalVendorAdded);
    batch.status = recomputeBatchStatus(batch);
    if (batch.status === 'received' || batch.status === 'partial') batch.receivedAt = now;
    if (batch.status === 'cancelled') batch.cancelledAt = now;
    batch.receivedBy = admin._id;
    batch.updatedBy = admin._id;
    await batch.save({ session });

    return {
      batch: batch.toObject(),
      receivedCount,
      returnedCount,
      rejectedCount,
      addedToVendorBalance: totalVendorAdded,
      issues: createdIssues,
    };
  });

  return {
    batch: serializeBatch(result.batch),
    receivedCount: result.receivedCount,
    returnedCount: result.returnedCount,
    rejectedCount: result.rejectedCount,
    addedToVendorBalance: result.addedToVendorBalance,
    issues: result.issues.map(serializePartIssue),
  };
};

// ---- Cancel Batch & Revert Unreceived Parts -----------------------------

export const cancelPartsBatch = async (id, { reason } = {}, admin) => {
  const result = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const batch = await PartsOrderBatch.findById(id).session(session);
    if (!batch) throw ApiError.notFound('WhatsApp parts batch not found');
    if (batch.status === 'cancelled') throw ApiError.conflict('Batch is already cancelled');
    if (batch.status === 'received') throw ApiError.conflict('Received batches cannot be cancelled');

    const requestedItems = batch.items.filter((i) => i.status === 'requested');
    const bySource = new Map();
    for (const bi of requestedItems) {
      const key = `${bi.sourceType}:${bi.sourceId.toString()}:${bi.partRequestId.toString()}`;
      if (!bySource.has(key)) {
        bySource.set(key, {
          sourceType: bi.sourceType,
          sourceId: bi.sourceId,
          partRequestId: bi.partRequestId,
          batchItems: [],
        });
      }
      bySource.get(key).batchItems.push(bi);
    }

    const now = new Date();
    for (const group of bySource.values()) {
      if (group.sourceType === 'repair') {
        const job = await RepairJob.findById(group.sourceId).session(session);
        if (job) {
          const prevParts = job.parts.map((p) => p.toObject());
          for (const bi of group.batchItems) {
            bi.status = 'returned_pending';
            const part = job.parts.id(bi.partId);
            if (part && part.status === 'requested') {
              part.status = 'pending';
              part.vendorId = null;
              part.vendorName = null;
              part.vendorMobile = null;
              part.requestedAt = null;
            }
          }
          const reqEntry = job.partRequests.id(group.partRequestId);
          if (reqEntry && reqEntry.status === 'requested') {
            reqEntry.status = 'partial';
            reqEntry.receivedAt = now;
            reqEntry.receivedBy = admin._id;
          }
          await job.save({ session });
          onRollback(() => RepairJob.updateOne({ _id: job._id }, { $set: { parts: prevParts } }));
        }
      } else {
        const unit = await RefurbishedPhone.findById(group.sourceId).session(session);
        if (unit) {
          const prevCosts = unit.pricing.refurbCosts.map((p) => p.toObject());
          for (const bi of group.batchItems) {
            bi.status = 'returned_pending';
            const part = unit.pricing.refurbCosts.id(bi.partId);
            if (part && part.status === 'requested') {
              part.status = 'pending';
              part.vendorId = null;
              part.vendorName = null;
              part.vendorMobile = null;
              part.requestedAt = null;
            }
          }
          const reqEntry = unit.partRequests.id(group.partRequestId);
          if (reqEntry && reqEntry.status === 'requested') {
            reqEntry.status = 'partial';
            reqEntry.receivedAt = now;
            reqEntry.receivedBy = admin._id;
          }
          await unit.save({ session });
          onRollback(() =>
            RefurbishedPhone.updateOne({ _id: unit._id }, { $set: { 'pricing.refurbCosts': prevCosts } })
          );
        }
      }
    }

    batch.status = 'cancelled';
    batch.cancelledAt = now;
    if (reason?.trim()) batch.note = [batch.note, `Cancelled: ${reason.trim()}`].filter(Boolean).join(' · ').slice(0, 250);
    batch.updatedBy = admin._id;
    await batch.save({ session });
    return batch.toObject();
  });

  return serializeBatch(result);
};

// ---- Two-way Sync from Individual Job/Refurbished Receive ---------------

export const syncBatchFromSourceReceive = async ({
  batchId,
  sourceType,
  sourceId,
  updates = [],
  addedVendorAmount = 0,
  adminId = null,
}) => {
  if (!batchId || !updates.length) return;
  const batch = await PartsOrderBatch.findById(batchId);
  if (!batch) return;

  const now = new Date();
  const updateMap = new Map(updates.map((u) => [String(u.partId), u]));
  for (const bi of batch.items) {
    if (bi.sourceType !== sourceType || bi.sourceId.toString() !== sourceId.toString()) continue;
    const u = updateMap.get(bi.partId.toString());
    if (!u) continue;
    if (u.received) {
      bi.status = 'received';
      bi.vendorCost = roundMoney(u.vendorCost);
      bi.vendorAmount = roundMoney(u.vendorAmount);
      bi.customerPrice = roundMoney(u.customerPrice);
      bi.receivedAt = now;
    } else if (bi.status === 'requested') {
      bi.status = 'returned_pending';
    }
  }
  batch.totalVendorAmount = roundMoney((batch.totalVendorAmount ?? 0) + addedVendorAmount);
  batch.status = recomputeBatchStatus(batch);
  if (batch.status === 'received' || batch.status === 'partial') batch.receivedAt = now;
  batch.updatedBy = adminId;
  await batch.save();
};
