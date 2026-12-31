import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp, createTestCustomer, loginAsAdmin, loginAsCustomer, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

const ALL_CHECKS_PASS = Object.fromEntries(
  ['screen', 'battery', 'camera', 'speakerMic', 'biometrics', 'chargingPort', 'networkSim', 'body'].map((k) => [
    k,
    { status: 'pass' },
  ])
);

let adminAuth;
let customerAuth;
let customer;

beforeEach(async () => {
  ({ auth: adminAuth } = await loginAsAdmin(app));
  customer = await createTestCustomer({ loyaltyPoints: 1000 });
  ({ auth: customerAuth } = await loginAsCustomer(app, '+919876543210'));
});

describe('Single-vendor e-commerce flow', () => {
  it('exposes only published products and in-stock QC-passed refurbished units without leaking private fields', async () => {
    // Hidden product (showInApp: false) must not appear
    const hidden = await api()
      .post('/api/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({ name: 'Internal Counter Item', category: 'phones', sellingPrice: 10000, showInApp: false })
      .expect(201);
    const hiddenId = hidden.body.data.product.id;

    // Published product with MRP -> discountPercent computed
    const live = await api()
      .post('/api/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({
        name: 'Motorola G45 5G',
        category: 'phones',
        brand: 'Motorola',
        model: 'G45',
        sellingPrice: 10999,
        mrp: 14999,
        stockQty: 3,
        showInApp: true,
        isFeatured: true,
      })
      .expect(201);
    const liveId = live.body.data.product.id;

    const list = await api().get('/api/v1/catalog/products?category=phones').expect(200);
    expect(list.body.data.items.map((p) => p.id)).toEqual([liveId]);
    expect(list.body.data.items[0].discountPercent).toBe(27);
    await api().get(`/api/v1/catalog/products/${hiddenId}`).expect(404);

    // Create refurbished unit (qc_pending -> not public yet)
    const refCreate = await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'Apple',
        model: 'iPhone 13',
        variant: '128GB',
        color: 'Blue',
        imei: '356789012345681',
        grade: 'A',
        batteryHealth: 91,
        warrantyMonths: 6,
        accessories: ['Charger'],
        source: { type: 'customer_buyback', sellerName: 'Secret Seller', sellerMobile: '+919999988888' },
        pricing: { buyInPrice: 22000, sellingPrice: 32999, mrp: 59900 },
        status: 'qc_pending',
      })
      .expect(201);
    const refId = refCreate.body.data.unit.id;

    expect((await api().get('/api/v1/catalog/refurbished').expect(200)).body.data.items).toHaveLength(0);

    // Pass all 8 QC checks & move to in_stock -> now visible, private fields stripped!
    await api()
      .patch(`/api/v1/admin/refurbished/${refId}`)
      .set('Authorization', adminAuth)
      .send({ checklist: ALL_CHECKS_PASS, status: 'in_stock' })
      .expect(200);

    const refList = await api().get('/api/v1/catalog/refurbished').expect(200);
    expect(refList.body.data.items).toHaveLength(1);
    const pubRef = refList.body.data.items[0];
    expect(pubRef.discountPercent).toBe(45);
    expect(pubRef.imei).toBeUndefined();
    expect(pubRef.buyInPrice).toBeUndefined();
    expect(pubRef.pricing).toBeUndefined();
    expect(pubRef.source).toBeUndefined();
    expect(pubRef.passedChecks).toBe(8);
  });

  it('handles wishlist, cart limits, atomic order reservation, cancel restock, and GST bill conversion', async () => {
    // Seed 1 live product (stock 2) and 1 in-stock refurbished unit
    const prodRes = await api()
      .post('/api/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({
        name: 'boAt Airdopes 141',
        category: 'accessories',
        brand: 'boAt',
        model: 'Airdopes 141',
        sellingPrice: 1200,
        mrp: 4490,
        stockQty: 2,
        showInApp: true,
      })
      .expect(201);
    const prodId = prodRes.body.data.product.id;

    const refRes = await api()
      .post('/api/v1/admin/refurbished')
      .set('Authorization', adminAuth)
      .send({
        brand: 'Samsung',
        model: 'Galaxy S23',
        variant: '8GB/128GB',
        imei: '356789012345682',
        grade: 'A',
        pricing: { buyInPrice: 28000, sellingPrice: 38000, mrp: 74999 },
        status: 'qc_pending',
      })
      .expect(201);
    const refId = refRes.body.data.unit.id;
    await api()
      .patch(`/api/v1/admin/refurbished/${refId}`)
      .set('Authorization', adminAuth)
      .send({ checklist: ALL_CHECKS_PASS, status: 'in_stock' })
      .expect(200);

    // Wishlist add & list
    const wish = await api()
      .post('/api/v1/customer/wishlist')
      .set('Authorization', customerAuth)
      .send({ itemType: 'refurbished', refId })
      .expect(201);
    expect(wish.body.data.items).toHaveLength(1);

    // Cart: add product (qty 2) + refurbished (qty 1)
    let cart = await api()
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'product', refId: prodId, qty: 2 })
      .expect(201);
    expect(cart.body.data.subtotal).toBe(2400);

    // Exceeding stock fails
    await api()
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'product', refId: prodId, qty: 1 })
      .expect(422);

    cart = await api()
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'refurbished', refId, qty: 1 })
      .expect(201);
    expect(cart.body.data.subtotal).toBe(40400);

    // Refurbished qty > 1 rejected
    const refCartItem = cart.body.data.items.find((i) => i.itemType === 'refurbished');
    await api()
      .patch(`/api/v1/customer/cart/items/${refCartItem.id}`)
      .set('Authorization', customerAuth)
      .send({ qty: 2 })
      .expect(422);

    // Give customer 500 points via admin adjust so points redemption works
    await api()
      .post('/api/v1/admin/loyalty/adjust')
      .set('Authorization', adminAuth)
      .send({ customerId: customer._id.toString(), type: 'add', points: 500, reason: 'Test points' })
      .expect(201);

    // Place order ORD-001 (redeeming 500 pts)
    const ordRes = await api()
      .post('/api/v1/customer/orders')
      .set('Authorization', customerAuth)
      .send({
        fulfillment: 'delivery',
        shippingAddress: {
          name: 'Test Customer',
          mobile: '9876543210',
          addressLine: '12 Main Road',
          city: 'Ahmedabad',
          pincode: '382405',
        },
        paymentMethod: 'cod',
        pointsToRedeem: 500,
      })
      .expect(201);

    const ord = ordRes.body.data.order;
    expect(ord.orderCode).toBe('ORD-001');
    expect(ord.pricing.subtotal).toBe(40400);
    expect(ord.pricing.loyaltyDiscount).toBe(500);
    expect(ord.pricing.finalAmount).toBe(39900);

    // Product stock dropped to 0 & Refurbished is now reserved (hidden from public storefront!)
    expect((await api().get('/api/v1/catalog/refurbished').expect(200)).body.data.items).toHaveLength(0);
    const prodAfterOrder = (await api().get(`/api/v1/catalog/products/${prodId}`).expect(200)).body.data.product;
    expect(prodAfterOrder.stockQty).toBe(0);
    expect(prodAfterOrder.inStock).toBe(false);

    // Cancel order restores stock, un-reserves refurbished unit, and refunds 500 pts
    const cancelled = await api()
      .post(`/api/v1/customer/orders/${ord.id}/cancel`)
      .set('Authorization', customerAuth)
      .send({ reason: 'Changed mind' })
      .expect(200);
    expect(cancelled.body.data.order.status).toBe('cancelled');
    expect((await api().get('/api/v1/catalog/refurbished').expect(200)).body.data.items).toHaveLength(1);
    expect((await api().get(`/api/v1/catalog/products/${prodId}`).expect(200)).body.data.product.stockQty).toBe(2);

    // Re-order refurbished unit and convert to real GST Purchase bill
    await api()
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'refurbished', refId, qty: 1 })
      .expect(201);

    // Preview returns 10% pickup advance breakdown
    const previewRes = await api()
      .post('/api/v1/customer/orders/preview')
      .set('Authorization', customerAuth)
      .send({})
      .expect(200);
    expect(previewRes.body.data.pickupAdvance).toEqual({
      percent: 10,
      amount: 3800,
      balanceDueAtStore: 34200,
    });

    const tomorrowIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(Date.now() + 86_400_000)
    );
    const yesterdayIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(Date.now() - 86_400_000)
    );

    // Store pickup without confirming 10% advance or pickupDate is rejected (422)
    await api()
      .post('/api/v1/customer/orders')
      .set('Authorization', customerAuth)
      .send({ fulfillment: 'pickup', paymentMethod: 'online' })
      .expect(422);

    await api()
      .post('/api/v1/customer/orders')
      .set('Authorization', customerAuth)
      .send({ fulfillment: 'pickup', paymentMethod: 'online', advanceAcknowledged: true })
      .expect(422);

    await api()
      .post('/api/v1/customer/orders')
      .set('Authorization', customerAuth)
      .send({ fulfillment: 'pickup', paymentMethod: 'online', advanceAcknowledged: true, pickupDate: yesterdayIST })
      .expect(422);

    const ord2 = (
      await api()
        .post('/api/v1/customer/orders')
        .set('Authorization', customerAuth)
        .send({
          fulfillment: 'pickup',
          paymentMethod: 'online',
          pickupDate: tomorrowIST,
          advanceAcknowledged: true,
          advanceReference: 'UPI123456789',
        })
        .expect(201)
    ).body.data.order;
    expect(ord2.orderCode).toBe('ORD-002');
    expect(ord2.pickupDate).toBe(tomorrowIST);
    expect(ord2.payment.method).toBe('online');
    expect(ord2.payment.advancePercent).toBe(10);
    expect(ord2.payment.advanceAmount).toBe(3800);
    expect(ord2.payment.balanceDueAtStore).toBe(34200);
    expect(ord2.payment.advanceStatus).toBe('pending');
    expect(ord2.payment.advanceReference).toBe('UPI123456789');

    // When Razorpay is not configured, delivery orders cannot use online payment (503)
    await api()
      .post('/api/v1/customer/orders')
      .set('Authorization', customerAuth)
      .send({
        fulfillment: 'delivery',
        paymentMethod: 'online',
        shippingAddress: {
          name: 'Test Customer',
          mobile: '9876543210',
          addressLine: '12 Main Road',
          city: 'Ahmedabad',
          pincode: '382405',
        },
      })
      .expect(503);

    // Admin filter by fulfillment=pickup returns ORD-002
    const pickupList = await api()
      .get('/api/v1/admin/orders?fulfillment=pickup')
      .set('Authorization', adminAuth)
      .expect(200);
    expect(pickupList.body.data.items.map((o) => o.orderCode)).toEqual(['ORD-002']);
    expect(pickupList.body.data.items[0].pickupDate).toBe(tomorrowIST);

    // Admin marks 10% advance as paid -> payment status becomes partially_paid & history logs verification
    const advPaid = (
      await api()
        .patch(`/api/v1/admin/orders/${ord2.id}/status`)
        .set('Authorization', adminAuth)
        .send({ status: 'placed', advanceStatus: 'paid', note: '10% pickup advance received' })
        .expect(200)
    ).body.data.order;
    expect(advPaid.payment.advanceStatus).toBe('paid');
    expect(advPaid.payment.advancePaidAt).toBeTruthy();
    expect(advPaid.payment.status).toBe('partially_paid');
    expect(advPaid.statusHistory.some((h) => h.note === '10% pickup advance received')).toBe(true);

    // Admin advances pickup order through confirmed -> ready_for_pickup
    const ready = (
      await api()
        .patch(`/api/v1/admin/orders/${ord2.id}/status`)
        .set('Authorization', adminAuth)
        .send({ status: 'ready_for_pickup', note: 'Ready at counter' })
        .expect(200)
    ).body.data.order;
    expect(ready.status).toBe('ready_for_pickup');

    // Marking Delivered before generating the GST sales bill is rejected (409)
    await api()
      .patch(`/api/v1/admin/orders/${ord2.id}/status`)
      .set('Authorization', adminAuth)
      .send({ status: 'delivered' })
      .expect(409);

    const billed = (
      await api()
        .post(`/api/v1/admin/orders/${ord2.id}/bill`)
        .set('Authorization', adminAuth)
        .send({ invoiceNumber: 'SM-ECOM-001', paymentMethod: 'UPI' })
        .expect(201)
    ).body.data.order;
    expect(billed.status).toBe('delivered');
    expect(billed.billing.invoiceNumber).toBe('SM-ECOM-001');
    expect(billed.payment.status).toBe('paid');
    expect(billed.payment.advanceStatus).toBe('paid');
    expect(billed.payment.balanceDueAtStore).toBe(0);

    // Sale bill stores the Store Pickup snapshot for invoice display
    const saleRes = await api()
      .get(`/api/v1/admin/purchases/${billed.billing.purchaseId}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(saleRes.body.data.purchase.onlineOrder).toEqual({
      orderId: ord2.id,
      orderCode: 'ORD-002',
      fulfillment: 'pickup',
      pickupDate: tomorrowIST,
      advancePercent: 10,
      advanceAmount: 3800,
    });

    // Refurbished unit is now marked sold with linked bill
    const unitAfterBill = (
      await api().get(`/api/v1/admin/refurbished/${refId}`).set('Authorization', adminAuth).expect(200)
    ).body.data.unit;
    expect(unitAfterBill.status).toBe('sold');
    expect(unitAfterBill.sale.invoiceNumber).toBe('SM-ECOM-001');

    // Cancelling a pickup order after 10% advance is paid marks both advance and payment refunded
    // and refunds redeemed loyalty points
    await api()
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'product', refId: prodId, qty: 1 })
      .expect(201);
    const ord3 = (
      await api()
        .post('/api/v1/customer/orders')
        .set('Authorization', customerAuth)
        .send({
          fulfillment: 'pickup',
          paymentMethod: 'online',
          pickupDate: tomorrowIST,
          advanceAcknowledged: true,
          pointsToRedeem: 500,
        })
        .expect(201)
    ).body.data.order;
    expect(ord3.payment.advanceAmount).toBe(70);
    expect(ord3.payment.balanceDueAtStore).toBe(630);
    await api()
      .patch(`/api/v1/admin/orders/${ord3.id}/status`)
      .set('Authorization', adminAuth)
      .send({ status: 'confirmed', advanceStatus: 'paid' })
      .expect(200);
    const ord3Cancelled = (
      await api()
        .post(`/api/v1/customer/orders/${ord3.id}/cancel`)
        .set('Authorization', customerAuth)
        .send({ reason: 'Changed pickup plans' })
        .expect(200)
    ).body.data.order;
    expect(ord3Cancelled.status).toBe('cancelled');
    expect(ord3Cancelled.payment.advanceStatus).toBe('refunded');
    expect(ord3Cancelled.payment.status).toBe('refunded');
    expect(ord3Cancelled.loyalty.pointsRefunded).toBe(500);

    // Billing a Store Pickup order via Add Sale (POST /admin/purchases with onlineOrderId)
    // carries over redeemed points WITHOUT double-deducting, sets onlineOrder snapshot, and marks order delivered
    await api()
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'product', refId: prodId, qty: 1 })
      .expect(201);
    const ord4 = (
      await api()
        .post('/api/v1/customer/orders')
        .set('Authorization', customerAuth)
        .send({
          fulfillment: 'pickup',
          paymentMethod: 'online',
          pickupDate: tomorrowIST,
          advanceAcknowledged: true,
          pointsToRedeem: 500,
        })
        .expect(201)
    ).body.data.order;
    const custBeforeBill = (
      await api().get(`/api/v1/admin/customers/${customer._id.toString()}`).set('Authorization', adminAuth).expect(200)
    ).body.data.customer;

    const saleViaForm = (
      await api()
        .post('/api/v1/admin/purchases')
        .set('Authorization', adminAuth)
        .send({
          customerId: customer._id.toString(),
          invoiceNumber: 'SM-FORM-001',
          items: [
            {
              category: 'accessories',
              product: { name: 'boAt Airdopes 141', brand: 'boAt', model: 'Airdopes 141' },
              price: 1200,
              warranty: { duration: 12, unit: 'months' },
            },
          ],
          purchaseDate: new Date().toISOString(),
          payment: { method: 'UPI', status: 'Paid' },
          pricing: { discount: 0 },
          onlineOrderId: ord4.id,
        })
        .expect(201)
    ).body.data;
    expect(saleViaForm.purchase.pricing.loyaltyDiscount).toBe(500);
    expect(saleViaForm.purchase.pricing.finalAmount).toBe(700);
    expect(saleViaForm.purchase.onlineOrder).toEqual({
      orderId: ord4.id,
      orderCode: 'ORD-004',
      fulfillment: 'pickup',
      pickupDate: tomorrowIST,
      advancePercent: 10,
      advanceAmount: 70,
    });
    const custAfterBill = (
      await api().get(`/api/v1/admin/customers/${customer._id.toString()}`).set('Authorization', adminAuth).expect(200)
    ).body.data.customer;
    // Earned 7 pts on ₹700, NOT double-deducted 500 pts!
    expect(custAfterBill.loyaltyPoints).toBe(custBeforeBill.loyaltyPoints + 7);

    const ord4AfterBill = (
      await api().get(`/api/v1/admin/orders/${ord4.id}`).set('Authorization', adminAuth).expect(200)
    ).body.data.order;
    expect(ord4AfterBill.status).toBe('delivered');
    expect(ord4AfterBill.billing.invoiceNumber).toBe('SM-FORM-001');
    expect(ord4AfterBill.payment.status).toBe('paid');
    expect(ord4AfterBill.payment.balanceDueAtStore).toBe(0);

    // Deleting the sale bill unlinks the order and reverts it out of delivered
    await api()
      .delete(`/api/v1/admin/purchases/${saleViaForm.purchase.id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    const ord4AfterDelete = (
      await api().get(`/api/v1/admin/orders/${ord4.id}`).set('Authorization', adminAuth).expect(200)
    ).body.data.order;
    expect(ord4AfterDelete.billing.purchaseId).toBeNull();
    expect(ord4AfterDelete.status).toBe('placed');
    const custAfterDelete = (
      await api().get(`/api/v1/admin/customers/${customer._id.toString()}`).set('Authorization', adminAuth).expect(200)
    ).body.data.customer;
    // Only earned 7 pts reversed; order's original 500 redeemed pts stay deducted
    expect(custAfterDelete.loyaltyPoints).toBe(custBeforeBill.loyaltyPoints);
  });

  it('strictly enforces paired variant + color pricing and stock (blocks mismatched combos)', async () => {
    // Rejects duplicate (variant, color) rows on creation
    await api()
      .post('/api/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({
        name: 'Dup Variant Phone',
        category: 'phones',
        showInApp: true,
        variantPricing: [
          { variant: '8/128', color: 'Black', price: 15000, stockQty: 5 },
          { variant: '8/128 ', color: 'black', price: 15500, stockQty: 3 },
        ],
      })
      .expect(422);

    // Create paired variants: 8/128 Black = 15000 (10), 12/512 Red = 16000 (10)
    const created = (
      await api()
        .post('/api/v1/admin/products')
        .set('Authorization', adminAuth)
        .send({
          name: 'Moto rola g45',
          category: 'phones',
          brand: 'Motorola',
          model: 'G45',
          sellingPrice: 15000,
          mrp: 18999,
          stockQty: 0,
          trackStock: true,
          showInApp: true,
          variantPricing: [
            { variant: '8/128', color: 'Black', price: 15000, mrp: 18999, stockQty: 10 },
            { variant: '12/512', color: 'Red', price: 16000, mrp: 19999, stockQty: 10 },
          ],
        })
        .expect(201)
    ).body.data.product;
    expect(created.stockQty).toBe(20); // auto-synced from variants

    // Public listing includes derived variants, colors, and summed stock
    const pub = (await api().get(`/api/v1/catalog/products/${created.id}`).expect(200)).body.data.product;
    expect(pub.variants).toEqual(['8/128', '12/512']);
    expect(pub.colors).toEqual(['Black', 'Red']);
    expect(pub.stockQty).toBe(20);

    // Mismatched combinations (12/512 Black, 8/128 Red) are blocked with 422
    await api()
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'product', refId: created.id, variant: '12/512', color: 'Black', qty: 1 })
      .expect(422);

    await api()
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'product', refId: created.id, variant: '8/128', color: 'Red', qty: 1 })
      .expect(422);

    // Valid combo 12/512 Red charges ₹16,000 (NOT ₹15,000) and deducts ONLY 12/512 Red stock
    const cart = (
      await api()
        .post('/api/v1/customer/cart/items')
        .set('Authorization', customerAuth)
        .send({ itemType: 'product', refId: created.id, variant: '12/512', color: 'Red', qty: 1 })
        .expect(201)
    ).body.data;
    expect(cart.subtotal).toBe(16000);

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
    expect(ord.pricing.subtotal).toBe(16000);
    expect(ord.pricing.finalAmount).toBe(16000);

    const afterProd = (
      await api().get(`/api/v1/catalog/products/${created.id}`).expect(200)
    ).body.data.product;
    expect(afterProd.stockQty).toBe(19);
    const v128 = afterProd.variantPricing.find((v) => v.variant === '8/128' && v.color === 'Black');
    const v512 = afterProd.variantPricing.find((v) => v.variant === '12/512' && v.color === 'Red');
    expect(v128.stockQty).toBe(10);
    expect(v512.stockQty).toBe(9);

    // Per-color photo upload, public catalog exposure, streaming, and removal
    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    const upRes = await api()
      .post(`/api/v1/admin/products/${created.id}/colors/${encodeURIComponent('PANTONE Red')}/images/front`)
      .set('Authorization', adminAuth)
      .set('Content-Type', 'application/octet-stream')
      .send(png1x1)
      .expect(201);
    const uploadedColorEntry = upRes.body.data.product.colorImages.find((c) => c.colorKey === 'pantone red');
    expect(uploadedColorEntry?.images?.front?.path).toMatch(/^\/catalog-images\/[a-f0-9]{32}$/);

    const pubWithColors = (
      await api().get(`/api/v1/catalog/products/${created.id}`).expect(200)
    ).body.data.product;
    expect(pubWithColors.colorImages).toHaveLength(1);
    expect(pubWithColors.colorImages[0].color).toBe('PANTONE Red');
    expect(pubWithColors.colorImages[0].primaryImage).toBe(uploadedColorEntry.images.front.path);

    const imgRes = await api()
      .get(`/api/v1${uploadedColorEntry.images.front.path}`)
      .expect(200);
    expect(imgRes.headers['content-type']).toBe('image/png');

    const delRes = await api()
      .delete(`/api/v1/admin/products/${created.id}/colors/${encodeURIComponent('PANTONE Red')}/images/front`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(delRes.body.data.product.colorImages).toHaveLength(0);
  });
});
