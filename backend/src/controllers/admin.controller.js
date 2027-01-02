import * as customerPhotoService from '../services/customerPhoto.service.js';
import * as productService from '../services/product.service.js';
import * as couponService from '../services/coupon.service.js';
import * as offerService from '../services/offer.service.js';
import * as analyticsService from '../services/analytics.service.js';
import * as reportExportService from '../services/reportExport.service.js';
import * as billService from '../services/bill.service.js';
import * as productImageService from '../services/productImage.service.js';
import * as customerService from '../services/customer.service.js';
import * as inquiryService from '../services/inquiry.service.js';
import * as repairService from '../services/repair.service.js';
import * as repairImageService from '../services/repairImage.service.js';
import * as refurbishedService from '../services/refurbished.service.js';
import * as refurbishedImageService from '../services/refurbishedImage.service.js';
import * as vendorService from '../services/vendor.service.js';
import { attachVendorPaymentProof } from '../services/vendorPaymentProof.service.js';
import * as staffService from '../services/staff.service.js';
import * as loyaltyService from '../services/loyalty.service.js';
import * as purchaseService from '../services/purchase.service.js';
import * as settingsService from '../services/settings.service.js';
import * as startupAdService from '../services/startupAd.service.js';
import * as legalService from '../services/legal.service.js';
import * as bannerService from '../services/banner.service.js';
import * as ticketService from '../services/ticket.service.js';
import * as ticketAttachmentService from '../services/ticketAttachment.service.js';
import * as catalogImageService from '../services/catalogImage.service.js';
import * as variantService from '../services/variant.service.js';
import * as categoryService from '../services/category.service.js';
import * as commerceService from '../services/commerce.service.js';
import * as inventoryService from '../services/inventory.service.js';
import * as partsBatchService from '../services/partsBatch.service.js';
import * as partIssueService from '../services/partIssue.service.js';
import * as partIssueProofService from '../services/partIssueProof.service.js';
import * as vendorPurchaseService from '../services/vendorPurchase.service.js';
import * as vendorPurchaseBillService from '../services/vendorPurchaseBill.service.js';
import { ApiError } from '../utils/ApiError.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { serializeProduct, serializeSettings, serializeTicket } from '../utils/serializers.js';

// ---- Customers ----------------------------------------------------------

export const listCustomers = async (req, res) => {
  sendSuccess(res, { data: await customerService.listCustomers(req.valid.query) });
};

export const getCustomer = async (req, res) => {
  const customer = await customerService.getCustomerWithStats(req.valid.params.id);
  sendSuccess(res, { data: { customer } });
};

export const createCustomer = async (req, res) => {
  const created = await customerService.createCustomer(req.valid.body, { source: 'admin', createdBy: req.admin });
  const customer = await customerService.getCustomerWithStats(created._id);
  sendCreated(res, { data: { customer }, message: 'Customer created' });
};

export const updateCustomer = async (req, res) => {
  const customer = await customerService.updateCustomer(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { customer }, message: 'Customer updated' });
};

export const listCustomerPurchases = async (req, res) => {
  await customerService.getCustomerOrThrow(req.valid.params.id);
  const data = await purchaseService.listPurchasesForAdmin({ ...req.valid.query, customerId: req.valid.params.id });
  sendSuccess(res, { data });
};

export const getCustomerLoyalty = async (req, res) => {
  const customer = await customerService.getCustomerOrThrow(req.valid.params.id);
  const [summary, transactions] = await Promise.all([
    loyaltyService.getCustomerLoyaltySummary(customer),
    loyaltyService.listTransactions({ ...req.valid.query, customerId: customer._id }, { audience: 'admin' }),
  ]);
  sendSuccess(res, { data: { summary, transactions } });
};

// ---- Purchases ----------------------------------------------------------

export const listPurchases = async (req, res) => {
  sendSuccess(res, { data: await purchaseService.listPurchasesForAdmin(req.valid.query) });
};

export const getPurchase = async (req, res) => {
  const purchase = await purchaseService.getPurchaseForAdmin(req.valid.params.id);
  sendSuccess(res, { data: { purchase } });
};

export const createPurchase = async (req, res) => {
  const data = await purchaseService.createPurchase(req.valid.body, req.admin);
  sendCreated(res, {
    data,
    message: `Purchase recorded. ${data.purchase.loyalty.pointsEarned} loyalty points credited.`,
  });
};

export const updatePurchase = async (req, res) => {
  const purchase = await purchaseService.updatePurchase(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { purchase }, message: 'Purchase updated' });
};

