// Sundhamata Mobile - product catalog (learned from recorded purchases, editable on the Products page)

import { adminApi, API_BASE_URL } from './api/apiClient';

export const catalogImageUrl = (img) => (img?.path ? `${API_BASE_URL}${img.path}` : null);

export const adminProductService = {
  /** Products, most sold first. Used for Record Purchase suggestions and the Products page. */
  async list({ search = '', category = 'all', assigned = 'all', published = 'all', page = 1, limit = 50 } = {}) {
    return adminApi.get('/admin/products', {
      search: search.trim() || undefined,
      category,
      assigned: assigned !== 'all' ? assigned : undefined,
      published: published !== 'all' ? published : undefined,
      page,
      limit,
    });
  },

  async search(query, limit = 8) {
    const data = await this.list({ search: query, limit });
    return data.items;
  },

  async get(id) {
    const data = await adminApi.get(`/admin/products/${encodeURIComponent(id)}`);
    return data.product;
  },

  async create(product) {
    const data = await adminApi.post('/admin/products', product);
    return data.product;
  },

  async update(id, patch) {
    const data = await adminApi.patch(`/admin/products/${encodeURIComponent(id)}`, patch);
    return data.product;
  },

  async uploadImage(id, slot, file) {
    const data = await adminApi.upload(
      `/admin/products/${encodeURIComponent(id)}/images/${encodeURIComponent(slot)}`,
      file
    );
    return data.product;
  },

  async removeImage(id, slot) {
    const data = await adminApi.delete(
      `/admin/products/${encodeURIComponent(id)}/images/${encodeURIComponent(slot)}`
    );
    return data.product;
  },

  async uploadColorImage(id, color, slot, file) {
    const data = await adminApi.upload(
      `/admin/products/${encodeURIComponent(id)}/colors/${encodeURIComponent(color)}/images/${encodeURIComponent(slot)}`,
      file
    );
    return data.product;
  },

  async removeColorImage(id, color, slot) {
    const data = await adminApi.delete(
      `/admin/products/${encodeURIComponent(id)}/colors/${encodeURIComponent(color)}/images/${encodeURIComponent(slot)}`
    );
    return data.product;
  },

  remove(id) {
    return adminApi.delete(`/admin/products/${encodeURIComponent(id)}`);
  },
};
