// Sundhamata Mobile - Admin Stock & Inventory service

import { adminApi } from './api/apiClient';

export const STOCK_STATUS_META = Object.freeze({
  in_stock: { label: 'In Stock', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  low_stock: { label: 'Low Stock', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  out_of_stock: { label: 'Out of Stock', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  untracked: { label: 'Untracked', className: 'bg-stone-100 text-stone-600 border-stone-200' },
});

export const MOVEMENT_TYPE_META = Object.freeze({
  purchase_in: { label: 'Stock In', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  sale_out: { label: 'Direct Sale', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  sale_cancel_in: { label: 'Sale Cancel', className: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  online_order_out: { label: 'Online Order', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  online_order_in: { label: 'Order Cancel', className: 'bg-purple-50 text-purple-700 border-purple-200' },
  adjustment_in: { label: 'Audit (+)', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  adjustment_out: { label: 'Audit (−)', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  damage_out: { label: 'Damage', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  return_in: { label: 'Return', className: 'bg-teal-50 text-teal-700 border-teal-200' },
});

export const adminInventoryService = {
  getSummary() {
    return adminApi.get('/admin/inventory/summary');
  },

  list({ search = '', category = 'all', stockStatus = 'all', sort = 'qty_asc', page = 1, limit = 100 } = {}) {
    return adminApi.get('/admin/inventory', {
      search: search.trim() || undefined,
      category,
      stockStatus,
      sort,
      page,
      limit,
    });
  },

  adjust(id, body) {
    return adminApi.post(`/admin/inventory/${encodeURIComponent(id)}/adjust`, body);
  },

  async updateSettings(id, patch) {
    const data = await adminApi.patch(`/admin/inventory/${encodeURIComponent(id)}/settings`, patch);
    return data.item;
  },

  listMovements({ productId, type = 'all', search = '', page = 1, limit = 40 } = {}) {
    return adminApi.get('/admin/inventory/movements', {
      productId: productId || undefined,
      type,
      search: search.trim() || undefined,
      page,
      limit,
    });
  },
};
