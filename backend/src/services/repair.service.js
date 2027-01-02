import { Counter, Customer, Inquiry, Purchase, RepairJob, Vendor, nextSequence } from '../models/index.js';
import {
  ACTIVE_REPAIR_STATUSES,
  REPAIR_QUEUE_SEQUENCE,
  REPAIR_SEQUENCE,
  formatRepairCode,
  parseRepairCode,
} from '../models/RepairJob.js';
import { formatVendorCode } from '../models/Vendor.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';
import { buildSparePartsWhatsAppMessage, buildWhatsAppUrl } from '../utils/whatsapp.js';
import { notifyCustomer } from './push.service.js';
import { rememberBrandAndModels } from './category.service.js';
import { syncBatchFromSourceReceive } from './partsBatch.service.js';
import { deleteRepairImageFiles } from './repairImage.service.js';

const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

const QUEUE_CI_COLLATION = Object.freeze({ locale: 'en', strength: 2 });

export const formatQueueNumber = (n) => `Q-${String(n).padStart(2, '0')}`;

const queueNumberExists = async (value, excludeId = null) => {
  const filter = { queueNumber: value, ...(excludeId ? { _id: { $ne: excludeId } } : {}) };
  return Boolean(await RepairJob.exists(filter).collation(QUEUE_CI_COLLATION));
};

const ensureQueueNumberAvailable = async (value, excludeId = null) => {
  if (await queueNumberExists(value, excludeId)) {
    throw ApiError.conflict(`Queue number ${value} is already assigned to another job card.`, [
      { field: 'queueNumber', message: 'Queue number must be unique' },
    ]);
  }
};

/** Atomically allocates the next globally unique queue number (never resets daily). */
const allocateUniqueQueueNumber = async () => {
  for (let i = 0; i < 100; i += 1) {
    const candidate = formatQueueNumber(await nextSequence(REPAIR_QUEUE_SEQUENCE));
    if (!(await queueNumberExists(candidate))) return candidate;
  }
  throw ApiError.conflict('Could not allocate a unique queue number. Please retry.');
};

const isQueueDuplicateError = (err) =>
  err?.code === 11000 && Object.keys(err.keyPattern ?? err.keyValue ?? {}).includes('queueNumber');

/** Peeks the next globally unique queue number without incrementing the counter. */
export const peekNextQueueNumber = async () => {
  const doc = await Counter.findById(REPAIR_QUEUE_SEQUENCE).lean();
  let seq = (doc?.seq ?? 0) + 1;
  while (await queueNumberExists(formatQueueNumber(seq))) {
    seq += 1;
  }
  return { queueNumber: formatQueueNumber(seq) };
};

const serializeRepairImageSlot = (img) =>
  img?.key
    ? {
        key: img.key,
        path: `/repair-images/${img.key}`,
        contentType: img.contentType,
        size: img.size,
        uploadedAt: img.uploadedAt,
      }
    : null;

const CUSTOMER_FIELDS = 'name mobile customerCode email';
const STATUS_LABELS = Object.freeze({
  received: 'Received',
  diagnosis: 'Under Diagnosis',
  approved: 'Estimate Approved',
  repairing: 'Repairing',
  ready: 'Ready for Pickup',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
});

