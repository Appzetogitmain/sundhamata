import { adminApi } from './api/apiClient';

export const VENDOR_CATEGORY_OPTIONS = [
  { key: 'phones', label: 'Phones' },
  { key: 'accessories', label: 'Accessories' },
  { key: 'spare_parts', label: 'Spare Parts' },
  { key: 'refurbished', label: 'Refurbished' },
  { key: 'services', label: 'Services' },
  { key: 'other', label: 'Other' },
];

export const VENDOR_CATEGORY_LABELS = Object.fromEntries(
  VENDOR_CATEGORY_OPTIONS.map((c) => [c.key, c.label])
);

export const VENDOR_PAYMENT_TERM_OPTIONS = [
  { value: 'immediate', label: 'Immediate' },
  { value: 'net_7', label: 'Net 7 Days' },
  { value: 'net_15', label: 'Net 15 Days' },
  { value: 'net_30', label: 'Net 30 Days' },
  { value: 'net_45', label: 'Net 45 Days' },
  { value: 'net_60', label: 'Net 60 Days' },
];

export const VENDOR_STATUS_META = {
  active: { label: 'Active', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  inactive: { label: 'Inactive', color: 'bg-stone-100 text-stone-600 border-stone-200' },
};

export const VENDOR_PAYMENT_STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'partially_paid', label: 'Partially Paid' },
  { value: 'paid', label: 'Paid' },
];

export const VENDOR_PAYMENT_STATUS_META = {
  pending: { label: 'Pending', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  partially_paid: { label: 'Partially Paid', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  paid: { label: 'Paid', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export const VENDOR_PAYMENT_MODE_OPTIONS = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'card', label: 'Card' },
  { value: 'other', label: 'Other' },
];

export const adminVendorService = {
  list: (query) => adminApi.get('/admin/vendors', query),
  get: (id) => adminApi.get(`/admin/vendors/${encodeURIComponent(id)}`).then((d) => d.vendor),
  getImports: (id, query) =>
    adminApi.get(`/admin/vendors/${encodeURIComponent(id)}/imports`, query),
  create: (payload) => adminApi.post('/admin/vendors', payload).then((d) => d.vendor),
  update: (id, payload) => adminApi.patch(`/admin/vendors/${encodeURIComponent(id)}`, payload).then((d) => d.vendor),
  recordPayment: (id, payload) =>
    adminApi.post(`/admin/vendors/${encodeURIComponent(id)}/payments`, payload),
  uploadPaymentProof: (id, file, status, paymentId) =>
    adminApi
      .upload(
        `/admin/vendors/${encodeURIComponent(id)}/payment-proof?status=${encodeURIComponent(status)}${
          paymentId ? `&paymentId=${encodeURIComponent(paymentId)}` : ''
        }`,
        file
      )
      .then((d) => d.vendor),
  remove: (id) => adminApi.delete(`/admin/vendors/${encodeURIComponent(id)}`),
};
