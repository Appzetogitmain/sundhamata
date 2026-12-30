import { Router } from 'express';
import { z } from 'zod';
import * as admin from '../controllers/admin.controller.js';
import * as adminAuth from '../controllers/adminAuth.controller.js';
import { PERMISSIONS as P } from '../config/permissions.js';
import { requireAdminAuth, requirePermission as can } from '../middleware/auth.js';
import { rawBillUpload, rawImageUpload } from '../middleware/uploads.js';
import { validate } from '../middleware/validate.js';
import { idParamsSchema, objectIdSchema } from '../validators/common.js';
import {
  adminCreateCustomerSchema,
  adminUpdateCustomerSchema,
  listCustomersQuerySchema,
} from '../validators/customer.validators.js';
import { adjustPointsSchema, listTransactionsQuerySchema } from '../validators/loyalty.validators.js';
import {
  cancelPurchaseSchema,
  createPurchaseSchema,
  listPurchasesQuerySchema,
  updatePurchaseSchema,
} from '../validators/purchase.validators.js';
import { createProductSchema, listProductsQuerySchema, updateProductSchema } from '../validators/product.validators.js';
import { createOfferSchema, updateOfferSchema } from '../validators/offer.validators.js';
import { updateSettingsSchema } from '../validators/settings.validators.js';
import { changeOwnPasswordSchema, updateOwnAdminSchema } from '../validators/auth.validators.js';
import { listInquiriesQuerySchema, updateInquirySchema } from '../validators/inquiry.validators.js';
import {
  createRepairJobSchema,
  inquiryIdParamsSchema,
  listRepairsQuerySchema,
  problemSuggestionsQuerySchema,
  receivePartsSchema,
  requestPartsSchema,
  updateRepairJobSchema,
  updateRepairStatusSchema,
} from '../validators/repair.validators.js';
import { createStaffSchema, listStaffQuerySchema, updateStaffSchema } from '../validators/staff.validators.js';
import {
  createRefurbishedSchema,
  listRefurbishedQuerySchema,
  updateRefurbishedSchema,
} from '../validators/refurbished.validators.js';
import {
  createVendorSchema,
  listVendorsQuerySchema,
  updateVendorSchema,
} from '../validators/vendor.validators.js';
import { REFURBISHED_IMAGE_SLOTS } from '../models/RefurbishedPhone.js';
import { PRODUCT_IMAGE_SLOTS } from '../models/Product.js';
import { updateStartupAdSchema } from '../validators/startupAd.validators.js';
import { legalKeyParamsSchema, updateLegalSchema } from '../validators/legal.validators.js';
import {
  bannerImageQuerySchema,
  createBannerQuerySchema,
  reorderBannersSchema,
  updateBannerSchema,
} from '../validators/banner.validators.js';
import {
  addTicketMessageSchema,
  adminCreateTicketSchema,
  adminUpdateTicketSchema,
  listTicketsQuerySchema,
  resolveTicketSchema,
} from '../validators/ticket.validators.js';

const activityQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) });
const billUploadQuerySchema = z.object({ filename: z.string().trim().max(255).optional() });
const refurbishedImageParamsSchema = z.object({
  id: objectIdSchema,
  slot: z.enum(REFURBISHED_IMAGE_SLOTS),
});
const catalogImageParamsSchema = z.object({
  id: objectIdSchema,
  slot: z.enum(PRODUCT_IMAGE_SLOTS),
});
const couponCodeParamsSchema = z.object({ code: z.string().trim().min(1).max(40) });
const redeemCouponBodySchema = z.strictObject({
  amount: z.coerce
    .number({ error: 'Enter the amount the customer is buying' })
    .positive('Enter the amount the customer is buying')
    .max(10_000_000)
    .transform((n) => Math.round(n * 100) / 100),
});