export const cancelPurchase = async (req, res) => {
  const data = await purchaseService.cancelPurchase(req.valid.params.id, req.valid.body.reason, req.admin);
  const { pointsReversed, reversalShortfall, pointsRefunded } = data.loyalty;
  const parts = [`${pointsReversed} points reversed`];
  if (reversalShortfall > 0) parts.push(`${reversalShortfall} points had already been used`);
  if (pointsRefunded > 0) parts.push(`${pointsRefunded} redeemed points returned to the customer`);
  const message = `Purchase cancelled. ${parts.join('; ')}.`;
  sendSuccess(res, { data, message });
};

export const deletePurchase = async (req, res) => {
  const data = await purchaseService.deletePurchase(req.valid.params.id, req.admin);
  sendSuccess(res, { data, message: `Bill ${data.invoiceNumber} deleted` });
};

export const uploadPurchaseBill = async (req, res) => {
  const { id } = req.valid.params;
  await billService.attachBill(id, req.body, req.valid.query.filename, req.admin);
  const purchase = await purchaseService.getPurchaseForAdmin(id);
  sendSuccess(res, { data: { purchase }, message: 'Bill uploaded' });
};

export const deletePurchaseBill = async (req, res) => {
  const { id } = req.valid.params;
  await billService.removeBill(id, req.admin);
  const purchase = await purchaseService.getPurchaseForAdmin(id);
  sendSuccess(res, { data: { purchase }, message: 'Bill removed' });
};

export const downloadPurchaseBill = async (req, res) => {
  await billService.sendBill(res, { purchaseId: req.valid.params.id });
};

export const uploadProductImage = async (req, res) => {
  const { id } = req.valid.params;
  await productImageService.attachProductImage(id, req.body, req.admin);
  sendSuccess(res, { data: { purchase: await purchaseService.getPurchaseForAdmin(id) }, message: 'Product image uploaded' });
};

export const deleteProductImage = async (req, res) => {
  const { id } = req.valid.params;
  await productImageService.removeProductImage(id, req.admin);
  sendSuccess(res, { data: { purchase: await purchaseService.getPurchaseForAdmin(id) }, message: 'Product image removed' });
};

// ---- Loyalty ------------------------------------------------------------

export const listLoyaltyTransactions = async (req, res) => {
  sendSuccess(res, { data: await loyaltyService.listTransactions(req.valid.query, { audience: 'admin' }) });
};

export const getLoyaltySummary = async (_req, res) => {
  sendSuccess(res, { data: await loyaltyService.getAdminLoyaltySummary() });
};

export const adjustLoyalty = async (req, res) => {
  const data = await loyaltyService.adjustPoints(req.valid.body, req.admin);
  sendCreated(res, { data, message: 'Loyalty points adjusted' });
};

// ---- Settings -----------------------------------------------------------

export const getSettings = async (_req, res) => {
  const settings = await settingsService.getSettings();
  sendSuccess(res, { data: { settings: serializeSettings(settings) } });
};

export const updateSettings = async (req, res) => {
  const settings = await settingsService.updateSettings(req.valid.body, req.admin);
  sendSuccess(res, { data: { settings: serializeSettings(settings) }, message: 'Settings updated' });
};

// ---- Dashboard & reports ------------------------------------------------

export const getDashboard = async (_req, res) => {
  sendSuccess(res, { data: await analyticsService.getDashboard() });
};

export const getActivity = async (req, res) => {
  const items = await analyticsService.getRecentActivity(req.valid.query.limit);
  sendSuccess(res, { data: { items } });
};

export const getReportSummary = async (_req, res) => {
  sendSuccess(res, { data: await analyticsService.getReportSummary() });
};

export const exportReportExcel = async (_req, res) => {
  const { buffer, filename } = await reportExportService.generateReportWorkbook();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', buffer.length);
  res.send(buffer);
};

// ---- Coupons (redeemed while recording a purchase via `couponCode`)

export const lookupCoupon = async (req, res) => {
  const data = await couponService.lookupCouponForAdmin(req.valid.params.code, { customerId: req.valid.query.customerId });
  sendSuccess(res, { data });
};

// Scan Coupon: used at the counter without a bill
export const redeemCoupon = async (req, res) => {
  const data = await couponService.redeemCouponDirectly(req.valid.params.code, req.valid.body.amount, req.admin);
  sendSuccess(res, { data, message: 'Coupon redeemed' });
};

