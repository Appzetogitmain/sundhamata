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
import { formatPartsBatchCode } from '../models/PartsOrderBatch.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';
import { runAtomic } from '../utils/transaction.js';
import { buildPartIssueWhatsAppMessage, buildWhatsAppUrl } from '../utils/whatsapp.js';
import { resolveProofByKey } from './partIssueProof.service.js';

const roundMoney = (v) => Math.round((Number(v) || 0) * 100) / 100;

export const serializePartIssue = (doc) => {
  const issueCode = formatPartIssueCode(doc.issueNumber, doc.type);
  return {
    id: doc._id.toString(),
    issueCode,
    issueNumber: doc.issueNumber,
    type: doc.type,
    status: doc.status,
    batchId: doc.batchId.toString(),
    batchCode: doc.batchCode,
    batchItemId: doc.batchItemId.toString(),
    vendorId: doc.vendorId.toString(),
    vendorCode: doc.vendorCode ?? null,
    vendorName: doc.vendorName,
    vendorMobile: doc.vendorMobile,
    sourceType: doc.sourceType,
    sourceId: doc.sourceId.toString(),
    refCode: doc.refCode,
    deviceLabel: doc.deviceLabel,
    partId: doc.partId.toString(),
    splitPartId: doc.splitPartId ? doc.splitPartId.toString() : null,
    partName: doc.partName,
    newPartName: doc.newPartName ?? null,
    orderedQty: doc.orderedQty,
    qty: doc.qty,
    reason: doc.reason,
    reasonLabel: PART_ISSUE_REASON_LABELS[doc.reason] ?? doc.reason,
    note: doc.note ?? null,
    requeue: Boolean(doc.requeue),
    proofImage: doc.proofImage?.key
      ? {
          key: doc.proofImage.key,
          path: `/part-issue-proofs/${doc.proofImage.key}`,
          contentType: doc.proofImage.contentType,
          size: doc.proofImage.size,
          uploadedAt: doc.proofImage.uploadedAt,
        }
      : null,
    oldVendorCost: roundMoney(doc.oldVendorCost ?? 0),
    oldVendorAmount: roundMoney(doc.oldVendorAmount ?? 0),
    newVendorCost: doc.newVendorCost !== null && doc.newVendorCost !== undefined ? roundMoney(doc.newVendorCost) : null,
    newVendorAmount: doc.newVendorAmount !== null && doc.newVendorAmount !== undefined ? roundMoney(doc.newVendorAmount) : null,
    vendorDelta: roundMoney(doc.vendorDelta ?? 0),
    oldCustomerPrice: roundMoney(doc.oldCustomerPrice ?? 0),
    newCustomerPrice: doc.newCustomerPrice !== null && doc.newCustomerPrice !== undefined ? roundMoney(doc.newCustomerPrice) : null,
    billedGuardApplied: Boolean(doc.billedGuardApplied),
    whatsappMessage: doc.whatsappMessage,
    whatsappUrl: buildWhatsAppUrl(doc.vendorMobile, doc.whatsappMessage || ''),
    resolvedAt: doc.resolvedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
};

const getOpenExchangeQty = async (batchItemId, session = null) => {
  const rows = await PartIssue.find(
    { batchItemId, type: 'exchange', status: 'open' },
    { qty: 1 }
  )
    .session(session)
    .lean();
  return rows.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
};

const findBatchAndItem = async (batchId, itemId, session) => {
  const batch = await PartsOrderBatch.findById(batchId).session(session);
  if (!batch) throw ApiError.notFound('WhatsApp order batch not found');
  const item = batch.items.id(itemId);
  if (!item) throw ApiError.notFound('Part item not found in this batch');
  return { batch, item };
};

const adjustPartRequestTotal = async ({ sourceType, sourceId, partRequestId, vendorDelta, session }) => {
  if (!vendorDelta || !partRequestId) return;
  const Model = sourceType === 'repair' ? RepairJob : RefurbishedPhone;
  const doc = await Model.findById(sourceId).session(session);
  const reqEntry = doc?.partRequests?.id(partRequestId);
  if (!reqEntry) return;
  reqEntry.totalVendorAmount = Math.max(0, roundMoney((Number(reqEntry.totalVendorAmount) || 0) + vendorDelta));
  await doc.save({ session });
};

const applySourceReturnOrRemove = async ({
  sourceType,
  sourceId,
  partId,
  qty,
  requeue,
  session,
  onRollback,
  adminId,
}) => {
  if (sourceType === 'repair') {
    const job = await RepairJob.findById(sourceId).session(session);
    if (!job) return { billedGuardApplied: false };
    if (job.purchaseId) return { billedGuardApplied: true };

    const prevParts = job.parts.map((p) => p.toObject());
    const part = job.parts.id(partId);
    if (part) {
      if (qty < part.qty) {
        part.qty -= qty;
        part.amount = roundMoney(part.qty * (part.rate || 0));
        part.vendorAmount = roundMoney(part.qty * (part.vendorCost || 0));
        if (requeue) {
          job.parts.push({
            name: part.name,
            qty,
            rate: 0,
            amount: 0,
            vendorCost: 0,
            vendorAmount: 0,
            source: 'vendor',
            status: 'pending',
            vendorId: null,
            vendorName: null,
            vendorMobile: null,
            requestedAt: null,
            receivedAt: null,
          });
        }
      } else if (requeue) {
        part.status = 'pending';
        part.rate = 0;
        part.amount = 0;
        part.vendorCost = 0;
        part.vendorAmount = 0;
        part.vendorId = null;
        part.vendorName = null;
        part.vendorMobile = null;
        part.requestedAt = null;
        part.receivedAt = null;
      } else {
        part.deleteOne();
      }
      job.updatedBy = adminId;
      await job.save({ session });
      onRollback(() => RepairJob.updateOne({ _id: job._id }, { $set: { parts: prevParts } }));
    }
    return { billedGuardApplied: false };
  }

  const unit = await RefurbishedPhone.findById(sourceId).session(session);
  if (!unit) return { billedGuardApplied: false };
  if (unit.status === 'sold') return { billedGuardApplied: true };

  const prevCosts = unit.pricing.refurbCosts.map((c) => c.toObject());
  const part = unit.pricing.refurbCosts.id(partId);
  if (part) {
    if (qty < part.qty) {
      const unitCustomer = roundMoney((part.amount || 0) / (part.qty || 1));
      part.qty -= qty;
      part.amount = roundMoney(part.qty * unitCustomer);
      part.vendorAmount = roundMoney(part.qty * (part.vendorCost || 0));
      if (requeue) {
        unit.pricing.refurbCosts.push({
          label: part.label,
          qty,
          amount: 0,
          vendorCost: 0,
          vendorAmount: 0,
          source: 'vendor',
          status: 'pending',
          vendorId: null,
          vendorName: null,
          vendorMobile: null,
          requestedAt: null,
          receivedAt: null,
        });
      }
    } else if (requeue) {
      part.status = 'pending';
      part.amount = 0;
      part.vendorCost = 0;
      part.vendorAmount = 0;
      part.vendorId = null;
      part.vendorName = null;
      part.vendorMobile = null;
      part.requestedAt = null;
      part.receivedAt = null;
    } else {
      part.deleteOne();
    }
    unit.updatedBy = adminId;
    await unit.save({ session });
    onRollback(() =>
      RefurbishedPhone.updateOne({ _id: unit._id }, { $set: { 'pricing.refurbCosts': prevCosts } })
    );
  }
  return { billedGuardApplied: false };
};

// ---- Return After Receiving ---------------------------------------------

export const createBatchItemReturn = async (
  batchId,
  itemId,
  { qty, reason, note, proofKey, requeue = true },
  admin
) => {
  const proofImage = await resolveProofByKey(proofKey, admin, { required: reason === 'damaged' });

  const result = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const { batch, item } = await findBatchAndItem(batchId, itemId, session);
    if (item.status !== 'received') {
      throw ApiError.conflict('Only received parts can be returned.');
    }

    const openExQty = await getOpenExchangeQty(item._id, session);
    const availableQty = (Number(item.qty) || 0) - (Number(item.returnedQty) || 0) - openExQty;
    const returnQty = qty !== undefined ? Number(qty) : availableQty;
    if (!Number.isInteger(returnQty) || returnQty < 1 || returnQty > availableQty) {
      throw ApiError.unprocessable(
        availableQty > 0
          ? `Return quantity must be between 1 and ${availableQty}.`
          : 'No returnable quantity remains for this part.'
      );
    }

    const oldVendorCost = roundMoney(item.vendorCost ?? 0);
    const oldVendorAmount = roundMoney(returnQty * oldVendorCost);
    const vendorDelta = -oldVendorAmount;

    const { billedGuardApplied } = await applySourceReturnOrRemove({
      sourceType: item.sourceType,
      sourceId: item.sourceId,
      partId: item.partId,
      qty: returnQty,
      requeue,
      session,
      onRollback,
      adminId: admin._id,
    });

    if (vendorDelta !== 0) {
      await Vendor.updateOne(
        { _id: batch.vendorId },
        { $inc: { currentBalance: vendorDelta } },
        { session }
      );
      onRollback(() =>
        Vendor.updateOne({ _id: batch.vendorId }, { $inc: { currentBalance: -vendorDelta } })
      );
    }

    const issueNumber = await nextSequence(PART_ISSUE_SEQUENCE, session);
    const issueCode = formatPartIssueCode(issueNumber, 'return');
    const batchCode = formatPartsBatchCode(batch.batchNumber);
    const reasonLabel = PART_ISSUE_REASON_LABELS[reason] ?? reason;
    const whatsappMessage = buildPartIssueWhatsAppMessage({
      vendorName: batch.vendorContactPerson || batch.vendorName,
      issueCode,
      batchCode,
      type: 'return',
      refCode: item.refCode,
      deviceLabel: item.deviceLabel,
      partName: item.name,
      qty: returnQty,
      reasonLabel,
      note: note ?? null,
    });

    const now = new Date();
    const issueId = new mongoose.Types.ObjectId();
    const [issueDoc] = await PartIssue.create(
      [
        {
          _id: issueId,
          issueNumber,
          type: 'return',
          status: 'resolved',
          batchId: batch._id,
          batchCode,
          batchItemId: item._id,
          vendorId: batch.vendorId,
          vendorCode: batch.vendorCode ?? null,
          vendorName: batch.vendorName,
          vendorMobile: batch.vendorMobile,
          sourceType: item.sourceType,
          sourceId: item.sourceId,
          refCode: item.refCode,
          deviceLabel: item.deviceLabel,
          partId: item.partId,
          partName: item.name,
          orderedQty: item.qty,
          qty: returnQty,
          reason,
          note: note?.trim() || null,
          requeue: Boolean(requeue),
          proofImage,
          oldVendorCost,
          oldVendorAmount,
          newVendorCost: null,
          newVendorAmount: null,
          vendorDelta,
          oldCustomerPrice: roundMoney(item.customerPrice ?? 0),
          newCustomerPrice: null,
          billedGuardApplied,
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

    item.returnedQty = (Number(item.returnedQty) || 0) + returnQty;
    if (item.returnedQty >= item.qty) {
      item.status = 'returned';
    }
    item.adjustmentAmount = roundMoney((Number(item.adjustmentAmount) || 0) + vendorDelta);
    item.lastIssueId = issueId;
    batch.totalVendorAmount = roundMoney((Number(batch.totalVendorAmount) || 0) + vendorDelta);
    batch.updatedBy = admin._id;
    await batch.save({ session });
    await adjustPartRequestTotal({
      sourceType: item.sourceType,
      sourceId: item.sourceId,
      partRequestId: item.partRequestId,
      vendorDelta,
      session,
    });

    return issueDoc.toObject();
  });

  const issue = serializePartIssue(result);
  return { issue, whatsappMessage: issue.whatsappMessage, whatsappUrl: issue.whatsappUrl };
};

// ---- Start Exchange (Wait for Replacement) ------------------------------

export const createBatchItemExchange = async (
  batchId,
  itemId,
  { qty, reason, note, proofKey },
  admin
) => {
  const proofImage = await resolveProofByKey(proofKey, admin, { required: reason === 'damaged' });

  const result = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const { batch, item } = await findBatchAndItem(batchId, itemId, session);
    if (item.status !== 'received') {
      throw ApiError.conflict('Only received parts can be exchanged.');
    }

    const openExQty = await getOpenExchangeQty(item._id, session);
    const availableQty = (Number(item.qty) || 0) - (Number(item.returnedQty) || 0) - openExQty;
    const exchangeQty = qty !== undefined ? Number(qty) : availableQty;
    if (!Number.isInteger(exchangeQty) || exchangeQty < 1 || exchangeQty > availableQty) {
      throw ApiError.unprocessable(
        availableQty > 0
          ? `Exchange quantity must be between 1 and ${availableQty}.`
          : 'No exchangeable quantity remains for this part.'
      );
    }

    let splitPartId = null;
    let billedGuardApplied = false;

    if (item.sourceType === 'repair') {
      const job = await RepairJob.findById(item.sourceId).session(session);
      if (job?.purchaseId) {
        billedGuardApplied = true;
      } else if (job) {
        const prevParts = job.parts.map((p) => p.toObject());
        const part = job.parts.id(item.partId);
        if (part) {
          if (exchangeQty < part.qty) {
            part.qty -= exchangeQty;
            part.amount = roundMoney(part.qty * (part.rate || 0));
            part.vendorAmount = roundMoney(part.qty * (part.vendorCost || 0));
            splitPartId = new mongoose.Types.ObjectId();
            job.parts.push({
              _id: splitPartId,
              name: part.name,
              qty: exchangeQty,
              rate: part.rate,
              amount: roundMoney(exchangeQty * (part.rate || 0)),
              vendorCost: part.vendorCost,
              vendorAmount: roundMoney(exchangeQty * (part.vendorCost || 0)),
              source: 'vendor',
              status: 'exchange_pending',
              vendorId: part.vendorId,
              vendorName: part.vendorName,
              vendorMobile: part.vendorMobile,
              requestedAt: part.requestedAt,
              receivedAt: part.receivedAt,
            });
          } else {
            part.status = 'exchange_pending';
          }
          job.updatedBy = admin._id;
          await job.save({ session });
          onRollback(() => RepairJob.updateOne({ _id: job._id }, { $set: { parts: prevParts } }));
        }
      }
    } else {
      const unit = await RefurbishedPhone.findById(item.sourceId).session(session);
      if (unit?.status === 'sold') {
        billedGuardApplied = true;
      } else if (unit) {
        const prevCosts = unit.pricing.refurbCosts.map((c) => c.toObject());
        const part = unit.pricing.refurbCosts.id(item.partId);
        if (part) {
          if (exchangeQty < part.qty) {
            const unitCust = roundMoney((part.amount || 0) / (part.qty || 1));
            part.qty -= exchangeQty;
            part.amount = roundMoney(part.qty * unitCust);
            part.vendorAmount = roundMoney(part.qty * (part.vendorCost || 0));
            splitPartId = new mongoose.Types.ObjectId();
            unit.pricing.refurbCosts.push({
              _id: splitPartId,
              label: part.label,
              qty: exchangeQty,
              amount: roundMoney(exchangeQty * unitCust),
              vendorCost: part.vendorCost,
              vendorAmount: roundMoney(exchangeQty * (part.vendorCost || 0)),
              source: 'vendor',
              status: 'exchange_pending',
              vendorId: part.vendorId,
              vendorName: part.vendorName,
              vendorMobile: part.vendorMobile,
              requestedAt: part.requestedAt,
              receivedAt: part.receivedAt,
            });
          } else {
            part.status = 'exchange_pending';
          }
          unit.updatedBy = admin._id;
          await unit.save({ session });
          onRollback(() =>
            RefurbishedPhone.updateOne({ _id: unit._id }, { $set: { 'pricing.refurbCosts': prevCosts } })
          );
        }
      }
    }

    const oldVendorCost = roundMoney(item.vendorCost ?? 0);
    const oldVendorAmount = roundMoney(exchangeQty * oldVendorCost);
    const issueNumber = await nextSequence(PART_ISSUE_SEQUENCE, session);
    const issueCode = formatPartIssueCode(issueNumber, 'exchange');
    const batchCode = formatPartsBatchCode(batch.batchNumber);
    const reasonLabel = PART_ISSUE_REASON_LABELS[reason] ?? reason;
    const whatsappMessage = buildPartIssueWhatsAppMessage({
      vendorName: batch.vendorContactPerson || batch.vendorName,
      issueCode,
      batchCode,
      type: 'exchange',
      refCode: item.refCode,
      deviceLabel: item.deviceLabel,
      partName: item.name,
      qty: exchangeQty,
      reasonLabel,
      note: note ?? null,
    });

    const issueId = new mongoose.Types.ObjectId();
    const [issueDoc] = await PartIssue.create(
      [
        {
          _id: issueId,
          issueNumber,
          type: 'exchange',
          status: 'open',
          batchId: batch._id,
          batchCode,
          batchItemId: item._id,
          vendorId: batch.vendorId,
          vendorCode: batch.vendorCode ?? null,
          vendorName: batch.vendorName,
          vendorMobile: batch.vendorMobile,
          sourceType: item.sourceType,
          sourceId: item.sourceId,
          refCode: item.refCode,
          deviceLabel: item.deviceLabel,
          partId: item.partId,
          splitPartId,
          partName: item.name,
          orderedQty: item.qty,
          qty: exchangeQty,
          reason,
          note: note?.trim() || null,
          requeue: false,
          proofImage,
          oldVendorCost,
          oldVendorAmount,
          newVendorCost: null,
          newVendorAmount: null,
          vendorDelta: 0,
          oldCustomerPrice: roundMoney(item.customerPrice ?? 0),
          newCustomerPrice: null,
          billedGuardApplied,
          whatsappMessage,
          createdBy: admin._id,
          updatedBy: admin._id,
        },
      ],
      { session }
    );
    onRollback(() => PartIssue.deleteOne({ _id: issueId }));

    item.exchangedQty = (Number(item.exchangedQty) || 0) + exchangeQty;
    item.lastIssueId = issueId;
    batch.updatedBy = admin._id;
    await batch.save({ session });

    return issueDoc.toObject();
  });

  const issue = serializePartIssue(result);
  return { issue, whatsappMessage: issue.whatsappMessage, whatsappUrl: issue.whatsappUrl };
};

