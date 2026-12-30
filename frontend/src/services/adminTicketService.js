import { adminApi, API_BASE_URL } from './api/apiClient';

export const TICKET_CATEGORIES = [
  { value: 'order_delivery', label: 'Order & Delivery' },
  { value: 'payment_refund', label: 'Payment & Refund' },
  { value: 'product_defect', label: 'Product Defect' },
  { value: 'warranty_repair', label: 'Warranty & Repair' },
  { value: 'return_replacement', label: 'Return & Replacement' },
  { value: 'loyalty_coupon', label: 'Loyalty & Coupon' },
  { value: 'general', label: 'General Query' },
];

export const TICKET_PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

export const TICKET_STATUSES = [
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'waiting_customer', label: 'Waiting on Customer' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
  { value: 'reopened', label: 'Reopened' },
];

export const TICKET_CHANNELS = [
  { value: 'phone', label: 'Phone Call' },
  { value: 'walk_in', label: 'Walk-in' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'email', label: 'Email' },
  { value: 'customer_app', label: 'Customer App' },
];

export const RESOLUTION_TYPES = [
  { value: 'refund', label: 'Refund Issued' },
  { value: 'replacement', label: 'Replacement Given' },
  { value: 'repair', label: 'Repaired / Serviced' },
  { value: 'store_credit', label: 'Store Credit' },
  { value: 'points_adjusted', label: 'Loyalty Points Adjusted' },
  { value: 'info_only', label: 'Information Provided' },
  { value: 'rejected', label: 'Rejected / Not Eligible' },
  { value: 'other', label: 'Other' },
];

export const ticketAttachmentUrl = (path) => (path ? `${API_BASE_URL}${path}` : null);

export const adminTicketService = {
  async list(params = {}) {
    return adminApi.get('/admin/tickets', params);
  },

  async create(payload) {
    const data = await adminApi.post('/admin/tickets', payload);
    return data.ticket;
  },

  async getById(id) {
    const data = await adminApi.get(`/admin/tickets/${id}`);
    return data.ticket;
  },

  async update(id, patch) {
    const data = await adminApi.patch(`/admin/tickets/${id}`, patch);
    return data.ticket;
  },

  async addMessage(id, { body, isInternal = false }) {
    const data = await adminApi.post(`/admin/tickets/${id}/messages`, { body, isInternal });
    return data.ticket;
  },

  async resolve(id, payload) {
    const data = await adminApi.post(`/admin/tickets/${id}/resolve`, payload);
    return data.ticket;
  },

  async uploadAttachment(id, file) {
    const data = await adminApi.upload(`/admin/tickets/${id}/attachments`, file, { filename: file.name });
    return data.ticket;
  },
};
