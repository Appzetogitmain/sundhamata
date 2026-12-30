import { logger } from '../config/logger.js';
import {
  Admin,
  Customer,
  nextSequence,
  Purchase,
  RefurbishedPhone,
  RepairJob,
  Ticket,
} from '../models/index.js';
import {
  ACTIVE_TICKET_STATUSES,
  formatTicketCode,
  parseTicketCode,
  REOPEN_WINDOW_DAYS,
  SLA_TRACKED_STATUSES,
  TICKET_CATEGORY_LABELS,
  TICKET_SEQUENCE,
  TICKET_SLA_HOURS,
} from '../models/Ticket.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPagination, escapeRegex } from '../utils/query.js';
import { notifyCustomer } from './push.service.js';

const HOURS_MS = 60 * 60 * 1000;
const DAYS_MS = 24 * HOURS_MS;

const POPULATE_TICKET = [
  { path: 'customerId', select: 'name mobile customerCode email city verifiedAt' },
  { path: 'assignedTo', select: 'name email mobile role' },
  { path: 'purchaseId', select: 'invoiceNumber category product purchaseDate pricing payment status warranty' },
  { path: 'repairJobId', select: 'jobNumber status device issue estimatedCost' },
  { path: 'refurbishedPhoneId', select: 'unitCode brand model imei grade sellingPrice status' },
];

const computeSlaDueAt = (priority, from = new Date()) =>
  new Date(from.getTime() + (TICKET_SLA_HOURS[priority] ?? TICKET_SLA_HOURS.normal) * HOURS_MS);

/**
 * Validates optional linked store records and copies invoiceNumber/IMEI snapshots when helpful.
 */
const resolveLinkedRecords = async (customerId, { purchaseId, repairJobId, refurbishedPhoneId, invoiceNumber, imei }) => {
  let resolvedInvoice = invoiceNumber ?? null;
  let resolvedImei = imei ?? null;

  if (purchaseId) {
    const purchase = await Purchase.findOne({ _id: purchaseId, customerId }, { invoiceNumber: 1, product: 1 }).lean();
    if (!purchase) throw ApiError.notFound('Linked purchase not found for this customer');
    if (!resolvedInvoice && purchase.invoiceNumber) resolvedInvoice = purchase.invoiceNumber;
    if (!resolvedImei && purchase.product?.imei) resolvedImei = purchase.product.imei;
  }

  if (repairJobId) {
    const job = await RepairJob.findOne({ _id: repairJobId, customerId }, { device: 1 }).lean();
    if (!job) throw ApiError.notFound('Linked repair job not found for this customer');
    if (!resolvedImei && job.device?.imei) resolvedImei = job.device.imei;
  }

  if (refurbishedPhoneId) {
    const unit = await RefurbishedPhone.findById(refurbishedPhoneId, { imei: 1 }).lean();
    if (!unit) throw ApiError.notFound('Linked refurbished phone not found');
    if (!resolvedImei && unit.imei) resolvedImei = unit.imei;
  }

  return {
    purchaseId: purchaseId ?? null,
    repairJobId: repairJobId ?? null,
    refurbishedPhoneId: refurbishedPhoneId ?? null,
    invoiceNumber: resolvedInvoice,
    imei: resolvedImei,
  };
};

const loadPopulated = (id) => Ticket.findById(id).populate(POPULATE_TICKET).lean();

export const createCustomerTicket = async (customer, data) => {
  const links = await resolveLinkedRecords(customer._id, data);
  const ticketNumber = await nextSequence(TICKET_SEQUENCE);
  const now = new Date();
  const priority = data.category === 'payment_refund' || data.category === 'product_defect' ? 'high' : 'normal';

  const ticket = await Ticket.create({
    ticketNumber,
    customerId: customer._id,
    channel: 'customer_app',
    ...links,
    category: data.category,
    priority,
    subject: data.subject,
    description: data.description,
    status: 'open',
    slaDueAt: computeSlaDueAt(priority, now),
    statusHistory: [
      {
        status: 'open',
        note: 'Complaint raised by customer',
        at: now,
        byType: 'customer',
        byId: customer._id,
        byName: customer.name,
      },
    ],
    createdByType: 'customer',
    createdById: customer._id,
  });

  logger.info(
    { ticketId: String(ticket._id), ticketCode: formatTicketCode(ticketNumber), customerId: String(customer._id) },
    'Customer ticket created'
  );
  return loadPopulated(ticket._id);
};

