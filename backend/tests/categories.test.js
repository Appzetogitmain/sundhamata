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

describe('Category Architecture (Header -> Brand -> Model)', () => {
  it('seeds starter brands under Mobile, Laptop, and Accessories and serves active tree publicly', async () => {
    const res = await api()
      .get('/api/v1/admin/categories/tree?includeInactive=true')
      .set('Authorization', adminAuth)
      .expect(200);

    const cats = res.body.data.categories;
    expect(cats.map((c) => c.key)).toEqual(['mobile', 'laptop', 'accessories']);
    const mobile = cats.find((c) => c.key === 'mobile');
    expect(mobile.brands.map((b) => b.name)).toContain('Motorola');
    const laptop = cats.find((c) => c.key === 'laptop');
    expect(laptop.brands.map((b) => b.name)).toContain('HP');
    const accessories = cats.find((c) => c.key === 'accessories');
    expect(accessories.brands.map((b) => b.name)).toContain('boAt');

    // Public tree works without auth
    const pub = await api().get('/api/v1/categories/tree?category=mobile').expect(200);
    expect(pub.body.data.categories[0].key).toBe('mobile');
    expect(pub.body.data.categories[0].brands.some((b) => b.name === 'Motorola')).toBe(true);
  });

  it('supports Brand/Model CRUD, bulk add, cross-category same brand, delete guard, cascade, and hide/show', async () => {
    // Allow same brand name under different header category (already exists under mobile)
    const brandDup = await api()
      .post('/api/v1/admin/categories/brands')
      .set('Authorization', adminAuth)
      .send({ category: 'mobile', name: 'motorola' })
      .expect(409);
    expect(brandDup.status).toBe(409);

    const customBrandRes = await api()
      .post('/api/v1/admin/categories/brands')
      .set('Authorization', adminAuth)
      .send({ category: 'laptop', name: 'MSI' })
      .expect(201);
    const msiId = customBrandRes.body.data.brand.id;

    // Single model create
    const m1 = await api()
      .post('/api/v1/admin/categories/models')
      .set('Authorization', adminAuth)
      .send({ brandId: msiId, name: 'GF63 Thin', hsn: '8471', defaultWarrantyMonths: 12 })
      .expect(201);
    expect(m1.body.data.model.name).toBe('GF63 Thin');

    // Duplicate model under same brand rejected
    await api()
      .post('/api/v1/admin/categories/models')
      .set('Authorization', adminAuth)
      .send({ brandId: msiId, name: 'gf63 thin' })
      .expect(409);

    // Bulk add skips duplicate
    const bulk = await api()
      .post('/api/v1/admin/categories/models')
      .set('Authorization', adminAuth)
      .send({ brandId: msiId, names: ['GF63 Thin', 'Cyborg 15', 'Katana 17'] })
      .expect(201);
    expect(bulk.body.data.added).toBe(2);
    expect(bulk.body.data.skipped).toBe(1);

    // Delete brand blocked without cascade when models exist
    await api()
      .delete(`/api/v1/admin/categories/brands/${msiId}`)
      .set('Authorization', adminAuth)
      .expect(409);

    // Hide model removes it from public tree
    await api()
      .patch(`/api/v1/admin/categories/models/${m1.body.data.model.id}`)
      .set('Authorization', adminAuth)
      .send({ isActive: false })
      .expect(200);
    const pubLaptop = await api().get('/api/v1/categories/tree?category=laptop').expect(200);
    const msiPub = pubLaptop.body.data.categories[0].brands.find((b) => b.name === 'MSI');
    expect(msiPub.models.map((m) => m.name)).not.toContain('GF63 Thin');
    expect(msiPub.models.map((m) => m.name)).toContain('Cyborg 15');

    // Cascade delete removes brand and models
    const del = await api()
      .delete(`/api/v1/admin/categories/brands/${msiId}?cascade=true`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(del.body.data.deletedModels).toBe(3);

    // Seed defaults reports 0 added when all defaults exist
    const seeded = await api()
      .post('/api/v1/admin/categories/seed-defaults')
      .set('Authorization', adminAuth)
      .expect(200);
    expect(seeded.body.data.added).toBe(0);
  });

  it('supports laptop sales and auto-remembers brand/model across Mobile & Laptop without breaking history', async () => {
    // Laptop sale works
    await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer._id.toString(),
        invoiceNumber: 'INV-LAP-001',
        category: 'laptop',
        product: { name: 'HP Pavilion 15', brand: 'HP', model: 'Pavilion 15', variant: '16GB/512GB' },
        pricing: { purchaseAmount: 55000 },
        payment: { method: 'Card', status: 'Paid' },
      })
      .expect(201);

    // Refurbished mobile phone auto-remembers Motorola -> G45
    const refRes = await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'Motorola',
        model: 'G45',
        variant: '8GB/128GB',
        imei: '356789012345680',
        pricing: { buyInPrice: 9000 },
        status: 'qc_pending',
      })
      .expect(201);

    const tree = await api()
      .get('/api/v1/admin/categories/tree?includeInactive=true')
      .set('Authorization', adminAuth)
      .expect(200);

    const mobileCat = tree.body.data.categories.find((c) => c.key === 'mobile');
    const moto = mobileCat.brands.find((b) => b.name === 'Motorola');
    expect(moto.models.some((m) => m.name === 'G45')).toBe(true);

    const laptopCat = tree.body.data.categories.find((c) => c.key === 'laptop');
    const hp = laptopCat.brands.find((b) => b.name === 'HP');
    expect(hp.models.some((m) => m.name === 'Pavilion 15')).toBe(true);

    // Deleting model G45 does not affect the refurbished phone record
    const g45 = moto.models.find((m) => m.name === 'G45');
    await api()
      .delete(`/api/v1/admin/categories/models/${g45.id}`)
      .set('Authorization', adminAuth)
      .expect(200);

    const unitAfter = await api()
      .get(`/api/v1/admin/refurbished/${refRes.body.data.unit.id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(unitAfter.body.data.unit.brand).toBe('Motorola');
    expect(unitAfter.body.data.unit.model).toBe('G45');
  });

  it('auto-links Product records to brandId/modelId and filters assigned vs unassigned products', async () => {
    const created = await api()
      .post('/api/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({ name: 'Motorola G45 5G', category: 'phones', brand: 'motorola', model: 'g45' })
      .expect(201);

    const p = created.body.data.product;
    expect(p.headerCategory).toBe('mobile');
    expect(p.brand).toBe('Motorola');
    expect(p.model).toBe('g45');
    expect(p.brandId).toBeTruthy();
    expect(p.modelId).toBeTruthy();

    await api()
      .post('/api/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({ name: 'Unlinked Accessory', category: 'accessories' })
      .expect(201);

    const assignedRes = await api()
      .get('/api/v1/admin/products?assigned=assigned')
      .set('Authorization', adminAuth)
      .expect(200);
    expect(assignedRes.body.data.items.map((x) => x.name)).toContain('Motorola G45 5G');
    expect(assignedRes.body.data.items.map((x) => x.name)).not.toContain('Unlinked Accessory');

    const unassignedRes = await api()
      .get('/api/v1/admin/products?assigned=unassigned')
      .set('Authorization', adminAuth)
      .expect(200);
    expect(unassignedRes.body.data.items.map((x) => x.name)).toContain('Unlinked Accessory');
    expect(unassignedRes.body.data.items.map((x) => x.name)).not.toContain('Motorola G45 5G');
  });
});