export const undoCouponRedemption = async (req, res) => {
  const data = await couponService.undoDirectRedemption(req.valid.params.id);
  sendSuccess(res, { data, message: 'Coupon given back to the customer' });
};

export const listCustomerCoupons = async (req, res) => {
  const coupons = await couponService.listCustomerCoupons(req.valid.params.id);
  sendSuccess(res, { data: { items: coupons } });
};

// ---- Product catalog (learned from purchases; suggestions on Record Purchase)

export const listProducts = async (req, res) => {
  const data = await productService.listProducts(req.valid.query);
  sendSuccess(res, { data });
};

export const getProduct = async (req, res) => {
  const product = await productService.getProduct(req.valid.params.id);
  sendSuccess(res, { data: { product } });
};

export const createProduct = async (req, res) => {
  const product = await productService.createProduct(req.valid.body);
  sendCreated(res, { data: { product }, message: 'Product added' });
};

export const updateProduct = async (req, res) => {
  const product = await productService.updateProduct(req.valid.params.id, req.valid.body);
  sendSuccess(res, { data: { product }, message: 'Product updated' });
};

export const deleteProduct = async (req, res) => {
  await productService.deleteProduct(req.valid.params.id);
  sendSuccess(res, { message: 'Product removed' });
};

// ---- Customer photo taken / changed at the counter

export const uploadCustomerPhoto = async (req, res) => {
  await customerPhotoService.setCustomerPhoto(req.valid.params.id, req.body, { by: 'admin', actorId: req.admin.id });
  const customer = await customerService.getCustomerWithStats(req.valid.params.id);
  sendSuccess(res, { data: { customer }, message: 'Photo updated' });
};

export const deleteCustomerPhoto = async () => {
  throw ApiError.forbidden('Admins cannot remove a customer photo.');
};

// ---- Offers (Admin → Coupons): coupon campaigns created by the staff

export const listOffers = async (_req, res) => {
  sendSuccess(res, { data: { items: await offerService.listOffers() } });
};

export const createOffer = async (req, res) => {
  const offer = await offerService.createOffer(req.valid.body, req.admin);
  sendCreated(res, { data: { offer }, message: 'Offer created' });
};

export const updateOffer = async (req, res) => {
  const offer = await offerService.updateOffer(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { offer }, message: 'Offer updated' });
};

export const deleteOffer = async (req, res) => {
  await offerService.deleteOffer(req.valid.params.id, req.admin);
  sendSuccess(res, { message: 'Offer deleted' });
};

// ---- Inquiries sent by customers from the app

export const listInquiries = async (req, res) => {
  sendSuccess(res, { data: await inquiryService.listInquiries(req.valid.query) });
};

export const getInquiry = async (req, res) => {
  sendSuccess(res, { data: { inquiry: await inquiryService.getInquiry(req.valid.params.id) } });
};

export const updateInquiry = async (req, res) => {
  const inquiry = await inquiryService.updateInquiry(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { inquiry }, message: 'Inquiry updated' });
};

export const deleteInquiry = async (req, res) => {
  await inquiryService.deleteInquiry(req.valid.params.id);
  sendSuccess(res, { message: 'Inquiry deleted' });
};

// ---- Advertisement poster shown when the customer app opens

export const getStartupAd = async (_req, res) => {
  sendSuccess(res, { data: { ad: await startupAdService.getAdminAd() } });
};

export const updateStartupAd = async (req, res) => {
  sendSuccess(res, { data: { ad: await startupAdService.updateAd(req.valid.body, req.admin) }, message: 'Advertisement updated' });
};

export const uploadStartupAdPoster = async (req, res) => {
  sendSuccess(res, { data: { ad: await startupAdService.setPoster(req.body, req.admin) }, message: 'Poster uploaded' });
};

export const removeStartupAdPoster = async (req, res) => {
  sendSuccess(res, { data: { ad: await startupAdService.removePoster(req.admin) }, message: 'Poster removed' });
};

// ---- Terms & Privacy pages ---------------------------------------------

export const listLegalDocuments = async (_req, res) => {
  sendSuccess(res, { data: { documents: await legalService.listLegalDocuments() } });
};

export const updateLegalDocument = async (req, res) => {
  const document = await legalService.saveLegalDocument(req.valid.params.key, req.valid.body.content, req.admin);
  sendSuccess(res, { data: { document }, message: document.content === null ? 'Reset to the default text' : 'Page saved' });
};

// ---- Home banners --------------------------------------------------------

