import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Product, StockMovement, Vendor } from '../src/models/index.js';
import {
  buildApp,
  createTestCustomer,
  loginAsAdmin,
  loginAsCustomer,
  samplePurchase,
  useTestDatabase,
} from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let adminAuth;
let customerAuth;
let customer;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
  customer = await createTestCustomer({ loyaltyPoints: 0 });
  ({ auth: customerAuth } = await loginAsCustomer(app, '+919876543210'));
});

const createVendor = async (overrides = {}) => {
  const res = await api()
    .post('/api/v1/admin/vendors')
    .set('Authorization', adminAuth)
    .send({
      name: 'Shree Balaji Distributors',
      mobile: '9876543210',
      categories: ['phones', 'accessories'],
      ...overrides,
    })
    .expect(201);
  return res.body.data.vendor;
};

const createProduct = async (overrides = {}) => {
  const res = await api()
    .post('/api/v1/admin/products')
    .set('Authorization', adminAuth)
    .send({
      name: 'Galaxy S25 Ultra',
      category: 'phones',
      brand: 'Samsung',
      model: 'S25 Ultra',
      sellingPrice: 118000,
      mrp: 129999,
      stockQty: 0,
      showInApp: true,
      ...overrides,
    })
    .expect(201);
  return res.body.data.product;
};

