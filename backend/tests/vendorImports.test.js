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
  customer = await createTestCustomer({ mobile: '+919876543210' });
  vendorA = (
    await api()
      .post('/api/v1/admin/vendors')
      .set('Authorization', adminAuth)
      .send({ name: 'Alpha Electronics', mobile: '9825010001' })
      .expect(201)
  ).body.data.vendor;
  vendorB = (
    await api()
      .post('/api/v1/admin/vendors')
      .set('Authorization', adminAuth)
      .send({ name: 'Beta Spares', mobile: '9825010002' })
      .expect(201)
  ).body.data.vendor;
});

describe('Vendor imports history', () => {
  it('lists repair and refurbished imports with batch codes, isolates vendor pricing on re-requests, and filters cleanly', async () => {
    const job = (
      await api()
        .post('/api/v1/admin/repairs')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer._id.toString(),
          device: { type: 'mobile', brand: 'Apple', model: 'iPhone 15' },
          issue: { problem: 'Screen & Battery' },
          parts: [
            { name: 'OLED Screen', qty: 1, source: 'vendor' },
            { name: 'Battery', qty: 1, source: 'vendor' },
          ],
        })
        .expect(201)
    ).body.data.repair;

    const unit = (
      await api()
        .post('/api/v1/admin/refurbished')
        .set('Authorization', adminAuth)
        .send({
          brand: 'Samsung',
          model: 'S23',
          imei: '356789012345655',
          pricing: {
            buyInPrice: 25000,
            sellingPrice: 35000,
            refurbCosts: [{ label: 'Back Panel', qty: 1, source: 'vendor', amount: 0 }],
          },
        })
        .expect(201)
    ).body.data.unit;

    // Request all 3 parts from Vendor A in one WhatsApp batch (WPO-001)
    const pending = (
      await api().get('/api/v1/admin/parts-batches/pending').set('Authorization', adminAuth).expect(200)
    ).body.data;
    const allItems = pending.groups.flatMap((g) =>
      g.parts.map((p) => ({ sourceType: g.sourceType, sourceId: g.sourceId, partId: p.partId }))
    );
    const batch = (
      await api()
        .post('/api/v1/admin/parts-batches')
        .set('Authorization', adminAuth)
        .send({ vendorId: vendorA.id, items: allItems })
        .expect(201)
    ).body.data.batch;

    // Vendor A delivers OLED Screen + Back Panel; Battery NOT received!
    const screenItem = batch.items.find((i) => i.name === 'OLED Screen');
    const panelItem = batch.items.find((i) => i.name === 'Back Panel');
    await api()
      .post(`/api/v1/admin/parts-batches/${batch.id}/receive`)
      .set('Authorization', adminAuth)
      .send({
        items: [
          { itemId: screenItem.id, vendorCost: 3000, customerPrice: 4500 },
          { itemId: panelItem.id, vendorCost: 800, customerPrice: 1200 },
        ],
      })
      .expect(200);

    // Re-request missing Battery directly from Vendor B and receive it at ₹1,500
    const pendingBattery = (
      await api().get('/api/v1/admin/parts-batches/pending').set('Authorization', adminAuth).expect(200)
    ).body.data;
    const batteryPartId = pendingBattery.groups[0].parts[0].partId;
    const reqB = (
      await api()
        .post(`/api/v1/admin/repairs/${job.id}/parts/request`)
        .set('Authorization', adminAuth)
        .send({ vendorId: vendorB.id, partIds: [batteryPartId] })
        .expect(200)
    ).body.data;
    await api()
      .post(`/api/v1/admin/repairs/${job.id}/parts/receive`)
      .set('Authorization', adminAuth)
      .send({
        requestId: reqB.request.id,
        items: [{ partId: batteryPartId, vendorCost: 1500, customerPrice: 2200 }],
      })
      .expect(200);

    // Vendor A imports show BOTH REP-001 (WPO-001, partial) and RFB-001 (WPO-001, received)
    // and Battery is strictly not_received with ₹0 (NEVER leaks Vendor B's ₹1,500!)
    const impA = (
      await api().get(`/api/v1/admin/vendors/${vendorA.id}/imports`).set('Authorization', adminAuth).expect(200)
    ).body.data;
    expect(impA.summary).toMatchObject({
      totalImportsCount: 2,
      totalImportValue: 3800,
      receivedPartsCount: 2,
      notReceivedPartsCount: 1,
      waitingPartsCount: 0,
      repairJobsCount: 1,
      refurbishedUnitsCount: 1,
    });
    const repRecA = impA.items.find((r) => r.sourceType === 'repair');
    expect(repRecA.refCode).toBe(job.jobCode);
    expect(repRecA.batchCode).toBe('WPO-001');
    expect(repRecA.customerName).toBe(customer.name);
    const batteryA = repRecA.parts.find((p) => p.name === 'Battery');
    expect(batteryA.status).toBe('not_received');
    expect(batteryA.vendorCost).toBe(0);

    // Filter by sourceType=refurbished returns only RFB-001
    const impARef = (
      await api()
        .get(`/api/v1/admin/vendors/${vendorA.id}/imports?sourceType=refurbished`)
        .set('Authorization', adminAuth)
        .expect(200)
    ).body.data;
    expect(impARef.items).toHaveLength(1);
    expect(impARef.items[0].refCode).toBe(unit.unitCode);

    // Vendor B shows direct (batchCode: null) Battery import at ₹1,500
    const impB = (
      await api().get(`/api/v1/admin/vendors/${vendorB.id}/imports`).set('Authorization', adminAuth).expect(200)
    ).body.data;
    expect(impB.items).toHaveLength(1);
    expect(impB.items[0].batchCode).toBeNull();
    expect(impB.items[0].totalVendorAmount).toBe(1500);
    expect(impB.items[0].parts[0]).toMatchObject({ name: 'Battery', status: 'received', vendorCost: 1500 });
  });
});