const computeParts = (parts = [], existingParts = []) => {
  const existingById = new Map(existingParts.map((p) => [p._id?.toString(), p]));
  return parts.map((p) => {
    const existing = p.id ? existingById.get(String(p.id)) : null;
    const qty = Number(p.qty) || 1;
    const source = p.source ?? existing?.source ?? 'self';
    let status = p.status ?? existing?.status ?? (source === 'vendor' ? 'pending' : 'self');
    if (source === 'self') status = 'self';
    if (source === 'vendor' && status === 'self') status = 'pending';

    const rate = source === 'vendor' && (status === 'pending' || status === 'requested')
      ? 0
      : roundMoney(p.rate ?? existing?.rate ?? 0);
    const vendorCost = source === 'self'
      ? 0
      : roundMoney(p.vendorCost ?? existing?.vendorCost ?? 0);

    return {
      ...(existing?._id ? { _id: existing._id } : {}),
      name: String(p.name).trim(),
      qty,
      rate,
      amount: roundMoney(qty * rate),
      vendorCost,
      vendorAmount: roundMoney(qty * vendorCost),
      source,
      status,
      vendorId: source === 'vendor' && status !== 'pending' ? existing?.vendorId ?? null : null,
      vendorName: source === 'vendor' && status !== 'pending' ? existing?.vendorName ?? null : null,
      vendorMobile: source === 'vendor' && status !== 'pending' ? existing?.vendorMobile ?? null : null,
      requestedAt: source === 'vendor' && status !== 'pending' ? existing?.requestedAt ?? null : null,
      receivedAt:
        source === 'vendor' && (status === 'received' || status === 'exchange_pending')
          ? existing?.receivedAt ?? null
          : null,
    };
  });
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

const computeTotals = (job) => {
  const partsTotal = roundMoney((job.parts ?? []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0));
  const labourCharge = roundMoney(job.labourCharge ?? 0);
  const totalAmount = roundMoney(partsTotal + labourCharge);
  const advancePaid = roundMoney(job.advancePaid ?? 0);
  const balanceDue = roundMoney(Math.max(0, totalAmount - advancePaid));
  return { partsTotal, labourCharge, totalAmount, advancePaid, balanceDue };
};

export const serializeRepairJob = (job, { audience = 'admin' } = {}) => {
  const c = job.customerId;
  const totals = computeTotals(job);
  const base = {
    id: job._id.toString(),
    jobCode: formatRepairCode(job.jobNumber),
    jobNumber: job.jobNumber,
    queueNumber: job.queueNumber ?? null,
    branch: job.branch ?? null,
    inquiryId: job.inquiryId ? job.inquiryId.toString() : null,
    submittedBy: job.submittedBy ?? 'customer',
    repairType: job.repairType ?? 'repair',
    dataBackup: job.dataBackup ?? null,
    advancePaymentMode: job.advancePaymentMode ?? null,
    device: {
      type: job.device?.type ?? 'mobile',
      brand: job.device?.brand ?? '',
      model: job.device?.model ?? '',
      imei: job.device?.imei ?? null,
      serialNumber: job.device?.serialNumber ?? null,
      color: job.device?.color ?? null,
      purchaseDate: job.device?.purchaseDate ?? null,
      condition: job.device?.condition ?? null,
      accessories: job.device?.accessories ?? [],
      ...(audience === 'admin' ? { passcodeNote: job.device?.passcodeNote ?? null } : {}),
    },
    issue: {
      problem: job.issue?.problem ?? '',
      details: job.issue?.details ?? null,
      diagnosis: job.issue?.diagnosis ?? null,
    },
    assignedTechnician: job.assignedTechnician ?? null,
    status: job.status,
    statusLabel: STATUS_LABELS[job.status] ?? job.status,
    statusHistory: (job.statusHistory ?? []).map((entry) => ({
      status: entry.status,
      label: STATUS_LABELS[entry.status] ?? entry.status,
      note: entry.note ?? null,
      at: entry.at,
    })),
    estimate: {
      amount: job.estimate?.amount ?? null,
      expectedDate: job.estimate?.expectedDate ?? null,
      approved: job.estimate?.approved ?? null,
      approvedAt: job.estimate?.approvedAt ?? null,
    },
    parts: (job.parts ?? []).map((p) => ({
      id: p._id?.toString() ?? null,
      name: p.name,
      qty: p.qty,
      rate: roundMoney(p.rate ?? 0),
      amount: roundMoney(p.amount ?? 0),
      ...(audience === 'admin'
        ? {
            vendorCost: roundMoney(p.vendorCost ?? 0),
            vendorAmount: roundMoney(p.vendorAmount ?? 0),
            source: p.source ?? 'self',
            status: p.status ?? 'self',
            vendorId: p.vendorId ? p.vendorId.toString() : null,
            vendorName: p.vendorName ?? null,
            vendorMobile: p.vendorMobile ?? null,
            requestedAt: p.requestedAt ?? null,
            receivedAt: p.receivedAt ?? null,
          }
        : {}),
    })),
    ...(audience === 'admin'
      ? { partRequests: (job.partRequests ?? []).map(serializePartRequest) }
      : {}),
    images: {
      front: serializeRepairImageSlot(job.images?.front),
      back: serializeRepairImageSlot(job.images?.back),
      extra: serializeRepairImageSlot(job.images?.extra),
      extras: (job.images?.extras ?? []).map(serializeRepairImageSlot).filter(Boolean),
    },
    totals,
    billing: {
      purchaseId: job.purchaseId ? job.purchaseId.toString() : null,
      invoiceNumber: job.invoiceNumber ?? null,
      billedAt: job.billedAt ?? null,
      isBilled: Boolean(job.purchaseId),
    },
    deliveredAt: job.deliveredAt ?? null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };

  if (audience !== 'admin') return base;
  const creator = job.createdBy;
  return {
    ...base,
    alternateMobile: job.alternateMobile ?? null,
    contactEmail: job.contactEmail ?? null,
    idReference: job.idReference ?? null,
    receivedBy:
      creator && typeof creator === 'object' && creator.name ? creator.name : null,
    notes: job.notes ?? null,
    customer:
      c && typeof c === 'object' && c.name !== undefined
        ? {
            id: c._id.toString(),
            name: c.name,
            mobile: c.mobile,
            customerCode: c.customerCode,
            email: c.email ?? null,
          }
        : null,
    customerId: c && typeof c === 'object' && c._id ? c._id.toString() : job.customerId?.toString?.() ?? null,
  };
};

const populateJob = (query) => query.populate('customerId', CUSTOMER_FIELDS).populate('createdBy', 'name');

export const createRepairJob = async (input, admin) => {
  const customer = await Customer.findById(input.customerId).lean();
  if (!customer) throw ApiError.notFound('Customer not found');

  const parts = computeParts(input.parts ?? []);
  const jobNumber = await nextSequence(REPAIR_SEQUENCE);
  const explicitQueueNumber = input.queueNumber ? String(input.queueNumber).trim() : '';
  if (explicitQueueNumber) {
    await ensureQueueNumberAvailable(explicitQueueNumber);
  }
  const now = new Date();

  let job;
  const maxAttempts = explicitQueueNumber ? 1 : 5;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const queueNumber = explicitQueueNumber || (await allocateUniqueQueueNumber());
    try {
      job = await RepairJob.create({
        jobNumber,
        queueNumber,
        branch: input.branch ?? null,
        customerId: customer._id,
        alternateMobile: input.alternateMobile ?? null,
        contactEmail: input.contactEmail ?? null,
        submittedBy: input.submittedBy ?? 'customer',
        idReference: input.idReference ?? null,
        repairType: input.repairType ?? 'repair',
        dataBackup: input.dataBackup ?? null,
        advancePaymentMode: input.advancePaymentMode ?? null,
        device: {
          ...input.device,
          imei: input.device.imei ?? null,
          serialNumber: input.device.serialNumber ?? null,
          color: input.device.color ?? null,
          purchaseDate: input.device.purchaseDate ?? null,
          condition: input.device.condition ?? null,
          passcodeNote: input.device.passcodeNote ?? null,
          accessories: input.device.accessories ?? [],
        },
        issue: {
          problem: input.issue.problem,
          details: input.issue.details ?? null,
          diagnosis: input.issue.diagnosis ?? null,
        },
        assignedTechnician: input.assignedTechnician ?? null,
        status: 'received',
        statusHistory: [{ status: 'received', note: 'Job card created', at: now, by: admin._id }],
        estimate: {
          amount: input.estimate?.amount ?? null,
          expectedDate: input.estimate?.expectedDate ?? null,
          approved: null,
          approvedAt: null,
        },
        parts,
        labourCharge: roundMoney(input.labourCharge ?? 0),
        advancePaid: roundMoney(input.advancePaid ?? 0),
        notes: input.notes ?? null,
        createdBy: admin._id,
        updatedBy: admin._id,
      });
      break;
    } catch (err) {
      if (!explicitQueueNumber && isQueueDuplicateError(err) && attempt < maxAttempts - 1) {
        continue;
      }
      throw err;
    }
  }

  const jobCode = formatRepairCode(job.jobNumber);
  await rememberBrandAndModels([{ category: job.device?.type, brand: job.device?.brand, model: job.device?.model }]);
  notifyCustomer(customer._id, {
    title: `Repair Job ${jobCode} Created`,
    body: `We received your ${job.device.brand} ${job.device.model} for repair.`,
    link: '/inquiry',
    data: { type: 'repair', repairJobId: job._id.toString(), status: 'received' },
  });

  const populated = await populateJob(RepairJob.findById(job._id)).lean();
  return serializeRepairJob(populated);
};

