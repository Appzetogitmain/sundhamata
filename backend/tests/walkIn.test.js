import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Customer } from '../src/models/index.js';
import { buildApp, createTestCustomer, loginAsAdmin, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let adminAuth;

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
});

describe('Public walk-in customer form (/public/walk-in)', () => {
  it('records a new walk-in customer with source walk_in and filters them in admin', async () => {
    const existing = await createTestCustomer({ name: 'Riya Patel', mobile: '+919876543210' });

    const res = await api()
      .post('/api/v1/public/walk-in')
      .send({ name: 'Amit Shah', mobile: '9825012345' })
      .expect(200);

    // Generic response returns no PII or customer identifiers
    expect(res.body.data).toEqual({});
    expect(res.body.message).toMatch(/thank you/i);

    const walkInDoc = await Customer.findOne({ mobile: '+919825012345' }).lean();
    expect(walkInDoc).toBeTruthy();
    expect(walkInDoc.name).toBe('Amit Shah');
    expect(walkInDoc.registrationSource).toBe('walk_in');
    expect(walkInDoc.mobileVerifiedAt).toBeNull();
    expect(walkInDoc.customerCode).toMatch(/^CUS\d{5}$/);

    // Admin can filter specifically by source=walk_in
    const listRes = await api()
      .get('/api/v1/admin/customers')
      .query({ source: 'walk_in' })
      .set('Authorization', adminAuth)
      .expect(200);

    expect(listRes.body.data.items).toHaveLength(1);
    expect(listRes.body.data.items[0].mobile).toBe('+919825012345');
    expect(listRes.body.data.items[0].registrationSource).toBe('walk_in');
    expect(listRes.body.data.items.some((c) => c.id === existing._id.toString())).toBe(false);
  });

  it('never overwrites an existing customer and returns the same generic response', async () => {
    const existing = await createTestCustomer({
      name: 'Original Name',
      mobile: '+919876543210',
      email: 'real@example.com',
    });
    await Customer.updateOne({ _id: existing._id }, { $set: { loyaltyPoints: 250 } });

    const res = await api()
      .post('/api/v1/public/walk-in')
      .send({ name: 'Different Name', mobile: '9876543210' })
      .expect(200);

    expect(res.body.data).toEqual({});
    expect(res.body.message).toMatch(/thank you/i);

    const after = await Customer.findOne({ mobile: '+919876543210' }).lean();
    expect(after.name).toBe('Original Name');
    expect(after.email).toBe('real@example.com');
    expect(after.registrationSource).toBe(existing.registrationSource);
    expect(after.loyaltyPoints).toBe(250);
  });

  it('ignores honeypot submissions, validates inputs, and exposes no public GET endpoint', async () => {
    await api()
      .post('/api/v1/public/walk-in')
      .send({ name: 'Bot User', mobile: '9825099999', website: 'http://spam.example' })
      .expect(200);
    expect(await Customer.exists({ mobile: '+919825099999' })).toBeFalsy();

    // Invalid phone / extra unexpected fields rejected
    await api()
      .post('/api/v1/public/walk-in')
      .send({ name: 'Test User', mobile: '12345' })
      .expect(422);

    await api()
      .post('/api/v1/public/walk-in')
      .send({ name: 'Test User', mobile: '9825011111', isActive: false })
      .expect(422);

    // No public read endpoint
    await api().get('/api/v1/public/walk-in').expect(404);
  });
});
