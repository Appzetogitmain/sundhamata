import { API_BASE_URL, customerApi } from './api/apiClient';

export const CUSTOMER_TICKET_CATEGORIES = [
  { value: 'order_delivery', label: 'Order & Delivery' },
  { value: 'payment_refund', label: 'Payment & Refund' },
  { value: 'product_defect', label: 'Product Defect' },
  { value: 'warranty_repair', label: 'Warranty & Repair' },
  { value: 'return_replacement', label: 'Return & Replacement' },
  { value: 'loyalty_coupon', label: 'Loyalty & Coupon' },
  { value: 'general', label: 'General Query' },
];

export const ticketAttachmentUrl = (path) => (path ? `${API_BASE_URL}${path}` : null);

export const ticketService = {
  async list(params = {}) {
    return customerApi.get('/customer/tickets', params);
  },

  async create(payload) {
    const data = await customerApi.post('/customer/tickets', payload);
    return data.ticket;
  },

  async getById(id) {
    const data = await customerApi.get(`/customer/tickets/${id}`);
    return data.ticket;
  },

  async addMessage(id, body) {
    const data = await customerApi.post(`/customer/tickets/${id}/messages`, { body });
    return data.ticket;
  },

  async uploadAttachment(id, file) {
    const data = await customerApi.upload(`/customer/tickets/${id}/attachments`, file, { filename: file.name });
    return data.ticket;
  },

  async reopen(id, note = '') {
    const data = await customerApi.post(`/customer/tickets/${id}/reopen`, note ? { note } : {});
    return data.ticket;
  },

  async submitFeedback(id, { rating, comment }) {
    const data = await customerApi.post(`/customer/tickets/${id}/feedback`, { rating, comment });
    return data.ticket;
  },
};
