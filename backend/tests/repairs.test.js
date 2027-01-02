import mongoose from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { RepairJob } from '../src/models/index.js';
import { backfillUniqueRepairQueueNumbers } from '../src/config/migrations.js';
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

describe('Repairing & Service workflow', () => {
  it('creates sequential job cards REP-001, REP-002 and computes parts/labour/due totals', async () => {
    const first = await api()
      .post('/api/v1/admin/repairs')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        device: { brand: 'Samsung', model: 'Galaxy S23', imei: '356789012345678', accessories: ['SIM tray'] },
        issue: { problem: 'Cracked display' },
        parts: [{ name: 'OLED Screen', qty: 1, rate: 4500 }],
        labourCharge: 500,
        advancePaid: 1000,
        estimate: { amount: 5200 },
      })
      .expect(201);

    const job = first.body.data.repair;
    expect(job.jobCode).toBe('REP-001');
    expect(job.totals).toEqual({
      partsTotal: 4500,
      labourCharge: 500,
      totalAmount: 5000,
      advancePaid: 1000,
      balanceDue: 4000,
    });
    expect(job.status).toBe('received');
    expect(job.statusHistory).toHaveLength(1);

    const second = await api()
      .post('/api/v1/admin/repairs')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        device: { brand: 'Apple', model: 'iPhone 14' },
        issue: { problem: 'Battery replacement' },
      })
      .expect(201);
    expect(second.body.data.repair.jobCode).toBe('REP-002');
  });

  it('converts a service inquiry into a job card once and blocks duplicates or non-service inquiries', async () => {
    const serviceInq = await api()
      .post('/api/v1/customer/inquiries')
      .set('Authorization', customerAuth)
      .send({
        category: 'service',
        service: {
          device: 'mobile',
          brandModel: 'OnePlus Nord CE 3',
          problem: 'Charging port loose',
          details: 'Charges only at an angle',
          preference: 'visit_store',
        },
      })
      .expect(201);

    const mobileInq = await api()
      .post('/api/v1/customer/inquiries')
      .set('Authorization', customerAuth)
      .send({
        category: 'mobile',
        budget: 25000,
        mobile: { brand: 'Samsung', ramRom: '8GB RAM + 128GB ROM', features: ['5G'] },
      })
      .expect(201);

    // Non-service inquiry rejected
    await api()
      .post(`/api/v1/admin/repairs/from-inquiry/${mobileInq.body.data.inquiry.id}`)
      .set('Authorization', adminAuth)
      .expect(422);

    // Service inquiry converts cleanly
    const created = await api()
      .post(`/api/v1/admin/repairs/from-inquiry/${serviceInq.body.data.inquiry.id}`)
      .set('Authorization', adminAuth)
      .expect(201);

    expect(created.body.data.repair.jobCode).toBe('REP-001');
    expect(created.body.data.repair.device.brand).toBe('OnePlus');
    expect(created.body.data.repair.issue.problem).toBe('Charging port loose');

    // Duplicate conversion rejected
    await api()
      .post(`/api/v1/admin/repairs/from-inquiry/${serviceInq.body.data.inquiry.id}`)
      .set('Authorization', adminAuth)
      .expect(409);
  });

  it('tracks status transitions, hides internal notes from customers, and enforces customer isolation', async () => {
    const created = await api()
      .post('/api/v1/admin/repairs')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        device: { brand: 'Vivo', model: 'V27', passcodeNote: '1234' },
        issue: { problem: 'Speaker not working' },
        notes: 'Internal staff note',
      })
      .expect(201);
    const id = created.body.data.repair.id;

    for (const nextStatus of ['diagnosis', 'approved', 'repairing', 'ready', 'delivered']) {
      await api()
        .patch(`/api/v1/admin/repairs/${id}/status`)
        .set('Authorization', adminAuth)
        .send({ status: nextStatus, note: `Moved to ${nextStatus}` })
        .expect(200);
    }

    // Once delivered, moving back to any earlier (or cancelled) status is blocked
    for (const blockedStatus of ['received', 'diagnosis', 'approved', 'repairing', 'ready', 'cancelled']) {
      await api()
        .patch(`/api/v1/admin/repairs/${id}/status`)
        .set('Authorization', adminAuth)
        .send({ status: blockedStatus, note: 'Try rollback' })
        .expect(409);
    }

    // Still delivered, and statusHistory was not polluted by rejected transitions
    const afterBlocked = await api().get(`/api/v1/admin/repairs/${id}`).set('Authorization', adminAuth).expect(200);
    expect(afterBlocked.body.data.repair.status).toBe('delivered');
    expect(afterBlocked.body.data.repair.statusHistory).toHaveLength(6);

    const mine = await api().get('/api/v1/customer/repairs').set('Authorization', customerAuth).expect(200);
    expect(mine.body.data.items).toHaveLength(1);
    expect(mine.body.data.items[0].status).toBe('delivered');
    expect(mine.body.data.items[0].deliveredAt).toBeTruthy();
    expect(mine.body.data.items[0].notes).toBeUndefined();
    expect(mine.body.data.items[0].device.passcodeNote).toBeUndefined();

    // Another customer cannot view it
    const other = await createTestCustomer({ mobile: '+919876500001', name: 'Other Customer' });
    expect(other.id).not.toBe(customer.id);
    const { auth: otherAuth } = await loginAsCustomer(app, '+919876500001');
    await api().get(`/api/v1/customer/repairs/${id}`).set('Authorization', otherAuth).expect(404);
  });

  it('links repair job atomically to Sales Purchase, prevents double billing & deleting billed jobs, and unlinks on bill delete', async () => {
    const created = await api()
      .post('/api/v1/admin/repairs')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        device: { brand: 'Redmi', model: 'Note 12' },
        issue: { problem: 'Battery change' },
        parts: [{ name: 'Battery', qty: 1, rate: 1200 }],
        labourCharge: 300,
        advancePaid: 500,
      })
      .expect(201);
    const repairJobId = created.body.data.repair.id;

    // Create Sales bill linked to repairJobId
    const sale = await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        invoiceNumber: 'REP-INV-001',
        repairJobId,
        items: [{ category: 'service', product: { name: 'Battery change', brand: 'Redmi', model: 'Note 12' }, price: 1500 }],
        payment: { method: 'UPI', status: 'Paid' },
      })
      .expect(201);

    const purchaseId = sale.body.data.purchase.id;
    expect(sale.body.data.purchase.repairJobId).toBe(repairJobId);
    expect(sale.body.data.purchase.repair).toEqual({
      jobCode: 'REP-001',
      parts: [{ name: 'Battery', qty: 1, rate: 1200, amount: 1200 }],
      partsTotal: 1200,
      labourCharge: 300,
      advancePaid: 500,
      balanceDue: 1000,
    });

    // Job card reflects billed status
    const fetched = await api().get(`/api/v1/admin/repairs/${repairJobId}`).set('Authorization', adminAuth).expect(200);
    expect(fetched.body.data.repair.billing.isBilled).toBe(true);
    expect(fetched.body.data.repair.billing.invoiceNumber).toBe('REP-INV-001');

    // Cannot bill the same job card twice
    await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        invoiceNumber: 'REP-INV-002',
        repairJobId,
        items: [{ category: 'service', product: { name: 'Battery change' }, price: 1500 }],
        payment: { method: 'Cash', status: 'Paid' },
      })
      .expect(409);

    // Cannot delete a billed job card
    await api().delete(`/api/v1/admin/repairs/${repairJobId}`).set('Authorization', adminAuth).expect(409);

    // Deleting the linked bill unlinks the job card cleanly
    await api().delete(`/api/v1/admin/purchases/${purchaseId}`).set('Authorization', adminAuth).expect(200);
    const unlinked = await api().get(`/api/v1/admin/repairs/${repairJobId}`).set('Authorization', adminAuth).expect(200);
    expect(unlinked.body.data.repair.billing.isBilled).toBe(false);
    expect(unlinked.body.data.repair.billing.purchaseId).toBeNull();
  });

  it('stores, updates, searches, validates, and protects all Acknowledgement Receipt slip fields', async () => {
    const custWithEmail = await createTestCustomer({
      mobile: '+919876511111',
      name: 'Slip Customer',
      email: 'slip@example.com',
    });
    const { auth: slipCustAuth } = await loginAsCustomer(app, '+919876511111');

    // Invalid enum / phone / email rejected cleanly
    await api()
      .post('/api/v1/admin/repairs')
      .set('Authorization', adminAuth)
      .send({
        customerId: custWithEmail.id,
        alternateMobile: '123',
        device: { brand: 'Samsung', model: 'S24' },
        issue: { problem: 'Screen crack' },
      })
      .expect(422);

    await api()
      .post('/api/v1/admin/repairs')
      .set('Authorization', adminAuth)
      .send({
        customerId: custWithEmail.id,
        repairType: 'invalid_type',
        device: { brand: 'Samsung', model: 'S24' },
        issue: { problem: 'Screen crack' },
      })
      .expect(422);

    const created = await api()
      .post('/api/v1/admin/repairs')
      .set('Authorization', adminAuth)
      .send({
        customerId: custWithEmail.id,
        queueNumber: 'Q-14',
        branch: 'Narol Outlet',
        alternateMobile: '+91 98290 00001',
        contactEmail: 'alt@example.com',
        submittedBy: 'third_party',
        idReference: 'AADHAAR-XXXX-1234',
        repairType: 'warranty',
        dataBackup: 'not_done',
        advancePaymentMode: 'upi',
        device: {
          type: 'tablet',
          brand: 'Apple',
          model: 'iPad Air',
          serialNumber: 'sn-abc-999',
          color: 'Starlight',
          purchaseDate: '2026-01-15',
          condition: 'Minor corner dent',
          passcodeNote: 'PIN: 4321',
          accessories: ['Charger', 'Case / Cover'],
        },
        issue: {
          problem: 'Touch not responding',
          details: 'Bottom half stopped working after drop',
        },
        estimate: { amount: 4000, expectedDate: '2027-01-05' },
        advancePaid: 1000,
        notes: 'Check display flex cable',
      })
      .expect(201);

    const job = created.body.data.repair;
    expect(job.queueNumber).toBe('Q-14');
    expect(job.branch).toBe('Narol Outlet');
    expect(job.alternateMobile).toBe('+91 98290 00001');
    expect(job.contactEmail).toBe('alt@example.com');
    expect(job.customer.email).toBe('slip@example.com');
    expect(job.submittedBy).toBe('third_party');
    expect(job.idReference).toBe('AADHAAR-XXXX-1234');
    expect(job.repairType).toBe('warranty');
    expect(job.dataBackup).toBe('not_done');
    expect(job.advancePaymentMode).toBe('upi');
    expect(job.receivedBy).toBeTruthy();
    expect(job.device.type).toBe('tablet');
    expect(job.device.serialNumber).toBe('SN-ABC-999');
    expect(job.device.purchaseDate).toContain('2026-01-15');
    expect(job.issue.details).toBe('Bottom half stopped working after drop');
    // Balance in totals stays parts+labour based for billing integrity
    expect(job.totals.balanceDue).toBe(0);

    // Searchable by queue number and serial number
    const byQueue = await api()
      .get('/api/v1/admin/repairs')
      .query({ search: 'Q-14' })
      .set('Authorization', adminAuth)
      .expect(200);
    expect(byQueue.body.data.items).toHaveLength(1);
    expect(byQueue.body.data.items[0].id).toBe(job.id);

    const bySerial = await api()
      .get('/api/v1/admin/repairs')
      .query({ search: 'SN-ABC-999' })
      .set('Authorization', adminAuth)
      .expect(200);
    expect(bySerial.body.data.items).toHaveLength(1);

    // Updating and clearing optional slip fields works cleanly
    const patched = await api()
      .patch(`/api/v1/admin/repairs/${job.id}`)
      .set('Authorization', adminAuth)
      .send({
        queueNumber: 'Q-15',
        dataBackup: 'done',
        repairType: 'inspection',
        submittedBy: 'customer',
        advancePaymentMode: 'cash',
        idReference: null,
        contactEmail: '',
        device: { purchaseDate: null, serialNumber: 'NEW-SN-01' },
      })
      .expect(200);

    const updated = patched.body.data.repair;
    expect(updated.queueNumber).toBe('Q-15');
    expect(updated.dataBackup).toBe('done');
    expect(updated.repairType).toBe('inspection');
    expect(updated.submittedBy).toBe('customer');
    expect(updated.advancePaymentMode).toBe('cash');
    expect(updated.idReference).toBeNull();
    expect(updated.contactEmail).toBeNull();
    expect(updated.device.purchaseDate).toBeNull();
    expect(updated.device.serialNumber).toBe('NEW-SN-01');

    // Customer audience omits staff-only & private intake fields
    const custView = await api()
      .get(`/api/v1/customer/repairs/${job.id}`)
      .set('Authorization', slipCustAuth)
      .expect(200);
    const cJob = custView.body.data.repair;
    expect(cJob.queueNumber).toBe('Q-15');
    expect(cJob.repairType).toBe('inspection');
    expect(cJob.dataBackup).toBe('done');
    expect(cJob.alternateMobile).toBeUndefined();
    expect(cJob.contactEmail).toBeUndefined();
    expect(cJob.idReference).toBeUndefined();
    expect(cJob.receivedBy).toBeUndefined();
    expect(cJob.notes).toBeUndefined();
    expect(cJob.device.passcodeNote).toBeUndefined();
  });

  it('uploads, streams, removes, and cleans up front, back, and optional extra device photos', async () => {
    const created = (
      await api()
        .post('/api/v1/admin/repairs')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer.id,
          device: { brand: 'Apple', model: 'iPhone 15' },
          issue: { problem: 'Back glass crack' },
        })
        .expect(201)
    ).body.data.repair;
    const jobId = created.id;
    expect(created.images).toEqual({ front: null, back: null, extra: null, extras: [] });

    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );

    // Invalid slot rejected (422)
    await api()
      .post(`/api/v1/admin/repairs/${jobId}/images/side`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(png1x1)
      .expect(422);

    // Upload front, back, and optional extra photos
    const frontRes = await api()
      .post(`/api/v1/admin/repairs/${jobId}/images/front`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(png1x1)
      .expect(200);
    expect(frontRes.body.data.repair.images.front.path).toMatch(/^\/repair-images\/[a-f0-9]{32}$/);

    const backRes = await api()
      .post(`/api/v1/admin/repairs/${jobId}/images/back`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(png1x1)
      .expect(200);
    expect(backRes.body.data.repair.images.back.path).toMatch(/^\/repair-images\/[a-f0-9]{32}$/);

    const extraRes = await api()
      .post(`/api/v1/admin/repairs/${jobId}/images/extra`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(png1x1)
      .expect(200);
    expect(extraRes.body.data.repair.images.extra.path).toMatch(/^\/repair-images\/[a-f0-9]{32}$/);

    // Streams publicly by unguessable key
    const streamRes = await api()
      .get(`/api/v1${frontRes.body.data.repair.images.front.path}`)
      .expect(200);
    expect(streamRes.headers['content-type']).toBe('image/png');

    // Remove optional legacy extra photo without affecting front/back
    const delRes = await api()
      .delete(`/api/v1/admin/repairs/${jobId}/images/extra`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(delRes.body.data.repair.images.extra).toBeNull();
    expect(delRes.body.data.repair.images.front).not.toBeNull();
    expect(delRes.body.data.repair.images.back).not.toBeNull();

    // Upload multiple extra photos (e.g. 3rd, 4th, 5th) via images/extras
    const ex1 = await api()
      .post(`/api/v1/admin/repairs/${jobId}/images/extras`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(png1x1)
      .expect(200);
    const ex2 = await api()
      .post(`/api/v1/admin/repairs/${jobId}/images/extras`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(png1x1)
      .expect(200);
    expect(ex2.body.data.repair.images.extras).toHaveLength(2);
    const extraKey1 = ex1.body.data.repair.images.extras[0].key;
    const extraKey2 = ex2.body.data.repair.images.extras[1].key;

    await api().get(`/api/v1/repair-images/${extraKey1}`).expect(200);
    await api().get(`/api/v1/repair-images/${extraKey2}`).expect(200);

    // Delete a single extra photo by key without touching the other
    const delEx1 = await api()
      .delete(`/api/v1/admin/repairs/${jobId}/images/extras/${extraKey1}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(delEx1.body.data.repair.images.extras.map((img) => img.key)).toEqual([extraKey2]);
    await api().get(`/api/v1/repair-images/${extraKey1}`).expect(404);
    await api().get(`/api/v1/repair-images/${extraKey2}`).expect(200);

    // Deleting job card succeeds and cleans up GridFS files (including remaining extras)
    await api().delete(`/api/v1/admin/repairs/${jobId}`).set('Authorization', adminAuth).expect(200);
    await api().get(`/api/v1${frontRes.body.data.repair.images.front.path}`).expect(404);
    await api().get(`/api/v1/repair-images/${extraKey2}`).expect(404);
  });

  it('auto-generates globally unique sequential queue numbers (Q-01, Q-02), skips taken numbers, rejects duplicates, and deduplicates legacy data', async () => {
    await RepairJob.createIndexes();

    const peek1 = (
      await api().get('/api/v1/admin/repairs/next-queue-number').set('Authorization', adminAuth).expect(200)
    ).body.data.queueNumber;
    expect(peek1).toBe('Q-01');

    // Peeking twice does not consume the sequence
    const peekAgain = (
      await api().get('/api/v1/admin/repairs/next-queue-number').set('Authorization', adminAuth).expect(200)
    ).body.data.queueNumber;
    expect(peekAgain).toBe('Q-01');

    const j1 = (
      await api()
        .post('/api/v1/admin/repairs')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer.id,
          device: { brand: 'Samsung', model: 'M34' },
          issue: { problem: 'Mic issue' },
        })
        .expect(201)
    ).body.data.repair;
    expect(j1.queueNumber).toBe('Q-01');

    // Manually reserve Q-02 so auto-generation must skip it and allocate Q-03
    const jManual = (
      await api()
        .post('/api/v1/admin/repairs')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer.id,
          queueNumber: 'Q-02',
          device: { brand: 'OnePlus', model: 'Nord 4' },
          issue: { problem: 'Battery drain' },
        })
        .expect(201)
    ).body.data.repair;
    expect(jManual.queueNumber).toBe('Q-02');

    // Peek skips taken Q-02 without consuming the counter
    const peekNext = (
      await api().get('/api/v1/admin/repairs/next-queue-number').set('Authorization', adminAuth).expect(200)
    ).body.data.queueNumber;
    expect(peekNext).toBe('Q-03');

    const j2 = (
      await api()
        .post('/api/v1/admin/repairs')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer.id,
          queueNumber: '',
          device: { brand: 'Vivo', model: 'V30' },
          issue: { problem: 'Speaker issue' },
        })
        .expect(201)
    ).body.data.repair;
    expect(j2.queueNumber).toBe('Q-03');

    // Duplicate queueNumber (case-insensitive) on create or update is rejected (409)
    await api()
      .post('/api/v1/admin/repairs')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer.id,
        queueNumber: 'q-01',
        device: { brand: 'Realme', model: 'Narzo' },
        issue: { problem: 'Port loose' },
      })
      .expect(409);

    await api()
      .patch(`/api/v1/admin/repairs/${j2.id}`)
      .set('Authorization', adminAuth)
      .send({ queueNumber: 'q-02' })
      .expect(409);

    // Clearing an existing queueNumber on update is rejected (422)
    await api()
      .patch(`/api/v1/admin/repairs/${j1.id}`)
      .set('Authorization', adminAuth)
      .send({ queueNumber: null })
      .expect(422);

    // Legacy duplicate queueNumber inserted directly is reassigned cleanly by migration
    const dupId = new mongoose.Types.ObjectId();
    await RepairJob.collection.dropIndex('queueNumber_unique_ci');
    await RepairJob.collection.insertOne({
      _id: dupId,
      jobNumber: 999,
      queueNumber: 'Q-02',
      customerId: new mongoose.Types.ObjectId(customer.id),
      device: { type: 'mobile', brand: 'Moto', model: 'G85', accessories: [] },
      issue: { problem: 'Screen flicker' },
      status: 'received',
      statusHistory: [],
      parts: [],
      partRequests: [],
      createdBy: new mongoose.Types.ObjectId(j1.customer.id),
      createdAt: new Date(Date.now() + 60_000),
      updatedAt: new Date(Date.now() + 60_000),
    });

    await backfillUniqueRepairQueueNumbers();
    const deduped = await RepairJob.findById(dupId).lean();
    expect(deduped.queueNumber).toBe('Q-04');
    await RepairJob.createIndexes();
  });
});
