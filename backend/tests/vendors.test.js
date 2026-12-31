import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp, loginAsAdmin, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let adminAuth;

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
});

describe('Vendors workflow', () => {
  it('creates VND-001 with contact & address details, blocks duplicate mobile, filters, updates, and deletes', async () => {
    const created = await api()
      .post('/api/v1/admin/vendors')
      .set('Authorization', adminAuth)
      .send({
        name: 'Shree Balaji Distributors',
        contactPerson: 'Rajesh Jain',
        mobile: '9876543210',
        email: 'balaji@example.com',
        categories: ['phones', 'accessories'],
        address: {
          line1: 'Shop 12, Main Market',
          city: 'Jodhpur',
          state: 'Rajasthan',
          pincode: '342001',
        },
        paymentTerms: 'net_15',
      })
      .expect(201);

    const vendor = created.body.data.vendor;
    expect(vendor.vendorCode).toBe('VND-001');
    expect(vendor.mobile).toBe('+919876543210');
    expect(vendor.currentBalance).toBe(0);
    expect(vendor.paymentTermsLabel).toBe('Net 15 Days');

    // Duplicate mobile rejected
    await api()
      .post('/api/v1/admin/vendors')
      .set('Authorization', adminAuth)
      .send({
        name: 'Another Vendor',
        mobile: '+919876543210',
      })
      .expect(409);

    // Search by vendor code & category filter
    const listRes = await api()
      .get('/api/v1/admin/vendors?search=VND-001&category=phones')
      .set('Authorization', adminAuth)
      .expect(200);
    expect(listRes.body.data.items).toHaveLength(1);
    expect(listRes.body.data.summary.activeVendors).toBe(1);

    // Update vendor details & balance
    const updated = await api()
      .patch(`/api/v1/admin/vendors/${vendor.id}`)
      .set('Authorization', adminAuth)
      .send({
        currentBalance: 5000,
        status: 'inactive',
        notes: 'Paused orders temporarily',
      })
      .expect(200);
    expect(updated.body.data.vendor.currentBalance).toBe(5000);
    expect(updated.body.data.vendor.status).toBe('inactive');

    // Delete vendor
    const deleted = await api()
      .delete(`/api/v1/admin/vendors/${vendor.id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(deleted.body.data.deleted).toBe(true);
    expect(deleted.body.data.vendorCode).toBe('VND-001');

    // Subsequent fetch returns 404
    await api()
      .get(`/api/v1/admin/vendors/${vendor.id}`)
      .set('Authorization', adminAuth)
      .expect(404);
  });

  it('rejects invalid pincode format', async () => {
    await api()
      .post('/api/v1/admin/vendors')
      .set('Authorization', adminAuth)
      .send({
        name: 'Bad Pincode Vendor',
        mobile: '9876543213',
        address: { pincode: '0123' },
      })
      .expect(422);
  });

  it('records partial and full vendor payments with PIN protection, exact remaining balance, and payment history', async () => {
    // Configure admin payment secret PIN
    await api()
      .patch('/api/v1/admin/settings')
      .set('Authorization', adminAuth)
      .send({ security: { vendorPaymentPin: '1234' } })
      .expect(200);

    const vendor = (
      await api()
        .post('/api/v1/admin/vendors')
        .set('Authorization', adminAuth)
        .send({ name: 'Matrabhumi Electronics', mobile: '9822601651' })
        .expect(201)
    ).body.data.vendor;

    await api()
      .patch(`/api/v1/admin/vendors/${vendor.id}`)
      .set('Authorization', adminAuth)
      .send({ currentBalance: 3700 })
      .expect(200);

    // Wrong PIN rejected (403)
    await api()
      .post(`/api/v1/admin/vendors/${vendor.id}/payments`)
      .set('Authorization', adminAuth)
      .send({ amount: 3500, mode: 'upi', paymentPin: '9999' })
      .expect(403);

    // Overpayment rejected (422)
    await api()
      .post(`/api/v1/admin/vendors/${vendor.id}/payments`)
      .set('Authorization', adminAuth)
      .send({ amount: 4000, mode: 'upi', paymentPin: '1234' })
      .expect(422);

    // Pay ₹3,500 out of ₹3,700 -> ₹200 left, auto Partially Paid (explicit noon UTC timestamp to verify same-day tie-breaker)
    const sameDayTs = '2026-12-31T12:00:00.000Z';
    const pay1 = (
      await api()
        .post(`/api/v1/admin/vendors/${vendor.id}/payments`)
        .set('Authorization', adminAuth)
        .send({
          amount: 3500,
          mode: 'upi',
          paidAt: sameDayTs,
          reference: 'UTR123456',
          note: '₹200 left for next visit',
          paymentPin: '1234',
        })
        .expect(201)
    ).body.data;
    expect(pay1.vendor.currentBalance).toBe(200);
    expect(pay1.vendor.paymentStatus).toBe('partially_paid');
    expect(pay1.vendor.totalPaid).toBe(3500);
    expect(pay1.payment).toMatchObject({
      amount: 3500,
      previousBalance: 3700,
      newBalance: 200,
      statusAfter: 'partially_paid',
      mode: 'upi',
      reference: 'UTR123456',
    });

    // Pay remaining ₹200 with identical paidAt -> ₹0 left, auto Paid, sorted FIRST (newest first)
    const pay2 = (
      await api()
        .post(`/api/v1/admin/vendors/${vendor.id}/payments`)
        .set('Authorization', adminAuth)
        .send({ amount: 200, mode: 'cash', paidAt: sameDayTs, paymentPin: '1234' })
        .expect(201)
    ).body.data;
    expect(pay2.vendor.currentBalance).toBe(0);
    expect(pay2.vendor.paymentStatus).toBe('paid');
    expect(pay2.vendor.totalPaid).toBe(3700);
    expect(pay2.vendor.payments).toHaveLength(2);
    expect(pay2.vendor.payments[0].amount).toBe(200);
    expect(pay2.vendor.payments[1].amount).toBe(3500);

    // Trying to pay again when balance is ₹0 is rejected (422)
    await api()
      .post(`/api/v1/admin/vendors/${vendor.id}/payments`)
      .set('Authorization', adminAuth)
      .send({ amount: 50, mode: 'cash', paymentPin: '1234' })
      .expect(422);
  });
});
