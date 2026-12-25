import { adminApi } from './api/apiClient';

export const ROLE_BADGE_META = {
  admin: 'bg-stone-900 text-white border-stone-900',
  manager: 'bg-brand-50 text-brand-700 border-brand-200',
  cashier: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  sales: 'bg-sky-50 text-sky-700 border-sky-200',
  technician: 'bg-violet-50 text-violet-700 border-violet-200',
};

export const adminStaffService = {
  list: (query) => adminApi.get('/admin/staff', query),
  roles: () => adminApi.get('/admin/staff/roles').then((d) => d.roles ?? []),
  listTechnicians: () => adminApi.get('/admin/staff/technicians').then((d) => d.items ?? []),
  create: (payload) => adminApi.post('/admin/staff', payload).then((d) => d.staff),
  update: (id, payload) => adminApi.patch(`/admin/staff/${id}`, payload).then((d) => d.staff),
};
