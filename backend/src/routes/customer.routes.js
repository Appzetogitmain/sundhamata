import { Router } from 'express';
import { z } from 'zod';
import * as customer from '../controllers/customer.controller.js';
import { requireCustomerAuth } from '../middleware/auth.js';
import { rawBillUpload, rawImageUpload } from '../middleware/uploads.js';
import { validate } from '../middleware/validate.js';
import { idParamsSchema } from '../validators/common.js';
import { fcmTokenSchema, updateMyProfileSchema } from '../validators/customer.validators.js';
import { createInquirySchema } from '../validators/inquiry.validators.js';
import { listTransactionsQuerySchema } from '../validators/loyalty.validators.js';
import { customerPurchasesQuerySchema } from '../validators/purchase.validators.js';
import {
  addTicketMessageSchema,
  customerCreateTicketSchema,
  customerListTicketsQuerySchema,
  ticketFeedbackSchema,
} from '../validators/ticket.validators.js';
import {
  addCartItemSchema,
  cancelOrderSchema,
  createOrderSchema,
  createSavedAddressSchema,
  orderPreviewSchema,
  recordOrderPaymentFailureSchema,
  updateCartItemSchema,
  updateSavedAddressSchema,
  verifyOrderPaymentSchema,
  wishlistBodySchema,
} from '../validators/commerce.validators.js';
import { paginationSchema } from '../validators/common.js';

// Customers may not filter by another customerId: the controller always scopes to req.customer.
const ownTransactionsQuerySchema = listTransactionsQuerySchema.omit({ customerId: true });

