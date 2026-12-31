// Sundhamata Mobile - Admin online orders service

import { adminApi } from './api/apiClient';

export const ORDER_STATUS_META = Object.freeze({
  placed: { label: 'Placed', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  confirmed: { label: 'Confirmed', className: 'bg-blue-50 text-blue-800 border-blue-200' },
  packed: { label: 'Packed', className: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  shipped: { label: 'Out for Delivery', className: 'bg-purple-50 text-purple-800 border-purple-200' },
  ready_for_pickup: { label: 'Ready for Pickup', className: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  delivered: { label: 'Delivered', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  cancelled: { label: 'Cancelled', className: 'bg-rose-50 text-rose-700 border-rose-200' },
});

export const adminOrderService = {
  async list({ status = 'all', fulfillment = 'all', search = '', page = 1, limit = 25 } = {}) {
    return adminApi.get('/admin/orders', {
      status,
      fulfillment,
      search: search.trim() || undefined,
      page,
      limit,
    });
  },

  async get(id) {
    const data = await adminApi.get(`/admin/orders/${encodeURIComponent(id)}`);
    return data.order;
  },

  async updateStatus(id, body) {
    const data = await adminApi.patch(`/admin/orders/${encodeURIComponent(id)}/status`, body);
    return data.order;
  },

  async convertToBill(id, body) {
    const data = await adminApi.post(`/admin/orders/${encodeURIComponent(id)}/bill`, body);
    return data.order;
  },
};