export const listBanners = async (_req, res) => {
  sendSuccess(res, { data: { banners: await bannerService.listAdminBanners() } });
};

export const createBanner = async (req, res) => {
  const banner = await bannerService.createBanner(req.body, req.valid.query, req.admin);
  sendCreated(res, { data: { banner }, message: 'Banner added' });
};

export const updateBanner = async (req, res) => {
  const banner = await bannerService.updateBanner(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { banner }, message: 'Banner saved' });
};

export const replaceBannerImage = async (req, res) => {
  const banner = await bannerService.replaceBannerImage(req.valid.params.id, req.body, req.valid.query, req.admin);
  sendSuccess(res, { data: { banner }, message: 'Banner image replaced' });
};

export const deleteBanner = async (req, res) => {
  await bannerService.deleteBanner(req.valid.params.id, req.admin);
  sendSuccess(res, { message: 'Banner deleted' });
};

export const reorderBanners = async (req, res) => {
  const { placement, ids } = req.valid.body;
  sendSuccess(res, { data: { banners: await bannerService.reorderBanners(placement, ids, req.admin) }, message: 'Order saved' });
};

// ---- Repairing & Service job cards -------------------------------------

export const listRepairs = async (req, res) => {
  sendSuccess(res, { data: await repairService.listRepairJobs(req.valid.query) });
};

export const listRepairProblemSuggestions = async (req, res) => {
  sendSuccess(res, { data: await repairService.listProblemSuggestions(req.valid.query) });
};

export const getNextRepairQueueNumber = async (_req, res) => {
  sendSuccess(res, { data: await repairService.peekNextQueueNumber() });
};

export const getRepair = async (req, res) => {
  sendSuccess(res, { data: { repair: await repairService.getRepairJob(req.valid.params.id) } });
};

export const createRepair = async (req, res) => {
  const repair = await repairService.createRepairJob(req.valid.body, req.admin);
  sendCreated(res, { data: { repair }, message: 'Repair job card created' });
};

export const createRepairFromInquiry = async (req, res) => {
  const repair = await repairService.createRepairJobFromInquiry(req.valid.params.inquiryId, req.admin);
  sendCreated(res, { data: { repair }, message: 'Job card created from inquiry' });
};

export const updateRepair = async (req, res) => {
  const repair = await repairService.updateRepairJob(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { repair }, message: 'Repair job card updated' });
};

export const updateRepairStatus = async (req, res) => {
  const repair = await repairService.updateRepairJobStatus(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { repair }, message: 'Repair status updated' });
};

export const deleteRepair = async (req, res) => {
  const result = await repairService.deleteRepairJob(req.valid.params.id);
  sendSuccess(res, { data: result, message: 'Repair job card deleted' });
};

export const requestRepairParts = async (req, res) => {
  const result = await repairService.requestRepairParts(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: result, message: 'Spare parts request prepared for WhatsApp' });
};

export const receiveRepairParts = async (req, res) => {
  const result = await repairService.receiveRepairParts(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: result, message: 'Spare parts receipt recorded' });
};

// ---- Refurbished Phones ------------------------------------------------

export const listRefurbished = async (req, res) => {
  sendSuccess(res, { data: await refurbishedService.listRefurbished(req.valid.query) });
};

export const getRefurbished = async (req, res) => {
  sendSuccess(res, { data: { unit: await refurbishedService.getRefurbished(req.valid.params.id) } });
};

export const createRefurbished = async (req, res) => {
  const unit = await refurbishedService.createRefurbished(req.valid.body, req.admin);
  sendCreated(res, { data: { unit }, message: 'Refurbished phone added' });
};

export const updateRefurbished = async (req, res) => {
  const unit = await refurbishedService.updateRefurbished(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { unit }, message: 'Refurbished phone updated' });
};

export const deleteRefurbished = async (req, res) => {
  const result = await refurbishedService.deleteRefurbished(req.valid.params.id);
  sendSuccess(res, { data: result, message: 'Refurbished phone deleted' });
};

export const uploadRefurbishedImage = async (req, res) => {
  const { id, slot } = req.valid.params;
  await refurbishedImageService.attachRefurbishedImage(id, slot, req.body, req.admin);
  const unit = await refurbishedService.getRefurbished(id);
  sendSuccess(res, { data: { unit }, message: 'Image uploaded' });
};