export const createRepairJobFromInquiry = async (inquiryId, admin) => {
  const inquiry = await Inquiry.findById(inquiryId).lean();
  if (!inquiry) throw ApiError.notFound('Inquiry not found');
  if (inquiry.category !== 'service') {
    throw ApiError.unprocessable('Only service inquiries can be converted into repair job cards');
  }

  const existing = await RepairJob.findOne({ inquiryId: inquiry._id }).lean();
  if (existing) {
    throw ApiError.conflict(`A job card (${formatRepairCode(existing.jobNumber)}) already exists for this inquiry`);
  }

  const brandModel = (inquiry.service?.brandModel || '').trim();
  const [brandPart, ...rest] = brandModel.split(/\s+/);
  const brand = brandPart || 'Unknown';
  const model = rest.join(' ') || '—';

  const jobNumber = await nextSequence(REPAIR_SEQUENCE);
  const now = new Date();

  let job;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const queueNumber = await allocateUniqueQueueNumber();
    try {
      job = await RepairJob.create({
        jobNumber,
        queueNumber,
        customerId: inquiry.customerId,
        inquiryId: inquiry._id,
        device: {
          type: inquiry.service?.device === 'computer' ? 'computer' : 'mobile',
          brand,
          model,
          condition: null,
          accessories: [],
        },
        issue: {
          problem: inquiry.service?.problem || 'Service request',
          details: [inquiry.service?.details, inquiry.message].filter(Boolean).join('\n') || null,
          diagnosis: null,
        },
        status: 'received',
        statusHistory: [{ status: 'received', note: 'Created from customer service inquiry', at: now, by: admin._id }],
        createdBy: admin._id,
        updatedBy: admin._id,
      });
      break;
    } catch (err) {
      if (isQueueDuplicateError(err) && attempt < 4) continue;
      throw err;
    }
  }

  if (inquiry.status === 'new') {
    await Inquiry.updateOne({ _id: inquiry._id }, { $set: { status: 'contacted', updatedBy: admin._id } });
  }

  const populated = await populateJob(RepairJob.findById(job._id)).lean();
  return serializeRepairJob(populated);
};