export const createAdminRouter = () => {
  const router = Router();
  router.use(requireAdminAuth);

  router.get('/me', adminAuth.me);
  // My Account: every admin can change their own details and password
  router.patch('/me', validate({ body: updateOwnAdminSchema }), adminAuth.updateMe);
  router.post('/me/password', validate({ body: changeOwnPasswordSchema }), adminAuth.changePassword);

  router.get('/dashboard', can(P.DASHBOARD_READ), admin.getDashboard);
  router.get('/activity', can(P.DASHBOARD_READ), validate({ query: activityQuerySchema }), admin.getActivity);
  router.get('/reports/summary', can(P.REPORTS_READ), admin.getReportSummary);
  router.get('/reports/export', can(P.REPORTS_READ), admin.exportReportExcel);

  router.get('/customers', can(P.CUSTOMERS_READ), validate({ query: listCustomersQuerySchema }), admin.listCustomers);
  router.post('/customers', can(P.CUSTOMERS_WRITE), validate({ body: adminCreateCustomerSchema }), admin.createCustomer);
  router.get('/customers/:id', can(P.CUSTOMERS_READ), validate({ params: idParamsSchema }), admin.getCustomer);
  router.patch(
    '/customers/:id',
    can(P.CUSTOMERS_WRITE),
    validate({ params: idParamsSchema, body: adminUpdateCustomerSchema }),
    admin.updateCustomer
  );
  // Customer photo taken / changed at the counter (raw image body)
  router.post('/customers/:id/photo', can(P.CUSTOMERS_WRITE), validate({ params: idParamsSchema }), rawImageUpload, admin.uploadCustomerPhoto);
  router.delete('/customers/:id/photo', can(P.CUSTOMERS_WRITE), validate({ params: idParamsSchema }), admin.deleteCustomerPhoto);
  router.get(
    '/customers/:id/purchases',
    can(P.PURCHASES_READ),
    validate({ params: idParamsSchema, query: listPurchasesQuerySchema }),
    admin.listCustomerPurchases
  );
  router.get(
    '/customers/:id/loyalty',
    can(P.LOYALTY_READ),
    validate({ params: idParamsSchema, query: listTransactionsQuerySchema }),
    admin.getCustomerLoyalty
  );

  // Product catalog: learned from purchases, editable on the Products page
  router.get('/products', can(P.PURCHASES_READ), validate({ query: listProductsQuerySchema }), admin.listProducts);
  router.post('/products', can(P.PURCHASES_WRITE), validate({ body: createProductSchema }), admin.createProduct);
  router.patch(
    '/products/:id',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, body: updateProductSchema }),
    admin.updateProduct
  );
  router.delete('/products/:id', can(P.PURCHASES_WRITE), validate({ params: idParamsSchema }), admin.deleteProduct);
  router.post(
    '/products/:id/images/:slot',
    can(P.PURCHASES_WRITE),
    validate({ params: catalogImageParamsSchema }),
    rawImageUpload,
    admin.uploadCatalogProductImage
  );
  router.delete(
    '/products/:id/images/:slot',
    can(P.PURCHASES_WRITE),
    validate({ params: catalogImageParamsSchema }),
    admin.deleteCatalogProductImage
  );

  // Coupon lookup before billing (the coupon itself is redeemed with `couponCode` on POST /purchases)
  // A voucher code like WELCOME6D needs ?customerId= (the selected customer); a scanned QR does not
  router.get(
    '/coupons/:code',
    can(P.PURCHASES_WRITE),
    validate({ params: couponCodeParamsSchema, query: z.object({ customerId: objectIdSchema.optional() }) }),
    admin.lookupCoupon
  );
  // Scan Coupon: use a customer's own coupon (their QR) at the counter without recording a bill,
  // and give it back within a day if that was a mistake
  // amount: what the customer is buying (of the products the coupon is for); checked against its conditions
  router.post(
    '/coupons/:code/redeem',
    can(P.PURCHASES_WRITE),
    validate({ params: couponCodeParamsSchema, body: redeemCouponBodySchema }),
    admin.redeemCoupon
  );
  router.post(
    '/coupons/by-id/:id/undo-redeem',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema }),
    admin.undoCouponRedemption
  );
  // Offers: coupon campaigns the staff create (codes like DIWALI500; claimed in the app or used at the counter)
  router.get('/offers', can(P.SETTINGS_READ), admin.listOffers);
  router.post('/offers', can(P.SETTINGS_WRITE), validate({ body: createOfferSchema }), admin.createOffer);
  router.patch(
    '/offers/:id',
    can(P.SETTINGS_WRITE),
    validate({ params: idParamsSchema, body: updateOfferSchema }),
    admin.updateOffer
  );
  router.delete('/offers/:id', can(P.SETTINGS_WRITE), validate({ params: idParamsSchema }), admin.deleteOffer);
  router.get(
    '/customers/:id/coupons',
    can(P.CUSTOMERS_READ),
    validate({ params: idParamsSchema }),
    admin.listCustomerCoupons
  );

  router.get('/purchases', can(P.PURCHASES_READ), validate({ query: listPurchasesQuerySchema }), admin.listPurchases);
  router.post('/purchases', can(P.PURCHASES_WRITE), validate({ body: createPurchaseSchema }), admin.createPurchase);
  router.get('/purchases/:id', can(P.PURCHASES_READ), validate({ params: idParamsSchema }), admin.getPurchase);
  router.patch(
    '/purchases/:id',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, body: updatePurchaseSchema }),
    admin.updatePurchase
  );
  // Deletes the whole bill for good (cancel keeps the record)
  router.delete('/purchases/:id', can(P.PURCHASES_DELETE), validate({ params: idParamsSchema }), admin.deletePurchase);
  router.get('/purchases/:id/bill', can(P.PURCHASES_READ), validate({ params: idParamsSchema }), admin.downloadPurchaseBill);
  // Upload = raw file body + ?filename=; POST both attaches and replaces.
  router.post(
    '/purchases/:id/bill',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, query: billUploadQuerySchema }),
    rawBillUpload,
    admin.uploadPurchaseBill
  );
  router.delete('/purchases/:id/bill', can(P.PURCHASES_WRITE), validate({ params: idParamsSchema }), admin.deletePurchaseBill);
  // Product photo = raw image body; POST attaches or replaces.
  router.post('/purchases/:id/image', can(P.PURCHASES_WRITE), validate({ params: idParamsSchema }), rawImageUpload, admin.uploadProductImage);
  router.delete('/purchases/:id/image', can(P.PURCHASES_WRITE), validate({ params: idParamsSchema }), admin.deleteProductImage);
  router.post(
    '/purchases/:id/cancel',
    can(P.PURCHASES_CANCEL),
    validate({ params: idParamsSchema, body: cancelPurchaseSchema }),
    admin.cancelPurchase
  );

  router.get(
    '/loyalty/transactions',
    can(P.LOYALTY_READ),
    validate({ query: listTransactionsQuerySchema }),
    admin.listLoyaltyTransactions
  );
  router.get('/loyalty/summary', can(P.LOYALTY_READ), admin.getLoyaltySummary);
  router.post('/loyalty/adjust', can(P.LOYALTY_ADJUST), validate({ body: adjustPointsSchema }), admin.adjustLoyalty);

  // Inquiries sent by customers from the app
  router.get('/inquiries', can(P.CUSTOMERS_READ), validate({ query: listInquiriesQuerySchema }), admin.listInquiries);
  router.get('/inquiries/:id', can(P.CUSTOMERS_READ), validate({ params: idParamsSchema }), admin.getInquiry);
  router.patch(
    '/inquiries/:id',
    can(P.CUSTOMERS_WRITE),
    validate({ params: idParamsSchema, body: updateInquirySchema }),
    admin.updateInquiry
  );
  router.delete('/inquiries/:id', can(P.CUSTOMERS_WRITE), validate({ params: idParamsSchema }), admin.deleteInquiry);

  // Repairing & Service job cards
  router.get('/repairs', can(P.PURCHASES_READ), validate({ query: listRepairsQuerySchema }), admin.listRepairs);
  router.get(
    '/repairs/problem-suggestions',
    can(P.PURCHASES_READ),
    validate({ query: problemSuggestionsQuerySchema }),
    admin.listRepairProblemSuggestions
  );
  router.post('/repairs', can(P.PURCHASES_WRITE), validate({ body: createRepairJobSchema }), admin.createRepair);
  router.post(
    '/repairs/from-inquiry/:inquiryId',
    can(P.PURCHASES_WRITE),
    validate({ params: inquiryIdParamsSchema }),
    admin.createRepairFromInquiry
  );
  router.get('/repairs/:id', can(P.PURCHASES_READ), validate({ params: idParamsSchema }), admin.getRepair);
  router.patch(
    '/repairs/:id',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, body: updateRepairJobSchema }),
    admin.updateRepair
  );
  router.patch(
    '/repairs/:id/status',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, body: updateRepairStatusSchema }),
    admin.updateRepairStatus
  );
  router.delete('/repairs/:id', can(P.PURCHASES_DELETE), validate({ params: idParamsSchema }), admin.deleteRepair);
  router.post(
    '/repairs/:id/parts/request',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, body: requestPartsSchema }),
    admin.requestRepairParts
  );
  router.post(
    '/repairs/:id/parts/receive',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, body: receivePartsSchema }),
    admin.receiveRepairParts
  );

  // Refurbished Phones (IMEI-tracked pre-owned inventory)
  router.get('/refurbished', can(P.PURCHASES_READ), validate({ query: listRefurbishedQuerySchema }), admin.listRefurbished);
  router.post('/refurbished', can(P.PURCHASES_WRITE), validate({ body: createRefurbishedSchema }), admin.createRefurbished);
  router.get('/refurbished/:id', can(P.PURCHASES_READ), validate({ params: idParamsSchema }), admin.getRefurbished);
  router.patch(
    '/refurbished/:id',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, body: updateRefurbishedSchema }),
    admin.updateRefurbished
  );
  router.delete('/refurbished/:id', can(P.PURCHASES_DELETE), validate({ params: idParamsSchema }), admin.deleteRefurbished);
  // Refurbished phone photos (front, back, extra) = raw image body
  router.post(
    '/refurbished/:id/images/:slot',
    can(P.PURCHASES_WRITE),
    validate({ params: refurbishedImageParamsSchema }),
    rawImageUpload,
    admin.uploadRefurbishedImage
  );
  router.delete(
    '/refurbished/:id/images/:slot',
    can(P.PURCHASES_WRITE),
    validate({ params: refurbishedImageParamsSchema }),
    admin.deleteRefurbishedImage
  );
  router.post(
    '/refurbished/:id/parts/request',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, body: requestPartsSchema }),
    admin.requestRefurbishedParts
  );
  router.post(
    '/refurbished/:id/parts/receive',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, body: receivePartsSchema }),
    admin.receiveRefurbishedParts
  );

  // Vendors (supplier profiles, GST, bank details, payment terms & payables)
  router.get('/vendors', can(P.PURCHASES_READ), validate({ query: listVendorsQuerySchema }), admin.listVendors);
  router.post('/vendors', can(P.PURCHASES_WRITE), validate({ body: createVendorSchema }), admin.createVendor);
  router.get('/vendors/:id', can(P.PURCHASES_READ), validate({ params: idParamsSchema }), admin.getVendor);
  router.patch(
    '/vendors/:id',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema, body: updateVendorSchema }),
    admin.updateVendor
  );
  router.delete('/vendors/:id', can(P.PURCHASES_DELETE), validate({ params: idParamsSchema }), admin.deleteVendor);
  router.post(
    '/vendors/:id/payment-proof',
    can(P.PURCHASES_WRITE),
    validate({ params: idParamsSchema }),
    rawImageUpload,
    admin.uploadVendorPaymentProof
  );

  // Staff & Permissions (reuses Admin model with scoped roles)
  router.get('/staff', can(P.STAFF_READ), validate({ query: listStaffQuerySchema }), admin.listStaff);
  router.get('/staff/roles', can(P.STAFF_READ), admin.listStaffRoles);
  router.get('/staff/technicians', can(P.PURCHASES_READ), admin.listTechnicians);
  router.post('/staff', can(P.STAFF_WRITE), validate({ body: createStaffSchema }), admin.createStaff);
  router.patch(
    '/staff/:id',
    can(P.STAFF_WRITE),
    validate({ params: idParamsSchema, body: updateStaffSchema }),
    admin.updateStaff
  );

  // Advertisement poster shown when the customer app opens
  router.get('/startup-ad', can(P.SETTINGS_READ), admin.getStartupAd);
  router.patch('/startup-ad', can(P.SETTINGS_WRITE), validate({ body: updateStartupAdSchema }), admin.updateStartupAd);
  router.post('/startup-ad/poster', can(P.SETTINGS_WRITE), rawImageUpload, admin.uploadStartupAdPoster);
  router.delete('/startup-ad/poster', can(P.SETTINGS_WRITE), admin.removeStartupAdPoster);

  router.get('/banners', can(P.SETTINGS_READ), admin.listBanners);
  router.post('/banners', can(P.SETTINGS_WRITE), validate({ query: createBannerQuerySchema }), rawImageUpload, admin.createBanner);
  router.post('/banners/reorder', can(P.SETTINGS_WRITE), validate({ body: reorderBannersSchema }), admin.reorderBanners);
  router.patch('/banners/:id', can(P.SETTINGS_WRITE), validate({ params: idParamsSchema, body: updateBannerSchema }), admin.updateBanner);
  router.post(
    '/banners/:id/image',
    can(P.SETTINGS_WRITE),
    validate({ params: idParamsSchema, query: bannerImageQuerySchema }),
    rawImageUpload,
    admin.replaceBannerImage
  );
  router.delete('/banners/:id', can(P.SETTINGS_WRITE), validate({ params: idParamsSchema }), admin.deleteBanner);

  router.get('/legal', can(P.SETTINGS_READ), admin.listLegalDocuments);
  router.patch(
    '/legal/:key',
    can(P.SETTINGS_WRITE),
    validate({ params: legalKeyParamsSchema, body: updateLegalSchema }),
    admin.updateLegalDocument
  );

  router.get('/settings', can(P.SETTINGS_READ), admin.getSettings);
  router.patch('/settings', can(P.SETTINGS_WRITE), validate({ body: updateSettingsSchema }), admin.updateSettings);

  // Helpdesk & Complaints
  router.get('/tickets', can(P.HELPDESK_READ), validate({ query: listTicketsQuerySchema }), admin.listTickets);
  router.post('/tickets', can(P.HELPDESK_WRITE), validate({ body: adminCreateTicketSchema }), admin.createTicket);
  router.get('/tickets/:id', can(P.HELPDESK_READ), validate({ params: idParamsSchema }), admin.getTicket);
  router.patch(
    '/tickets/:id',
    can(P.HELPDESK_WRITE),
    validate({ params: idParamsSchema, body: adminUpdateTicketSchema }),
    admin.updateTicket
  );
  router.post(
    '/tickets/:id/messages',
    can(P.HELPDESK_WRITE),
    validate({ params: idParamsSchema, body: addTicketMessageSchema }),
    admin.addTicketMessage
  );
  router.post(
    '/tickets/:id/resolve',
    can(P.HELPDESK_WRITE),
    validate({ params: idParamsSchema, body: resolveTicketSchema }),
    admin.resolveTicket
  );
  router.post(
    '/tickets/:id/attachments',
    can(P.HELPDESK_WRITE),
    validate({ params: idParamsSchema, query: billUploadQuerySchema }),
    rawBillUpload,
    admin.uploadTicketAttachment
  );

  return router;
};
