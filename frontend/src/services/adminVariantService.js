// Sundhamata Mobile - reusable phone variant (RAM/ROM) presets

import { adminApi } from './api/apiClient';

let activeCache = null;
let inflightActive = null;

export const invalidateVariantCache = () => {
  activeCache = null;
  inflightActive = null;
};

export const cleanVariantLabel = (raw) =>
  String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, '/');

export const variantKeyOf = (raw) =>
  cleanVariantLabel(raw)
    .replace(/\s*\+\s*/g, '+')
    .replace(/\s+/g, '')
    .toLowerCase();

export const adminVariantService = {
  async list({ search = '', includeInactive = false } = {}) {
    const data = await adminApi.get('/admin/variants', {
      search: search.trim() || undefined,
      includeInactive: includeInactive ? 'true' : undefined,
    });
    return data.items;
  },

  async listActiveCached(force = false) {
    if (!force && activeCache) return activeCache;
    if (!force && inflightActive) return inflightActive;
    inflightActive = this.list({ includeInactive: false })
      .then((items) => {
        activeCache = items;
        return items;
      })
      .finally(() => {
        inflightActive = null;
      });
    return inflightActive;
  },

  async create(body) {
    const data = await adminApi.post('/admin/variants', body);
    invalidateVariantCache();
    return data.variant;
  },

  async update(id, patch) {
    const data = await adminApi.patch(`/admin/variants/${encodeURIComponent(id)}`, patch);
    invalidateVariantCache();
    return data.variant;
  },

  async remove(id) {
    const data = await adminApi.delete(`/admin/variants/${encodeURIComponent(id)}`);
    invalidateVariantCache();
    return data;
  },

  async restoreDefaults() {
    const data = await adminApi.post('/admin/variants/defaults');
    invalidateVariantCache();
    return data;
  },
};
