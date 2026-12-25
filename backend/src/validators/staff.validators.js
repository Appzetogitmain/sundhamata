import { z } from 'zod';
import { ROLES } from '../config/permissions.js';
import { mobileSchema, searchSchema } from './common.js';

const staffNameSchema = z
  .string({ error: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(80, 'Name must be at most 80 characters');

const staffEmailSchema = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address').max(254));

const roleSchema = z.enum(Object.values(ROLES));

const optionalMobile = z.preprocess(
  (v) => (v === '' || v === undefined || (typeof v === 'string' && !v.trim()) ? null : v),
  mobileSchema.nullable()
);

const passwordSchema = z
  .string({ error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password is too long');

export const createStaffSchema = z.strictObject({
  name: staffNameSchema,
  email: staffEmailSchema,
  mobile: optionalMobile.optional(),
  password: passwordSchema,
  role: roleSchema.default(ROLES.SALES),
});

export const updateStaffSchema = z
  .strictObject({
    name: staffNameSchema.optional(),
    email: staffEmailSchema.optional(),
    mobile: optionalMobile.optional(),
    password: passwordSchema.optional(),
    role: roleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'No changes provided' });

export const listStaffQuerySchema = z.object({
  search: searchSchema,
  role: z.enum(['all', ...Object.values(ROLES)]).default('all'),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
});
