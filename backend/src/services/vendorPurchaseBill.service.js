import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { VendorPurchase } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_MB } from './productImage.service.js';

// Vendor purchase bill / invoice photos live in GridFS ("vendorPurchaseBills")
// and are served under an unguessable 32-hex key for admin preview.
const BUCKET_NAME = 'vendorPurchaseBills';
const getBucket = () =>
  new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET_NAME });

const deleteFileQuietly = async (fileId) => {
  if (!fileId) return;
  try {
    await getBucket().delete(fileId);
  } catch (err) {
    logger.warn({ err, fileId: String(fileId) }, 'Could not delete vendor purchase bill image');
  }
};

/** Uploads (or replaces) the bill image on a VendorPurchase record. */
export const attachVendorPurchaseBill = async (poId, buffer, admin) => {
  const po = await VendorPurchase.findById(poId);
  if (!po) throw ApiError.notFound('Purchase order not found.');

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw ApiError.unprocessable('No image received', [
      { field: 'file', message: 'Choose a bill image to upload' },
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

  const key = crypto.randomBytes(16).toString('hex');
  const upload = getBucket().openUploadStream(`${key}.${type.exts[0]}`, {
    contentType: type.mime,
    metadata: { vendorPurchaseId: String(poId), key, uploadedBy: String(admin._id) },
  });
  await pipeline(Readable.from(buffer), upload);
  const fileId = upload.id;
  const oldFileId = po.billImage?.fileId ?? null;

  try {
    po.billImage = {
      key,
      fileId,
      contentType: type.mime,
      size: buffer.length,
      uploadedAt: new Date(),
      uploadedBy: admin._id,
    };
    po.updatedBy = admin._id;
    await po.save();
  } catch (err) {
    await deleteFileQuietly(fileId);
    throw err;
  }

  if (oldFileId) await deleteFileQuietly(oldFileId);

  logger.info(
    { vendorPurchaseId: poId, key, adminId: admin.id, contentType: type.mime, size: buffer.length },
    'Vendor purchase bill image uploaded'
  );
  return po.toObject();
};

/** Removes the bill image from a VendorPurchase record. */
export const removeVendorPurchaseBill = async (poId, admin) => {
  const po = await VendorPurchase.findById(poId);
  if (!po) throw ApiError.notFound('Purchase order not found.');

  const oldFileId = po.billImage?.fileId ?? null;
  po.billImage = undefined;
  po.updatedBy = admin._id;
  await po.save();

  if (oldFileId) await deleteFileQuietly(oldFileId);

  logger.info({ vendorPurchaseId: poId, adminId: admin.id }, 'Vendor purchase bill image removed');
  return po.toObject();
};

/** Streams a vendor purchase bill image by its unguessable 32-hex key. */
export const sendVendorPurchaseBill = async (res, key) => {
  const po = await VendorPurchase.findOne({ 'billImage.key': key }, { billImage: 1 }).lean();
  const fileId = po?.billImage?.fileId ?? null;
  const [file] = fileId ? await getBucket().find({ _id: fileId }).limit(1).toArray() : [];
  if (!file) throw ApiError.notFound('Purchase bill image not found');

  res.set({
    'Content-Type': po.billImage.contentType || file.contentType || 'image/jpeg',
    'Content-Length': String(file.length),
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  await pipeline(getBucket().openDownloadStream(fileId), res);
};
