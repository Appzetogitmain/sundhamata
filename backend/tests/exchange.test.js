import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Inquiry, Purchase, RefurbishedPhone } from '../src/models/index.js';
import { buildApp, createTestCustomer, loginAsAdmin, loginAsCustomer, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let adminAuth;
let customer;
let customerAuth;

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
  customer = await createTestCustomer();
  ({ auth: customerAuth } = await loginAsCustomer(app, '+919876543210'));
});

describe('Exchange / Trade-In flow vs Customer Buyback', () => {
  it('creates an Exchange sale atomically with two-way link, post-tax settlement, and Finance loan on netPayable', async () => {
    const saleRes = await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        invoiceNumber: 'EXC-001',
        items: [
          {
            category: 'phones',
            product: { name: 'Samsung Galaxy S25', brand: 'Samsung', model: 'Galaxy S25', imei: '351111111111111' },
            price: 60000,
          },
        ],
        payment: {
          method: 'Finance',
          status: 'Paid',
          finance: {
            company: 'Bajaj Finserv',
            downPayment: 5000,
            emiAmount: 3500,
            tenureMonths: 10,
            firstEmiDate: '2027-01-15',
          },
        },
        exchange: {
          brand: 'Apple',
          model: 'iPhone 12',
          variant: '128GB',
          color: 'Blue',
          imei: '352222222222222',
          grade: 'B',
          batteryHealth: 81,
          conditionNotes: 'Minor scratches on bezel',
          accessories: ['Box', 'Cable'],
          exchangeValue: 20000,
          idProofNote: 'AADHAAR-9999',
        },
      })
      .expect(201);

    const purchase = saleRes.body.data.purchase;
    expect(purchase.pricing.finalAmount).toBe(60000);
    // Loyalty is calculated on the full new-phone bill total (1 pt per ₹100)
    expect(purchase.loyalty.pointsEarned).toBe(600);
    // Exchange settlement snapshot
    expect(purchase.exchange).toMatchObject({
      unitCode: 'RFB-001',
      brand: 'Apple',
      model: 'iPhone 12',
      imei: '352222222222222',
      exchangeValue: 20000,
      netPayable: 40000,
    });
    // Finance loan = netPayable (40000) - downPayment (5000) = 35000
    expect(purchase.payment.finance.loanAmount).toBe(35000);

    // RefurbishedPhone created in qc_pending with separate exchangePurchaseId (NOT resale purchaseId)
    const unitId = purchase.exchange.refurbishedPhoneId;
    const unitRes = await api().get(`/api/v1/admin/refurbished/${unitId}`).set('Authorization', adminAuth).expect(200);
    const unit = unitRes.body.data.unit;
    expect(unit.status).toBe('qc_pending');
    expect(unit.source).toMatchObject({
      type: 'exchange',
      sellerName: customer.name,
      sellerMobile: customer.mobile,
      exchangePurchaseId: purchase.id,
      exchangeInvoiceNumber: 'EXC-001',
      exchangeIdProofNote: 'AADHAAR-9999',
    });
    expect(unit.pricing.buyInPrice).toBe(20000);
    expect(unit.sale.isSold).toBe(false);
    expect(unit.sale.purchaseId).toBeNull();

    // Direct deletion of the exchanged unit is blocked while the trade-in bill is active
    await api().delete(`/api/v1/admin/refurbished/${unitId}`).set('Authorization', adminAuth).expect(409);

    // Also create a standalone Customer Buyback unit and verify filters/totals stay distinct
    await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'OnePlus',
        model: '9 Pro',
        imei: '353333333333333',
        grade: 'A',
        source: { type: 'customer_buyback', payoutMode: 'upi', sellerName: 'Walkin Seller' },
        pricing: { buyInPrice: 15000, sellingPrice: 21000 },
      })
      .expect(201);

    const exList = await api()
      .get('/api/v1/admin/refurbished')
      .query({ source: 'exchange' })
      .set('Authorization', adminAuth)
      .expect(200);
    expect(exList.body.data.items).toHaveLength(1);
    expect(exList.body.data.items[0].unitCode).toBe('RFB-001');
    expect(exList.body.data.summary.exchangeCreditTotal).toBe(20000);
    expect(exList.body.data.summary.buybackTotal).toBe(15000);

    const bbList = await api()
      .get('/api/v1/admin/refurbished')
      .query({ source: 'customer_buyback' })
      .set('Authorization', adminAuth)
      .expect(200);
    expect(bbList.body.data.items).toHaveLength(1);
    expect(bbList.body.data.items[0].source.payoutMode).toBe('upi');
  });

  it('rejects invalid exchange values, repair+exchange combo, and duplicate IMEI atomically', async () => {
    // Seed an existing phone IMEI
    await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'Vivo',
        model: 'V25',
        imei: '354444444444444',
        pricing: { buyInPrice: 10000 },
      })
      .expect(201);

    // Exchange value > subtotal rejected
    await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        invoiceNumber: 'BAD-1',
        items: [{ category: 'phones', product: { name: 'Budget Phone' }, price: 12000 }],
        payment: { method: 'Cash', status: 'Paid' },
        exchange: { brand: 'Vivo', model: 'V20', imei: '355555555555555', exchangeValue: 15000 },
      })
      .expect(422);

    // Exchange value > finalAmount after discount rejected
    await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        invoiceNumber: 'BAD-2',
        items: [{ category: 'phones', product: { name: 'Mid Phone' }, price: 20000 }],
        pricing: { discount: 5000 },
        payment: { method: 'Cash', status: 'Paid' },
        exchange: { brand: 'Vivo', model: 'V20', imei: '355555555555555', exchangeValue: 16000 },
      })
      .expect(422);

    // Duplicate IMEI fails and rolls back the new-phone Purchase cleanly
    await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        invoiceNumber: 'DUP-IMEI-1',
        items: [{ category: 'phones', product: { name: 'iPhone 15' }, price: 70000 }],
        payment: { method: 'UPI', status: 'Paid' },
        exchange: { brand: 'Vivo', model: 'V25', imei: '354444444444444', exchangeValue: 10000 },
      })
      .expect(409);

    expect(await Purchase.exists({ invoiceNumber: 'DUP-IMEI-1' })).toBeNull();
  });

  it('keeps trade-in IN and resale OUT separate, blocks cancelling/deleting resold trade-in bills, and reverts/cleans un-resold ones', async () => {
    const tradeIn = await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        invoiceNumber: 'TI-100',
        items: [{ category: 'phones', product: { name: 'iPhone 16' }, price: 80000 }],
        payment: { method: 'UPI', status: 'Paid' },
        exchange: { brand: 'Apple', model: 'iPhone 13', imei: '356666666666666', exchangeValue: 25000 },
      })
      .expect(201);
    const tradeInPurchaseId = tradeIn.body.data.purchase.id;
    const unitId = tradeIn.body.data.purchase.exchange.refurbishedPhoneId;

    // Move unit to in_stock (with all 8 QC checks passed) and resell to another customer
    const allPassChecklist = Object.fromEntries(
      ['screen', 'battery', 'camera', 'speakerMic', 'biometrics', 'chargingPort', 'networkSim', 'body'].map((k) => [
        k,
        { status: 'pass' },
      ])
    );
    await api()
      .patch(`/api/v1/admin/refurbished/${unitId}`)
      .set('Authorization', adminAuth)
      .send({ status: 'in_stock', checklist: allPassChecklist, pricing: { sellingPrice: 34000 } })
      .expect(200);

    const buyer2 = await createTestCustomer({ mobile: '+919876599999', name: 'Second Buyer' });
    const resale = await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: buyer2.id,
        invoiceNumber: 'RESALE-200',
        refurbishedPhoneId: unitId,
        items: [{ category: 'phones', product: { name: 'iPhone 13 (Refurb)' }, price: 34000 }],
        payment: { method: 'Cash', status: 'Paid' },
      })
      .expect(201);
    const resalePurchaseId = resale.body.data.purchase.id;

    // Unit keeps BOTH trade-in and resale links separately
    const both = await api().get(`/api/v1/admin/refurbished/${unitId}`).set('Authorization', adminAuth).expect(200);
    expect(both.body.data.unit.source.exchangeInvoiceNumber).toBe('TI-100');
    expect(both.body.data.unit.sale.invoiceNumber).toBe('RESALE-200');

    // Cannot cancel or delete TI-100 while RFB unit is resold
    await api()
      .post(`/api/v1/admin/purchases/${tradeInPurchaseId}/cancel`)
      .set('Authorization', adminAuth)
      .send({ reason: 'Try cancel' })
      .expect(409);
    await api()
      .delete(`/api/v1/admin/purchases/${tradeInPurchaseId}`)
      .set('Authorization', adminAuth)
      .expect(409);

    // Delete resale bill first -> unit reverts to in_stock keeping trade-in link
    await api().delete(`/api/v1/admin/purchases/${resalePurchaseId}`).set('Authorization', adminAuth).expect(200);
    const afterResaleDel = await api().get(`/api/v1/admin/refurbished/${unitId}`).set('Authorization', adminAuth).expect(200);
    expect(afterResaleDel.body.data.unit.status).toBe('in_stock');
    expect(afterResaleDel.body.data.unit.source.exchangeInvoiceNumber).toBe('TI-100');

    // Cancel TI-100 -> unit marked returned
    await api()
      .post(`/api/v1/admin/purchases/${tradeInPurchaseId}/cancel`)
      .set('Authorization', adminAuth)
      .send({ reason: 'Customer changed mind' })
      .expect(200);
    const afterCancel = await api().get(`/api/v1/admin/refurbished/${unitId}`).set('Authorization', adminAuth).expect(200);
    expect(afterCancel.body.data.unit.status).toBe('returned');

    // Delete TI-100 -> removes exchanged unit cleanly
    await api().delete(`/api/v1/admin/purchases/${tradeInPurchaseId}`).set('Authorization', adminAuth).expect(200);
    expect(await RefurbishedPhone.findById(unitId)).toBeNull();
  });

  it('supports Exchange inquiries in Customer app, filters on Leads, and links on Exchange sale', async () => {
    // Regular mobile inquiry
    await api()
      .post('/api/v1/customer/inquiries')
      .set('Authorization', customerAuth)
      .send({
        category: 'mobile',
        budget: 30000,
        mobile: { brand: 'Samsung', ramRom: '8GB RAM + 128GB ROM', features: ['5G'] },
      })
      .expect(201);

    // Exchange mobile inquiry
    const exInqRes = await api()
      .post('/api/v1/customer/inquiries')
      .set('Authorization', customerAuth)
      .send({
        category: 'mobile',
        budget: 45000,
        mobile: { brand: 'OnePlus', ramRom: '8GB RAM + 256GB ROM', features: ['Camera'] },
        exchange: {
          oldBrandModel: 'Redmi Note 10',
          oldStorage: '6GB / 128GB',
          oldCondition: 'Good',
          oldImei: '357777777777777',
          expectedValue: 8000,
        },
      })
      .expect(201);
    const exInqId = exInqRes.body.data.inquiry.id;

    // Filter mode=exchange returns only the exchange lead
    const onlyEx = await api()
      .get('/api/v1/admin/inquiries')
      .query({ mode: 'exchange' })
      .set('Authorization', adminAuth)
      .expect(200);
    expect(onlyEx.body.data.items).toHaveLength(1);
    expect(onlyEx.body.data.items[0].exchange.oldBrandModel).toBe('Redmi Note 10');

    // GET /admin/inquiries/:id works for pre-filling Add Sale
    const fetched = await api().get(`/api/v1/admin/inquiries/${exInqId}`).set('Authorization', adminAuth).expect(200);
    expect(fetched.body.data.inquiry.id).toBe(exInqId);

    // Complete exchange sale linked to the inquiry
    const sale = await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        invoiceNumber: 'EX-LEAD-1',
        items: [{ category: 'phones', product: { name: 'OnePlus 13R' }, price: 42000 }],
        payment: { method: 'UPI', status: 'Paid' },
        exchange: {
          brand: 'Redmi',
          model: 'Note 10',
          variant: '6GB / 128GB',
          imei: '357777777777777',
          conditionNotes: 'Good',
          exchangeValue: 8000,
          inquiryId: exInqId,
        },
      })
      .expect(201);

    const refUnit = await RefurbishedPhone.findById(sale.body.data.purchase.exchange.refurbishedPhoneId).lean();
    expect(refUnit.source.inquiryId.toString()).toBe(exInqId);

    const updatedInq = await Inquiry.findById(exInqId).lean();
    expect(updatedInq.status).toBe('contacted');
  });
});
