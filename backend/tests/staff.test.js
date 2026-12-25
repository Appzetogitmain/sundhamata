import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp, loginAsAdmin, useTestDatabase } from './helpers.js';

useTestDatabase(import.meta.url);
const app = buildApp();
const api = () => request(app);

let adminAuth;
let admin;

beforeEach(async () => {
  ({ auth: adminAuth, admin } = await loginAsAdmin(app));
});

describe('Staff & Permissions', () => {
  it('creates a technician, exposes them in /technicians, enforces RBAC, and revokes tokens on deactivation', async () => {
    const created = await api()
      .post('/api/v1/admin/staff')
      .set('Authorization', adminAuth)
      .send({
        name: 'Rajesh Tech',
        email: 'rajesh@sundhamata.in',
        mobile: '+919876500111',
        password: 'TechPassword1',
        role: 'technician',
      })
      .expect(201);

    const staff = created.body.data.staff;
    expect(staff.role).toBe('technician');
    expect(staff.passwordHash).toBeUndefined();

    // Duplicate email rejected
    await api()
      .post('/api/v1/admin/staff')
      .set('Authorization', adminAuth)
      .send({
        name: 'Dup Tech',
        email: 'rajesh@sundhamata.in',
        password: 'TechPassword1',
        role: 'cashier',
      })
      .expect(409);

    // Technician appears first in /technicians
    const techs = await api().get('/api/v1/admin/staff/technicians').set('Authorization', adminAuth).expect(200);
    expect(techs.body.data.items[0].name).toBe('Rajesh Tech');

    // Technician logs in
    const login = await api()
      .post('/api/v1/auth/admin/login')
      .send({ identifier: 'rajesh@sundhamata.in', password: 'TechPassword1' })
      .expect(200);
    const techAuth = `Bearer ${login.body.data.token}`;

    // Technician CAN view repairs & technician list, CANNOT manage staff or delete bills
    await api().get('/api/v1/admin/repairs').set('Authorization', techAuth).expect(200);
    await api().get('/api/v1/admin/staff').set('Authorization', techAuth).expect(403);
    await api().post('/api/v1/admin/staff').set('Authorization', techAuth).send({}).expect(403);

    // Admin cannot deactivate themselves
    await api()
      .patch(`/api/v1/admin/staff/${admin.id}`)
      .set('Authorization', adminAuth)
      .send({ isActive: false })
      .expect(422);

    // Admin deactivates technician → existing token rejected immediately
    await api()
      .patch(`/api/v1/admin/staff/${staff.id}`)
      .set('Authorization', adminAuth)
      .send({ isActive: false })
      .expect(200);
    await api().get('/api/v1/admin/repairs').set('Authorization', techAuth).expect(401);

    // Role matrix endpoint returns all 5 roles
    const roles = await api().get('/api/v1/admin/staff/roles').set('Authorization', adminAuth).expect(200);
    expect(roles.body.data.roles.map((r) => r.role)).toEqual(['admin', 'manager', 'cashier', 'sales', 'technician']);
  });
});
