import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { Vendor } from '../models/index.js';
import { VENDOR_PAYMENT_STATUSES } from '../models/Vendor.js';
import { ApiError } from '../utils/ApiError.js';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_MB } from './productImage.service.js';

// Vendor payment proof images live in GridFS (vendorPaymentProofs.files / .chunks)
// and are served under an unguessable 32-hex key so admins can view them anytime.
const getBucket = () =>
  new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'vendorPaymentProofs' });

const deleteFileQuietly = async (fileId) => {
  if (!fileId) return;
  try {
    await getBucket().delete(fileId);
  } catch (err) {
    logger.warn({ err, fileId: String(fileId) }, 'Could not delete vendor payment proof file');
  }
};

/** Deletes payment proof files for a deleted vendor. Never throws. */
export const deleteVendorPaymentProofFiles = async (fileIds) => {
  for (const fileId of fileIds.filter(Boolean)) await deleteFileQuietly(fileId);
};

/** Uploads a payment proof image and appends it to the vendor's paymentProofs history (and optionally links to a payment). */
export const attachVendorPaymentProof = async (vendorId, buffer, status, admin, paymentId = null) => {
  const vendor = await Vendor.findById(vendorId);
  if (!vendor) throw ApiError.notFound('Vendor not found');

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw ApiError.unprocessable('No image received', [
      { field: 'file', message: 'Choose a payment proof image to upload' },
    ]);
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new ApiError(413, `Image is too large. Maximum size is ${MAX_IMAGE_MB} MB.`);
  }
  const type = IMAGE_TYPES.find((t) => t.matches(buffer, ''));
  if (!type) {
    throw ApiError.unprocessable('Unsupported image type', [
      { field: 'file', message: 'Upload a JPG, PNG, WebP or GIF image' },
    ]);
  }

  const proofStatus = VENDOR_PAYMENT_STATUSES.includes(status)
    ? status
    : vendor.paymentStatus ?? 'pending';

  const key = crypto.randomBytes(16).toString('hex');
  const upload = getBucket().openUploadStream(`${key}.${type.exts[0]}`, {
    contentType: type.mime,
    metadata: { vendorId: String(vendorId), status: proofStatus, ...(paymentId ? { paymentId: String(paymentId) } : {}) },
  });
  await pipeline(Readable.from(buffer), upload);
  const fileId = upload.id;

  try {
    vendor.paymentProofs.push({
      key,
      fileId,
      contentType: type.mime,
      size: buffer.length,
      status: proofStatus,
      uploadedAt: new Date(),
      uploadedBy: admin._id,
    });
    if (paymentId) {
      const paymentEntry = vendor.payments?.id(paymentId);
      if (paymentEntry) {
        paymentEntry.proofId = fileId;
        paymentEntry.proofKey = key;
        paymentEntry.proofContentType = type.mime;
        paymentEntry.proofSize = buffer.length;
      }
    }
    vendor.updatedBy = admin._id;
    await vendor.save();
  } catch (err) {
    await deleteFileQuietly(fileId);
    throw err;
  }

  logger.info(
    { vendorId, adminId: admin.id, status: proofStatus, contentType: type.mime, size: buffer.length },
    'Vendor payment proof uploaded'
  );
  return vendor.toObject();
};

/** Streams a vendor payment proof image by its unguessable random key. */
export const sendVendorPaymentProof = async (res, key) => {
  const vendor = await Vendor.findOne({ 'paymentProofs.key': key }, { paymentProofs: 1 }).lean();
  const proof = vendor?.paymentProofs?.find((p) => p.key === key);
  const [file] = proof ? await getBucket().find({ _id: proof.fileId }).limit(1).toArray() : [];
  if (!file) throw ApiError.notFound('Payment proof image not found');

  res.set({
    'Content-Type': proof.contentType,
    'Content-Length': String(file.length),
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  await pipeline(getBucket().openDownloadStream(proof.fileId), res);
};
