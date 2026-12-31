import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp, createTestCustomer, loginAsAdmin, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let adminAuth;
let customer;

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
  customer = await createTestCustomer();
});

describe('Phone Variant (RAM/ROM) presets', () => {
  it('seeds default presets on first read and exposes active labels publicly', async () => {
    const adminList = await api()
      .get('/api/v1/admin/variants')
      .set('Authorization', adminAuth)
      .expect(200);

    const labels = adminList.body.data.items.map((v) => v.label);
    expect(labels).toContain('8GB/128GB');
    expect(labels).toContain('6GB/64GB');
    expect(labels).toContain('128GB');

    const pub = await api().get('/api/v1/variants').expect(200);
    expect(pub.body.data.variants).toContain('8GB/128GB');
    expect(pub.body.data.variants).toContain('6GB/64GB');
  });

  it('supports CRUD, duplicate normalization, hide/show, and restore defaults', async () => {
    const created = await api()
      .post('/api/v1/admin/variants')
      .set('Authorization', adminAuth)
      .send({ label: '12GB / 1TB', sortOrder: 5 })
      .expect(201);

    const id = created.body.data.variant.id;
    expect(created.body.data.variant.label).toBe('12GB/1TB');

    // Duplicate ignoring case & spaces is rejected
    await api()
      .post('/api/v1/admin/variants')
      .set('Authorization', adminAuth)
      .send({ label: '12gb / 1tb' })
      .expect(409);

    // Colliding rename is rejected
    await api()
      .patch(`/api/v1/admin/variants/${id}`)
      .set('Authorization', adminAuth)
      .send({ label: '8gb/128gb' })
      .expect(409);

    // Hide from active & public lists
    await api()
      .patch(`/api/v1/admin/variants/${id}`)
      .set('Authorization', adminAuth)
      .send({ isActive: false })
      .expect(200);

    const pubAfterHide = await api().get('/api/v1/variants').expect(200);
    expect(pubAfterHide.body.data.variants).not.toContain('12GB/1TB');

    const adminAll = await api()
      .get('/api/v1/admin/variants?includeInactive=true')
      .set('Authorization', adminAuth)
      .expect(200);
    expect(adminAll.body.data.items.some((v) => v.label === '12GB/1TB' && !v.isActive)).toBe(true);

    // Delete a default preset and restore it without duplicating existing presets
    const defaultItem = adminAll.body.data.items.find((v) => v.label === '6GB/64GB');
    await api()
      .delete(`/api/v1/admin/variants/${defaultItem.id}`)
      .set('Authorization', adminAuth)
      .expect(200);

    const restored = await api()
      .post('/api/v1/admin/variants/defaults')
      .set('Authorization', adminAuth)
      .expect(200);
    expect(restored.body.data.added).toBe(1);
    expect(restored.body.data.items.some((v) => v.label === '6GB/64GB')).toBe(true);
  });

  it('auto-remembers newly used variants on refurbished listings and sales without breaking history on delete', async () => {
    const refRes = await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'OnePlus',
        model: 'OnePlus 13',
        variant: '24GB / 1TB',
        imei: '356789012345679',
        pricing: { buyInPrice: 45000 },
        status: 'qc_pending',
      })
      .expect(201);

    const unitId = refRes.body.data.unit.id;

    // Auto-saved in variants list with usageCount = 1
    let variantsRes = await api()
      .get('/api/v1/admin/variants')
      .set('Authorization', adminAuth)
      .expect(200);
    let custom = variantsRes.body.data.items.find((v) => v.label === '24GB/1TB');
    expect(custom).toBeTruthy();
    expect(custom.source).toBe('auto');
    expect(custom.usageCount).toBe(1);

    // Reusing the variant on a sale increments usageCount
    await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer._id.toString(),
        invoiceNumber: 'INV-VAR-001',
        category: 'phones',
        product: { name: 'OnePlus 13', brand: 'OnePlus', model: 'OnePlus 13', variant: '24gb/1tb' },
        pricing: { purchaseAmount: 69999 },
        payment: { method: 'Cash', status: 'Paid' },
      })
      .expect(201);

    variantsRes = await api()
      .get('/api/v1/admin/variants')
      .set('Authorization', adminAuth)
      .expect(200);
    custom = variantsRes.body.data.items.find((v) => v.label === '24GB/1TB');
    expect(custom.usageCount).toBe(2);

    // Deleting the preset does not clear the saved refurbished phone variant
    await api()
      .delete(`/api/v1/admin/variants/${custom.id}`)
      .set('Authorization', adminAuth)
      .expect(200);

    const unitAfter = await api()
      .get(`/api/v1/admin/refurbished/${unitId}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(unitAfter.body.data.unit.variant).toBe('24GB / 1TB');
  });
});