// ---- Resolve Exchange (Replacement Arrived, Price Diff Applied) ---------

export const resolveExchange = async (
  issueId,
  { newVendorCost, newCustomerPrice, newPartName, note },
  admin
) => {
  const result = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const issue = await PartIssue.findById(issueId).session(session);
    if (!issue) throw ApiError.notFound('Part return/exchange record not found');
    if (issue.type !== 'exchange' || issue.status !== 'open') {
      throw ApiError.conflict('Only open exchange records can receive a replacement.');
    }

    const { batch, item } = await findBatchAndItem(issue.batchId, issue.batchItemId, session);
    const nextVendorCost = roundMoney(newVendorCost);
    const nextVendorAmount = roundMoney(issue.qty * nextVendorCost);
    const vendorDelta = roundMoney(nextVendorAmount - roundMoney(issue.oldVendorAmount));
    const nextCustomerPrice =
      newCustomerPrice !== undefined ? roundMoney(newCustomerPrice) : nextVendorCost;
    const cleanNewName = newPartName?.trim() || null;
    const targetPartId = issue.splitPartId || issue.partId;
    const now = new Date();

    if (vendorDelta !== 0) {
      await Vendor.updateOne(
        { _id: issue.vendorId },
        { $inc: { currentBalance: vendorDelta } },
        { session }
      );
      onRollback(() =>
        Vendor.updateOne({ _id: issue.vendorId }, { $inc: { currentBalance: -vendorDelta } })
      );
    }

    if (!issue.billedGuardApplied) {
      if (issue.sourceType === 'repair') {
        const job = await RepairJob.findById(issue.sourceId).session(session);
        if (job && !job.purchaseId) {
          const prevParts = job.parts.map((p) => p.toObject());
          const part = job.parts.id(targetPartId);
          if (part) {
            if (cleanNewName) part.name = cleanNewName;
            part.status = 'received';
            part.vendorCost = nextVendorCost;
            part.vendorAmount = nextVendorAmount;
            part.rate = nextCustomerPrice;
            part.amount = roundMoney(part.qty * nextCustomerPrice);
            part.receivedAt = now;
            job.updatedBy = admin._id;
            await job.save({ session });
            onRollback(() => RepairJob.updateOne({ _id: job._id }, { $set: { parts: prevParts } }));
          }
        }
      } else {
        const unit = await RefurbishedPhone.findById(issue.sourceId).session(session);
        if (unit && unit.status !== 'sold') {
          const prevCosts = unit.pricing.refurbCosts.map((c) => c.toObject());
          const part = unit.pricing.refurbCosts.id(targetPartId);
          if (part) {
            if (cleanNewName) part.label = cleanNewName;
            part.status = 'received';
            part.vendorCost = nextVendorCost;
            part.vendorAmount = nextVendorAmount;
            part.amount = roundMoney(part.qty * nextCustomerPrice);
            part.receivedAt = now;
            unit.updatedBy = admin._id;
            await unit.save({ session });
            onRollback(() =>
              RefurbishedPhone.updateOne({ _id: unit._id }, { $set: { 'pricing.refurbCosts': prevCosts } })
            );
          }
        }
      }
    }

    if (issue.qty === item.qty) {
      item.vendorCost = nextVendorCost;
      item.vendorAmount = nextVendorAmount;
      item.customerPrice = nextCustomerPrice;
      if (cleanNewName) item.name = cleanNewName;
    }
    item.adjustmentAmount = roundMoney((Number(item.adjustmentAmount) || 0) + vendorDelta);
    batch.totalVendorAmount = roundMoney((Number(batch.totalVendorAmount) || 0) + vendorDelta);
    batch.updatedBy = admin._id;
    await batch.save({ session });
    await adjustPartRequestTotal({
      sourceType: issue.sourceType,
      sourceId: issue.sourceId,
      partRequestId: item.partRequestId,
      vendorDelta,
      session,
    });

    issue.status = 'resolved';
    issue.newVendorCost = nextVendorCost;
    issue.newVendorAmount = nextVendorAmount;
    issue.newCustomerPrice = nextCustomerPrice;
    issue.newPartName = cleanNewName;
    issue.vendorDelta = vendorDelta;
    if (note?.trim()) {
      issue.note = [issue.note, `Replacement: ${note.trim()}`].filter(Boolean).join(' · ').slice(0, 300);
    }
    issue.resolvedAt = now;
    issue.resolvedBy = admin._id;
    issue.updatedBy = admin._id;
    await issue.save({ session });

    return issue.toObject();
  });

  return { issue: serializePartIssue(result), vendorDelta: roundMoney(result.vendorDelta) };
};

