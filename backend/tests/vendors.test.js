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
});