export const listRepairJobs = async ({ page = 1, limit = 20, search, status = 'all' }) => {
  const filter = {};
  if (status === 'active') filter.status = { $in: ACTIVE_REPAIR_STATUSES };
  else if (status !== 'all') filter.status = status;

  if (search) {
    const regex = containsRegex(search);
    const customers = await Customer.find(
      { $or: [{ name: regex }, { mobile: regex }, { customerCode: regex }] },
      { _id: 1 }
    )
      .limit(200)
      .lean();
    const jobNumber = parseRepairCode(search);
    filter.$or = [
      ...(jobNumber ? [{ jobNumber }] : []),
      { queueNumber: regex },
      { 'device.brand': regex },
      { 'device.model': regex },
      { 'device.imei': regex },
      { 'device.serialNumber': regex },
      { 'issue.problem': regex },
      { assignedTechnician: regex },
      { invoiceNumber: regex },
      { customerId: { $in: customers.map((c) => c._id) } },
    ];
  }

  const { skip } = buildPagination({ page, limit });
  const [items, total, counts] = await Promise.all([
    populateJob(RepairJob.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit)).lean(),
    RepairJob.countDocuments(filter),
    RepairJob.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);

  const byStatus = Object.fromEntries(counts.map((c) => [c._id, c.count]));
  byStatus.active = ACTIVE_REPAIR_STATUSES.reduce((sum, key) => sum + (byStatus[key] ?? 0), 0);
  byStatus.all = Object.values(counts).reduce((sum, c) => sum + c.count, 0);

  return {
    ...paginated(items.map((j) => serializeRepairJob(j)), { page, limit }, total),
    counts: byStatus,
  };
};

export const getRepairJob = async (id) => {
  const job = await populateJob(RepairJob.findById(id)).lean();
  if (!job) throw ApiError.notFound('Repair job card not found');
  return serializeRepairJob(job);
};

