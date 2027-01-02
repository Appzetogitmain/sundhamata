import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Vendor } from '../src/models/index.js';
import { buildApp, createTestCustomer, loginAsAdmin, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

const PNG = () =>
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );

let adminAuth;
let customer;
let vendor;

const uploadProof = async () => {
  const res = await api()
    .post('/api/v1/admin/part-issues/proof')
    .set('Authorization', adminAuth)
    .set('Content-Type', 'application/octet-stream')
    .send(PNG())
    .expect(201);
  return res.body.data.proof;
};

const setupBatchWithJob = async (parts) => {
  const job = (
    await api()
      .post('/api/v1/admin/repairs')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer._id.toString(),
        device: { type: 'mobile', brand: 'Apple', model: 'iPhone 14' },
        issue: { problem: 'Needs parts' },
        parts,
      })
      .expect(201)
  ).body.data.repair;

  const pending = (
    await api().get('/api/v1/admin/parts-batches/pending').set('Authorization', adminAuth).expect(200)
  ).body.data;
  const items = pending.groups.flatMap((g) =>
    g.parts.map((p) => ({ sourceType: g.sourceType, sourceId: g.sourceId, partId: p.partId }))
  );

  const batch = (
    await api()
      .post('/api/v1/admin/parts-batches')
      .set('Authorization', adminAuth)
      .send({ vendorId: vendor.id, items })
      .expect(201)
  ).body.data.batch;

  return { job, batch };
};

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
  customer = await createTestCustomer({ mobile: '+919876543210' });
  vendor = (
    await api()
      .post('/api/v1/admin/vendors')
      .set('Authorization', adminAuth)
      .send({ name: 'Apex Spares', contactPerson: 'Suresh', mobile: '9825022222', categories: ['spare_parts'] })
      .expect(201)
  ).body.data.vendor;
});

