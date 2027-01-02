import { logger } from './logger.js';
import { Counter, Inquiry, PartsOrderBatch, Purchase, RepairJob, nextSequence } from '../models/index.js';
import { LEAD_SEQUENCE } from '../models/Inquiry.js';
import { REPAIR_QUEUE_SEQUENCE } from '../models/RepairJob.js';
import { formatQueueNumber } from '../services/repair.service.js';
import { backfillVerifiedCustomers } from '../services/customerVerification.js';

/**
 * One-off schema migrations, run on every start (each step is idempotent).
 * Mongoose creates new indexes itself but never drops old ones.
 */
export const runMigrations = async () => {
  // Multi-product bills: invoice numbers used to be unique per purchase. Lines of one bill
  // now share the number, guarded by "invoiceNumber_line_ci" instead.
  // Any unique index on the invoice number alone (whatever its name, e.g. "invoiceNumber_ci"
  // or the even older "invoiceNumber_1") would block the second product of a bill.
  const indexes = await Purchase.collection.indexes().catch(() => []);
  const legacy = indexes.filter(
    (index) => index.unique && Object.keys(index.key).length === 1 && index.key.invoiceNumber !== undefined
  );
  for (const index of legacy) {
    await Purchase.collection.dropIndex(index.name);
    logger.info({ index: index.name }, 'Migration: dropped one-purchase-per-invoice index (bills can now have several products)');
  }
  await Purchase.createIndexes();

  // Verified customers (blue tick): customers who already qualify get it straight away
  await backfillVerifiedCustomers();

  // Lead serial numbers ("SM-001"): number leads sent before numbering existed, oldest first
  await backfillLeadNumbers();

  // Repair queue numbers ("Q-01"): deduplicate legacy daily-resetting queue numbers and
  // advance the global counter before enforcing the unique index.
  await backfillUniqueRepairQueueNumbers();
  await RepairJob.createIndexes();

  // Mark fully returned WhatsApp batch items as "returned" instead of stale "received".
  await backfillReturnedBatchItems();
};

export const backfillLeadNumbers = async () => {
  const unnumbered = await Inquiry.find({ leadNumber: { $exists: false } }, { _id: 1 })
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  for (const { _id } of unnumbered) {
    // Straight to the collection: Mongoose drops updates to immutable fields (leadNumber is one)
    await Inquiry.collection.updateOne(
      { _id, leadNumber: { $exists: false } },
      { $set: { leadNumber: await nextSequence(LEAD_SEQUENCE) } }
    );
  }
  if (unnumbered.length) logger.info({ count: unnumbered.length }, 'Migration: numbered existing leads');
};

export const backfillUniqueRepairQueueNumbers = async () => {
  const jobs = await RepairJob.find({}, { _id: 1, queueNumber: 1 })
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  if (!jobs.length) return;

  const seen = new Set();
  const toReassign = [];
  let maxSeq = 0;

  for (const job of jobs) {
    const raw = typeof job.queueNumber === 'string' ? job.queueNumber.trim() : '';
    const norm = raw.toLowerCase();
    const match = /^q-(\d{1,9})$/i.exec(raw);
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]));

    if (!raw || seen.has(norm)) {
      toReassign.push(job._id);
    } else {
      seen.add(norm);
    }
  }

  if (maxSeq > 0) {
    await Counter.updateOne(
      { _id: REPAIR_QUEUE_SEQUENCE },
      { $max: { seq: maxSeq } },
      { upsert: true }
    );
  }

  for (const _id of toReassign) {
    let candidate;
    do {
      candidate = formatQueueNumber(await nextSequence(REPAIR_QUEUE_SEQUENCE));
    } while (seen.has(candidate.toLowerCase()));
    seen.add(candidate.toLowerCase());
    await RepairJob.collection.updateOne({ _id }, { $set: { queueNumber: candidate } });
  }

  if (toReassign.length) {
    logger.info({ count: toReassign.length }, 'Migration: assigned unique global queue numbers to repair jobs');
  }
};

export const backfillReturnedBatchItems = async () => {
  const batches = await PartsOrderBatch.find({
    items: { $elemMatch: { status: 'received', returnedQty: { $gt: 0 } } },
  });
  let updatedCount = 0;
  for (const batch of batches) {
    let changed = false;
    for (const item of batch.items) {
      if (item.status === 'received' && (Number(item.returnedQty) || 0) >= (Number(item.qty) || 1)) {
        item.status = 'returned';
        changed = true;
        updatedCount += 1;
      }
    }
    if (changed) await batch.save();
  }
  if (updatedCount) {
    logger.info({ count: updatedCount }, 'Migration: marked fully returned batch items as returned');
  }
};