export const listProblemSuggestions = async ({ search, limit = 15 } = {}) => {
  const pipeline = [
    { $match: { 'issue.problem': { $type: 'string', $ne: '' } } },
    { $sort: { createdAt: -1 } },
    {
      $project: {
        createdAt: 1,
        parts: { $split: ['$issue.problem', ','] },
      },
    },
    { $unwind: '$parts' },
    {
      $project: {
        createdAt: 1,
        problem: { $trim: { input: '$parts' } },
      },
    },
    { $match: { problem: { $ne: '' } } },
  ];

  if (search) {
    pipeline.push({ $match: { problem: containsRegex(search) } });
  }

  pipeline.push(
    {
      $group: {
        _id: { $toLower: '$problem' },
        problem: { $first: '$problem' },
        count: { $sum: 1 },
        lastUsedAt: { $max: '$createdAt' },
      },
    },
    { $sort: { count: -1, lastUsedAt: -1 } },
    { $limit: limit },
    { $project: { _id: 0, problem: 1, count: 1 } }
  );

  const rows = await RepairJob.aggregate(pipeline);
  return { items: rows };
};

export const updateRepairJob = async (id, patch, admin) => {
  const job = await RepairJob.findById(id);
  if (!job) throw ApiError.notFound('Repair job card not found');

  const topLevelFields = [
    'queueNumber',
    'branch',
    'alternateMobile',
    'contactEmail',
    'submittedBy',
    'idReference',
    'repairType',
    'dataBackup',
    'advancePaymentMode',
    'assignedTechnician',
    'notes',
  ];
  for (const field of topLevelFields) {
    if (patch[field] !== undefined) {
      if (field === 'queueNumber') {
        const nextQueue = String(patch[field] ?? '').trim();
        if (job.queueNumber && !nextQueue) {
          throw ApiError.unprocessable('Queue number is required and cannot be cleared', [
            { field: 'queueNumber', message: 'Queue number is required' },
          ]);
        }
        if (nextQueue && nextQueue.toLowerCase() !== String(job.queueNumber ?? '').toLowerCase()) {
          await ensureQueueNumberAvailable(nextQueue, job._id);
        }
        job.queueNumber = nextQueue || null;
        continue;
      }
      job[field] = patch[field];
    }
  }

  if (patch.device) {
    for (const [k, v] of Object.entries(patch.device)) {
      if (v !== undefined) job.device[k] = v;
    }
  }
  if (patch.issue) {
    for (const [k, v] of Object.entries(patch.issue)) {
      if (v !== undefined) job.issue[k] = v;
    }
  }
  if (patch.estimate) {
    if (patch.estimate.amount !== undefined) job.estimate.amount = patch.estimate.amount;
    if (patch.estimate.expectedDate !== undefined) job.estimate.expectedDate = patch.estimate.expectedDate;
    if (patch.estimate.approved !== undefined) {
      job.estimate.approved = patch.estimate.approved;
      job.estimate.approvedAt = patch.estimate.approved === true ? new Date() : null;
    }
  }
  if (patch.parts !== undefined) job.parts = computeParts(patch.parts, job.parts ?? []);
  if (patch.labourCharge !== undefined) job.labourCharge = roundMoney(patch.labourCharge);
  if (patch.advancePaid !== undefined) job.advancePaid = roundMoney(patch.advancePaid);

  job.updatedBy = admin._id;
  await job.save();
  if (patch.device?.brand || patch.device?.model || patch.device?.type) {
    await rememberBrandAndModels([{ category: job.device?.type, brand: job.device?.brand, model: job.device?.model }]);
  }

  const populated = await populateJob(RepairJob.findById(job._id)).lean();
  return serializeRepairJob(populated);
};