describe('Spare part rejections, returns, exchanges & payable impact', () => {
  it('requires proof photo for damaged rejection at delivery, charges ₹0, re-queues part, and sends no-price WhatsApp', async () => {
    const { batch } = await setupBatchWithJob([
      { name: 'OLED Screen', qty: 1, source: 'vendor' },
      { name: 'Battery', qty: 1, source: 'vendor' },
    ]);
    const screenItem = batch.items.find((i) => i.name === 'OLED Screen');
    const batteryItem = batch.items.find((i) => i.name === 'Battery');

    // Missing proof photo for reason=damaged rejected (422)
    await api()
      .post(`/api/v1/admin/parts-batches/${batch.id}/receive`)
      .set('Authorization', adminAuth)
      .send({
        items: [{ itemId: batteryItem.id, vendorCost: 1000 }],
        rejections: [{ itemId: screenItem.id, reason: 'damaged', requeue: true }],
      })
      .expect(422);

    const proof = await uploadProof();
    await api().get(`/api/v1${proof.path}`).expect(200);

    const recv = (
      await api()
        .post(`/api/v1/admin/parts-batches/${batch.id}/receive`)
        .set('Authorization', adminAuth)
        .send({
          items: [{ itemId: batteryItem.id, vendorCost: 1000, customerPrice: 1500 }],
          rejections: [
            { itemId: screenItem.id, reason: 'damaged', note: 'Glass cracked', proofKey: proof.key, requeue: true },
          ],
        })
        .expect(200)
    ).body.data;

    expect(recv.receivedCount).toBe(1);
    expect(recv.rejectedCount).toBe(1);
    expect(recv.addedToVendorBalance).toBe(1000);
    expect(recv.issues).toHaveLength(1);
    expect(recv.issues[0].type).toBe('rejection');
    expect(recv.issues[0].proofImage.key).toBe(proof.key);
    expect(recv.issues[0].whatsappMessage).not.toContain('₹');
    expect(recv.issues[0].whatsappMessage).toContain('Damaged / Broken');

    const vendorAfter = await Vendor.findById(vendor.id).lean();
    expect(vendorAfter.currentBalance).toBe(1000);

    // Rejected screen is back in Pending Queue for reordering
    const pendingAfter = (
      await api().get('/api/v1/admin/parts-batches/pending').set('Authorization', adminAuth).expect(200)
    ).body.data;
    expect(pendingAfter.counts.totalParts).toBe(1);
    expect(pendingAfter.groups[0].parts[0].name).toBe('OLED Screen');
  });

  it('supports partial return reducing vendor payable (including vendor credit), and partial exchange with price diff', async () => {
    const { job, batch } = await setupBatchWithJob([
      { name: 'Charging Flex', qty: 2, source: 'vendor' },
      { name: 'Display', qty: 1, source: 'vendor' },
    ]);
    const flexItem = batch.items.find((i) => i.name === 'Charging Flex');
    const displayItem = batch.items.find((i) => i.name === 'Display');

    await api()
      .post(`/api/v1/admin/parts-batches/${batch.id}/receive`)
      .set('Authorization', adminAuth)
      .send({
        items: [
          { itemId: flexItem.id, vendorCost: 400, customerPrice: 700 }, // 800
          { itemId: displayItem.id, vendorCost: 2000, customerPrice: 3000 }, // 2000
        ],
      })
      .expect(200);
    // Vendor payable = 2800

    // Partial return: 1 of 2 Charging Flex damaged (proof required!)
    const proof = await uploadProof();
    await api()
      .post(`/api/v1/admin/parts-batches/${batch.id}/items/${flexItem.id}/return`)
      .set('Authorization', adminAuth)
      .send({ qty: 1, reason: 'damaged', requeue: true })
      .expect(422);

    const ret = (
      await api()
        .post(`/api/v1/admin/parts-batches/${batch.id}/items/${flexItem.id}/return`)
        .set('Authorization', adminAuth)
        .send({ qty: 1, reason: 'damaged', proofKey: proof.key, requeue: true })
        .expect(201)
    ).body.data;

    expect(ret.issue.vendorDelta).toBe(-400);
    expect(ret.issue.whatsappMessage).not.toContain('₹');
    expect((await Vendor.findById(vendor.id).lean()).currentBalance).toBe(2400);

    // Job now has 1 received Flex + 1 pending Flex + 1 received Display
    const jobAfterRet = (
      await api().get(`/api/v1/admin/repairs/${job.id}`).set('Authorization', adminAuth).expect(200)
    ).body.data.repair;
    expect(jobAfterRet.parts.filter((p) => p.name === 'Charging Flex' && p.status === 'received')[0].qty).toBe(1);
    expect(jobAfterRet.parts.filter((p) => p.name === 'Charging Flex' && p.status === 'pending')[0].qty).toBe(1);

    // Exchange Display (wrong size, no proof required) -> replacement costs ₹2350 (+350 diff)
    const ex = (
      await api()
        .post(`/api/v1/admin/parts-batches/${batch.id}/items/${displayItem.id}/exchange`)
        .set('Authorization', adminAuth)
        .send({ qty: 1, reason: 'wrong_size', note: 'Need 6.1 inch' })
        .expect(201)
    ).body.data;
    expect(ex.issue.status).toBe('open');
    expect(ex.issue.whatsappMessage).not.toContain('₹');
    // Balance unchanged until replacement arrives
    expect((await Vendor.findById(vendor.id).lean()).currentBalance).toBe(2400);

    const jobDuringEx = (
      await api().get(`/api/v1/admin/repairs/${job.id}`).set('Authorization', adminAuth).expect(200)
    ).body.data.repair;
    expect(jobDuringEx.parts.find((p) => p.name === 'Display').status).toBe('exchange_pending');

    const resolved = (
      await api()
        .post(`/api/v1/admin/part-issues/${ex.issue.id}/resolve`)
        .set('Authorization', adminAuth)
        .send({ newVendorCost: 2350, newCustomerPrice: 3400, newPartName: 'Display 6.1 inch' })
        .expect(200)
    ).body.data;
    expect(resolved.vendorDelta).toBe(350);
    expect((await Vendor.findById(vendor.id).lean()).currentBalance).toBe(2750);

    const jobAfterEx = (
      await api().get(`/api/v1/admin/repairs/${job.id}`).set('Authorization', adminAuth).expect(200)
    ).body.data.repair;
    const disp = jobAfterEx.parts.find((p) => p.name === 'Display 6.1 inch');
    expect(disp.status).toBe('received');
    expect(disp.vendorCost).toBe(2350);
    expect(disp.rate).toBe(3400);

    // Exchange again & then convert to return -> creates vendor credit if already paid
    await Vendor.updateOne({ _id: vendor.id }, { $set: { currentBalance: 0 } });
    const ex2 = (
      await api()
        .post(`/api/v1/admin/parts-batches/${batch.id}/items/${displayItem.id}/exchange`)
        .set('Authorization', adminAuth)
        .send({ qty: 1, reason: 'wrong_model' })
        .expect(201)
    ).body.data;

    const conv = (
      await api()
        .post(`/api/v1/admin/part-issues/${ex2.issue.id}/convert-to-return`)
        .set('Authorization', adminAuth)
        .send({ requeue: true })
        .expect(200)
    ).body.data;
    expect(conv.issue.type).toBe('return');
    expect(conv.issue.vendorDelta).toBe(-2350);
    expect(conv.issue.whatsappMessage).not.toContain('₹');
    // Negative vendor balance = Vendor Credit available
    expect((await Vendor.findById(vendor.id).lean()).currentBalance).toBe(-2350);
  });

  it('guards already-billed repair jobs while still crediting vendor payable', async () => {
    const { job, batch } = await setupBatchWithJob([{ name: 'Back Glass', qty: 1, source: 'vendor' }]);
    const glassItem = batch.items[0];
    await api()
      .post(`/api/v1/admin/parts-batches/${batch.id}/receive`)
      .set('Authorization', adminAuth)
      .send({ items: [{ itemId: glassItem.id, vendorCost: 800, customerPrice: 1200 }] })
      .expect(200);

    // Bill the repair job via Sales
    await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer._id.toString(),
        invoiceNumber: 'INV-ISSUE-001',
        repairJobId: job.id,
        items: [{ category: 'service', product: { name: 'Back Glass Replacement' }, price: 1200 }],
        payment: { method: 'Cash', status: 'Paid' },
      })
      .expect(201);

    const proof = await uploadProof();
    const ret = (
      await api()
        .post(`/api/v1/admin/parts-batches/${batch.id}/items/${glassItem.id}/return`)
        .set('Authorization', adminAuth)
        .send({ qty: 1, reason: 'damaged', proofKey: proof.key, requeue: true })
        .expect(201)
    ).body.data;

    expect(ret.issue.billedGuardApplied).toBe(true);
    expect(ret.issue.vendorDelta).toBe(-800);
    expect((await Vendor.findById(vendor.id).lean()).currentBalance).toBe(0);

    // Fully returned batch item switches from 'received' to 'returned'
    const batchAfter = (
      await api().get(`/api/v1/admin/parts-batches/${batch.id}`).set('Authorization', adminAuth).expect(200)
    ).body.data.batch;
    expect(batchAfter.items[0].status).toBe('returned');
    expect(batchAfter.receivedCount).toBe(0);
    expect(batchAfter.returnedCount).toBe(1);

    // Billed job part untouched
    const jobAfter = (
      await api().get(`/api/v1/admin/repairs/${job.id}`).set('Authorization', adminAuth).expect(200)
    ).body.data.repair;
    expect(jobAfter.parts[0].status).toBe('received');
    expect(jobAfter.parts[0].rate).toBe(1200);
  });
});
