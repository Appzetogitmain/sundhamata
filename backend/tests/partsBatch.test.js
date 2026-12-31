import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp, createTestCustomer, loginAsAdmin, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let adminAuth;
let customer;
let vendor;

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
  customer = await createTestCustomer({ mobile: '+919876543210' });
  vendor = (
    await api()
      .post('/api/v1/admin/vendors')
      .set('Authorization', adminAuth)
      .send({ name: 'Shree Parts Hub', contactPerson: 'Ramesh', mobile: '9825011111', categories: ['spare_parts'] })
      .expect(201)
  ).body.data.vendor;
});

describe('Consolidated WhatsApp spare parts batches', () => {
  it('combines pending parts across repair jobs and refurbished units into one message, supports partial receive, cancel revert, and two-way sync', async () => {
    // Job 1 with 2 pending vendor parts
    const job1 = (
      await api()
        .post('/api/v1/admin/repairs')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer._id.toString(),
          device: { type: 'mobile', brand: 'Apple', model: 'iPhone 13' },
          issue: { problem: 'Broken display & battery' },
          parts: [
            { name: 'OLED Display', qty: 1, source: 'vendor' },
            { name: 'Battery', qty: 1, source: 'vendor' },
          ],
        })
        .expect(201)
    ).body.data.repair;

    // Job 2 with 1 pending vendor part
    const job2 = (
      await api()
        .post('/api/v1/admin/repairs')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer._id.toString(),
          device: { type: 'mobile', brand: 'Redmi', model: 'Note 12 Pro' },
          issue: { problem: 'Not charging' },
          parts: [{ name: 'Charging Flex', qty: 2, source: 'vendor' }],
        })
        .expect(201)
    ).body.data.repair;

    // Refurbished unit with 1 pending vendor part
    const refUnit = (
      await api()
        .post('/api/v1/admin/refurbished')
        .set('Authorization', adminAuth)
        .send({
          brand: 'Samsung',
          model: 'Galaxy S22',
          variant: '128GB',
          imei: '356789012345699',
          grade: 'B',
          pricing: {
            buyInPrice: 20000,
            sellingPrice: 28000,
            refurbCosts: [{ label: 'Back Glass', qty: 1, source: 'vendor', amount: 0 }],
          },
          status: 'qc_pending',
        })
        .expect(201)
    ).body.data.unit;

    // 1. Pending queue aggregates all 4 parts across 3 jobs/units
    const pendingRes = (
      await api().get('/api/v1/admin/parts-batches/pending').set('Authorization', adminAuth).expect(200)
    ).body.data;
    expect(pendingRes.counts).toEqual({
      totalParts: 4,
      totalJobs: 3,
      repairParts: 3,
      repairJobs: 2,
      refurbishedParts: 1,
      refurbishedUnits: 1,
    });

    const allSelection = pendingRes.groups.flatMap((g) =>
      g.parts.map((p) => ({ sourceType: g.sourceType, sourceId: g.sourceId, partId: p.partId }))
    );

    // 2. Create ONE combined batch (WPO-001)
    const batchRes = (
      await api()
        .post('/api/v1/admin/parts-batches')
        .set('Authorization', adminAuth)
        .send({ vendorId: vendor.id, items: allSelection, note: 'Original quality only' })
        .expect(201)
    ).body.data;

    expect(batchRes.batch.batchCode).toBe('WPO-001');
    expect(batchRes.batch.jobCount).toBe(3);
    expect(batchRes.batch.partCount).toBe(4);
    expect(batchRes.whatsappMessage).toContain('Batch WPO-001');
    expect(batchRes.whatsappMessage).toContain(job1.jobCode);
    expect(batchRes.whatsappMessage).toContain(`Customer: ${customer.name}`);
    expect(batchRes.whatsappMessage).toContain(job2.jobCode);
    expect(batchRes.whatsappMessage).toContain(refUnit.unitCode);
    expect(batchRes.whatsappMessage).toContain('OLED Display');
    expect(batchRes.whatsappMessage).toContain('Charging Flex — Qty: 2');
    expect(batchRes.whatsappMessage).toContain('Back Glass');
    expect(batchRes.whatsappMessage).toContain('Original quality only');
    expect(batchRes.whatsappMessage).not.toContain('₹');
    expect(batchRes.whatsappUrl).toContain('https://wa.me/919825011111?text=');

    // Pending queue is now empty & duplicate batch send is rejected (409)
    expect(
      (await api().get('/api/v1/admin/parts-batches/pending').set('Authorization', adminAuth).expect(200)).body.data.counts.totalParts
    ).toBe(0);
    await api()
      .post('/api/v1/admin/parts-batches')
      .set('Authorization', adminAuth)
      .send({ vendorId: vendor.id, items: [allSelection[0]] })
      .expect(409);

    // 3. Partial receive from batch screen: receive Display (job1) + Charging Flex (job2) + Back Glass (refUnit),
    // leave Battery (job1) unchecked -> reverts to pending!
    const displayItem = batchRes.batch.items.find((i) => i.name === 'OLED Display');
    const flexItem = batchRes.batch.items.find((i) => i.name === 'Charging Flex');
    const glassItem = batchRes.batch.items.find((i) => i.name === 'Back Glass');

    const recv = (
      await api()
        .post(`/api/v1/admin/parts-batches/${batchRes.batch.id}/receive`)
        .set('Authorization', adminAuth)
        .send({
          items: [
            { itemId: displayItem.id, vendorCost: 4000, customerPrice: 5500 },
            { itemId: flexItem.id, vendorCost: 300, customerPrice: 600 }, // qty 2 -> vendor 600
            { itemId: glassItem.id, vendorCost: 700 },
          ],
        })
        .expect(200)
    ).body.data;

    expect(recv.receivedCount).toBe(3);
    expect(recv.returnedCount).toBe(1);
    expect(recv.addedToVendorBalance).toBe(5300); // 4000 + 600 + 700
    expect(recv.batch.status).toBe('partial');

    // Vendor payable balance updated once with combined amount
    const vendorAfter = (
      await api().get(`/api/v1/admin/vendors/${vendor.id}`).set('Authorization', adminAuth).expect(200)
    ).body.data.vendor;
    expect(vendorAfter.currentBalance).toBe(5300);

    // Closed partial batch (0 still requested) appears in History, NOT Active Batches
    const activeAfter = (
      await api().get('/api/v1/admin/parts-batches?status=active').set('Authorization', adminAuth).expect(200)
    ).body.data;
    expect(activeAfter.items).toHaveLength(0);
    const historyAfter = (
      await api().get('/api/v1/admin/parts-batches?status=history').set('Authorization', adminAuth).expect(200)
    ).body.data;
    expect(historyAfter.items.map((b) => b.batchCode)).toEqual(['WPO-001']);
    expect(historyAfter.counts.active).toBe(0);
    expect(historyAfter.counts.history).toBe(1);

    // Unchecked Battery is back in Pending Queue for next batch!
    const pendingAfter = (
      await api().get('/api/v1/admin/parts-batches/pending').set('Authorization', adminAuth).expect(200)
    ).body.data;
    expect(pendingAfter.counts.totalParts).toBe(1);
    expect(pendingAfter.groups[0].parts[0].name).toBe('Battery');

    // 4. Create second batch for Battery, then test Cancel reverting back to pending
    const batterySel = {
      sourceType: pendingAfter.groups[0].sourceType,
      sourceId: pendingAfter.groups[0].sourceId,
      partId: pendingAfter.groups[0].parts[0].partId,
    };
    const batch2 = (
      await api()
        .post('/api/v1/admin/parts-batches')
        .set('Authorization', adminAuth)
        .send({ vendorId: vendor.id, items: [batterySel] })
        .expect(201)
    ).body.data.batch;
    expect(batch2.batchCode).toBe('WPO-002');

    await api()
      .post(`/api/v1/admin/parts-batches/${batch2.id}/cancel`)
      .set('Authorization', adminAuth)
      .send({ reason: 'Out of stock' })
      .expect(200);
    expect(
      (await api().get('/api/v1/admin/parts-batches/pending').set('Authorization', adminAuth).expect(200)).body.data.counts.totalParts
    ).toBe(1);

    // 5. Create third batch for Battery, then receive it from individual RepairJob endpoint -> two-way sync closes WPO-003!
    const batch3 = (
      await api()
        .post('/api/v1/admin/parts-batches')
        .set('Authorization', adminAuth)
        .send({ vendorId: vendor.id, items: [batterySel] })
        .expect(201)
    ).body.data.batch;
    const job1After = (
      await api().get(`/api/v1/admin/repairs/${job1.id}`).set('Authorization', adminAuth).expect(200)
    ).body.data.repair;
    const batteryReq = job1After.partRequests.find((r) => r.parts.some((p) => p.name === 'Battery') && r.status === 'requested');

    await api()
      .post(`/api/v1/admin/repairs/${job1.id}/parts/receive`)
      .set('Authorization', adminAuth)
      .send({
        requestId: batteryReq.id,
        items: [{ partId: batterySel.partId, vendorCost: 1200, customerPrice: 1800 }],
      })
      .expect(200);

    const syncedBatch3 = (
      await api().get(`/api/v1/admin/parts-batches/${batch3.id}`).set('Authorization', adminAuth).expect(200)
    ).body.data.batch;
    expect(syncedBatch3.status).toBe('received');
    expect(syncedBatch3.totalVendorAmount).toBe(1200);
  });
});
