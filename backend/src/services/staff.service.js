import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { ROLES, ROLE_LABELS, listRoleDefinitions } from '../config/permissions.js';
import { Admin, RepairJob } from '../models/index.js';
import { ACTIVE_REPAIR_STATUSES } from '../models/RepairJob.js';
import { ApiError } from '../utils/ApiError.js';
import { containsRegex } from '../utils/query.js';

export const serializeStaff = (a) => {
  const initials = String(a.name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
  return {
    id: a._id.toString(),
    name: a.name,
    email: a.email,
    mobile: a.mobile ?? null,
    role: a.role,
    roleLabel: ROLE_LABELS[a.role] ?? a.role,
    avatarInitials: initials,
    isActive: a.isActive,
    lastLoginAt: a.lastLoginAt ?? null,
    createdAt: a.createdAt,
  };
};

export const getRoleCatalog = () => listRoleDefinitions();

export const listStaff = async ({ search, role = 'all', status = 'all' } = {}) => {
  const filter = {};
  if (role !== 'all') filter.role = role;
  if (status === 'active') filter.isActive = true;
  if (status === 'inactive') filter.isActive = false;
  if (search) {
    const regex = containsRegex(search);
    filter.$or = [{ name: regex }, { email: regex }, { mobile: regex }];
  }
  const [items, repairAgg] = await Promise.all([
    Admin.find(filter).sort({ createdAt: -1 }).lean(),
    RepairJob.aggregate([
      { $match: { assignedTechnician: { $type: 'string', $ne: '' } } },
      {
        $group: {
          _id: { $toLower: { $trim: { input: '$assignedTechnician' } } },
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $in: ['$status', ACTIVE_REPAIR_STATUSES] }, 1, 0] } },
          delivered: { $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, 1, 0] } },
        },
      },
    ]),
  ]);
  const statsByName = new Map(repairAgg.map((r) => [r._id, { total: r.total, active: r.active, delivered: r.delivered }]));
  return {
    items: items.map((a) => ({
      ...serializeStaff(a),
      repairStats: statsByName.get(String(a.name || '').trim().toLowerCase()) ?? { total: 0, active: 0, delivered: 0 },
    })),
    counts: {
      total: items.length,
      active: items.filter((i) => i.isActive).length,
      technicians: items.filter((i) => i.role === ROLES.TECHNICIAN && i.isActive).length,
    },
  };
};

/** Active technicians (used by Repairing & Service assignment dropdowns). */
export const listTechnicians = async () => {
  const items = await Admin.find({ isActive: true, role: { $in: [ROLES.TECHNICIAN, ROLES.MANAGER, ROLES.ADMIN] } })
    .sort({ role: 1, name: 1 })
    .lean();
  // Sort actual technicians first
  items.sort((a, b) => (a.role === ROLES.TECHNICIAN ? 0 : 1) - (b.role === ROLES.TECHNICIAN ? 0 : 1));
  return items.map((a) => ({
    id: a._id.toString(),
    name: a.name,
    role: a.role,
    roleLabel: ROLE_LABELS[a.role] ?? a.role,
  }));
};

export const createStaff = async ({ name, email, mobile, password, role }) => {
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  try {
    const doc = await Admin.create({
      name,
      email: email.toLowerCase(),
      ...(mobile ? { mobile } : {}),
      passwordHash,
      role,
      isActive: true,
    });
    return serializeStaff(doc);
  } catch (err) {
    if (err?.code === 11000) {
      const field = Object.keys(err.keyPattern || {})[0] || 'email';
      throw ApiError.conflict(`A staff account with this ${field} already exists`);
    }
    throw err;
  }
};

export const updateStaff = async (id, patch, currentAdmin) => {
  const staff = await Admin.findById(id);
  if (!staff) throw ApiError.notFound('Staff account not found');

  if (patch.isActive === false && staff._id.toString() === currentAdmin._id.toString()) {
    throw ApiError.unprocessable('You cannot deactivate your own account');
  }

  if (patch.name !== undefined) staff.name = patch.name;
  if (patch.email !== undefined) staff.email = patch.email.toLowerCase();
  if (patch.mobile !== undefined) staff.mobile = patch.mobile || undefined;
  if (patch.role !== undefined) staff.role = patch.role;
  if (patch.isActive !== undefined) staff.isActive = patch.isActive;
  if (patch.password !== undefined) {
    staff.passwordHash = await bcrypt.hash(patch.password, env.BCRYPT_ROUNDS);
    staff.passwordChangedAt = new Date();
  }

  try {
    await staff.save();
  } catch (err) {
    if (err?.code === 11000) {
      const field = Object.keys(err.keyPattern || {})[0] || 'email';
      throw ApiError.conflict(`A staff account with this ${field} already exists`);
    }
    throw err;
  }
  return serializeStaff(staff);
};
