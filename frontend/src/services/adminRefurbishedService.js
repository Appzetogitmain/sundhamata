import { API_BASE_URL, adminApi } from './api/apiClient';

export const REFURBISHED_IMAGE_SLOTS = [
  { key: 'front', label: 'Front Side', hint: 'Screen & front body', required: true },
  { key: 'back', label: 'Back Side', hint: 'Rear panel & camera', required: true },
  { key: 'extra', label: 'Other / Side View', hint: 'Optional extra photo', required: false },
];

export const REFURBISHED_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';
export const REFURBISHED_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const getRefurbishedImageUrl = (image) => (image?.path ? `${API_BASE_URL}${image.path}` : null);

export const REFURBISHED_STATUS_META = {
  qc_pending: { label: 'QC Pending', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  refurbishing: { label: 'Refurbishing', color: 'bg-violet-50 text-violet-700 border-violet-200' },
  in_stock: { label: 'In Stock', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  sold: { label: 'Sold', color: 'bg-stone-100 text-stone-700 border-stone-200' },
  returned: { label: 'Returned', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  scrap: { label: 'Scrap', color: 'bg-stone-200 text-stone-600 border-stone-300' },
};

export const REFURBISHED_FLOW = ['qc_pending', 'refurbishing', 'in_stock'];

export const GRADE_META = {
  A: { label: 'Grade A · Like New', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  B: { label: 'Grade B · Good', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  C: { label: 'Grade C · Fair', color: 'bg-amber-50 text-amber-700 border-amber-200' },
};

export const SOURCE_LABELS = {
  customer_buyback: 'Customer Buyback',
  exchange: 'Exchange',
  dealer: 'Dealer / Vendor',
  other: 'Other',
};

export const PAYOUT_MODE_LABELS = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank Transfer',
};

export const CHECKLIST_LABELS = [
  { key: 'screen', label: 'Screen & Touch' },
  { key: 'battery', label: 'Battery' },
  { key: 'camera', label: 'Front & Rear Camera' },
  { key: 'speakerMic', label: 'Speaker & Mic' },
  { key: 'biometrics', label: 'FaceID / Fingerprint' },
  { key: 'chargingPort', label: 'Charging Port' },
  { key: 'networkSim', label: 'Network & SIM' },
  { key: 'body', label: 'Body & Frame' },
];

export const adminRefurbishedService = {
  list: (query) => adminApi.get('/admin/refurbished', query),
  get: (id) => adminApi.get(`/admin/refurbished/${id}`).then((d) => d.unit),
  create: (payload) => adminApi.post('/admin/refurbished', payload).then((d) => d.unit),
  update: (id, payload) => adminApi.patch(`/admin/refurbished/${id}`, payload).then((d) => d.unit),
  remove: (id) => adminApi.delete(`/admin/refurbished/${id}`),
  uploadImage: (id, slot, file) =>
    adminApi.upload(`/admin/refurbished/${encodeURIComponent(id)}/images/${slot}`, file).then((d) => d.unit),
  removeImage: (id, slot) =>
    adminApi.delete(`/admin/refurbished/${encodeURIComponent(id)}/images/${slot}`).then((d) => d.unit),
  requestParts: (id, payload) =>
    adminApi.post(`/admin/refurbished/${encodeURIComponent(id)}/parts/request`, payload),
  receiveParts: (id, payload) =>
    adminApi.post(`/admin/refurbished/${encodeURIComponent(id)}/parts/receive`, payload),
};
