import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp, createTestCustomer, loginAsAdmin, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let adminAuth;
let customer;
let vendorA;
let vendorB;

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
  customer = await createTestCustomer();

  const vA = await api()
    .post('/api/v1/admin/vendors')
    .set('Authorization', adminAuth)
    .send({ name: 'Alpha Spares', mobile: '9876543210' })
    .expect(201);
  vendorA = vA.body.data.vendor;

  const vB = await api()
    .post('/api/v1/admin/vendors')
    .set('Authorization', adminAuth)
    .send({ name: 'Beta Spares', mobile: '9876543211' })
    .expect(201);
  vendorB = vB.body.data.vendor;
});

describe('Vendor spare parts WhatsApp request & receive flow', () => {
  it('handles self spare, WhatsApp request without price, partial receive with separate vendor/customer prices, vendor balance update, and re-request to second vendor on RepairJob', async () => {
    const created = await api()
      .post('/api/v1/admin/repairs')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        device: { brand: 'Samsung', model: 'Galaxy A54' },
        issue: { problem: 'Broken display and frame' },
        parts: [
          { name: 'OLED Display', qty: 1, rate: 0, source: 'vendor' },
          { name: 'Frame', qty: 2, rate: 0, source: 'vendor' },
          { name: 'Adhesive Tape', qty: 1, rate: 150, source: 'self' },
        ],
      })
      .expect(201);

    const job = created.body.data.repair;
    const oled = job.parts.find((p) => p.name === 'OLED Display');
    const frame = job.parts.find((p) => p.name === 'Frame');
    const tape = job.parts.find((p) => p.name === 'Adhesive Tape');

    expect(oled.status).toBe('pending');
    expect(frame.status).toBe('pending');
    expect(tape.status).toBe('self');
    expect(job.totals.partsTotal).toBe(150);

    // Send request to Vendor A (no price sent in WhatsApp message)
    const req1 = await api()
      .post(`/api/v1/admin/repairs/${job.id}/parts/request`)
      .set('Authorization', adminAuth)
      .send({
        vendorId: vendorA.id,
        partIds: [oled.id, frame.id],
        note: 'Need original quality',
      })
      .expect(200);

    expect(req1.body.data.whatsappUrl).toContain('https://wa.me/919876543210?text=');
    expect(req1.body.data.whatsappMessage).toContain('OLED Display');
    expect(req1.body.data.whatsappMessage).toContain('Frame');
    expect(req1.body.data.whatsappMessage).not.toContain('₹');

    // Vendor A delivers only OLED Display (Frame unchecked!)
    const rec1 = await api()
      .post(`/api/v1/admin/repairs/${job.id}/parts/receive`)
      .set('Authorization', adminAuth)
      .send({
        requestId: req1.body.data.request.id,
        items: [{ partId: oled.id, vendorCost: 1000, customerPrice: 1200 }],
      })
      .expect(200);

    expect(rec1.body.data.receivedCount).toBe(1);
    expect(rec1.body.data.unreceivedCount).toBe(1);
    expect(rec1.body.data.addedToVendorBalance).toBe(1000);

    // Vendor A payable balance updated to ₹1000
    const vAAfter = await api()
      .get(`/api/v1/admin/vendors/${vendorA.id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(vAAfter.body.data.vendor.currentBalance).toBe(1000);

    // Unchecked Frame reverted to pending; customer total = 150 (self) + 1200 (OLED) = 1350
    const afterRec1 = rec1.body.data.repair;
    const frameAfter1 = afterRec1.parts.find((p) => p.name === 'Frame');
    expect(frameAfter1.status).toBe('pending');
    expect(frameAfter1.vendorId).toBeNull();
    expect(afterRec1.totals.partsTotal).toBe(1350);

    // Re-request unchecked Frame from Vendor B
    const req2 = await api()
      .post(`/api/v1/admin/repairs/${job.id}/parts/request`)
      .set('Authorization', adminAuth)
      .send({
        vendorId: vendorB.id,
        partIds: [frameAfter1.id],
      })
      .expect(200);
    expect(req2.body.data.whatsappUrl).toContain('https://wa.me/919876543211?text=');

    // Receive Frame (qty 2, vendorCost 400 each = 800 payable, customerPrice 500 each = 1000 billed)
    const rec2 = await api()
      .post(`/api/v1/admin/repairs/${job.id}/parts/receive`)
      .set('Authorization', adminAuth)
      .send({
        requestId: req2.body.data.request.id,
        items: [{ partId: frameAfter1.id, vendorCost: 400, customerPrice: 500 }],
      })
      .expect(200);

    expect(rec2.body.data.addedToVendorBalance).toBe(800);
    expect(rec2.body.data.repair.totals.partsTotal).toBe(2350);

    const vBAfter = await api()
      .get(`/api/v1/admin/vendors/${vendorB.id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(vBAfter.body.data.vendor.currentBalance).toBe(800);
  });

  it('supports WhatsApp request & receive flow on RefurbishedPhone and updates vendor payable balance', async () => {
    const created = await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'Apple',
        model: 'iPhone 13',
        imei: '356789012345699',
        pricing: { buyInPrice: 30000, sellingPrice: 40000 },
      })
      .expect(201);

    const unitId = created.body.data.unit.id;

    // Add a pending vendor part and a self refurb cost
    const patched = await api()
      .patch(`/api/v1/admin/refurbished/${unitId}`)
      .set('Authorization', adminAuth)
      .send({
        pricing: {
          refurbCosts: [
            { label: 'Original Battery', qty: 1, amount: 0, source: 'vendor' },
            { label: 'Cleaning', qty: 1, amount: 300, source: 'self' },
          ],
        },
      })
      .expect(200);

    const batteryPart = patched.body.data.unit.pricing.refurbCosts.find(
      (c) => c.label === 'Original Battery'
    );
    expect(batteryPart.status).toBe('pending');

    // Request battery from Vendor A on WhatsApp
    const req1 = await api()
      .post(`/api/v1/admin/refurbished/${unitId}/parts/request`)
      .set('Authorization', adminAuth)
      .send({ vendorId: vendorA.id, partIds: [batteryPart.id] })
      .expect(200);

    expect(req1.body.data.whatsappUrl).toContain('https://wa.me/919876543210?text=');
    expect(req1.body.data.whatsappMessage).toContain('Original Battery');

    // Receive battery: vendor cost 1800, refurb/customer cost 2200
    const rec1 = await api()
      .post(`/api/v1/admin/refurbished/${unitId}/parts/receive`)
      .set('Authorization', adminAuth)
      .send({
        requestId: req1.body.data.request.id,
        items: [{ partId: batteryPart.id, vendorCost: 1800, customerPrice: 2200 }],
      })
      .expect(200);

    expect(rec1.body.data.addedToVendorBalance).toBe(1800);
    expect(rec1.body.data.unit.pricing.refurbTotal).toBe(2500); // 2200 + 300
    expect(rec1.body.data.unit.pricing.totalCost).toBe(32500);

    const vAAfter = await api()
      .get(`/api/v1/admin/vendors/${vendorA.id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(vAAfter.body.data.vendor.currentBalance).toBe(1800);
  });
});