// ---- Convert Open Exchange to Return (Credit Vendor) --------------------

export const convertExchangeToReturn = async (issueId, { requeue = true, note }, admin) => {
  const result = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const issue = await PartIssue.findById(issueId).session(session);
    if (!issue) throw ApiError.notFound('Part return/exchange record not found');
    if (issue.type !== 'exchange' || issue.status !== 'open') {
      throw ApiError.conflict('Only open exchange records can be converted to a return.');
    }

    const { batch, item } = await findBatchAndItem(issue.batchId, issue.batchItemId, session);
    const targetPartId = issue.splitPartId || issue.partId;
    const vendorDelta = -roundMoney(issue.oldVendorAmount);
    const now = new Date();

    await applySourceReturnOrRemove({
      sourceType: issue.sourceType,
      sourceId: issue.sourceId,
      partId: targetPartId,
      qty: issue.qty,
      requeue,
      session,
      onRollback,
      adminId: admin._id,
    });

    if (vendorDelta !== 0) {
      await Vendor.updateOne(
        { _id: issue.vendorId },
        { $inc: { currentBalance: vendorDelta } },
        { session }
      );
      onRollback(() =>
        Vendor.updateOne({ _id: issue.vendorId }, { $inc: { currentBalance: -vendorDelta } })
      );
    }

    item.returnedQty = (Number(item.returnedQty) || 0) + issue.qty;
    item.exchangedQty = Math.max(0, (Number(item.exchangedQty) || 0) - issue.qty);
    if (item.returnedQty >= item.qty) {
      item.status = 'returned';
    }
    item.adjustmentAmount = roundMoney((Number(item.adjustmentAmount) || 0) + vendorDelta);
    batch.totalVendorAmount = roundMoney((Number(batch.totalVendorAmount) || 0) + vendorDelta);
    batch.updatedBy = admin._id;
    await batch.save({ session });
    await adjustPartRequestTotal({
      sourceType: issue.sourceType,
      sourceId: issue.sourceId,
      partRequestId: item.partRequestId,
      vendorDelta,
      session,
    });

    const returnCode = formatPartIssueCode(issue.issueNumber, 'return');
    const whatsappMessage = buildPartIssueWhatsAppMessage({
      vendorName: batch.vendorContactPerson || batch.vendorName,
      issueCode: returnCode,
      batchCode: issue.batchCode,
      type: 'return',
      refCode: issue.refCode,
      deviceLabel: issue.deviceLabel,
      partName: issue.partName,
      qty: issue.qty,
      reasonLabel: PART_ISSUE_REASON_LABELS[issue.reason] ?? issue.reason,
      note: note?.trim() || issue.note || null,
    });

    issue.type = 'return';
    issue.status = 'resolved';
    issue.requeue = Boolean(requeue);
    issue.vendorDelta = vendorDelta;
    issue.whatsappMessage = whatsappMessage;
    if (note?.trim()) {
      issue.note = [issue.note, `Converted to return: ${note.trim()}`].filter(Boolean).join(' · ').slice(0, 300);
    }
    issue.resolvedAt = now;
    issue.resolvedBy = admin._id;
    issue.updatedBy = admin._id;
    await issue.save({ session });

    return issue.toObject();
  });

  const issue = serializePartIssue(result);
  return { issue, whatsappMessage: issue.whatsappMessage, whatsappUrl: issue.whatsappUrl };
};

