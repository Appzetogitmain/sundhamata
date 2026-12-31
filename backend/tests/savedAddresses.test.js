import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { Customer } from '../src/models/index.js';
import { buildApp, createTestCustomer, loginAsCustomer, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let auth1;
let auth2;
let cust1;

beforeEach(async () => {
  cust1 = await createTestCustomer({ address: '12 Old Road', city: 'Jaipur', pincode: '302017' });
  await createTestCustomer({ name: 'Other Buyer', mobile: '+919823456789' });
  ({ auth: auth1 } = await loginAsCustomer(app, '+919876543210'));
  ({ auth: auth2 } = await loginAsCustomer(app, '+919823456789'));
});

describe('Saved delivery addresses', () => {
  it('hydrates legacy profile address, supports CRUD, default promotion, and customer isolation', async () => {
    const initial = await api().get('/api/v1/customer/addresses').set('Authorization', auth1).expect(200);
    expect(initial.body.data.items).toHaveLength(1);
    expect(initial.body.data.items[0]).toMatchObject({
      label: 'Home',
      addressLine: '12 Old Road',
      city: 'Jaipur',
      pincode: '302017',
      isDefault: true,
    });
    const homeId = initial.body.data.items[0].id;

    // Add second address & set as default
    const added = await api()
      .post('/api/v1/customer/addresses')
      .set('Authorization', auth1)
      .send({
        label: 'Work',
        name: 'Rohit Office',
        mobile: '9876543210',
        addressLine: '405 Tech Park',
        city: 'Ahmedabad',
        state: 'Gujarat',
        pincode: '382405',
        isDefault: true,
      })
      .expect(201);
    expect(added.body.data.items).toHaveLength(2);
    const work = added.body.data.items.find((a) => a.label === 'Work');
    expect(work.isDefault).toBe(true);

    // Synced back to Customer.address/city/pincode
    const fresh = await Customer.findById(cust1._id).lean();
    expect(fresh.city).toBe('Ahmedabad');
    expect(fresh.pincode).toBe('382405');

    // Other customer cannot modify or delete cust1's address
    await api()
      .patch(`/api/v1/customer/addresses/${work.id}`)
      .set('Authorization', auth2)
      .send({ label: 'Other' })
      .expect(404);
    await api()
      .delete(`/api/v1/customer/addresses/${work.id}`)
      .set('Authorization', auth2)
      .expect(404);

    // Edit home address
    await api()
      .patch(`/api/v1/customer/addresses/${homeId}`)
      .set('Authorization', auth1)
      .send({ addressLine: '14 New Road' })
      .expect(200);

    // Deleting default promotes Home back to default
    const afterDel = await api()
      .delete(`/api/v1/customer/addresses/${work.id}`)
      .set('Authorization', auth1)
      .expect(200);
    expect(afterDel.body.data.items).toHaveLength(1);
    expect(afterDel.body.data.items[0]).toMatchObject({
      id: homeId,
      addressLine: '14 New Road',
      isDefault: true,
    });
  });
});
