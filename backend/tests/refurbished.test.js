import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp, createTestCustomer, loginAsAdmin, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let adminAuth;
let customer;

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
  customer = await createTestCustomer();
});

describe('Refurbished Phones workflow', () => {
  it('creates RFB-001 with unique IMEI, computes refurb cost & profit, and blocks duplicate IMEI', async () => {
    const res = await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'Apple',
        model: 'iPhone 13',
        variant: '128GB',
        imei: '356789012345678',
        grade: 'A',
        batteryHealth: 89,
        warrantyMonths: 6,
        pricing: {
          buyInPrice: 30000,
          refurbCosts: [{ label: 'Battery replacement', amount: 2500 }],
          sellingPrice: 38000,
        },
        status: 'in_stock',
      })
      .expect(201);

    const unit = res.body.data.unit;
    expect(unit.unitCode).toBe('RFB-001');
    expect(unit.pricing.totalCost).toBe(32500);
    expect(unit.pricing.expectedProfit).toBe(5500);

    // Duplicate IMEI rejected
    await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'Apple',
        model: 'iPhone 13',
        imei: '356789012345678',
        pricing: { buyInPrice: 28000 },
      })
      .expect(409);
  });

  it('sells refurbished phone atomically via Sales, blocks double-sell & delete, and reverts to in_stock on bill delete', async () => {
    const created = await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'Samsung',
        model: 'Galaxy S22',
        imei: '359999012345678',
        grade: 'B',
        batteryHealth: 84,
        pricing: { buyInPrice: 18000, refurbCosts: [{ label: 'Glass', amount: 1000 }], sellingPrice: 24000 },
        status: 'in_stock',
      })
      .expect(201);

    const unitId = created.body.data.unit.id;

    // Sell through existing Sales endpoint
    const sale = await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        invoiceNumber: 'RFB-INV-001',
        refurbishedPhoneId: unitId,
        items: [{ category: 'phones', product: { name: 'Samsung Galaxy S22 (Refurbished · Grade B)', brand: 'Samsung', model: 'Galaxy S22', imei: '359999012345678' }, price: 24000 }],
        payment: { method: 'UPI', status: 'Paid' },
      })
      .expect(201);

    const purchaseId = sale.body.data.purchase.id;
    expect(sale.body.data.purchase.refurbished).toEqual({
      unitCode: 'RFB-001',
      grade: 'B',
      batteryHealth: 84,
    });

    // Unit is marked Sold with actual profit = 24000 - 19000 = 5000
    const sold = await api().get(`/api/v1/admin/refurbished/${unitId}`).set('Authorization', adminAuth).expect(200);
    expect(sold.body.data.unit.status).toBe('sold');
    expect(sold.body.data.unit.sale.invoiceNumber).toBe('RFB-INV-001');
    expect(sold.body.data.unit.pricing.actualProfit).toBe(5000);

    // Double-sell rejected
    await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        invoiceNumber: 'RFB-INV-002',
        refurbishedPhoneId: unitId,
        items: [{ category: 'phones', product: { name: 'Samsung Galaxy S22' }, price: 24000 }],
        payment: { method: 'Cash', status: 'Paid' },
      })
      .expect(409);

    // Cannot delete sold phone
    await api().delete(`/api/v1/admin/refurbished/${unitId}`).set('Authorization', adminAuth).expect(409);

    // Deleting the linked bill reverts unit to in_stock
    await api().delete(`/api/v1/admin/purchases/${purchaseId}`).set('Authorization', adminAuth).expect(200);
    const reverted = await api().get(`/api/v1/admin/refurbished/${unitId}`).set('Authorization', adminAuth).expect(200);
    expect(reverted.body.data.unit.status).toBe('in_stock');
    expect(reverted.body.data.unit.sale.isSold).toBe(false);
  });

  it('uploads, serves, and removes front, back, and optional extra phone images', async () => {
    const created = await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'OnePlus',
        model: '11R',
        imei: '358888012345678',
        pricing: { buyInPrice: 22000, sellingPrice: 28000 },
      })
      .expect(201);

    const unitId = created.body.data.unit.id;
    // Minimal valid 1x1 PNG buffer
    const pngBuffer = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );

    // Invalid slot rejected
    await api()
      .post(`/api/v1/admin/refurbished/${unitId}/images/side`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(pngBuffer)
      .expect(422);

    // Upload front, back, and extra
    const frontRes = await api()
      .post(`/api/v1/admin/refurbished/${unitId}/images/front`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(pngBuffer)
      .expect(200);
    expect(frontRes.body.data.unit.images.front.path).toMatch(/^\/refurbished-images\/[a-f0-9]{32}$/);

    const backRes = await api()
      .post(`/api/v1/admin/refurbished/${unitId}/images/back`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(pngBuffer)
      .expect(200);
    expect(backRes.body.data.unit.images.back.path).toMatch(/^\/refurbished-images\/[a-f0-9]{32}$/);

    const extraRes = await api()
      .post(`/api/v1/admin/refurbished/${unitId}/images/extra`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(pngBuffer)
      .expect(200);
    expect(extraRes.body.data.unit.images.extra.path).toMatch(/^\/refurbished-images\/[a-f0-9]{32}$/);

    // Public image GET serves the uploaded PNG
    const imgPath = `/api/v1${frontRes.body.data.unit.images.front.path}`;
    const imgGet = await api().get(imgPath).expect(200);
    expect(imgGet.headers['content-type']).toBe('image/png');

    // Remove optional extra image
    const removed = await api()
      .delete(`/api/v1/admin/refurbished/${unitId}/images/extra`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(removed.body.data.unit.images.extra).toBeNull();
    expect(removed.body.data.unit.images.front).not.toBeNull();
    expect(removed.body.data.unit.images.back).not.toBeNull();

    // Deleting unit succeeds and cleans up images
    await api().delete(`/api/v1/admin/refurbished/${unitId}`).set('Authorization', adminAuth).expect(200);
  });
});