export const deleteRefurbishedImage = async (req, res) => {
  const { id, slot } = req.valid.params;
  await refurbishedImageService.removeRefurbishedImage(id, slot, req.admin);
  const unit = await refurbishedService.getRefurbished(id);
  sendSuccess(res, { data: { unit }, message: 'Image removed' });
};

export const uploadRepairImage = async (req, res) => {
  const { id, slot } = req.valid.params;
  await repairImageService.attachRepairImage(id, slot, req.body, req.admin);
  const repair = await repairService.getRepairJob(id);
  sendSuccess(res, { data: { repair }, message: 'Image uploaded' });
};

export const uploadRepairExtraImage = async (req, res) => {
  const { id } = req.valid.params;
  await repairImageService.addRepairExtraImage(id, req.body, req.admin);
  const repair = await repairService.getRepairJob(id);
  sendSuccess(res, { data: { repair }, message: 'Extra image uploaded' });
};

export const deleteRepairImage = async (req, res) => {
  const { id, slot } = req.valid.params;
  await repairImageService.removeRepairImage(id, slot, req.admin);
  const repair = await repairService.getRepairJob(id);
  sendSuccess(res, { data: { repair }, message: 'Image removed' });
};

export const deleteRepairExtraImage = async (req, res) => {
  const { id, key } = req.valid.params;
  await repairImageService.removeRepairExtraImage(id, key, req.admin);
  const repair = await repairService.getRepairJob(id);
  sendSuccess(res, { data: { repair }, message: 'Extra image removed' });
};

export const requestRefurbishedParts = async (req, res) => {
  const result = await refurbishedService.requestRefurbishedParts(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: result, message: 'Spare parts request prepared for WhatsApp' });
};

export const receiveRefurbishedParts = async (req, res) => {
  const result = await refurbishedService.receiveRefurbishedParts(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: result, message: 'Spare parts receipt recorded' });
};

// ---- Vendors -----------------------------------------------------------

export const listVendors = async (req, res) => {
  sendSuccess(res, { data: await vendorService.listVendors(req.valid.query) });
};

export const getVendor = async (req, res) => {
  sendSuccess(res, { data: { vendor: await vendorService.getVendor(req.valid.params.id) } });
};

export const getVendorImports = async (req, res) => {
  sendSuccess(res, { data: await vendorService.getVendorImports(req.valid.params.id, req.valid.query) });
};

export const createVendor = async (req, res) => {
  const vendor = await vendorService.createVendor(req.valid.body, req.admin);
  sendCreated(res, { data: { vendor }, message: 'Vendor added' });
};

export const updateVendor = async (req, res) => {
  const vendor = await vendorService.updateVendor(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { vendor }, message: 'Vendor updated' });
};

export const deleteVendor = async (req, res) => {
  const result = await vendorService.deleteVendor(req.valid.params.id);
  sendSuccess(res, { data: result, message: 'Vendor deleted' });
};

export const recordVendorPayment = async (req, res) => {
  const data = await vendorService.recordVendorPayment(req.valid.params.id, req.valid.body, req.admin);
  sendCreated(res, {
    data,
    message: `Payment of ₹${data.payment.amount.toLocaleString('en-IN')} recorded. Balance: ₹${data.vendor.currentBalance.toLocaleString('en-IN')}.`,
  });
};

export const uploadVendorPaymentProof = async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const paymentId = typeof req.query.paymentId === 'string' ? req.query.paymentId : null;
  const vendor = await attachVendorPaymentProof(req.valid.params.id, req.body, status, req.admin, paymentId);
  sendSuccess(res, {
    data: { vendor: vendorService.serializeVendor(vendor) },
    message: 'Payment proof uploaded',
  });
};

// ---- Staff & Permissions -----------------------------------------------

export const listStaff = async (req, res) => {
  sendSuccess(res, { data: await staffService.listStaff(req.valid.query) });
};

export const listStaffRoles = async (_req, res) => {
  sendSuccess(res, { data: { roles: staffService.getRoleCatalog() } });
};

export const listTechnicians = async (_req, res) => {
  sendSuccess(res, { data: { items: await staffService.listTechnicians() } });
};

export const createStaff = async (req, res) => {
  const staff = await staffService.createStaff(req.valid.body);
  sendCreated(res, { data: { staff }, message: 'Staff account created' });
};

export const updateStaff = async (req, res) => {
  const staff = await staffService.updateStaff(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { staff }, message: 'Staff account updated' });
};

// ---- Helpdesk & Complaints ----------------------------------------------

