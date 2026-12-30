// Sundhamata Mobile - inquiries sent by customers from the app (Admin → Inquiries)

import { adminApi } from './api/apiClient';

export const adminInquiryService = {
  /** { items, pagination, counts: { new, contacted, closed } } */
  list({ search = '', status = 'all', category = 'all', mode = 'all', page = 1, limit = 50 } = {}) {
    return adminApi.get('/admin/inquiries', { search: search.trim() || undefined, status, category, mode, page, limit });
  },

  async get(id) {
    const data = await adminApi.get(`/admin/inquiries/${encodeURIComponent(id)}`);
    return data.inquiry;
  },

  async update(id, patch) {
    const data = await adminApi.patch(`/admin/inquiries/${encodeURIComponent(id)}`, patch);
    return data.inquiry;
  },

  remove(id) {
    return adminApi.delete(`/admin/inquiries/${encodeURIComponent(id)}`);
  },
};
