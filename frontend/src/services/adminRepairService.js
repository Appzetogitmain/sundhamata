import { API_BASE_URL, adminApi } from './api/apiClient';

export const repairImageUrl = (img) => (img?.path ? `${API_BASE_URL}${img.path}` : null);
export const MAX_REPAIR_EXTRA_IMAGES = 10;

export const getExtraRepairImages = (images) => {
  const seen = new Set();
  const list = [];
  for (const img of [...(images?.extra ? [images.extra] : []), ...(images?.extras ?? [])]) {
    if (!img?.key || seen.has(img.key)) continue;
    seen.add(img.key);
    list.push(img);
  }
  return list;
};

export const REPAIR_STATUS_META = {
  received: { label: 'Received', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  diagnosis: { label: 'Diagnosis', color: 'bg-violet-50 text-violet-700 border-violet-200' },
  approved: { label: 'Approved', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  repairing: { label: 'Repairing', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  ready: { label: 'Ready', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  delivered: { label: 'Delivered', color: 'bg-stone-100 text-stone-700 border-stone-200' },
  cancelled: { label: 'Cancelled', color: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const REPAIR_FLOW = ['received', 'approved', 'repairing', 'ready', 'delivered'];

export const REPAIR_DEVICE_LABELS = {
  mobile: 'Mobile',
  tablet: 'Tablet',
  computer: 'Computer / Laptop',
  other: 'Other',
};

export const REPAIR_SUBMITTED_BY_LABELS = {
  customer: 'Customer',
  third_party: 'Third Party',
};

export const REPAIR_TYPE_LABELS = {
  repair: 'Repair',
  inspection: 'Inspection',
  warranty: 'Warranty',
};

export const DATA_BACKUP_LABELS = {
  done: 'Done',
  not_done: 'Not Done',
  na: 'N.A.',
};

export const ADVANCE_PAYMENT_MODE_LABELS = {
  cash: 'Cash',
  upi: 'UPI',
  other: 'Other',
};

export const formatDeviceIdentifier = (device) =>
  [device?.imei, device?.serialNumber].filter(Boolean).join(' / ');

export const parseDeviceIdentifier = (raw) => {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { imei: null, serialNumber: null };
  const parts = trimmed.split('/').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 2) {
    const d0 = parts[0].replace(/[\s-]/g, '');
    if (/^\d{15}$/.test(d0)) {
      return { imei: d0, serialNumber: parts[1].toUpperCase() };
    }
  }
  const digitsOnly = trimmed.replace(/[\s-]/g, '');
  if (/^\d{15}$/.test(digitsOnly)) {
    return { imei: digitsOnly, serialNumber: null };
  }
  return { imei: null, serialNumber: trimmed.toUpperCase() };
};

export const adminRepairService = {
  list: (query) => adminApi.get('/admin/repairs', query),
  getNextQueueNumber: () =>
    adminApi.get('/admin/repairs/next-queue-number').then((d) => d.queueNumber),
  problemSuggestions: (search, limit = 15) =>
    adminApi
      .get('/admin/repairs/problem-suggestions', {
        ...(search ? { search } : {}),
        limit,
      })
      .then((d) => d.items ?? []),
  get: (id) => adminApi.get(`/admin/repairs/${id}`).then((d) => d.repair),
  create: (payload) => adminApi.post('/admin/repairs', payload).then((d) => d.repair),
  createFromInquiry: (inquiryId) =>
    adminApi.post(`/admin/repairs/from-inquiry/${inquiryId}`, {}).then((d) => d.repair),
  update: (id, payload) => adminApi.patch(`/admin/repairs/${id}`, payload).then((d) => d.repair),
  updateStatus: (id, status, note) =>
    adminApi.patch(`/admin/repairs/${id}/status`, { status, note: note || undefined }).then((d) => d.repair),
  remove: (id) => adminApi.delete(`/admin/repairs/${id}`),
  requestParts: (id, payload) =>
    adminApi.post(`/admin/repairs/${encodeURIComponent(id)}/parts/request`, payload),
  receiveParts: (id, payload) =>
    adminApi.post(`/admin/repairs/${encodeURIComponent(id)}/parts/receive`, payload),
  uploadImage: (id, slot, file) =>
    adminApi.upload(`/admin/repairs/${encodeURIComponent(id)}/images/${encodeURIComponent(slot)}`, file).then((d) => d.repair),
  uploadExtraImage: (id, file) =>
    adminApi.upload(`/admin/repairs/${encodeURIComponent(id)}/images/extras`, file).then((d) => d.repair),
  removeImage: (id, slot) =>
    adminApi.delete(`/admin/repairs/${encodeURIComponent(id)}/images/${encodeURIComponent(slot)}`).then((d) => d.repair),
  removeExtraImage: (id, key) =>
    adminApi.delete(`/admin/repairs/${encodeURIComponent(id)}/images/extras/${encodeURIComponent(key)}`).then((d) => d.repair),
};