export const updateRepairJobStatus = async (id, { status, note }, admin) => {
  const job = await RepairJob.findById(id);
  if (!job) throw ApiError.notFound('Repair job card not found');

  const changed = job.status !== status;
  if (job.status === 'delivered' && changed) {
    throw ApiError.conflict('Delivered repair job cards cannot be moved back to another status.');
  }
  if (!changed && !note) {
    const populated = await populateJob(RepairJob.findById(job._id)).lean();
    return serializeRepairJob(populated);
  }

  job.status = status;
  job.statusHistory.push({ status, note: note ?? null, at: new Date(), by: admin._id });
  if (status === 'delivered' && !job.deliveredAt) job.deliveredAt = new Date();
  if (status === 'approved' && job.estimate.approved !== true) {
    job.estimate.approved = true;
    job.estimate.approvedAt = new Date();
  }
  job.updatedBy = admin._id;
  await job.save();

  if (changed) {
    const jobCode = formatRepairCode(job.jobNumber);
    notifyCustomer(job.customerId, {
      title: `Repair ${jobCode}: ${STATUS_LABELS[status]}`,
      body:
        status === 'ready'
          ? `Your ${job.device.brand} ${job.device.model} is ready for pickup!`
          : `Status updated to ${STATUS_LABELS[status]}.${note ? ` ${note}` : ''}`,
      link: '/inquiry',
      data: { type: 'repair', repairJobId: job._id.toString(), status },
    });
  }

  const populated = await populateJob(RepairJob.findById(job._id)).lean();
  return serializeRepairJob(populated);
};

export const deleteRepairJob = async (id) => {
  const job = await RepairJob.findById(id).lean();
  if (!job) throw ApiError.notFound('Repair job card not found');
  if (job.purchaseId) {
    throw ApiError.conflict('Cannot delete a repair job card that has already been billed.');
  }
  await RepairJob.deleteOne({ _id: job._id });
  await deleteRepairImageFiles([
    job.images?.front?.fileId,
    job.images?.back?.fileId,
    job.images?.extra?.fileId,
    ...(job.images?.extras ?? []).map((img) => img?.fileId),
  ]);
  return { deleted: true, jobCode: formatRepairCode(job.jobNumber) };
};

