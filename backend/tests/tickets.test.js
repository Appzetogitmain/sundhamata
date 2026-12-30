import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildApp, createTestCustomer, loginAsAdmin, loginAsCustomer, samplePurchase, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

describe('Helpdesk & Complaints (single-vendor e-commerce)', () => {
  it('supports end-to-end ticket lifecycle with privacy for internal notes', async () => {
    const { auth: adminAuth } = await loginAsAdmin(app);
    const customer = await createTestCustomer({ name: 'Ravi Patel', mobile: '+919876543210' });
    const other = await createTestCustomer({ name: 'Meera Shah', mobile: '+919876500001' });
    const { auth: custAuth } = await loginAsCustomer(app, '9876543210');
    const { auth: otherAuth } = await loginAsCustomer(app, '9876500001');

    // Create a purchase for the first customer so we can link it
    const purchaseRes = await api()
      .post('/api/v1/admin/purchases')
      .set('Authorization', adminAuth)
      .send(samplePurchase(customer._id))
      .expect(201);
    const purchaseId = purchaseRes.body.data.purchase.id;
    const invoiceNumber = purchaseRes.body.data.purchase.invoiceNumber;
    const expectedImei = purchaseRes.body.data.purchase.product?.imei;

    // Customer creates a ticket linked to their purchase
    const created = await api()
      .post('/api/v1/customer/tickets')
      .set('Authorization', custAuth)
      .send({
        category: 'product_defect',
        subject: 'Screen flickering on low brightness',
        description: 'Started flickering two days after purchase.',
        purchaseId,
      })
      .expect(201);

    const ticket = created.body.data.ticket;
    expect(ticket.ticketCode).toBe('TKT-001');
    expect(ticket.priority).toBe('high');
    expect(ticket.status).toBe('open');
    expect(ticket.invoiceNumber).toBe(invoiceNumber);
    if (expectedImei) expect(ticket.imei).toBe(expectedImei);

    // Another customer cannot link or view Ravi's purchase/ticket
    await api()
      .post('/api/v1/customer/tickets')
      .set('Authorization', otherAuth)
      .send({
        category: 'general',
        subject: 'Trying to link other bill',
        description: 'Should be rejected.',
        purchaseId,
      })
      .expect(404);
    await api().get(`/api/v1/customer/tickets/${ticket.id}`).set('Authorization', otherAuth).expect(404);

    // Admin adds an internal note (should NOT move status or leak to customer)
    await api()
      .post(`/api/v1/admin/tickets/${ticket.id}/messages`)
      .set('Authorization', adminAuth)
      .send({ body: 'Check with service center about display stock', isInternal: true })
      .expect(201);

    const custAfterInternal = await api()
      .get(`/api/v1/customer/tickets/${ticket.id}`)
      .set('Authorization', custAuth)
      .expect(200);
    expect(custAfterInternal.body.data.ticket.status).toBe('open');
    expect(custAfterInternal.body.data.ticket.messages).toHaveLength(0);

    // Admin sends a public reply → auto-moves open → in_progress and stamps firstResponseAt
    const replyRes = await api()
      .post(`/api/v1/admin/tickets/${ticket.id}/messages`)
      .set('Authorization', adminAuth)
      .send({ body: 'Please visit the store with your bill for a free inspection.', isInternal: false })
      .expect(201);
    expect(replyRes.body.data.ticket.status).toBe('in_progress');
    expect(replyRes.body.data.ticket.firstResponseAt).toBeTruthy();
    expect(replyRes.body.data.ticket.messages).toHaveLength(2);

    // Customer sees only the public reply
    const custAfterReply = await api()
      .get(`/api/v1/customer/tickets/${ticket.id}`)
      .set('Authorization', custAuth)
      .expect(200);
    expect(custAfterReply.body.data.ticket.messages).toHaveLength(1);
    expect(custAfterReply.body.data.ticket.messages[0].body).toContain('free inspection');

    // Admin resolves ticket
    const resolved = await api()
      .post(`/api/v1/admin/tickets/${ticket.id}/resolve`)
      .set('Authorization', adminAuth)
      .send({
        type: 'replacement',
        summary: 'Replaced handset with a brand new sealed unit.',
        referenceNo: 'RPL-2026-009',
      })
      .expect(200);
    expect(resolved.body.data.ticket.status).toBe('resolved');
    expect(resolved.body.data.ticket.resolution.referenceNo).toBe('RPL-2026-009');

    // Customer submits 5-star feedback
    const fb = await api()
      .post(`/api/v1/customer/tickets/${ticket.id}/feedback`)
      .set('Authorization', custAuth)
      .send({ rating: 5, comment: 'Very fast replacement!' })
      .expect(200);
    expect(fb.body.data.ticket.feedback.rating).toBe(5);

    // Customer reopens within the 7-day window
    const reopened = await api()
      .post(`/api/v1/customer/tickets/${ticket.id}/reopen`)
      .set('Authorization', custAuth)
      .send({ note: 'Also need warranty transfer confirmation.' })
      .expect(200);
    expect(reopened.body.data.ticket.status).toBe('reopened');

    // Admin logs a ticket on behalf of the second customer
    const adminCreated = await api()
      .post('/api/v1/admin/tickets')
      .set('Authorization', adminAuth)
      .send({
        customerId: other._id.toString(),
        channel: 'phone',
        category: 'order_delivery',
        priority: 'urgent',
        subject: 'Charger missing in delivery box',
        description: 'Customer called reporting adapter was missing.',
      })
      .expect(201);
    expect(adminCreated.body.data.ticket.ticketCode).toBe('TKT-002');
    expect(adminCreated.body.data.ticket.channel).toBe('phone');

    // Admin list returns stats and supports code search
    const list = await api().get('/api/v1/admin/tickets?search=TKT-002').set('Authorization', adminAuth).expect(200);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].ticketCode).toBe('TKT-002');
    expect(list.body.data.stats.openCount).toBe(2);
  });
});
