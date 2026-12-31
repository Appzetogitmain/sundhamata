// Sundhamata Mobile - Customer storefront service (Catalog, Wishlist, Cart, Orders)

import { API_BASE_URL, customerApi, publicApi } from './api/apiClient';

export const shopImageUrl = (path) => (path ? `${API_BASE_URL}${path}` : null);

// Simple listener hub so Cart badge stays in sync across Header, Shop, Product Details & Cart
const cartListeners = new Set();
let lastCartCount = 0;

export const getCachedCartCount = () => lastCartCount;
export const subscribeCartCount = (fn) => {
  cartListeners.add(fn);
  return () => cartListeners.delete(fn);
};
const emitCartCount = (cart) => {
  const count = cart?.totalQty ?? 0;
  lastCartCount = count;
  for (const fn of cartListeners) fn(count);
};

export const shopService = {
  // Public catalog
  async listProducts({ category = 'phones', brandId, modelId, search = '', featured = false, sort = 'featured', page = 1, limit = 24 } = {}) {
    return publicApi.get('/catalog/products', {
      category,
      brandId: brandId || undefined,
      modelId: modelId || undefined,
      search: search.trim() || undefined,
      featured: featured ? 'true' : undefined,
      sort,
      page,
      limit,
    });
  },

  async getProduct(id) {
    const data = await publicApi.get(`/catalog/products/${encodeURIComponent(id)}`);
    return data.product;
  },

  async listRefurbished({ brand = '', grade = 'all', search = '', sort = 'newest', page = 1, limit = 24 } = {}) {
    return publicApi.get('/catalog/refurbished', {
      brand: brand.trim() || undefined,
      grade,
      search: search.trim() || undefined,
      sort,
      page,
      limit,
    });
  },

  async getRefurbished(id) {
    const data = await publicApi.get(`/catalog/refurbished/${encodeURIComponent(id)}`);
    return data.product;
  },

  // Wishlist
  async listWishlist() {
    const data = await customerApi.get('/customer/wishlist');
    return data.items ?? [];
  },

  async addWishlist({ itemType, refId, variant = '', color = '' }) {
    const data = await customerApi.post('/customer/wishlist', { itemType, refId, variant, color });
    return data.items ?? [];
  },

  async removeWishlist({ itemType, refId, variant = '' }) {
    const data = await customerApi.delete('/customer/wishlist', { itemType, refId, variant });
    return data.items ?? [];
  },

  // Cart
  async getCart() {
    const data = await customerApi.get('/customer/cart');
    emitCartCount(data);
    return data;
  },

  async addToCart({ itemType, refId, variant = '', color = '', qty = 1 }) {
    const data = await customerApi.post('/customer/cart/items', { itemType, refId, variant, color, qty });
    emitCartCount(data);
    return data;
  },

  async updateCartItem(itemId, qty) {
    const data = await customerApi.patch(`/customer/cart/items/${encodeURIComponent(itemId)}`, { qty });
    emitCartCount(data);
    return data;
  },

  async removeCartItem(itemId) {
    const data = await customerApi.delete(`/customer/cart/items/${encodeURIComponent(itemId)}`);
    emitCartCount(data);
    return data;
  },

  async clearCart() {
    const data = await customerApi.delete('/customer/cart');
    emitCartCount(data);
    return data;
  },

  // Orders
  async previewOrder({ couponCode = '', pointsToRedeem = 0 }) {
    return customerApi.post('/customer/orders/preview', {
      couponCode: couponCode.trim() || undefined,
      pointsToRedeem: Number(pointsToRedeem) || 0,
    });
  },

  async createOrder(payload) {
    const data = await customerApi.post('/customer/orders', payload);
    emitCartCount({ totalQty: 0 });
    return data.order;
  },

  async listOrders({ page = 1, limit = 20 } = {}) {
    return customerApi.get('/customer/orders', { page, limit });
  },

  async getOrder(id) {
    const data = await customerApi.get(`/customer/orders/${encodeURIComponent(id)}`);
    return data.order;
  },

  async cancelOrder(id, reason = '') {
    const data = await customerApi.post(`/customer/orders/${encodeURIComponent(id)}/cancel`, {
      reason: reason.trim() || undefined,
    });
    return data.order;
  },

  // Razorpay online payments
  async getPaymentConfig() {
    const data = await customerApi.get('/customer/payments/config');
    return data.onlinePayment;
  },

  async createOrderPayment(orderId) {
    return customerApi.post(`/customer/orders/${encodeURIComponent(orderId)}/payment/order`);
  },

  async verifyOrderPayment(orderId, payload) {
    const data = await customerApi.post(`/customer/orders/${encodeURIComponent(orderId)}/payment/verify`, payload);
    return data.order;
  },

  async reportOrderPaymentFailure(orderId, payload) {
    const data = await customerApi.post(`/customer/orders/${encodeURIComponent(orderId)}/payment/failed`, payload);
    return data.order;
  },
};