export const requestRepairParts = async (id, { vendorId, partIds, note }, admin) => {
  const [job, vendor] = await Promise.all([
    RepairJob.findById(id),
    Vendor.findById(vendorId).lean(),
  ]);
  if (!job) throw ApiError.notFound('Repair job card not found');
  if (!vendor) throw ApiError.notFound('Vendor not found');

  const idSet = new Set(partIds.map(String));
  const selected = [];
  const now = new Date();

  for (const part of job.parts) {
    const pid = part._id?.toString();
    if (!idSet.has(pid)) continue;
    if (part.status === 'received') {
      throw ApiError.conflict(`Part "${part.name}" has already been received.`);
    }
    part.source = 'vendor';
    part.status = 'requested';
    part.vendorId = vendor._id;
    part.vendorName = vendor.name;
    part.vendorMobile = vendor.mobile;
    part.requestedAt = now;
    selected.push({ partId: part._id, name: part.name, qty: part.qty || 1 });
  }

  if (selected.length === 0) {
    throw ApiError.unprocessable('No valid pending spare parts were selected.');
  }

  job.partRequests.push({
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
  job.updatedBy = admin._id;
  await job.save();

  const jobCode = formatRepairCode(job.jobNumber);
  const deviceLabel = [job.device?.brand, job.device?.model].filter((x) => x && x !== '—').join(' ').trim() || 'Device';
  const message = buildSparePartsWhatsAppMessage({
    vendorName: vendor.contactPerson || vendor.name,
    refCode: jobCode,
    deviceLabel,
    parts: selected,
    note: note ?? null,
  });
  const whatsappUrl = buildWhatsAppUrl(vendor.mobile, message);

  const populated = await populateJob(RepairJob.findById(job._id)).lean();
  return {
    repair: serializeRepairJob(populated),
    request: serializePartRequest(job.partRequests[job.partRequests.length - 1]),
    whatsappMessage: message,
    whatsappUrl,
  };
};

export const receiveRepairParts = async (id, { requestId, items }, admin) => {
  const job = await RepairJob.findById(id);
  if (!job) throw ApiError.notFound('Repair job card not found');

  const reqEntry = job.partRequests.id(requestId);
  if (!reqEntry) throw ApiError.notFound('Spare parts request not found');
  if (reqEntry.status !== 'requested') {
    throw ApiError.conflict('This spare parts request has already been processed.');
  }

  const itemMap = new Map(items.map((it) => [String(it.partId), it]));
  const requestedIds = new Set(reqEntry.parts.map((p) => p.partId.toString()));
  const now = new Date();
  let totalVendorAmount = 0;
  const receivedIds = [];

  for (const part of job.parts) {
    const pid = part._id?.toString();
    if (!requestedIds.has(pid)) continue;

    const checked = itemMap.get(pid);
    if (checked) {
      const qty = Number(part.qty) || 1;
      const vendorCost = roundMoney(checked.vendorCost);
      const vendorAmount = roundMoney(qty * vendorCost);
      const customerRate =
        checked.customerPrice !== undefined ? roundMoney(checked.customerPrice) : vendorCost;

      part.status = 'received';
      part.vendorCost = vendorCost;
      part.vendorAmount = vendorAmount;
      part.rate = customerRate;
      part.amount = roundMoney(qty * customerRate);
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

  job.updatedBy = admin._id;
  await job.save();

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
      sourceType: 'repair',
      sourceId: job._id,
      updates: syncUpdates,
      addedVendorAmount: totalVendorAmount,
      adminId: admin._id,
    });
  }

  const populated = await populateJob(RepairJob.findById(job._id)).lean();
  return {
    repair: serializeRepairJob(populated),
    receivedCount: receivedIds.length,
    unreceivedCount: reqEntry.parts.length - receivedIds.length,
    addedToVendorBalance: totalVendorAmount,
  };
};

export const listCustomerRepairJobs = async (customerId) => {
  const items = await RepairJob.find({ customerId }).sort({ createdAt: -1 }).limit(50).lean();
  return items.map((j) => serializeRepairJob(j, { audience: 'customer' }));
};

export const getCustomerRepairJob = async (customerId, id) => {
  const job = await RepairJob.findOne({ _id: id, customerId }).lean();
  if (!job) throw ApiError.notFound('Repair job not found');
  let bill = null;
  if (job.purchaseId) {
    const p = await Purchase.findById(job.purchaseId, { invoiceNumber: 1, pricing: 1, payment: 1, purchaseDate: 1 }).lean();
    if (p) {
      bill = {
        id: p._id.toString(),
        invoiceNumber: p.invoiceNumber,
        finalAmount: p.pricing?.finalAmount ?? 0,
        paymentStatus: p.payment?.status ?? 'Paid',
        purchaseDate: p.purchaseDate,
      };
    }
  }
  return { ...serializeRepairJob(job, { audience: 'customer' }), bill };
};

/**
 * Atomic helper called from purchase.service.js when creating a Sales bill for a repair job.
 */
export const linkRepairJobToPurchase = async ({ repairJobId, customerId, purchaseId, invoiceNumber, ctx }) => {
  const { session, onRollback } = ctx;
  const job = await RepairJob.findById(repairJobId).session(session);
  if (!job) throw ApiError.notFound('Linked repair job card not found');
  if (job.customerId.toString() !== customerId.toString()) {
    throw ApiError.unprocessable('Repair job belongs to a different customer', [
      { field: 'repairJobId', message: 'Repair job belongs to a different customer' },
    ]);
  }
  if (job.purchaseId) {
    throw ApiError.conflict(`Repair job ${formatRepairCode(job.jobNumber)} is already billed (${job.invoiceNumber}).`);
  }
  const previous = { purchaseId: job.purchaseId, invoiceNumber: job.invoiceNumber, billedAt: job.billedAt };
  job.purchaseId = purchaseId;
  job.invoiceNumber = invoiceNumber;
  job.billedAt = new Date();
  await job.save({ session });
  onRollback(() => RepairJob.updateOne({ _id: job._id }, { $set: previous }));
  const totals = computeTotals(job);
  return {
    jobCode: formatRepairCode(job.jobNumber),
    parts: (job.parts ?? []).map((p) => ({
      name: String(p.name).trim(),
      qty: Number(p.qty) || 1,
      rate: roundMoney(p.rate ?? 0),
      amount: roundMoney(p.amount ?? 0),
    })),
    partsTotal: totals.partsTotal,
    labourCharge: totals.labourCharge,
    advancePaid: totals.advancePaid,
  };
};

/** Unlink repair job when its bill is permanently deleted. */
export const unlinkRepairJobPurchase = async ({ purchaseIds, ctx }) => {
  const { session } = ctx;
  await RepairJob.updateMany(
    { purchaseId: { $in: purchaseIds } },
    { $set: { purchaseId: null, invoiceNumber: null, billedAt: null } },
    { session }
  );
};