export const createAdminTicket = async (admin, data) => {
  const customer = await Customer.findById(data.customerId, { name: 1 }).lean();
  if (!customer) throw ApiError.notFound('Customer not found');

  let assignedTo = null;
  if (data.assignedTo) {
    const assignee = await Admin.findOne({ _id: data.assignedTo, isActive: true }, { _id: 1 }).lean();
    if (!assignee) throw ApiError.notFound('Assigned staff member not found');
    assignedTo = assignee._id;
  }

  const links = await resolveLinkedRecords(customer._id, data);
  const ticketNumber = await nextSequence(TICKET_SEQUENCE);
  const now = new Date();

  const ticket = await Ticket.create({
    ticketNumber,
    customerId: customer._id,
    channel: data.channel,
    ...links,
    category: data.category,
    priority: data.priority,
    subject: data.subject,
    description: data.description,
    status: 'open',
    assignedTo,
    slaDueAt: computeSlaDueAt(data.priority, now),
    statusHistory: [
      {
        status: 'open',
        note: `Logged via ${data.channel.replace('_', ' ')}`,
        at: now,
        byType: 'staff',
        byId: admin._id,
        byName: admin.name,
      },
    ],
    createdByType: 'staff',
    createdById: admin._id,
    updatedBy: admin._id,
  });

  logger.info(
    { ticketId: String(ticket._id), ticketCode: formatTicketCode(ticketNumber), adminId: String(admin._id) },
    'Admin ticket created'
  );
  return loadPopulated(ticket._id);
};

export const getTicketStats = async () => {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * DAYS_MS);

  const [openCount, inProgressCount, waitingCount, resolvedWeekCount, slaBreachedCount, resolvedDocs] =
    await Promise.all([
      Ticket.countDocuments({ status: { $in: ['open', 'reopened'] } }),
      Ticket.countDocuments({ status: 'in_progress' }),
      Ticket.countDocuments({ status: 'waiting_customer' }),
      Ticket.countDocuments({ resolvedAt: { $gte: weekAgo }, status: { $in: ['resolved', 'closed'] } }),
      Ticket.countDocuments({ status: { $in: SLA_TRACKED_STATUSES }, slaDueAt: { $lt: now } }),
      Ticket.find({ resolvedAt: { $ne: null } }, { createdAt: 1, resolvedAt: 1 }).sort({ resolvedAt: -1 }).limit(100).lean(),
    ]);

  let avgResolutionHours = null;
  if (resolvedDocs.length > 0) {
    const totalMs = resolvedDocs.reduce((sum, d) => sum + Math.max(0, new Date(d.resolvedAt) - new Date(d.createdAt)), 0);
    avgResolutionHours = Math.round((totalMs / resolvedDocs.length / HOURS_MS) * 10) / 10;
  }

  return {
    openCount,
    inProgressCount,
    waitingCustomerCount: waitingCount,
    activeCount: openCount + inProgressCount + waitingCount,
    resolvedThisWeek: resolvedWeekCount,
    slaBreachedCount,
    avgResolutionHours,
  };
};

export const listAdminTickets = async (query) => {
  const { page, limit, skip } = buildPagination(query);
  const filter = {};
  const now = new Date();

  if (query.status) filter.status = query.status;
  if (query.category) filter.category = query.category;
  if (query.priority) filter.priority = query.priority;
  if (query.customerId) filter.customerId = query.customerId;
  if (query.assignedTo === 'unassigned') {
    filter.assignedTo = null;
  } else if (query.assignedTo && /^[a-f0-9]{24}$/i.test(query.assignedTo)) {
    filter.assignedTo = query.assignedTo;
  }
  if (query.slaBreached === 'true') {
    filter.status = query.status ? query.status : { $in: SLA_TRACKED_STATUSES };
    filter.slaDueAt = { $lt: now };
  }

  if (query.search) {
    const codeNum = parseTicketCode(query.search);
    const rx = new RegExp(escapeRegex(query.search), 'i');
    const matchedCustomers = await Customer.find({ $or: [{ name: rx }, { mobile: rx }, { customerCode: rx }] }, { _id: 1 })
      .limit(50)
      .lean();
    const customerIds = matchedCustomers.map((c) => c._id);
    const orClauses = [{ subject: rx }, { invoiceNumber: rx }, { imei: rx }];
    if (codeNum) orClauses.push({ ticketNumber: codeNum });
    if (customerIds.length) orClauses.push({ customerId: { $in: customerIds } });
    filter.$or = orClauses;
  }

  const [items, total, stats] = await Promise.all([
    Ticket.find(filter).populate(POPULATE_TICKET).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    Ticket.countDocuments(filter),
    getTicketStats(),
  ]);

  return { items, total, page, limit, stats };
};

