import * as customerPhotoService from '../services/customerPhoto.service.js';
import * as couponService from '../services/coupon.service.js';
import * as offerService from '../services/offer.service.js';
import * as addressService from '../services/address.service.js';
import * as billService from '../services/bill.service.js';
import * as customerService from '../services/customer.service.js';
import * as inquiryService from '../services/inquiry.service.js';
import * as repairService from '../services/repair.service.js';
import * as inquiryPhotoService from '../services/inquiryPhoto.service.js';
import * as loyaltyService from '../services/loyalty.service.js';
import * as purchaseService from '../services/purchase.service.js';
import * as pushService from '../services/push.service.js';
import * as ticketService from '../services/ticket.service.js';
import * as ticketAttachmentService from '../services/ticketAttachment.service.js';
import * as commerceService from '../services/commerce.service.js';
import * as savedAddressService from '../services/savedAddress.service.js';
import { getSettings } from '../services/settings.service.js';
import { sendCreated, sendSuccess } from '../utils/apiResponse.js';
import { serializeCustomer, serializePublicStore, serializeTicket } from '../utils/serializers.js';

// Every handler scopes queries to req.customer._id — customers can only ever
// see their own profile, purchases and loyalty entries.

export const getMe = async (req, res) => {
  sendSuccess(res, { data: { customer: serializeCustomer(req.customer) } });
};

export const updateMe = async (req, res) => {
  const customer = await customerService.updateOwnProfile(req.customer, req.valid.body);
  sendSuccess(res, { data: { customer: serializeCustomer(customer) }, message: 'Profile updated' });
};

export const listMyPurchases = async (req, res) => {
  const data = await purchaseService.listPurchasesForCustomer(req.customer._id, req.valid.query);
  sendSuccess(res, { data });
};

export const getMyPurchase = async (req, res) => {
  const purchase = await purchaseService.getPurchaseForCustomer(req.customer._id, req.valid.params.id);
  sendSuccess(res, { data: { purchase } });
};

export const downloadMyPurchaseBill = async (req, res) => {
  await billService.sendBill(res, { purchaseId: req.valid.params.id, customerId: req.customer._id });
};

export const getMyLoyalty = async (req, res) => {
  const data = await loyaltyService.getCustomerLoyaltyOverview(req.customer);
  sendSuccess(res, { data });
};

export const getMyLoyaltySummary = async (req, res) => {
  const data = await loyaltyService.getCustomerLoyaltySummary(req.customer);
  sendSuccess(res, { data });
};

export const listMyLoyaltyTransactions = async (req, res) => {
  const data = await loyaltyService.listTransactions(
    { ...req.valid.query, customerId: req.customer._id },
    { audience: 'customer' }
  );
  sendSuccess(res, { data });
};

export const getMyLoyaltyTransaction = async (req, res) => {
  const transaction = await loyaltyService.getCustomerTransaction(req.customer._id, req.valid.params.id);
  sendSuccess(res, { data: { transaction } });
};

export const getStore = async (_req, res) => {
  const settings = await getSettings();
  sendSuccess(res, { data: { store: serializePublicStore(settings) } });
};

/**
 * Public write-only endpoint for the store counter tablet walk-in form.
 * Always returns the same generic message so callers cannot probe registered mobiles.
 */
export const submitWalkIn = async (req, res) => {
  const { name, mobile, website } = req.valid.body;
  if (!website) {
    await customerService.registerWalkInCustomer({ name, mobile });
  }
  sendSuccess(res, {
    data: {},
    message: 'Thank you for visiting Sundhamata Mobile!',
  });
};

// ---- E-commerce: Wishlist, Cart & Orders

export const listMyWishlist = async (req, res) => {
  sendSuccess(res, { data: await commerceService.listWishlist(req.customer._id) });
};

export const addMyWishlistItem = async (req, res) => {
  sendCreated(res, { data: await commerceService.addWishlistItem(req.customer._id, req.valid.body), message: 'Saved to wishlist' });
};

export const removeMyWishlistItem = async (req, res) => {
  sendSuccess(res, { data: await commerceService.removeWishlistItem(req.customer._id, req.valid.body), message: 'Removed from wishlist' });
};

export const getMyCart = async (req, res) => {
  sendSuccess(res, { data: await commerceService.getCart(req.customer._id) });
};

export const addMyCartItem = async (req, res) => {
  sendCreated(res, { data: await commerceService.addCartItem(req.customer._id, req.valid.body), message: 'Added to cart' });
};

export const updateMyCartItem = async (req, res) => {
  sendSuccess(res, { data: await commerceService.updateCartItem(req.customer._id, req.valid.params.id, req.valid.body) });
};

