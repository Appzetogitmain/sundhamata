import { Vendor, nextSequence } from '../models/index.js';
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

export const deleteVendor = async (id) => {
  const vendor = await Vendor.findById(id).lean();
  if (!vendor) throw ApiError.notFound('Vendor not found');
  await Vendor.deleteOne({ _id: vendor._id });
  await deleteVendorPaymentProofFiles((vendor.paymentProofs ?? []).map((p) => p.fileId));
  return { deleted: true, vendorCode: formatVendorCode(vendor.vendorNumber) };
};
