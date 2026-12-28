import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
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
});
