import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { Ticket } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_MB } from './productImage.service.js';

export const MAX_TICKET_ATTACHMENTS = 5;

const getBucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'ticketAttachments' });

const PDF_TYPE = {
  mime: 'application/pdf',
  exts: ['pdf'],
  matches: (buf) => buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF',
};

const ALLOWED_TYPES = [...IMAGE_TYPES, PDF_TYPE];

export const deleteTicketAttachmentFile = async (fileId) => {
  if (!fileId) return;
  try {
    await getBucket().delete(fileId);
  } catch (err) {
    logger.warn({ err, fileId: String(fileId) }, 'Could not delete ticket attachment file');
  }
};

/**
 * Adds an attachment (image or PDF, max 5 MB) to a ticket.
 * Pass `customerId` when called from the customer app to enforce ownership.
 */
export const addTicketAttachment = async ({ ticketId, customerId = null, buffer, filename = 'attachment' }) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw ApiError.unprocessable('No file received', [{ field: 'file', message: 'Choose a file to upload' }]);
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new ApiError(413, `File is too large. Maximum size is ${MAX_IMAGE_MB} MB.`);
  }
  const type = ALLOWED_TYPES.find((t) => t.matches(buffer, ''));
  if (!type) {
    throw ApiError.unprocessable('Unsupported file type', [
      { field: 'file', message: 'Upload a JPG, PNG, WebP, GIF image or PDF' },
    ]);
  }

  const filter = customerId ? { _id: ticketId, customerId } : { _id: ticketId };
  const existing = await Ticket.findOne(filter, { attachments: 1 }).lean();
  if (!existing) throw ApiError.notFound('Ticket not found');
  if ((existing.attachments?.length ?? 0) >= MAX_TICKET_ATTACHMENTS) {
    throw ApiError.unprocessable(`You can attach up to ${MAX_TICKET_ATTACHMENTS} files per ticket`);
  }

  const safeName = String(filename || `attachment.${type.exts[0]}`).replace(/[^\w.\- ()]/g, '_').slice(0, 120);
  const key = crypto.randomBytes(16).toString('hex');
  const upload = getBucket().openUploadStream(`${key}.${type.exts[0]}`, {
    contentType: type.mime,
    metadata: { ticketId: String(ticketId), filename: safeName },
  });
  await pipeline(Readable.from(buffer), upload);

  const attachment = {
    key,
    fileId: upload.id,
    filename: safeName,
    contentType: type.mime,
    size: buffer.length,
    uploadedAt: new Date(),
  };

  const updated = await Ticket.findOneAndUpdate(
    filter,
    { $push: { attachments: attachment } },
    { returnDocument: 'after' }
  ).lean();
  if (!updated) {
    await deleteTicketAttachmentFile(upload.id);
    throw ApiError.notFound('Ticket not found');
  }

  logger.info({ ticketId: String(ticketId), size: buffer.length, mime: type.mime }, 'Ticket attachment added');
  return { ticket: updated, attachment };
};

/** Streams an attachment by its unguessable 32-hex key. */
export const sendTicketAttachment = async (res, key) => {
  const ticket = await Ticket.findOne(
    { $or: [{ 'attachments.key': key }, { 'messages.attachments.key': key }] },
    { attachments: 1, 'messages.attachments': 1 }
  ).lean();

  let attachment = ticket?.attachments?.find((a) => a.key === key);
  if (!attachment && ticket?.messages) {
    for (const msg of ticket.messages) {
      const found = msg.attachments?.find((a) => a.key === key);
      if (found) {
        attachment = found;
        break;
      }
    }
  }

  const [file] = attachment ? await getBucket().find({ _id: attachment.fileId }).limit(1).toArray() : [];
  if (!file) throw ApiError.notFound('Attachment not found');

  res.set({
    'Content-Type': attachment.contentType,
    'Content-Length': String(file.length),
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  await pipeline(getBucket().openDownloadStream(attachment.fileId), res);
};
