import { z } from 'zod';
import {
  RESOLUTION_TYPES,
  TICKET_CATEGORIES,
  TICKET_CHANNELS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from '../models/Ticket.js';
import { objectIdSchema, paginationSchema } from './common.js';

const optionalId = z.preprocess((v) => (v === '' || v === undefined ? null : v), objectIdSchema.nullable()).optional();
const optionalText = (max) =>
  z.preprocess((v) => (typeof v === 'string' ? v.trim() || null : v ?? null), z.string().max(max).nullable()).optional();

export const customerCreateTicketSchema = z.strictObject({
  category: z.enum(TICKET_CATEGORIES).default('general'),
  subject: z.string().trim().min(3, 'Enter a short subject').max(120),
  description: z.string().trim().min(5, 'Describe your issue').max(2000),
  purchaseId: optionalId,
  repairJobId: optionalId,
  invoiceNumber: optionalText(40),
  imei: optionalText(20),
});

export const adminCreateTicketSchema = z.strictObject({
  customerId: objectIdSchema,
  channel: z.enum(TICKET_CHANNELS).default('phone'),
  category: z.enum(TICKET_CATEGORIES).default('general'),
  priority: z.enum(TICKET_PRIORITIES).default('normal'),
  subject: z.string().trim().min(3, 'Enter a short subject').max(120),
  description: z.string().trim().min(5, 'Describe the complaint').max(2000),
  purchaseId: optionalId,
  repairJobId: optionalId,
  refurbishedPhoneId: optionalId,
  invoiceNumber: optionalText(40),
  imei: optionalText(20),
  assignedTo: optionalId,
});

export const adminUpdateTicketSchema = z
  .strictObject({
    category: z.enum(TICKET_CATEGORIES).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    status: z.enum(TICKET_STATUSES).optional(),
    assignedTo: optionalId,
    note: optionalText(300),
  })
  .refine((obj) => Object.keys(obj).length > 0, { message: 'Provide at least one field to update' });

export const addTicketMessageSchema = z.strictObject({
  body: z.string().trim().min(1, 'Message cannot be empty').max(2000),
  isInternal: z.boolean().optional(),
});

export const resolveTicketSchema = z.strictObject({
  type: z.enum(RESOLUTION_TYPES),
  summary: z.string().trim().min(3, 'Enter a resolution summary').max(1000),
  referenceNo: optionalText(80),
});

export const ticketFeedbackSchema = z.strictObject({
  rating: z.coerce.number().int().min(1, 'Select a rating from 1 to 5').max(5),
  comment: optionalText(500),
});

export const listTicketsQuerySchema = z.object({
  ...paginationSchema,
  status: z.enum(TICKET_STATUSES).optional(),
  category: z.enum(TICKET_CATEGORIES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assignedTo: z.string().trim().optional(),
  customerId: objectIdSchema.optional(),
  slaBreached: z.enum(['true', 'false']).optional(),
  search: z.string().trim().max(100).optional(),
});

export const customerListTicketsQuerySchema = z.object({
  ...paginationSchema,
  status: z.enum(TICKET_STATUSES).optional(),
});
