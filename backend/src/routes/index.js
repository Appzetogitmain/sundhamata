import { Router } from 'express';
import mongoose from 'mongoose';
import { getStore, submitWalkIn } from '../controllers/customer.controller.js';
import { sendCustomerPhoto } from '../services/customerPhoto.service.js';
import { sendInquiryPhoto } from '../services/inquiryPhoto.service.js';
import { getPublicAd, sendPoster } from '../services/startupAd.service.js';
import { getLegalDocument } from '../services/legal.service.js';
import { listLiveBanners, sendBannerImage } from '../services/banner.service.js';
import { LEGAL_KEYS } from '../models/LegalDocument.js';
import { sendProductImage } from '../services/productImage.service.js';
import { sendRefurbishedImage } from '../services/refurbishedImage.service.js';
import { sendRepairImage } from '../services/repairImage.service.js';
import { sendPartIssueProof } from '../services/partIssueProof.service.js';
import { sendVendorPaymentProof } from '../services/vendorPaymentProof.service.js';
import { sendVendorPurchaseBill } from '../services/vendorPurchaseBill.service.js';
import { sendTicketAttachment } from '../services/ticketAttachment.service.js';
import { sendCatalogImage } from '../services/catalogImage.service.js';
import { listPublicVariants } from '../services/variant.service.js';
import { getCategoryTree } from '../services/category.service.js';
import * as catalogService from '../services/catalog.service.js';
import {
  catalogProductsQuerySchema,
  catalogRefurbishedQuerySchema,
} from '../validators/commerce.validators.js';
import { idParamsSchema } from '../validators/common.js';
import { walkInCustomerSchema } from '../validators/customer.validators.js';
import { validate } from '../middleware/validate.js';
import { HEADER_CATEGORIES } from '../models/CatalogBrand.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { createAdminRouter } from './admin.routes.js';
import { createAuthRouter } from './auth.routes.js';
import { createCustomerRouter } from './customer.routes.js';

export const createApiRouter = (limiters) => {
  const router = Router();

  router.get('/health', (_req, res) => {
    const dbUp = mongoose.connection.readyState === 1;
    res.status(dbUp ? 200 : 503).json({
      success: dbUp,
      data: { status: dbUp ? 'ok' : 'degraded', database: dbUp ? 'connected' : 'disconnected' },
      message: dbUp ? 'OK' : 'Database unavailable',
    });
  });

  router.use('/auth', createAuthRouter(limiters));
  router.get('/store', getStore); // public: store contact details + loyalty rules
  // public: write-only counter tablet walk-in customer form (no GET, zero PII returned)
  router.post('/public/walk-in', limiters.walkInSubmit, validate({ body: walkInCustomerSchema }), submitWalkIn);
  // public: active RAM/ROM variant presets for customer inquiries
  router.get('/variants', async (_req, res) => sendSuccess(res, { data: { variants: await listPublicVariants() } }));
  // public: active Category -> Brand -> Model hierarchy (optional ?category=mobile|laptop|accessories)
  router.get('/categories/tree', async (req, res) => {
    const raw = String(req.query.category ?? '').trim().toLowerCase();
    const category = raw && HEADER_CATEGORIES.includes(raw) ? raw : undefined;
    sendSuccess(res, { data: { categories: await getCategoryTree({ category, includeInactive: false }) } });
  });

  // public storefront catalog (published products & in-stock QC-passed refurbished phones)
  router.get('/catalog/products', validate({ query: catalogProductsQuerySchema }), async (req, res) => {
    sendSuccess(res, { data: await catalogService.listPublicProducts(req.valid.query) });
  });
  router.get('/catalog/products/:id', validate({ params: idParamsSchema }), async (req, res) => {
    sendSuccess(res, { data: { product: await catalogService.getPublicProduct(req.valid.params.id) } });
  });
  router.get('/catalog/refurbished', validate({ query: catalogRefurbishedQuerySchema }), async (req, res) => {
    sendSuccess(res, { data: await catalogService.listPublicRefurbished(req.valid.query) });
  });
  router.get('/catalog/refurbished/:id', validate({ params: idParamsSchema }), async (req, res) => {
    sendSuccess(res, { data: { product: await catalogService.getPublicRefurbished(req.valid.params.id) } });
  });
  // public: advertisement shown when the customer app opens (null = none), and its poster image
  router.get('/startup-ad', async (_req, res) => sendSuccess(res, { data: { ad: await getPublicAd() } }));
  // public: Home screen banners showing now, and their images
  router.get('/banners', async (_req, res) => sendSuccess(res, { data: { banners: await listLiveBanners() } }));
  router.get('/banners/images/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Banner not found');
    return sendBannerImage(res, req.params.key);
  });
  // public: Terms & Conditions / Privacy Policy text edited in the admin panel (content null = default)
  router.get('/legal/:key', async (req, res) => {
    if (!LEGAL_KEYS.includes(req.params.key)) throw ApiError.notFound('Page not found');
    sendSuccess(res, { data: { document: await getLegalDocument(req.params.key) } });
  });
  router.get('/startup-ad/posters/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Poster not found');
    return sendPoster(res, req.params.key);
  });
  // public: product photos by unguessable key (see services/productImage.service.js)
  router.get('/product-images/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Image not found');
    return sendProductImage(res, req.params.key);
  });
  // public: refurbished phone photos by unguessable key (see services/refurbishedImage.service.js)
  router.get('/refurbished-images/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Image not found');
    return sendRefurbishedImage(res, req.params.key);
  });
  // repair job card device photos by unguessable key (see services/repairImage.service.js)
  router.get('/repair-images/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Image not found');
    return sendRepairImage(res, req.params.key);
  });
  // spare-part damage/mismatch proof photos by unguessable key
  router.get('/part-issue-proofs/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Proof image not found');
    return sendPartIssueProof(res, req.params.key);
  });
  // customer photos by unguessable key (see services/customerPhoto.service.js)
  router.get('/customer-photos/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Photo not found');
    return sendCustomerPhoto(res, req.params.key);
  });
  // service inquiry photos by unguessable key (see services/inquiryPhoto.service.js)
  router.get('/inquiry-photos/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Photo not found');
    return sendInquiryPhoto(res, req.params.key);
  });
  // vendor payment proof images by unguessable key (see services/vendorPaymentProof.service.js)
  router.get('/vendor-payment-proofs/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Image not found');
    return sendVendorPaymentProof(res, req.params.key);
  });
  // vendor purchase bill images by unguessable key (see services/vendorPurchaseBill.service.js)
  router.get('/vendor-purchase-bills/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Bill image not found');
    return sendVendorPurchaseBill(res, req.params.key);
  });
  // helpdesk ticket attachments by unguessable key (see services/ticketAttachment.service.js)
  router.get('/ticket-attachments/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Attachment not found');
    return sendTicketAttachment(res, req.params.key);
  });
  // catalog product images (front / back / infographic) by unguessable key
  router.get('/catalog-images/:key', (req, res) => {
    if (!/^[a-f0-9]{32}$/.test(req.params.key)) throw ApiError.notFound('Image not found');
    return sendCatalogImage(res, req.params.key);
  });
  router.use('/customer', createCustomerRouter());
  router.use('/admin', createAdminRouter());

  router.get('/', (_req, res) => sendSuccess(res, { data: { name: 'Sundhamata Mobile API', version: 'v1' } }));

  return router;
};