export const createCustomerRouter = () => {
  const router = Router();
  router.use(requireCustomerAuth);

  router.get('/me', customer.getMe);
  router.patch('/me', validate({ body: updateMyProfileSchema }), customer.updateMe);
  // Profile photo: raw image body (the app sends a resized JPEG)
  router.post('/me/photo', rawImageUpload, customer.uploadMyPhoto);
  router.delete('/me/photo', customer.deleteMyPhoto);
  // Push notifications: this device's Firebase token (separate lists for web and app)
  router.post('/me/fcm-tokens', validate({ body: fcmTokenSchema }), customer.registerMyFcmToken);
  router.delete('/me/fcm-tokens', validate({ body: fcmTokenSchema }), customer.removeMyFcmToken);

  router.get('/purchases', validate({ query: customerPurchasesQuerySchema }), customer.listMyPurchases);
  router.get('/purchases/:id', validate({ params: idParamsSchema }), customer.getMyPurchase);
  router.get('/purchases/:id/bill', validate({ params: idParamsSchema }), customer.downloadMyPurchaseBill);

  router.get('/loyalty', customer.getMyLoyalty);
  router.get('/loyalty/summary', customer.getMyLoyaltySummary);
  router.get('/loyalty/transactions', validate({ query: ownTransactionsQuerySchema }), customer.listMyLoyaltyTransactions);
  router.get('/loyalty/transactions/:id', validate({ params: idParamsSchema }), customer.getMyLoyaltyTransaction);

  // Welcome vouchers for new app users: claim each one (QR + code), redeem at the store
  router.get('/offers/welcome', customer.getMyWelcomeOffer);
  router.post(
    '/offers/welcome/:key/claim',
    // A built-in voucher, or the id of an offer given as a welcome voucher
    validate({ params: z.object({ key: z.string().regex(/^(glass|accessories|[a-f0-9]{24})$/, 'Unknown voucher') }) }),
    customer.claimMyWelcomeVoucher
  );
  // Offers created by the store: scratch to claim (the customer's own QR + code)
  router.get('/offers', customer.listMyOffers);
  router.post('/offers/:id/claim', validate({ params: idParamsSchema }), customer.claimMyOffer);
  router.get('/coupons', customer.listMyCoupons);

  // Address auto-fill on Edit Profile: pincode → city / state, current location → address
  router.get(
    '/address/pincode/:pincode',
    validate({ params: z.object({ pincode: z.string().regex(/^[1-9]\d{5}$/,'Enter a valid 6-digit pincode') }) }),
    customer.lookupPincode
  );
  router.get(
    '/address/reverse',
    validate({
      query: z.object({
        lat: z.coerce.number().min(-90).max(90),
        lng: z.coerce.number().min(-180).max(180),
      }),
    }),
    customer.reverseGeocode
  );

  // Inquiries (mobile / accessories / service) sent to the store
  router.get('/inquiries', customer.listMyInquiries);
  router.post('/inquiries', validate({ body: createInquirySchema }), customer.createMyInquiry);
  // Service inquiry: photo of the problem (raw image body)
  router.post('/inquiries/:id/photo', validate({ params: idParamsSchema }), rawImageUpload, customer.uploadMyInquiryPhoto);

  // Repair tracking (customer's own job cards)
  router.get('/repairs', customer.listMyRepairs);
  router.get('/repairs/:id', validate({ params: idParamsSchema }), customer.getMyRepair);

  // Helpdesk & Complaints (customer's own tickets)
  router.get('/tickets', validate({ query: customerListTicketsQuerySchema }), customer.listMyTickets);
  router.post('/tickets', validate({ body: customerCreateTicketSchema }), customer.createMyTicket);
  router.get('/tickets/:id', validate({ params: idParamsSchema }), customer.getMyTicket);
  router.post(
    '/tickets/:id/messages',
    validate({ params: idParamsSchema, body: addTicketMessageSchema.omit({ isInternal: true }) }),
    customer.addMyTicketMessage
  );
  router.post(
    '/tickets/:id/attachments',
    validate({ params: idParamsSchema, query: z.object({ filename: z.string().trim().max(255).optional() }) }),
    rawBillUpload,
    customer.uploadMyTicketAttachment
  );
  router.post(
    '/tickets/:id/reopen',
    validate({ params: idParamsSchema, body: z.object({ note: z.string().trim().max(300).optional() }).optional() }),
    customer.reopenMyTicket
  );
  router.post(
    '/tickets/:id/feedback',
    validate({ params: idParamsSchema, body: ticketFeedbackSchema }),
    customer.submitMyTicketFeedback
  );

  // Wishlist, Cart & Online Orders
  router.get('/wishlist', customer.listMyWishlist);
  router.post('/wishlist', validate({ body: wishlistBodySchema }), customer.addMyWishlistItem);
  router.delete('/wishlist', validate({ body: wishlistBodySchema }), customer.removeMyWishlistItem);

  router.get('/cart', customer.getMyCart);
  router.post('/cart/items', validate({ body: addCartItemSchema }), customer.addMyCartItem);
  router.patch('/cart/items/:id', validate({ params: idParamsSchema, body: updateCartItemSchema }), customer.updateMyCartItem);
  router.delete('/cart/items/:id', validate({ params: idParamsSchema }), customer.removeMyCartItem);
  router.delete('/cart', customer.clearMyCart);

  router.get('/payments/config', customer.getPaymentConfig);

  router.post('/orders/preview', validate({ body: orderPreviewSchema }), customer.previewMyOrder);
  router.post('/orders', validate({ body: createOrderSchema }), customer.createMyOrder);
  router.get('/orders', validate({ query: z.object(paginationSchema) }), customer.listMyOrders);
  router.get('/orders/:id', validate({ params: idParamsSchema }), customer.getMyOrder);
  router.post('/orders/:id/payment/order', validate({ params: idParamsSchema }), customer.createMyOrderPayment);
  router.post(
    '/orders/:id/payment/verify',
    validate({ params: idParamsSchema, body: verifyOrderPaymentSchema }),
    customer.verifyMyOrderPayment
  );
  router.post(
    '/orders/:id/payment/failed',
    validate({ params: idParamsSchema, body: recordOrderPaymentFailureSchema }),
    customer.failMyOrderPayment
  );
  router.post('/orders/:id/cancel', validate({ params: idParamsSchema, body: cancelOrderSchema }), customer.cancelMyOrder);

  // Saved delivery addresses (multiple addresses with default synced to profile)
  router.get('/addresses', customer.listMyAddresses);
  router.post('/addresses', validate({ body: createSavedAddressSchema }), customer.addMyAddress);
  router.patch('/addresses/:id', validate({ params: idParamsSchema, body: updateSavedAddressSchema }), customer.updateMyAddress);
  router.delete('/addresses/:id', validate({ params: idParamsSchema }), customer.deleteMyAddress);

  return router;
};
