import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { RefurbishedPhone } from '../models/index.js';
import { REFURBISHED_IMAGE_SLOTS } from '../models/RefurbishedPhone.js';
import { ApiError } from '../utils/ApiError.js';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_MB } from './productImage.service.js';

// Refurbished phone photos (front, back, extra) live in GridFS (refurbishedImages.files / .chunks).
// Served publicly under an unguessable random key so they load inside <img> tags across origins.

const getBucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'refurbishedImages' });

const assertSlot = (slot) => {
  if (!REFURBISHED_IMAGE_SLOTS.includes(slot)) {
    throw ApiError.unprocessable('Invalid image slot', [{ field: 'slot', message: 'Use front, back, or extra' }]);
  }
};

const deleteFileQuietly = async (fileId) => {
  if (!fileId) return;
  try {
    await getBucket().delete(fileId);
  } catch (err) {
    logger.warn({ err, fileId: String(fileId) }, 'Could not delete refurbished image file');
  }
};

/** Deletes the photos of deleted refurbished units. Never throws. */
export const deleteRefurbishedImageFiles = async (fileIds) => {
  for (const fileId of fileIds) await deleteFileQuietly(fileId);
};

/** Attaches (or replaces) a photo for one slot (front | back | extra) on a refurbished phone. */
export const attachRefurbishedImage = async (unitId, slot, buffer, admin) => {
  assertSlot(slot);

  const existing = await RefurbishedPhone.findById(unitId, { _id: 1 }).lean();
  if (!existing) throw ApiError.notFound('Refurbished phone not found');

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw ApiError.unprocessable('No image received', [{ field: 'file', message: 'Choose an image to upload' }]);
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
    metadata: { refurbishedPhoneId: String(unitId), slot },
  });
  await pipeline(Readable.from(buffer), upload);
  const fileId = upload.id;

  const fieldPath = `images.${slot}`;
  let previous;
  try {
    previous = await RefurbishedPhone.findOneAndUpdate(
      { _id: unitId },
      {
        $set: {
          [fieldPath]: {
            key,
            fileId,
            contentType: type.mime,
            size: buffer.length,
            uploadedAt: new Date(),
            uploadedBy: admin._id,
          },
          updatedBy: admin._id,
        },
      },
      { returnDocument: 'before', projection: { images: 1 } }
    ).lean();
    if (!previous) throw ApiError.notFound('Refurbished phone not found');
  } catch (err) {
    await deleteFileQuietly(fileId);
    throw err;
  }

  await deleteFileQuietly(previous.images?.[slot]?.fileId);
  logger.info({ unitId: String(unitId), slot, adminId: admin.id, contentType: type.mime, size: buffer.length }, 'Refurbished image uploaded');
};

export const removeRefurbishedImage = async (unitId, slot, admin) => {
  assertSlot(slot);
  const unit = await RefurbishedPhone.findById(unitId, { images: 1 }).lean();
  if (!unit) throw ApiError.notFound('Refurbished phone not found');
  const img = unit.images?.[slot];
  if (!img?.fileId) throw ApiError.notFound(`No ${slot} image is attached to this phone`);

  const fieldPath = `images.${slot}`;
  await RefurbishedPhone.updateOne(
    { _id: unitId, [`${fieldPath}.fileId`]: img.fileId },
    { $set: { [fieldPath]: null, updatedBy: admin._id } }
  );
  await deleteFileQuietly(img.fileId);
  logger.info({ unitId: String(unitId), slot, adminId: admin.id }, 'Refurbished image removed');
};

/** Public: streams a refurbished phone image by its random key. */
export const sendRefurbishedImage = async (res, key) => {
  const unit = await RefurbishedPhone.findOne(
    {
      $or: [
        { 'images.front.key': key },
        { 'images.back.key': key },
        { 'images.extra.key': key },
      ],
    },
    { images: 1 }
  ).lean();

  const image = REFURBISHED_IMAGE_SLOTS.map((s) => unit?.images?.[s]).find((img) => img?.key === key);
  const [file] = image ? await getBucket().find({ _id: image.fileId }).limit(1).toArray() : [];
  if (!file) throw ApiError.notFound('Image not found');

  res.set({
    'Content-Type': image.contentType,
    'Content-Length': String(file.length),
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  await pipeline(getBucket().openDownloadStream(image.fileId), res);
};