export const listTickets = async (req, res) => {
  const { items, total, page, limit, stats } = await ticketService.listAdminTickets(req.valid.query);
  sendSuccess(res, {
    data: {
      items: items.map((t) => serializeTicket(t, { audience: 'admin' })),
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      stats,
    },
  });
};

export const createTicket = async (req, res) => {
  const ticket = await ticketService.createAdminTicket(req.admin, req.valid.body);
  sendCreated(res, { data: { ticket: serializeTicket(ticket, { audience: 'admin' }) }, message: 'Ticket created' });
};

export const getTicket = async (req, res) => {
  const ticket = await ticketService.getAdminTicketById(req.valid.params.id);
  sendSuccess(res, { data: { ticket: serializeTicket(ticket, { audience: 'admin' }) } });
};

export const updateTicket = async (req, res) => {
  const ticket = await ticketService.updateAdminTicket(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { ticket: serializeTicket(ticket, { audience: 'admin' }) }, message: 'Ticket updated' });
};

export const addTicketMessage = async (req, res) => {
  const ticket = await ticketService.addAdminTicketMessage(req.valid.params.id, req.valid.body, req.admin);
  sendCreated(res, { data: { ticket: serializeTicket(ticket, { audience: 'admin' }) }, message: 'Message added' });
};

export const resolveTicket = async (req, res) => {
  const ticket = await ticketService.resolveAdminTicket(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { ticket: serializeTicket(ticket, { audience: 'admin' }) }, message: 'Ticket resolved' });
};

export const uploadTicketAttachment = async (req, res) => {
  await ticketAttachmentService.addTicketAttachment({
    ticketId: req.valid.params.id,
    buffer: req.body,
    filename: req.valid.query?.filename,
  });
  const ticket = await ticketService.getAdminTicketById(req.valid.params.id);
  sendCreated(res, { data: { ticket: serializeTicket(ticket, { audience: 'admin' }) }, message: 'Attachment uploaded' });
};

// ---- Catalog Product Images (front / back / infographic) ----------------

export const uploadCatalogProductImage = async (req, res) => {
  const product = await catalogImageService.setCatalogImage(req.valid.params.id, req.valid.params.slot, req.body);
  sendCreated(res, { data: { product: serializeProduct(product) }, message: 'Product image saved' });
};

export const deleteCatalogProductImage = async (req, res) => {
  const product = await catalogImageService.removeCatalogImage(req.valid.params.id, req.valid.params.slot);
  sendSuccess(res, { data: { product: serializeProduct(product) }, message: 'Product image removed' });
};

export const uploadCatalogColorImage = async (req, res) => {
  const product = await catalogImageService.setColorCatalogImage(
    req.valid.params.id,
    req.valid.params.color,
    req.valid.params.slot,
    req.body
  );
  sendCreated(res, { data: { product: serializeProduct(product) }, message: 'Color image saved' });
};

export const deleteCatalogColorImage = async (req, res) => {
  const product = await catalogImageService.removeColorCatalogImage(
    req.valid.params.id,
    req.valid.params.color,
    req.valid.params.slot
  );
  sendSuccess(res, { data: { product: serializeProduct(product) }, message: 'Color image removed' });
};

// ---- Phone Variant (RAM/ROM) Presets ------------------------------------

export const listVariants = async (req, res) => {
  const items = await variantService.listVariants(req.valid.query);
  sendSuccess(res, { data: { items } });
};

export const createVariant = async (req, res) => {
  const variant = await variantService.createVariant(req.valid.body);
  sendCreated(res, { data: { variant }, message: 'Variant added' });
};

export const updateVariant = async (req, res) => {
  const variant = await variantService.updateVariant(req.valid.params.id, req.valid.body);
  sendSuccess(res, { data: { variant }, message: 'Variant updated' });
};

export const deleteVariant = async (req, res) => {
  const data = await variantService.deleteVariant(req.valid.params.id);
  sendSuccess(res, { data, message: `Variant ${data.label} removed` });
};

export const restoreDefaultVariants = async (_req, res) => {
  const data = await variantService.restoreDefaultVariants();
  sendSuccess(res, {
    data,
    message: data.added > 0 ? `Added ${data.added} default variant(s)` : 'All default variants are already present',
  });
};

// ---- Category Architecture (Header Category -> Brand -> Model) ----------

export const getCategoryTree = async (req, res) => {
  const categories = await categoryService.getCategoryTree(req.valid.query);
  sendSuccess(res, { data: { categories } });
};

