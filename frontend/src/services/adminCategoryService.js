// Sundhamata Mobile - 3-level category architecture:
// Header Category (mobile / laptop / accessories) -> Brand -> Model

import { adminApi } from './api/apiClient';

export const HEADER_CATEGORIES = Object.freeze([
  { key: 'mobile', label: 'Mobile' },
  { key: 'laptop', label: 'Laptop' },
  { key: 'accessories', label: 'Accessories' },
]);

export const toHeaderCategory = (raw) => {
  const key = String(raw ?? '').trim().toLowerCase();
  if (key === 'mobile' || key === 'phones' || key === 'phone') return 'mobile';
  if (key === 'laptop' || key === 'computer') return 'laptop';
  if (key === 'accessories' || key === 'accessory') return 'accessories';
  return null;
};

export const cleanCatalogLabel = (raw) =>
  String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');

export const catalogKeyOf = (raw) => cleanCatalogLabel(raw).toLowerCase();

let activeTreeCache = null;
let inflightTree = null;

export const invalidateCategoryCache = () => {
  activeTreeCache = null;
  inflightTree = null;
};

export const adminCategoryService = {
  async getTree({ category, includeInactive = false } = {}) {
    const data = await adminApi.get('/admin/categories/tree', {
      category: category || undefined,
      includeInactive: includeInactive ? 'true' : undefined,
    });
    return data.categories;
  },

  async getActiveTreeCached(force = false) {
    if (!force && activeTreeCache) return activeTreeCache;
    if (!force && inflightTree) return inflightTree;
    inflightTree = this.getTree({ includeInactive: false })
      .then((categories) => {
        activeTreeCache = categories;
        return categories;
      })
      .finally(() => {
        inflightTree = null;
      });
    return inflightTree;
  },

  async seedDefaults() {
    const data = await adminApi.post('/admin/categories/seed-defaults');
    invalidateCategoryCache();
    return data;
  },

  async createBrand(body) {
    const data = await adminApi.post('/admin/categories/brands', body);
    invalidateCategoryCache();
    return data.brand;
  },

  async updateBrand(id, patch) {
    const data = await adminApi.patch(`/admin/categories/brands/${encodeURIComponent(id)}`, patch);
    invalidateCategoryCache();
    return data.brand;
  },

  async deleteBrand(id, { cascade = false } = {}) {
    const query = cascade ? '?cascade=true' : '';
    const data = await adminApi.delete(`/admin/categories/brands/${encodeURIComponent(id)}${query}`);
    invalidateCategoryCache();
    return data;
  },

  async createModel(body) {
    const data = await adminApi.post('/admin/categories/models', body);
    invalidateCategoryCache();
    return data;
  },

  async updateModel(id, patch) {
    const data = await adminApi.patch(`/admin/categories/models/${encodeURIComponent(id)}`, patch);
    invalidateCategoryCache();
    return data.model;
  },

  async deleteModel(id) {
    const data = await adminApi.delete(`/admin/categories/models/${encodeURIComponent(id)}`);
    invalidateCategoryCache();
    return data;
  },
};
