import { customerApi } from './api/apiClient';

export const repairService = {
  listMyRepairs: () => customerApi.get('/customer/repairs').then((d) => d.items ?? []),
  getMyRepair: (id) => customerApi.get(`/customer/repairs/${id}`).then((d) => d.repair),
};