export const removeMyCartItem = async (req, res) => {
  sendSuccess(res, { data: await commerceService.removeCartItem(req.customer._id, req.valid.params.id) });
};

export const clearMyCart = async (req, res) => {
  sendSuccess(res, { data: await commerceService.clearCart(req.customer._id) });
};

export const previewMyOrder = async (req, res) => {
  sendSuccess(res, { data: await commerceService.previewOrder(req.customer, req.valid.body) });
};

export const createMyOrder = async (req, res) => {
  const order = await commerceService.createOrder(req.customer, req.valid.body);
  sendCreated(res, { data: { order }, message: `Order ${order.orderCode} placed` });
};

export const listMyOrders = async (req, res) => {
  sendSuccess(res, { data: await commerceService.listCustomerOrders(req.customer._id, req.valid.query) });
};

export const getMyOrder = async (req, res) => {
  const order = await commerceService.getCustomerOrder(req.customer._id, req.valid.params.id);
  sendSuccess(res, { data: { order } });
};

export const cancelMyOrder = async (req, res) => {
  const order = await commerceService.cancelCustomerOrder(req.customer, req.valid.params.id, req.valid.body);
  sendSuccess(res, { data: { order }, message: `Order ${order.orderCode} cancelled` });
};

export const getPaymentConfig = async (_req, res) => {
  sendSuccess(res, { data: { onlinePayment: commerceService.getPaymentGatewayConfig() } });
};

export const createMyOrderPayment = async (req, res) => {
  const session = await commerceService.createOrderPaymentSession(req.customer, req.valid.params.id);
  sendCreated(res, { data: session, message: 'Payment order initialized' });
};

export const verifyMyOrderPayment = async (req, res) => {
  const order = await commerceService.verifyOrderPayment(req.customer, req.valid.params.id, req.valid.body);
  sendSuccess(res, { data: { order }, message: `Payment verified for ${order.orderCode}` });
};

export const failMyOrderPayment = async (req, res) => {
  const order = await commerceService.recordOrderPaymentFailure(req.customer, req.valid.params.id, req.valid.body);
  sendSuccess(res, { data: { order }, message: 'Payment failure recorded' });
};

// ---- Saved Delivery Addresses

export const listMyAddresses = async (req, res) => {
  sendSuccess(res, { data: await savedAddressService.listSavedAddresses(req.customer._id) });
};

export const addMyAddress = async (req, res) => {
  sendCreated(res, { data: await savedAddressService.addSavedAddress(req.customer._id, req.valid.body), message: 'Address saved' });
};

export const updateMyAddress = async (req, res) => {
  sendSuccess(res, { data: await savedAddressService.updateSavedAddress(req.customer._id, req.valid.params.id, req.valid.body), message: 'Address updated' });
};

export const deleteMyAddress = async (req, res) => {
  sendSuccess(res, { data: await savedAddressService.deleteSavedAddress(req.customer._id, req.valid.params.id), message: 'Address removed' });
};

// ---- New-customer offer & coupons

export const getMyWelcomeOffer = async (req, res) => {
  const data = await couponService.getWelcomeOfferStatus(req.customer);
  sendSuccess(res, { data });
};

export const claimMyWelcomeVoucher = async (req, res) => {
  const { coupon, created } = await couponService.claimWelcomeVoucher(req.customer, req.valid.params.key);
  sendSuccess(res, {
    statusCode: created ? 201 : 200,
    data: { coupon },
    message: created ? 'Voucher claimed' : 'Voucher already claimed',
  });
};

export const listMyCoupons = async (req, res) => {
  const coupons = await couponService.listCustomerCoupons(req.customer._id);
  sendSuccess(res, { data: { items: coupons } });
};

// ---- Profile photo (helps the store recognise the customer)

export const uploadMyPhoto = async (req, res) => {
  const customer = await customerPhotoService.setCustomerPhoto(req.customer._id, req.body, {
    by: 'customer',
    actorId: req.customer.id,
  });
  sendSuccess(res, { data: { customer: serializeCustomer(customer) }, message: 'Photo updated' });
};

export const deleteMyPhoto = async (req, res) => {
  const customer = await customerPhotoService.removeCustomerPhoto(req.customer._id, { by: 'customer', actorId: req.customer.id });
  sendSuccess(res, { data: { customer: serializeCustomer(customer) }, message: 'Photo removed' });
};

// ---- Push notifications (Firebase Cloud Messaging device tokens)

export const registerMyFcmToken = async (req, res) => {
  await pushService.registerToken(req.customer._id, req.valid.body);
  sendSuccess(res, { message: 'Notifications enabled on this device' });
};

