import { adminApi, API_BASE_URL } from './api/apiClient';

export const vendorPurchaseBillUrl = (img) =>
  img?.path ? `${API_BASE_URL}${img.path}` : null;

export const PO_STATUS_META = {
  ordered: {
    label: 'Ordered',
    color: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  partially_received: {
    label: 'Partially Received',
    color: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  received: {
    label: 'Received',
    color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  cancelled: {
    label: 'Cancelled',
    color: 'bg-stone-100 text-stone-600 border-stone-200',
  },
};

export const ALLOCATION_SOURCE_META = {
  imei: {
    label: 'IMEI Match',
    color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  fifo: {
    label: 'FIFO Batch',
    color: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  product_cost: {
    label: 'Catalog Cost',
    color: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  none: {
    label: 'No Cost Set',
    color: 'bg-stone-100 text-stone-600 border-stone-200',
  },
};

export const adminVendorPurchaseService = {
  summary: () => adminApi.get('/admin/vendor-purchases/summary'),
  list: (query) => adminApi.get('/admin/vendor-purchases', query),
  get: (id) => adminApi.get(`/admin/vendor-purchases/${encodeURIComponent(id)}`),
  create: (payload) => adminApi.post('/admin/vendor-purchases', payload),
  receive: (id, payload) =>
    adminApi.post(`/admin/vendor-purchases/${encodeURIComponent(id)}/receive`, payload),
  cancel: (id, payload = {}) =>
    adminApi.post(`/admin/vendor-purchases/${encodeURIComponent(id)}/cancel`, payload),
  uploadBillImage: (id, file) =>
    adminApi.upload(`/admin/vendor-purchases/${encodeURIComponent(id)}/bill-image`, file),
  removeBillImage: (id) =>
    adminApi.delete(`/admin/vendor-purchases/${encodeURIComponent(id)}/bill-image`),
};
