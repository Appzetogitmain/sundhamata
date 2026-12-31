import crypto from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const TEST_KEY_ID = 'rzp_test_unit_key_123';
const TEST_KEY_SECRET = 'rzp_test_unit_secret_456';
const TEST_WEBHOOK_SECRET = 'rzp_webhook_secret_789';

process.env.RAZORPAY_KEY_ID = TEST_KEY_ID;
process.env.RAZORPAY_KEY_SECRET = TEST_KEY_SECRET;
process.env.RAZORPAY_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

let buildApp;
let createTestCustomer;
let loginAsAdmin;
let loginAsCustomer;
let useTestDatabase;
let razorpayService;
let app;

const signPayment = (orderId, paymentId) =>
  crypto.createHmac('sha256', TEST_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');

const signWebhook = (rawBody) =>
  crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawBody).digest('hex');

const mockRazorpayOrderResponse = (id, amountPaise, receipt = 'rcpt_1') =>
  vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ id, entity: 'order', amount: amountPaise, currency: 'INR', receipt, status: 'created' }),
  });

const {
  useTestDatabase: registerDb,
  buildApp: buildTestApp,
  createTestCustomer: makeCustomer,
  loginAsAdmin: adminLogin,
  loginAsCustomer: customerLogin,
} = await import('./helpers.js');

useTestDatabase = registerDb;
buildApp = buildTestApp;
createTestCustomer = makeCustomer;
loginAsAdmin = adminLogin;
loginAsCustomer = customerLogin;

useTestDatabase(import.meta.url);

beforeAll(async () => {
  razorpayService = await import('../src/services/razorpay.service.js');
  app = buildApp();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Razorpay service', () => {
  it('creates an order with Basic auth and verifies HMAC signatures safely', async () => {
    const fetchMock = mockRazorpayOrderResponse('order_TEST001', 125000, 'ORD-001');
    vi.stubGlobal('fetch', fetchMock);

    const created = await razorpayService.createRazorpayOrder({
      amountPaise: 125000,
      receipt: 'ORD-001',
      notes: { orderCode: 'ORD-001' },
    });

    expect(created.id).toBe('order_TEST001');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.razorpay.com/v1/orders');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from(`${TEST_KEY_ID}:${TEST_KEY_SECRET}`).toString('base64')}`
    );
    expect(JSON.parse(init.body)).toMatchObject({ amount: 125000, currency: 'INR', receipt: 'ORD-001' });

    const validSig = signPayment('order_TEST001', 'pay_TEST001');
    expect(
      razorpayService.verifyPaymentSignature({
        razorpayOrderId: 'order_TEST001',
        razorpayPaymentId: 'pay_TEST001',
        razorpaySignature: validSig,
      })
    ).toBe(true);
    expect(
      razorpayService.verifyPaymentSignature({
        razorpayOrderId: 'order_TEST001',
        razorpayPaymentId: 'pay_TEST001',
        razorpaySignature: '0'.repeat(64),
      })
    ).toBe(false);
    expect(razorpayService.verifyWebhookSignature({}, 'abc')).toBe(false);
  });

  it('rejects amounts below ₹1 and handles gateway errors cleanly', async () => {
    await expect(razorpayService.createRazorpayOrder({ amountPaise: 99, receipt: 'ORD-LOW' })).rejects.toMatchObject({
      statusCode: 422,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: { code: 'BAD_REQUEST_ERROR', description: 'Invalid request' } }),
      })
    );
    await expect(razorpayService.createRazorpayOrder({ amountPaise: 1000, receipt: 'ORD-ERR' })).rejects.toMatchObject({
      statusCode: 502,
      message: 'Invalid request',
    });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNRESET')));
    await expect(razorpayService.createRazorpayOrder({ amountPaise: 1000, receipt: 'ORD-NET' })).rejects.toMatchObject({
      statusCode: 503,
    });
  });
});

