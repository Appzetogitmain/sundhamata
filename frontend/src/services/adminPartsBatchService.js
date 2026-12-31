// Sundhamata Mobile - Consolidated WhatsApp Spare Parts Batches service

import { adminApi } from './api/apiClient';

export const BATCH_STATUS_META = Object.freeze({
  requested: { label: 'Requested', className: 'bg-violet-50 text-violet-700 border-violet-200' },
  partial: { label: 'Partial', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  received: { label: 'Received', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  cancelled: { label: 'Cancelled', className: 'bg-stone-100 text-stone-600 border-stone-200' },
});

export const adminPartsBatchService = {
  getPending(sourceType = 'all') {
    return adminApi.get('/admin/parts-batches/pending', { sourceType });
  },

  createBatch(payload) {
    return adminApi.post('/admin/parts-batches', payload);
  },

  list({ status = 'all', search = '', page = 1, limit = 25 } = {}) {
    return adminApi.get('/admin/parts-batches', {
      status,
      search: search.trim() || undefined,
      page,
      limit,
    });
  },

  async get(id) {
    const data = await adminApi.get(`/admin/parts-batches/${encodeURIComponent(id)}`);
    return data.batch;
  },

  receive(id, items) {
    return adminApi.post(`/admin/parts-batches/${encodeURIComponent(id)}/receive`, { items });
  },

  async cancel(id, reason = '') {
    const data = await adminApi.post(`/admin/parts-batches/${encodeURIComponent(id)}/cancel`, {
      reason: reason.trim() || undefined,
    });
    return data.batch;
  },
};