export const listCustomerTickets = async (customerId, query) => {
  const { page, limit, skip } = buildPagination(query);
  const filter = { customerId };
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Ticket.find(filter).populate(POPULATE_TICKET).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    Ticket.countDocuments(filter),
  ]);
  return { items, total, page, limit };
};

export const getAdminTicketById = async (id) => {
  const ticket = await loadPopulated(id);
  if (!ticket) throw ApiError.notFound('Ticket not found');
  return ticket;
};

export const getCustomerTicketById = async (customerId, id) => {
  const ticket = await Ticket.findOne({ _id: id, customerId }).populate(POPULATE_TICKET).lean();
  if (!ticket) throw ApiError.notFound('Ticket not found');
  return ticket;
};

export const updateAdminTicket = async (id, patch, admin) => {
  const ticket = await Ticket.findById(id);
  if (!ticket) throw ApiError.notFound('Ticket not found');

  const now = new Date();
  const changes = [];

  if (patch.category !== undefined && patch.category !== ticket.category) {
    ticket.category = patch.category;
    changes.push(`Category changed to ${TICKET_CATEGORY_LABELS[patch.category] ?? patch.category}`);
  }

  if (patch.priority !== undefined && patch.priority !== ticket.priority) {
    ticket.priority = patch.priority;
    if (ACTIVE_TICKET_STATUSES.includes(ticket.status)) {
      ticket.slaDueAt = computeSlaDueAt(patch.priority, ticket.createdAt);
    }
    changes.push(`Priority set to ${patch.priority}`);
  }

  if (patch.assignedTo !== undefined) {
    if (patch.assignedTo === null) {
      ticket.assignedTo = null;
      changes.push('Ticket unassigned');
    } else {
      const assignee = await Admin.findOne({ _id: patch.assignedTo, isActive: true }, { name: 1 }).lean();
      if (!assignee) throw ApiError.notFound('Assigned staff member not found');
      ticket.assignedTo = assignee._id;
      changes.push(`Assigned to ${assignee.name}`);
    }
  }

  if (patch.status !== undefined && patch.status !== ticket.status) {
    ticket.status = patch.status;
    if (patch.status === 'resolved' && !ticket.resolvedAt) ticket.resolvedAt = now;
    if (patch.status === 'closed') {
      if (!ticket.resolvedAt) ticket.resolvedAt = now;
      ticket.closedAt = now;
    }
    if (patch.status === 'reopened') {
      ticket.resolvedAt = null;
      ticket.closedAt = null;
      ticket.slaDueAt = computeSlaDueAt(ticket.priority, now);
    }
    ticket.statusHistory.push({
      status: patch.status,
      note: patch.note ?? (changes.length ? changes.join(' · ') : null),
      at: now,
      byType: 'staff',
      byId: admin._id,
      byName: admin.name,
    });
  } else if (patch.note || changes.length) {
    ticket.statusHistory.push({
      status: ticket.status,
      note: patch.note ?? changes.join(' · '),
      at: now,
      byType: 'staff',
      byId: admin._id,
      byName: admin.name,
    });
  }

  ticket.updatedBy = admin._id;
  await ticket.save();

  if (patch.status === 'waiting_customer') {
    notifyCustomer(ticket.customerId, {
      title: `Action needed on ${formatTicketCode(ticket.ticketNumber)}`,
      body: ticket.subject,
      link: `/support/${ticket._id}`,
      data: { ticketId: String(ticket._id) },
    });
  }

  return loadPopulated(ticket._id);
};

export const addAdminTicketMessage = async (id, { body, isInternal = false }, admin) => {
  const ticket = await Ticket.findById(id);
  if (!ticket) throw ApiError.notFound('Ticket not found');

  const now = new Date();
  ticket.messages.push({
    senderType: 'staff',
    senderId: admin._id,
    senderName: admin.name,
    body,
    isInternal: Boolean(isInternal),
    createdAt: now,
  });

  if (!isInternal) {
    if (!ticket.firstResponseAt) ticket.firstResponseAt = now;
    if (ticket.status === 'open' || ticket.status === 'reopened') {
      ticket.status = 'in_progress';
      ticket.statusHistory.push({
        status: 'in_progress',
        note: 'Support replied to customer',
        at: now,
        byType: 'staff',
        byId: admin._id,
        byName: admin.name,
      });
    }
  }

  ticket.updatedBy = admin._id;
  await ticket.save();

  if (!isInternal) {
    notifyCustomer(ticket.customerId, {
      title: `New reply on ${formatTicketCode(ticket.ticketNumber)}`,
      body: body.slice(0, 120),
      link: `/support/${ticket._id}`,
      data: { ticketId: String(ticket._id) },
    });
  }

  return loadPopulated(ticket._id);
};