export const removeMyFcmToken = async (req, res) => {
  await pushService.unregisterToken(req.customer._id, req.valid.body);
  sendSuccess(res, { message: 'Notifications turned off on this device' });
};

// ---- Offers created by the store (scratch to claim)

export const listMyOffers = async (req, res) => {
  sendSuccess(res, { data: await offerService.listOffersForCustomer(req.customer) });
};

export const claimMyOffer = async (req, res) => {
  const { coupon, created } = await offerService.claimOffer(req.customer, req.valid.params.id);
  sendSuccess(res, {
    statusCode: created ? 201 : 200,
    data: { coupon },
    message: created ? 'Offer claimed' : 'Offer already claimed',
  });
};

// ---- Inquiries (Profile → Make an Inquiry; the staff see them on Admin → Inquiries)

export const createMyInquiry = async (req, res) => {
  const inquiry = await inquiryService.createInquiry(req.customer._id, req.valid.body);
  sendCreated(res, { data: { inquiry }, message: 'Inquiry sent' });
};

export const listMyInquiries = async (req, res) => {
  sendSuccess(res, { data: { items: await inquiryService.listCustomerInquiries(req.customer._id) } });
};

/** Photo of the problem on the customer's own service inquiry (raw image body) */
export const uploadMyInquiryPhoto = async (req, res) => {
  const updated = await inquiryPhotoService.setInquiryPhoto(req.customer._id, req.valid.params.id, req.body);
  sendSuccess(res, { data: { inquiry: inquiryService.serializeInquiry(updated, { audience: 'customer' }) }, message: 'Photo added' });
};

// ---- Address auto-fill (Edit Profile)

export const lookupPincode = async (req, res) => {
  sendSuccess(res, { data: await addressService.lookupPincode(req.valid.params.pincode) });
};

export const reverseGeocode = async (req, res) => {
  sendSuccess(res, { data: await addressService.reverseGeocode(req.valid.query.lat, req.valid.query.lng) });
};

// ---- Repair tracking (customer's own job cards)

export const listMyRepairs = async (req, res) => {
  sendSuccess(res, { data: { items: await repairService.listCustomerRepairJobs(req.customer._id) } });
};

export const getMyRepair = async (req, res) => {
  sendSuccess(res, { data: { repair: await repairService.getCustomerRepairJob(req.customer._id, req.valid.params.id) } });
};

// ---- Helpdesk & Complaints (customer's own tickets)

export const listMyTickets = async (req, res) => {
  const { items, total, page, limit } = await ticketService.listCustomerTickets(req.customer._id, req.valid.query);
  sendSuccess(res, {
    data: {
      items: items.map((t) => serializeTicket(t, { audience: 'customer' })),
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    },
  });
};

export const createMyTicket = async (req, res) => {
  const ticket = await ticketService.createCustomerTicket(req.customer, req.valid.body);
  sendCreated(res, { data: { ticket: serializeTicket(ticket, { audience: 'customer' }) }, message: 'Complaint submitted' });
};

export const getMyTicket = async (req, res) => {
  const ticket = await ticketService.getCustomerTicketById(req.customer._id, req.valid.params.id);
  sendSuccess(res, { data: { ticket: serializeTicket(ticket, { audience: 'customer' }) } });
};

export const addMyTicketMessage = async (req, res) => {
  const ticket = await ticketService.addCustomerTicketMessage(req.customer, req.valid.params.id, req.valid.body);
  sendCreated(res, { data: { ticket: serializeTicket(ticket, { audience: 'customer' }) }, message: 'Reply sent' });
};

export const uploadMyTicketAttachment = async (req, res) => {
  await ticketAttachmentService.addTicketAttachment({
    ticketId: req.valid.params.id,
    customerId: req.customer._id,
    buffer: req.body,
    filename: req.valid.query?.filename,
  });
  const ticket = await ticketService.getCustomerTicketById(req.customer._id, req.valid.params.id);
  sendCreated(res, { data: { ticket: serializeTicket(ticket, { audience: 'customer' }) }, message: 'Attachment added' });
};

export const reopenMyTicket = async (req, res) => {
  const ticket = await ticketService.reopenCustomerTicket(req.customer, req.valid.params.id, req.valid.body?.note);
  sendSuccess(res, { data: { ticket: serializeTicket(ticket, { audience: 'customer' }) }, message: 'Ticket reopened' });
};

export const submitMyTicketFeedback = async (req, res) => {
  const ticket = await ticketService.submitCustomerFeedback(req.customer, req.valid.params.id, req.valid.body);
  sendSuccess(res, { data: { ticket: serializeTicket(ticket, { audience: 'customer' }) }, message: 'Thank you for your feedback' });
};