// ---- List Part Issues ---------------------------------------------------

export const listPartIssues = async ({ page = 1, limit = 30, filter = 'all', search, vendorId }) => {
  const query = {};
  if (filter === 'open_exchanges') {
    query.type = 'exchange';
    query.status = 'open';
  } else if (filter === 'returns') {
    query.type = 'return';
  } else if (filter === 'rejections') {
    query.type = 'rejection';
  } else if (filter === 'resolved') {
    query.status = 'resolved';
  }
  if (vendorId) query.vendorId = vendorId;

  if (search) {
    const regex = containsRegex(search);
    query.$or = [
      { batchCode: regex },
      { refCode: regex },
      { partName: regex },
      { vendorName: regex },
      { deviceLabel: regex },
    ];
  }

  const { skip } = buildPagination({ page, limit });
  const [rows, total, openExchanges, returnsCount, rejectionsCount] = await Promise.all([
    PartIssue.find(query).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    PartIssue.countDocuments(query),
    PartIssue.countDocuments({ type: 'exchange', status: 'open' }),
    PartIssue.countDocuments({ type: 'return' }),
    PartIssue.countDocuments({ type: 'rejection' }),
  ]);

  return {
    ...paginated(rows.map(serializePartIssue), { page, limit }, total),
    counts: {
      all: await PartIssue.countDocuments(vendorId ? { vendorId } : {}),
      openExchanges,
      returns: returnsCount,
      rejections: rejectionsCount,
    },
  };
};