describe('Vendor Purchases (PO-001) & IMEI/FIFO Profit Tracking', () => {
  it('supports partial & full receive, stock-in ledger, weighted costPrice, vendor payable, duplicate IMEI guard, and cancel rules', async () => {
    const vendor = await createVendor();
    const phone = await createProduct({
      name: 'iPhone 16 Pro',
      brand: 'Apple',
      model: 'iPhone 16 Pro',
      sellingPrice: 118000,
      costPrice: 0,
      stockQty: 0,
    });

    // PO-001 created as ordered (no stock/balance change yet)
    const poRes = await api()
      .post('/api/v1/admin/vendor-purchases')
      .set('Authorization', adminAuth)
      .send({
        vendorId: vendor.id,
        vendorInvoiceNumber: 'V-INV-01',
        items: [
          {
            productId: phone.id,
            orderedQty: 3,
            unitCost: 80000,
            gstRatePercent: 18,
          },
        ],
        receiveNow: false,
      })
      .expect(201);

    const po = poRes.body.data.purchaseOrder;
    expect(po.poCode).toBe('PO-001');
    expect(po.status).toBe('ordered');
    expect(po.orderedSubtotal).toBe(240000);
    expect(po.orderedTaxAmount).toBe(43200);
    expect(po.orderedTotal).toBe(283200);
    expect(po.receivedTotal).toBe(0);

    let vendorDoc = await Vendor.findById(vendor.id).lean();
    expect(vendorDoc.currentBalance).toBe(0);
    let prodDoc = await Product.findById(phone.id).lean();
    expect(prodDoc.stockQty).toBe(0);

    // Partial receive: 2 of 3 units with IMEIs + customer selling price update
    const itemId = po.items[0].id;
    const recv1 = await api()
      .post(`/api/v1/admin/vendor-purchases/${po.id}/receive`)
      .set('Authorization', adminAuth)
      .send({
        items: [
          {
            itemId,
            qty: 2,
            unitCost: 80000,
            gstRatePercent: 18,
            sellingPrice: 120000,
            showInApp: true,
            imeis: ['356789000000001', '356789000000002'],
          },
        ],
      })
      .expect(200);

    expect(recv1.body.data.purchaseOrder.status).toBe('partially_received');
    expect(recv1.body.data.purchaseOrder.receivedUnits).toBe(2);
    expect(recv1.body.data.purchaseOrder.pendingUnits).toBe(1);
    expect(recv1.body.data.receiptTotal).toBe(188800);

    vendorDoc = await Vendor.findById(vendor.id).lean();
    expect(vendorDoc.currentBalance).toBe(188800);
    prodDoc = await Product.findById(phone.id).lean();
    expect(prodDoc.stockQty).toBe(2);
    expect(prodDoc.costPrice).toBe(80000);
    expect(prodDoc.sellingPrice).toBe(120000);
    expect(prodDoc.showInApp).toBe(true);

    // Detail endpoint includes live catalogInfo
    const detailCheck = await api()
      .get(`/api/v1/admin/vendor-purchases/${po.id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(detailCheck.body.data.purchaseOrder.items[0].catalogInfo).toMatchObject({
      sellingPrice: 120000,
      showInApp: true,
      variantMatched: true,
    });

    const movements = await StockMovement.find({ referenceType: 'vendor_purchase', referenceId: po.id }).lean();
    expect(movements).toHaveLength(1);
    expect(movements[0].type).toBe('purchase_in');
    expect(movements[0].delta).toBe(2);

    // Cannot cancel a partially received PO
    await api()
      .post(`/api/v1/admin/vendor-purchases/${po.id}/cancel`)
      .set('Authorization', adminAuth)
      .send({ reason: 'Try cancel' })
      .expect(409);

    // Duplicate IMEI in remaining receive rejected with 409
    await api()
      .post(`/api/v1/admin/vendor-purchases/${po.id}/receive`)
      .set('Authorization', adminAuth)
      .send({
        items: [
          {
            itemId,
            qty: 1,
            unitCost: 86000,
            imeis: ['356789000000001'],
          },
        ],
      })
      .expect(409);

    // Receive final unit at ₹86,000 → weighted costPrice = (2*80000 + 1*86000)/3 = 82000
    const recv2 = await api()
      .post(`/api/v1/admin/vendor-purchases/${po.id}/receive`)
      .set('Authorization', adminAuth)
      .send({
        items: [
          {
            itemId,
            qty: 1,
            unitCost: 86000,
            gstRatePercent: 18,
            imeis: ['356789000000003'],
          },
        ],
      })
      .expect(200);

    expect(recv2.body.data.purchaseOrder.status).toBe('received');
    expect(recv2.body.data.purchaseOrder.items[0].unitCost).toBe(82000);
    prodDoc = await Product.findById(phone.id).lean();
    expect(prodDoc.stockQty).toBe(3);
    expect(prodDoc.costPrice).toBe(82000);

    // Untouched PO-002 can be cancelled cleanly
    const po2Res = await api()
      .post('/api/v1/admin/vendor-purchases')
      .set('Authorization', adminAuth)
      .send({
        vendorId: vendor.id,
        items: [{ productId: phone.id, orderedQty: 1, unitCost: 82000 }],
      })
      .expect(201);
    const po2 = po2Res.body.data.purchaseOrder;
    expect(po2.poCode).toBe('PO-002');
    const cancelRes = await api()
      .post(`/api/v1/admin/vendor-purchases/${po2.id}/cancel`)
      .set('Authorization', adminAuth)
      .send({ reason: 'Ordered by mistake' })
      .expect(200);
    expect(cancelRes.body.data.purchaseOrder.status).toBe('cancelled');

    // Bill image upload, stream, and remove (1x1 valid PNG)
    const tinyPng = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f00050001ff89993d1d0000000049454e44ae426082',
      'hex'
    );
    const upRes = await api()
      .post(`/api/v1/admin/vendor-purchases/${po.id}/bill-image`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'image/png')
      .send(tinyPng)
      .expect(200);
    const billImg = upRes.body.data.purchaseOrder.billImage;
    expect(billImg?.path).toMatch(/^\/vendor-purchase-bills\/[a-f0-9]{32}$/);

    const imgRes = await api().get(`/api/v1${billImg.path}`).expect(200);
    expect(imgRes.headers['content-type']).toBe('image/png');
    expect(imgRes.headers['x-robots-tag']).toBe('noindex');

    const delRes = await api()
      .delete(`/api/v1/admin/vendor-purchases/${po.id}/bill-image`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(delRes.body.data.purchaseOrder.billImage).toBeNull();
    await api().get(`/api/v1${billImg.path}`).expect(404);
  });

  it('matches exact IMEI on Counter Sale, restores on cancel/delete, and splits FIFO across POs on E-commerce Order without leaking costs to customer', async () => {
    const vendor = await createVendor({ mobile: '9876543211' });
    const phone = await createProduct({
      name: 'OnePlus 13',
      brand: 'OnePlus',
      model: '13',
      sellingPrice: 59000,
      mrp: 69999,
    });
    const charger = await createProduct({
      name: 'OnePlus 100W Charger',
      category: 'accessories',
      brand: 'OnePlus',
      model: '100W',
      sellingPrice: 2360,
      mrp: 2999,
      stockQty: 0,
    });

    // PO-001: 1 phone (exact IMEI, ex-GST ₹40,000) + 2 chargers (ex-GST ₹1,000) received immediately
    const po1Res = await api()
      .post('/api/v1/admin/vendor-purchases')
      .set('Authorization', adminAuth)
      .send({
        vendorId: vendor.id,
        receiveNow: true,
        items: [
          {
            productId: phone.id,
            orderedQty: 1,
            unitCost: 40000,
            gstRatePercent: 18,
            imeis: ['356789111111111'],
          },
          {
            productId: charger.id,
            orderedQty: 2,
            unitCost: 1000,
            gstRatePercent: 18,
          },
        ],
      })
      .expect(201);
    const po1 = po1Res.body.data.purchaseOrder;

    // PO-002: 2 chargers (ex-GST ₹1,200) received immediately
    const po2Res = await api()
      .post('/api/v1/admin/vendor-purchases')
      .set('Authorization', adminAuth)
      .send({
        vendorId: vendor.id,
        receiveNow: true,
        items: [
          {
            productId: charger.id,
            orderedQty: 2,
            unitCost: 1200,
            gstRatePercent: 18,
          },
        ],
      })
      .expect(201);
    const po2 = po2Res.body.data.purchaseOrder;

    // Counter Sale with exact IMEI of phone (₹59,000 incl. 18% GST => baseAmount = ₹50,000 => profit = ₹10,000)
    const saleRes = await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send(
        samplePurchase(customer._id, {
          invoiceNumber: 'SM/PO/001',
          product: {
            name: 'OnePlus 13',
            brand: 'OnePlus',
            model: '13',
            imei: '356789111111111',
            quantity: 1,
          },
          pricing: { purchaseAmount: 59000, discount: 0 },
        })
      )
      .expect(201);

    const sale = saleRes.body.data.purchase;
    expect(sale.costAllocations).toHaveLength(1);
    expect(sale.costAllocations[0]).toMatchObject({
      poCode: 'PO-001',
      imei: '356789111111111',
      source: 'imei',
      qty: 1,
      unitCost: 40000,
      totalCost: 40000,
    });
    expect(sale.totalCost).toBe(40000);
    expect(sale.grossProfit).toBeCloseTo(10000, 1);

    // E-commerce Order: 3 chargers (should split FIFO: 2 from PO-001 @ ₹1,000 + 1 from PO-002 @ ₹1,200 = ₹3,200)
    // Total incl. GST = 3 * 2360 = ₹7,080 => ex-GST baseAmount = ₹6,000 => profit = ₹2,800
    await api()
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'product', refId: charger.id, qty: 3 })
      .expect(201);

    const orderRes = await api()
      .post('/api/v1/customer/orders')
      .set('Authorization', customerAuth)
      .send({
        fulfillment: 'delivery',
        shippingAddress: {
          name: 'Test Customer',
          mobile: '9876543210',
          addressLine: '12 Main Road',
          city: 'Jodhpur',
          pincode: '342001',
        },
        paymentMethod: 'cod',
      })
      .expect(201);

    // Customer response must NOT leak store costs or profits
    const custOrder = orderRes.body.data.order;
    expect(custOrder.items[0].costAllocations).toBeUndefined();
    expect(custOrder.items[0].totalCost).toBeUndefined();
    expect(custOrder.items[0].grossProfit).toBeUndefined();

    // Admin view sees full FIFO split
    const adminOrder = (
      await api()
        .get(`/api/v1/admin/orders/${custOrder.id}`)
        .set('Authorization', adminAuth)
        .expect(200)
    ).body.data.order;
    expect(adminOrder.items[0].costAllocations).toHaveLength(2);
    expect(adminOrder.items[0].costAllocations[0]).toMatchObject({
      poCode: 'PO-001',
      qty: 2,
      unitCost: 1000,
      source: 'fifo',
    });
    expect(adminOrder.items[0].costAllocations[1]).toMatchObject({
      poCode: 'PO-002',
      qty: 1,
      unitCost: 1200,
      source: 'fifo',
    });
    expect(adminOrder.items[0].totalCost).toBe(3200);
    expect(adminOrder.items[0].grossProfit).toBeCloseTo(2800, 1);

    // PO-001 analytics: Counter profit ₹10,000 (1 phone) + E-com profit ₹2,000 (2 chargers @ ₹2,000 ex-GST - ₹1,000)
    const po1Detail = (
      await api()
        .get(`/api/v1/admin/vendor-purchases/${po1.id}`)
        .set('Authorization', adminAuth)
        .expect(200)
    ).body.data;
    expect(po1Detail.analytics.counterSales.units).toBe(1);
    expect(po1Detail.analytics.counterSales.profit).toBeCloseTo(10000, 1);
    expect(po1Detail.analytics.ecommerceSales.units).toBe(2);
    expect(po1Detail.analytics.ecommerceSales.profit).toBeCloseTo(2000, 1);
    expect(po1Detail.analytics.totalGrossProfit).toBeCloseTo(12000, 1);

    // Summary KPIs combine PO-001 & PO-002: Counter ₹10,000 + E-com ₹2,800 = ₹12,800
    const summaryRes = (
      await api()
        .get('/api/v1/admin/vendor-purchases/summary')
        .set('Authorization', adminAuth)
        .expect(200)
    ).body.data;
    expect(summaryRes.counterSales.profit).toBeCloseTo(10000, 1);
    expect(summaryRes.ecommerceSales.profit).toBeCloseTo(2800, 1);
    expect(summaryRes.totalGrossProfit).toBeCloseTo(12800, 1);
    expect(round2(summaryRes.totalRemainingStockValue)).toBe(1200);

    // Cancel Counter Sale → phone IMEI returns to in_stock & remainingQty = 1
    await api()
      .post(`/api/v1/admin/purchases/${sale.id}/cancel`)
      .set('Authorization', adminAuth)
      .send({ reason: 'Customer returned' })
      .expect(200);

    // Cancel E-commerce Order → chargers return to PO-001 (2) and PO-002 (2)
    await api()
      .patch(`/api/v1/admin/orders/${custOrder.id}/status`)
      .set('Authorization', adminAuth)
      .send({ status: 'cancelled', note: 'Out of area' })
      .expect(200);

    const po1After = (
      await api()
        .get(`/api/v1/admin/vendor-purchases/${po1.id}`)
        .set('Authorization', adminAuth)
        .expect(200)
    ).body.data.purchaseOrder;
    const phoneLineAfter = po1After.items.find((i) => i.productId === phone.id);
    const chargerLineAfter = po1After.items.find((i) => i.productId === charger.id);
    expect(phoneLineAfter.remainingQty).toBe(1);
    expect(phoneLineAfter.imeis[0].status).toBe('in_stock');
    expect(chargerLineAfter.remainingQty).toBe(2);

    const po2After = (
      await api()
        .get(`/api/v1/admin/vendor-purchases/${po2.id}`)
        .set('Authorization', adminAuth)
        .expect(200)
    ).body.data.purchaseOrder;
    expect(po2After.items[0].remainingQty).toBe(2);

    // Customer purchases endpoint also hides cost fields
    const custPurchaseList = await api()
      .get('/api/v1/customer/purchases')
      .set('Authorization', customerAuth)
      .expect(200);
    expect(custPurchaseList.body.data.items[0].costAllocations).toBeUndefined();
    expect(custPurchaseList.body.data.items[0].totalCost).toBeUndefined();
    expect(custPurchaseList.body.data.items[0].grossProfit).toBeUndefined();
  });
});