export const seedDefaultBrands = async (_req, res) => {
  const data = await categoryService.seedDefaultBrands();
  sendSuccess(res, {
    data,
    message: data.added > 0 ? `Added ${data.added} default brand(s)` : 'All default brands are already present',
  });
};

export const listCategoryBrands = async (req, res) => {
  const items = await categoryService.listBrands(req.valid.query);
  sendSuccess(res, { data: { items } });
};

export const createCategoryBrand = async (req, res) => {
  const brand = await categoryService.createBrand(req.valid.body);
  sendCreated(res, { data: { brand }, message: 'Brand added' });
};

export const updateCategoryBrand = async (req, res) => {
  const brand = await categoryService.updateBrand(req.valid.params.id, req.valid.body);
  sendSuccess(res, { data: { brand }, message: 'Brand updated' });
};

export const deleteCategoryBrand = async (req, res) => {
  const data = await categoryService.deleteBrand(req.valid.params.id, req.valid.query);
  sendSuccess(res, { data, message: `Brand ${data.name} removed` });
};

export const listCategoryModels = async (req, res) => {
  const items = await categoryService.listModels(req.valid.query);
  sendSuccess(res, { data: { items } });
};

export const createCategoryModels = async (req, res) => {
  const data = await categoryService.createModels(req.valid.body);
  sendCreated(res, {
    data,
    message: data.model ? 'Model added' : `Added ${data.added} model(s)${data.skipped ? ` (${data.skipped} skipped)` : ''}`,
  });
};

export const updateCategoryModel = async (req, res) => {
  const model = await categoryService.updateModel(req.valid.params.id, req.valid.body);
  sendSuccess(res, { data: { model }, message: 'Model updated' });
};

export const deleteCategoryModel = async (req, res) => {
  const data = await categoryService.deleteModel(req.valid.params.id);
  sendSuccess(res, { data, message: `Model ${data.name} removed` });
};

// ---- Online Store Orders ------------------------------------------------

export const listOrders = async (req, res) => {
  sendSuccess(res, { data: await commerceService.listAdminOrders(req.valid.query) });
};

export const getOrder = async (req, res) => {
  const order = await commerceService.getAdminOrder(req.valid.params.id);
  sendSuccess(res, { data: { order } });
};

export const updateOrderStatus = async (req, res) => {
  const order = await commerceService.updateAdminOrderStatus(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { order }, message: `Order ${order.orderCode} updated` });
};

export const convertOrderToBill = async (req, res) => {
  const order = await commerceService.convertOrderToBill(req.valid.params.id, req.valid.body, req.admin);
  sendCreated(res, { data: { order }, message: `Invoice ${order.billing.invoiceNumber} created` });
};

// ---- Stock Inventory ----------------------------------------------------

export const getInventorySummary = async (_req, res) => {
  sendSuccess(res, { data: await inventoryService.getInventorySummary() });
};

export const listInventory = async (req, res) => {
  sendSuccess(res, { data: await inventoryService.listInventory(req.valid.query) });
};

export const adjustInventory = async (req, res) => {
  const data = await inventoryService.adjustStock(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, {
    data,
    message: data.movement ? `Stock updated (${data.movement.previousQty} → ${data.movement.newQty})` : 'No quantity change',
  });
};

export const updateInventorySettings = async (req, res) => {
  const item = await inventoryService.updateInventorySettings(req.valid.params.id, req.valid.body);
  sendSuccess(res, { data: { item }, message: 'Inventory settings saved' });
};

export const listStockMovements = async (req, res) => {
  sendSuccess(res, { data: await inventoryService.listStockMovements(req.valid.query) });
};

// ---- Consolidated WhatsApp Spare Parts Batches -------------------------

export const listPendingParts = async (req, res) => {
  sendSuccess(res, { data: await partsBatchService.listPendingParts(req.valid.query) });
};

export const createPartsBatch = async (req, res) => {
  const data = await partsBatchService.createPartsBatch(req.valid.body, req.admin);
  sendCreated(res, {
    data,
    message: `WhatsApp batch ${data.batch.batchCode} ready (${data.batch.jobCount} job(s), ${data.batch.partCount} part(s))`,
  });
};

export const listPartsBatches = async (req, res) => {
  sendSuccess(res, { data: await partsBatchService.listPartsBatches(req.valid.query) });
};

export const getPartsBatch = async (req, res) => {
  const batch = await partsBatchService.getPartsBatch(req.valid.params.id);
  sendSuccess(res, { data: { batch } });
};

