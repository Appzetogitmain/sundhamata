import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp, createTestCustomer, loginAsAdmin, loginAsCustomer, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let adminAuth;
let customerAuth;
let customer;

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
  customer = await createTestCustomer({ mobile: '+919876543210' });
  ({ auth: customerAuth } = await loginAsCustomer(app, '+919876543210'));
});

describe('Stock & Inventory management', () => {
  it('supports summary KPIs, manual adjustments, variant sync, SKU/cost settings, and audit ledger', async () => {
    const prodRes = await api()
      .post('/api/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({
        name: 'Samsung Galaxy A55',
        category: 'phones',
        brand: 'Samsung',
        model: 'A55',
        sellingPrice: 35000,
        costPrice: 30000,
        sku: 'sm-a55-main',
        lowStockThreshold: 3,
        stockQty: 2,
        trackStock: true,
        showInApp: true,
      })
      .expect(201);
    const prodId = prodRes.body.data.product.id;
    expect(prodRes.body.data.product.sku).toBe('SM-A55-MAIN');
    expect(prodRes.body.data.product.stockStatus).toBe('low_stock');

    // Fetch single product by ID (used by /admin/products/:id/edit)
    const fetched = await api()
      .get(`/api/v1/admin/products/${prodId}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(fetched.body.data.product.id).toBe(prodId);
    expect(fetched.body.data.product.name).toBe('Samsung Galaxy A55');

    // Out-of-stock accessory
    const accRes = await api()
      .post('/api/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({
        name: 'USB-C 65W Charger',
        category: 'accessories',
        sellingPrice: 1500,
        stockQty: 0,
        lowStockThreshold: 5,
        trackStock: true,
        showInApp: true,
      })
      .expect(201);
    const accId = accRes.body.data.product.id;

    // Summary reflects 1 low stock, 1 out of stock, 2 total units
    const summary1 = (await api().get('/api/v1/admin/inventory/summary').set('Authorization', adminAuth).expect(200)).body.data;
    expect(summary1.totalSkus).toBe(2);
    expect(summary1.totalUnits).toBe(2);
    expect(summary1.lowStockCount).toBe(1);
    expect(summary1.outOfStockCount).toBe(1);
    expect(summary1.inventoryRetailValue).toBe(70000);
    expect(summary1.inventoryCostValue).toBe(60000);

    // Restock charger with purchase_in + cost price
    const restock = (
      await api()
        .post(`/api/v1/admin/inventory/${accId}/adjust`)
        .set('Authorization', adminAuth)
        .send({ type: 'purchase_in', qty: 10, unitCost: 900, reason: 'Vendor bill #44' })
        .expect(200)
    ).body.data;
    expect(restock.item.totalStock).toBe(10);
    expect(restock.item.unitCostPrice).toBe(900);
    expect(restock.item.stockStatus).toBe('in_stock');
    expect(restock.movement.delta).toBe(10);

    // Damage write-off deducts stock
    const dmg = (
      await api()
        .post(`/api/v1/admin/inventory/${accId}/adjust`)
        .set('Authorization', adminAuth)
        .send({ type: 'damage_out', qty: 2, reason: 'Damaged box' })
        .expect(200)
    ).body.data;
    expect(dmg.item.totalStock).toBe(8);

    // Cannot deduct more than available
    await api()
      .post(`/api/v1/admin/inventory/${accId}/adjust`)
      .set('Authorization', adminAuth)
      .send({ type: 'adjustment_out', qty: 20 })
      .expect(422);

    // Physical count 'set' updates to exact number
    const setRes = (
      await api()
        .post(`/api/v1/admin/inventory/${accId}/adjust`)
        .set('Authorization', adminAuth)
        .send({ type: 'set', qty: 6, reason: 'Monthly shelf audit' })
        .expect(200)
    ).body.data;
    expect(setRes.item.totalStock).toBe(6);
    expect(setRes.movement.type).toBe('adjustment_out');
    expect(setRes.movement.delta).toBe(-2);

    // Update settings inline
    const updated = (
      await api()
        .patch(`/api/v1/admin/inventory/${accId}/settings`)
        .set('Authorization', adminAuth)
        .send({ sku: 'chg-65w', lowStockThreshold: 6 })
        .expect(200)
    ).body.data.item;
    expect(updated.sku).toBe('CHG-65W');
    expect(updated.stockStatus).toBe('low_stock');

    // Out of stock list filter works; low_stock returns both items
    const lowList = (
      await api().get('/api/v1/admin/inventory?stockStatus=low_stock').set('Authorization', adminAuth).expect(200)
    ).body.data.items;
    expect(lowList.map((i) => i.id).sort()).toEqual([accId, prodId].sort());

    // Variant-level stock syncs back to Product.stockQty
    const varProd = (
      await api()
        .post('/api/v1/admin/products')
        .set('Authorization', adminAuth)
        .send({
          name: 'iPhone 16',
          category: 'phones',
          sellingPrice: 79900,
          trackStock: true,
          variantPricing: [
            { variant: '128GB', color: 'Black', price: 79900, stockQty: 2 },
            { variant: '256GB', color: 'White', price: 89900, stockQty: 3 },
          ],
        })
        .expect(201)
    ).body.data.product;
    const varAdj = (
      await api()
        .post(`/api/v1/admin/inventory/${varProd.id}/adjust`)
        .set('Authorization', adminAuth)
        .send({ type: 'purchase_in', qty: 4, variant: '128GB', color: 'Black' })
        .expect(200)
    ).body.data;
    expect(varAdj.item.totalStock).toBe(9);
    expect(varAdj.item.stockQty).toBe(9);
  });

  it('deducts stock on direct sale bills, restores on cancel/delete, clamps at 0 with warnings, and avoids double deduction for online orders', async () => {
    const accRes = await api()
      .post('/api/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({
        name: 'boAt Airdopes 141',
        category: 'accessories',
        brand: 'boAt',
        model: 'Airdopes 141',
        sellingPrice: 1200,
        stockQty: 5,
        lowStockThreshold: 2,
        trackStock: true,
        showInApp: true,
      })
      .expect(201);
    const accId = accRes.body.data.product.id;

    // 1. Direct sale bill of qty 3 -> stock 5 -> 2 (low stock warning)
    const sale1 = (
      await api()
        .post('/api/v1/admin/purchases')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer._id.toString(),
          invoiceNumber: 'INV-STK-001',
          items: [
            {
              category: 'accessories',
              product: { name: 'boAt Airdopes 141', brand: 'boAt', quantity: 3 },
              price: 3600,
              warranty: { duration: 12, unit: 'months' },
            },
          ],
          payment: { method: 'Cash', status: 'Paid' },
          pricing: { discount: 0 },
        })
        .expect(201)
    ).body.data;
    expect(sale1.stockWarnings.length).toBe(1);

    let inv = (await api().get('/api/v1/admin/inventory').set('Authorization', adminAuth).expect(200)).body.data.items;
    expect(inv.find((i) => i.id === accId).totalStock).toBe(2);

    // 2. Cancel sale -> stock restored back to 5 (2 -> 5)
    await api()
      .post(`/api/v1/admin/purchases/${sale1.purchase.id}/cancel`)
      .set('Authorization', adminAuth)
      .send({ reason: 'Customer returned' })
      .expect(200);
    inv = (await api().get('/api/v1/admin/inventory').set('Authorization', adminAuth).expect(200)).body.data.items;
    expect(inv.find((i) => i.id === accId).totalStock).toBe(5);

    // Deleting an already-cancelled bill must NOT double-restore stock
    await api()
      .delete(`/api/v1/admin/purchases/${sale1.purchase.id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    inv = (await api().get('/api/v1/admin/inventory').set('Authorization', adminAuth).expect(200)).body.data.items;
    expect(inv.find((i) => i.id === accId).totalStock).toBe(5);

    // 3. Another direct sale bill (qty 2) -> stock 5 -> 3; then delete bill directly -> stock restored to 5
    const sale2 = (
      await api()
        .post('/api/v1/admin/purchases')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer._id.toString(),
          invoiceNumber: 'INV-STK-002',
          items: [
            {
              category: 'accessories',
              product: { name: 'boAt Airdopes 141', brand: 'boAt', quantity: 2 },
              price: 2400,
              warranty: { duration: 12, unit: 'months' },
            },
          ],
          payment: { method: 'UPI', status: 'Paid' },
          pricing: { discount: 0 },
        })
        .expect(201)
    ).body.data;
    inv = (await api().get('/api/v1/admin/inventory').set('Authorization', adminAuth).expect(200)).body.data.items;
    expect(inv.find((i) => i.id === accId).totalStock).toBe(3);

    await api().delete(`/api/v1/admin/purchases/${sale2.purchase.id}`).set('Authorization', adminAuth).expect(200);
    inv = (await api().get('/api/v1/admin/inventory').set('Authorization', adminAuth).expect(200)).body.data.items;
    expect(inv.find((i) => i.id === accId).totalStock).toBe(5);

    // 4. Online order deducts 2 (5 -> 3) and logs online_order_out; billing that order must NOT double-deduct
    await api()
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'product', refId: accId, qty: 2 })
      .expect(201);
    const ord = (
      await api()
        .post('/api/v1/customer/orders')
        .set('Authorization', customerAuth)
        .send({
          fulfillment: 'delivery',
          paymentMethod: 'cod',
          shippingAddress: {
            name: 'Test Customer',
            mobile: '9876543210',
            addressLine: '12 Main Road',
            city: 'Ahmedabad',
            pincode: '382405',
          },
        })
        .expect(201)
    ).body.data.order;
    inv = (await api().get('/api/v1/admin/inventory').set('Authorization', adminAuth).expect(200)).body.data.items;
    expect(inv.find((i) => i.id === accId).totalStock).toBe(3);

    await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send({
        customerId: customer._id.toString(),
        invoiceNumber: 'INV-ORD-001',
        items: [
          {
            category: 'accessories',
            product: { name: 'boAt Airdopes 141', brand: 'boAt', quantity: 2 },
            price: 2400,
          },
        ],
        payment: { method: 'Cash', status: 'Paid' },
        pricing: { discount: 0 },
        onlineOrderId: ord.id,
      })
      .expect(201);
    // Stock must STILL be 3 (no double deduction)
    inv = (await api().get('/api/v1/admin/inventory').set('Authorization', adminAuth).expect(200)).body.data.items;
    expect(inv.find((i) => i.id === accId).totalStock).toBe(3);

    // 5. Direct sale exceeding remaining stock (qty 5 when stock is 3) clamps at 0 & emits warning
    const saleShort = (
      await api()
        .post('/api/v1/admin/purchases')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer._id.toString(),
          invoiceNumber: 'INV-STK-SHORT',
          items: [
            {
              category: 'accessories',
              product: { name: 'boAt Airdopes 141', brand: 'boAt', quantity: 5 },
              price: 6000,
            },
          ],
          payment: { method: 'Cash', status: 'Paid' },
          pricing: { discount: 0 },
        })
        .expect(201)
    ).body.data;
    expect(saleShort.stockWarnings.some((w) => w.includes('2 units short'))).toBe(true);
    inv = (await api().get('/api/v1/admin/inventory').set('Authorization', adminAuth).expect(200)).body.data.items;
    expect(inv.find((i) => i.id === accId).totalStock).toBe(0);

    // Audit ledger contains all movements (sale_out, sale_cancel_in, online_order_out)
    const ledger = (
      await api().get(`/api/v1/admin/inventory/movements?productId=${accId}`).set('Authorization', adminAuth).expect(200)
    ).body.data.items;
    const types = ledger.map((m) => m.type);
    expect(types).toContain('sale_out');
    expect(types).toContain('sale_cancel_in');
    expect(types).toContain('online_order_out');
  });
});