describe('Razorpay online payment endpoints', () => {
  let adminAuth;
  let customerAuth;
  let otherCustomerAuth;
  let productId;

  beforeEach(async () => {
    ({ auth: adminAuth } = await loginAsAdmin(app));
    await createTestCustomer({ mobile: '+919876543210' });
    await createTestCustomer({ mobile: '+919876543211', name: 'Other Customer' });
    ({ auth: customerAuth } = await loginAsCustomer(app, '+919876543210'));
    ({ auth: otherCustomerAuth } = await loginAsCustomer(app, '+919876543211'));

    const prodRes = await request(app)
      .post('/api/v1/admin/products')
      .set('Authorization', adminAuth)
      .send({
        name: 'OnePlus Nord CE 4',
        category: 'phones',
        brand: 'OnePlus',
        model: 'Nord CE 4',
        sellingPrice: 20000,
        stockQty: 5,
        showInApp: true,
      })
      .expect(201);
    productId = prodRes.body.data.product.id;
  });

  it('exposes public Razorpay config without leaking secrets', async () => {
    const res = await request(app)
      .get('/api/v1/customer/payments/config')
      .set('Authorization', customerAuth)
      .expect(200);

    expect(res.body.data.onlinePayment).toEqual({
      enabled: true,
      provider: 'razorpay',
      keyId: TEST_KEY_ID,
    });
    expect(JSON.stringify(res.body)).not.toContain(TEST_KEY_SECRET);
    expect(JSON.stringify(res.body)).not.toContain(TEST_WEBHOOK_SECRET);
  });

  it('supports full online payment for delivery, verification, idempotency, failure guard, and refund on cancel', async () => {
    await request(app)
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'product', refId: productId, qty: 1 })
      .expect(201);

    const previewRes = await request(app)
      .post('/api/v1/customer/orders/preview')
      .set('Authorization', customerAuth)
      .send({})
      .expect(200);
    expect(previewRes.body.data.paymentGateway).toEqual({
      enabled: true,
      provider: 'razorpay',
      keyId: TEST_KEY_ID,
    });

    const ordRes = await request(app)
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
      .expect(201);
    const order = ordRes.body.data.order;
    expect(order.payment.method).toBe('online');
    expect(order.payment.status).toBe('pending');
    expect(order.payment.provider).toBe('razorpay');

    // Another customer cannot initiate payment for this order
    await request(app)
      .post(`/api/v1/customer/orders/${order.id}/payment/order`)
      .set('Authorization', otherCustomerAuth)
      .expect(404);

    // Server creates Razorpay order for full ₹20,000 -> 2,000,000 paise
    const fetchMock = mockRazorpayOrderResponse('order_DELIV_1', 2000000);
    vi.stubGlobal('fetch', fetchMock);
    const payInit = await request(app)
      .post(`/api/v1/customer/orders/${order.id}/payment/order`)
      .set('Authorization', customerAuth)
      .expect(201);
    expect(payInit.body.data.keyId).toBe(TEST_KEY_ID);
    expect(payInit.body.data.amountRupees).toBe(20000);
    expect(payInit.body.data.razorpayOrder.id).toBe('order_DELIV_1');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).amount).toBe(2000000);

    // Record a failed attempt before succeeding
    const failRes = await request(app)
      .post(`/api/v1/customer/orders/${order.id}/payment/failed`)
      .set('Authorization', customerAuth)
      .send({ razorpayOrderId: 'order_DELIV_1', reason: 'Bank declined' })
      .expect(200);
    expect(failRes.body.data.order.payment.status).toBe('failed');
    expect(failRes.body.data.order.payment.failureReason).toBe('Bank declined');

    // Wrong order ID rejected
    await request(app)
      .post(`/api/v1/customer/orders/${order.id}/payment/verify`)
      .set('Authorization', customerAuth)
      .send({
        razorpayOrderId: 'order_OTHER',
        razorpayPaymentId: 'pay_DELIV_1',
        razorpaySignature: signPayment('order_OTHER', 'pay_DELIV_1'),
      })
      .expect(422);

    // Invalid signature rejected
    await request(app)
      .post(`/api/v1/customer/orders/${order.id}/payment/verify`)
      .set('Authorization', customerAuth)
      .send({
        razorpayOrderId: 'order_DELIV_1',
        razorpayPaymentId: 'pay_DELIV_1',
        razorpaySignature: 'f'.repeat(64),
      })
      .expect(422);

    // Valid signature marks order paid
    const validSig = signPayment('order_DELIV_1', 'pay_DELIV_1');
    const verified = await request(app)
      .post(`/api/v1/customer/orders/${order.id}/payment/verify`)
      .set('Authorization', customerAuth)
      .send({
        razorpayOrderId: 'order_DELIV_1',
        razorpayPaymentId: 'pay_DELIV_1',
        razorpaySignature: validSig,
      })
      .expect(200);
    expect(verified.body.data.order.payment.status).toBe('paid');
    expect(verified.body.data.order.payment.paidAmount).toBe(20000);
    expect(verified.body.data.order.payment.gatewayPaymentId).toBe('pay_DELIV_1');
    expect(verified.body.data.order.payment.failureReason).toBeNull();

    // Idempotent retry of verify succeeds
    const verifiedAgain = await request(app)
      .post(`/api/v1/customer/orders/${order.id}/payment/verify`)
      .set('Authorization', customerAuth)
      .send({
        razorpayOrderId: 'order_DELIV_1',
        razorpayPaymentId: 'pay_DELIV_1',
        razorpaySignature: validSig,
      })
      .expect(200);
    expect(verifiedAgain.body.data.order.payment.status).toBe('paid');

    // Late failure event never overwrites paid status
    const lateFail = await request(app)
      .post(`/api/v1/customer/orders/${order.id}/payment/failed`)
      .set('Authorization', customerAuth)
      .send({ razorpayOrderId: 'order_DELIV_1', reason: 'Late callback' })
      .expect(200);
    expect(lateFail.body.data.order.payment.status).toBe('paid');

    // Cannot create another payment order after paid
    await request(app)
      .post(`/api/v1/customer/orders/${order.id}/payment/order`)
      .set('Authorization', customerAuth)
      .expect(409);

    // Cancelling paid online delivery order marks payment refunded
    const cancelled = await request(app)
      .post(`/api/v1/customer/orders/${order.id}/cancel`)
      .set('Authorization', customerAuth)
      .send({ reason: 'Ordered wrong color' })
      .expect(200);
    expect(cancelled.body.data.order.payment.status).toBe('refunded');
  });

  it('captures 10% store pickup advance via Razorpay webhook with raw body signature verification', async () => {
    const tomorrowIST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(Date.now() + 86_400_000)
    );
    await request(app)
      .post('/api/v1/customer/cart/items')
      .set('Authorization', customerAuth)
      .send({ itemType: 'product', refId: productId, qty: 1 })
      .expect(201);

    const ord = (
      await request(app)
        .post('/api/v1/customer/orders')
        .set('Authorization', customerAuth)
        .send({
          fulfillment: 'pickup',
          paymentMethod: 'online',
          pickupDate: tomorrowIST,
          advanceAcknowledged: true,
        })
        .expect(201)
    ).body.data.order;

    // 10% of ₹20,000 = ₹2,000 = 200,000 paise
    const fetchMock = mockRazorpayOrderResponse('order_PICKUP_1', 200000);
    vi.stubGlobal('fetch', fetchMock);
    const payInit = await request(app)
      .post(`/api/v1/customer/orders/${ord.id}/payment/order`)
      .set('Authorization', customerAuth)
      .expect(201);
    expect(payInit.body.data.purpose).toBe('pickup_advance');
    expect(payInit.body.data.amountRupees).toBe(2000);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).amount).toBe(200000);

    // Invalid webhook signature rejected
    const badRaw = JSON.stringify({ event: 'payment.captured' });
    await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'a'.repeat(64))
      .send(badRaw)
      .expect(401);

    // Amount mismatch is ignored safely
    const mismatchRaw = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: 'pay_LOW', order_id: 'order_PICKUP_1', amount: 1000, currency: 'INR' },
        },
      },
    });
    const mismatchRes = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(mismatchRaw))
      .send(mismatchRaw)
      .expect(200);
    expect(mismatchRes.body.data.handled).toBe(false);

    // Valid payment.captured webhook marks advance paid & payment partially_paid
    const rawBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: 'pay_PICKUP_1', order_id: 'order_PICKUP_1', amount: 200000, currency: 'INR' },
        },
      },
    });
    const hookRes = await request(app)
      .post('/api/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', signWebhook(rawBody))
      .send(rawBody)
      .expect(200);
    expect(hookRes.body.data.handled).toBe(true);

    const refreshed = (
      await request(app).get(`/api/v1/customer/orders/${ord.id}`).set('Authorization', customerAuth).expect(200)
    ).body.data.order;
    expect(refreshed.payment.advanceStatus).toBe('paid');
    expect(refreshed.payment.advanceReference).toBe('pay_PICKUP_1');
    expect(refreshed.payment.gatewayPaymentId).toBe('pay_PICKUP_1');
    expect(refreshed.payment.status).toBe('partially_paid');
    expect(refreshed.payment.paidAmount).toBe(2000);
  });
});