export const addCustomerTicketMessage = async (customer, id, { body }) => {
  const ticket = await Ticket.findOne({ _id: id, customerId: customer._id });
  if (!ticket) throw ApiError.notFound('Ticket not found');
  if (ticket.status === 'closed') {
    throw ApiError.unprocessable('This ticket is closed. Please raise a new complaint if you still need help.');
  }

  const now = new Date();
  ticket.messages.push({
    senderType: 'customer',
    senderId: customer._id,
    senderName: customer.name,
    body,
    isInternal: false,
    createdAt: now,
  });

  if (ticket.status === 'waiting_customer') {
    ticket.status = 'in_progress';
    ticket.statusHistory.push({
      status: 'in_progress',
      note: 'Customer replied',
      at: now,
      byType: 'customer',
      byId: customer._id,
      byName: customer.name,
    });
  }

  await ticket.save();
  return loadPopulated(ticket._id);
};

export const resolveAdminTicket = async (id, { type, summary, referenceNo }, admin) => {
  const ticket = await Ticket.findById(id);
  if (!ticket) throw ApiError.notFound('Ticket not found');

  const now = new Date();
  ticket.status = 'resolved';
  ticket.resolvedAt = now;
  if (!ticket.firstResponseAt) ticket.firstResponseAt = now;
  ticket.resolution = {
    type,
    summary,
    referenceNo: referenceNo ?? null,
    resolvedBy: admin._id,
    resolvedByName: admin.name,
  };
  ticket.statusHistory.push({
    status: 'resolved',
    note: summary.slice(0, 280),
    at: now,
    byType: 'staff',
    byId: admin._id,
    byName: admin.name,
  });
  ticket.updatedBy = admin._id;
  await ticket.save();

  notifyCustomer(ticket.customerId, {
    title: `${formatTicketCode(ticket.ticketNumber)} resolved`,
    body: summary.slice(0, 120),
    link: `/support/${ticket._id}`,
    data: { ticketId: String(ticket._id) },
  });

  return loadPopulated(ticket._id);
};

export const reopenCustomerTicket = async (customer, id, note = null) => {
  const ticket = await Ticket.findOne({ _id: id, customerId: customer._id });
  if (!ticket) throw ApiError.notFound('Ticket not found');
  if (!['resolved', 'closed'].includes(ticket.status)) {
    throw ApiError.unprocessable('Only a resolved ticket can be reopened');
  }

  const resolvedAt = ticket.resolvedAt ?? ticket.updatedAt;
  if (Date.now() - new Date(resolvedAt).getTime() > REOPEN_WINDOW_DAYS * DAYS_MS) {
    throw ApiError.unprocessable(
      `Tickets can only be reopened within ${REOPEN_WINDOW_DAYS} days of resolution. Please raise a new complaint.`
    );
  }

  const now = new Date();
  ticket.status = 'reopened';
  ticket.resolvedAt = null;
  ticket.closedAt = null;
  ticket.slaDueAt = computeSlaDueAt(ticket.priority, now);
  ticket.statusHistory.push({
    status: 'reopened',
    note: note?.trim() || 'Reopened by customer',
    at: now,
    byType: 'customer',
    byId: customer._id,
    byName: customer.name,
  });
  await ticket.save();
  return loadPopulated(ticket._id);
};

export const submitCustomerFeedback = async (customer, id, { rating, comment }) => {
  const ticket = await Ticket.findOne({ _id: id, customerId: customer._id });
  if (!ticket) throw ApiError.notFound('Ticket not found');
  if (!['resolved', 'closed'].includes(ticket.status)) {
    throw ApiError.unprocessable('You can rate the resolution once the ticket is resolved');
  }

  ticket.feedback = {
    rating,
    comment: comment ?? null,
    submittedAt: new Date(),
  };
  await ticket.save();
  return loadPopulated(ticket._id);
};