export const receivePartsBatch = async (req, res) => {
  const data = await partsBatchService.receivePartsBatch(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data, message: `Recorded ${data.receivedCount} received part(s)` });
};

export const cancelPartsBatch = async (req, res) => {
  const batch = await partsBatchService.cancelPartsBatch(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data: { batch }, message: `Batch ${batch.batchCode} cancelled and parts returned to pending` });
};

// ---- Part Returns, Exchanges & Damage Proof Photos ---------------------

export const uploadPartIssueProof = async (req, res) => {
  const proof = await partIssueProofService.uploadPartIssueProof(req.body, req.admin);
  sendCreated(res, { data: { proof }, message: 'Proof photo uploaded' });
};

export const createBatchItemReturn = async (req, res) => {
  const data = await partIssueService.createBatchItemReturn(
    req.valid.params.id,
    req.valid.params.itemId,
    req.valid.body,
    req.admin
  );
  sendCreated(res, { data, message: `Return ${data.issue.issueCode} recorded` });
};

export const createBatchItemExchange = async (req, res) => {
  const data = await partIssueService.createBatchItemExchange(
    req.valid.params.id,
    req.valid.params.itemId,
    req.valid.body,
    req.admin
  );
  sendCreated(res, { data, message: `Exchange ${data.issue.issueCode} started` });
};

export const listPartIssues = async (req, res) => {
  sendSuccess(res, { data: await partIssueService.listPartIssues(req.valid.query) });
};

export const resolvePartExchange = async (req, res) => {
  const data = await partIssueService.resolveExchange(req.valid.params.id, req.valid.body, req.admin);
  sendSuccess(res, { data, message: `Exchange ${data.issue.issueCode} resolved` });
};

export const convertPartExchangeToReturn = async (req, res) => {
  const data = await partIssueService.convertExchangeToReturn(
    req.valid.params.id,
    req.valid.body,
    req.admin
  );
  sendSuccess(res, { data, message: `Exchange converted to return ${data.issue.issueCode}` });
};

// ---- Vendor Purchases (PO-001, Stock-In, IMEI/FIFO Profit Tracking) ----

export const getVendorPurchaseSummary = async (_req, res) => {
  sendSuccess(res, { data: await vendorPurchaseService.getVendorPurchaseSummary() });
};

export const listVendorPurchases = async (req, res) => {
  sendSuccess(res, { data: await vendorPurchaseService.listVendorPurchases(req.valid.query) });
};

export const createVendorPurchase = async (req, res) => {
  const data = await vendorPurchaseService.createVendorPurchase(req.valid.body, req.admin);
  sendCreated(res, {
    data,
    message:
      data.purchaseOrder.status === 'received'
        ? `Purchase ${data.purchaseOrder.poCode} created & stock received`
        : `Purchase order ${data.purchaseOrder.poCode} created`,
  });
};

export const getVendorPurchase = async (req, res) => {
  sendSuccess(res, { data: await vendorPurchaseService.getVendorPurchase(req.valid.params.id) });
};

export const receiveVendorPurchase = async (req, res) => {
  const data = await vendorPurchaseService.receiveVendorPurchase(
    req.valid.params.id,
    req.valid.body,
    req.admin
  );
  sendSuccess(res, {
    data,
    message: `Stock received for ${data.purchaseOrder.poCode} (Payable +₹${data.receiptTotal.toLocaleString('en-IN')})`,
  });
};

export const cancelVendorPurchase = async (req, res) => {
  const purchaseOrder = await vendorPurchaseService.cancelVendorPurchase(
    req.valid.params.id,
    req.valid.body,
    req.admin
  );
  sendSuccess(res, {
    data: { purchaseOrder },
    message: `Purchase order ${purchaseOrder.poCode} cancelled`,
  });
};

export const uploadVendorPurchaseBill = async (req, res) => {
  const po = await vendorPurchaseBillService.attachVendorPurchaseBill(
    req.valid.params.id,
    req.body,
    req.admin
  );
  sendSuccess(res, {
    data: { purchaseOrder: vendorPurchaseService.serializeVendorPurchase(po) },
    message: 'Bill image uploaded',
  });
};

export const deleteVendorPurchaseBill = async (req, res) => {
  const po = await vendorPurchaseBillService.removeVendorPurchaseBill(
    req.valid.params.id,
    req.admin
  );
  sendSuccess(res, {
    data: { purchaseOrder: vendorPurchaseService.serializeVendorPurchase(po) },
    message: 'Bill image removed',
  });
};
