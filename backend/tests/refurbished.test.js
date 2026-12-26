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
});
