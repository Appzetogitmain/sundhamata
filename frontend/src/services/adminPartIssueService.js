// Sundhamata Mobile - Spare Part Returns, Exchanges & Damage Proof service

import { API_BASE_URL, adminApi } from './api/apiClient';

export const PART_ISSUE_REASON_OPTIONS = Object.freeze([
  { value: 'damaged', label: 'Damaged / Broken' },
  { value: 'wrong_size', label: 'Wrong Size / Does Not Fit' },
  { value: 'defective', label: 'Defective / Not Working' },
  { value: 'wrong_model', label: 'Wrong Model' },
  { value: 'other', label: 'Other' },
]);

export const PART_ISSUE_REASON_LABELS = Object.freeze(
  Object.fromEntries(PART_ISSUE_REASON_OPTIONS.map((o) => [o.value, o.label]))
);

export const PART_ISSUE_TYPE_META = Object.freeze({
  rejection: { label: 'Rejected on Delivery', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  return: { label: 'Returned', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  exchange: { label: 'Exchange', className: 'bg-orange-50 text-orange-800 border-orange-200' },
});

export const partIssueProofUrl = (proof) => (proof?.path ? `${API_BASE_URL}${proof.path}` : null);

export const adminPartIssueService = {
  uploadProof(file) {
    return adminApi.upload('/admin/part-issues/proof', file).then((d) => d.proof);
  },

  createReturn(batchId, itemId, payload) {
    return adminApi.post(
      `/admin/parts-batches/${encodeURIComponent(batchId)}/items/${encodeURIComponent(itemId)}/return`,
      payload
    );
  },

  createExchange(batchId, itemId, payload) {
    return adminApi.post(
      `/admin/parts-batches/${encodeURIComponent(batchId)}/items/${encodeURIComponent(itemId)}/exchange`,
      payload
    );
  },

  list({ filter = 'all', search = '', vendorId, page = 1, limit = 30 } = {}) {
    return adminApi.get('/admin/part-issues', {
      filter,
      search: search.trim() || undefined,
      vendorId: vendorId || undefined,
      page,
      limit,
    });
  },

  resolveExchange(issueId, payload) {
    return adminApi.post(`/admin/part-issues/${encodeURIComponent(issueId)}/resolve`, payload);
  },

  convertToReturn(issueId, payload) {
    return adminApi.post(
      `/admin/part-issues/${encodeURIComponent(issueId)}/convert-to-return`,
      payload
    );
  },
};
