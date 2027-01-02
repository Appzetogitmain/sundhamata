import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { RepairJob } from '../models/index.js';
import { MAX_REPAIR_EXTRA_IMAGES, REPAIR_IMAGE_SLOTS } from '../models/RepairJob.js';
import { ApiError } from '../utils/ApiError.js';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_MB } from './productImage.service.js';

// Repair job card intake photos (front, back, plus multiple optional extras) live in GridFS
// (repairImages.files / .chunks) and are served under an unguessable 32-hex key.

const getBucket = () =>
  new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'repairImages' });

const assertSlot = (slot) => {
  if (!REPAIR_IMAGE_SLOTS.includes(slot)) {
    throw ApiError.unprocessable('Invalid image slot', [
      { field: 'slot', message: 'Use front, back, or extra' },
    ]);
  }
};

const deleteFileQuietly = async (fileId) => {
  if (!fileId) return;
  try {
    await getBucket().delete(fileId);
  } catch (err) {
    logger.warn({ err, fileId: String(fileId) }, 'Could not delete repair image file');
  }
};

/** Deletes the photos of a deleted repair job card. Never throws. */
export const deleteRepairImageFiles = async (fileIds) => {
  for (const fileId of (fileIds ?? []).filter(Boolean)) await deleteFileQuietly(fileId);
};

const validateAndStoreImage = async (jobId, slotLabel, buffer, admin) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw ApiError.unprocessable('No image received', [
      { field: 'file', message: 'Choose an image to upload' },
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
    metadata: { repairJobId: String(jobId), slot: slotLabel },
  });
  await pipeline(Readable.from(buffer), upload);
  return {
    key,
    fileId: upload.id,
    contentType: type.mime,
    size: buffer.length,
    uploadedAt: new Date(),
    uploadedBy: admin._id,
  };
};

/** Attaches (or replaces) a photo for one slot (front | back | extra) on a repair job card. */
export const attachRepairImage = async (jobId, slot, buffer, admin) => {
  assertSlot(slot);

  const existing = await RepairJob.findById(jobId, { _id: 1 }).lean();
  if (!existing) throw ApiError.notFound('Repair job card not found');

  const record = await validateAndStoreImage(jobId, slot, buffer, admin);
  const fieldPath = `images.${slot}`;
  let previous;
  try {
    previous = await RepairJob.findOneAndUpdate(
      { _id: jobId },
      {
        $set: {
          [fieldPath]: record,
          updatedBy: admin._id,
        },
      },
      { returnDocument: 'before', projection: { images: 1 } }
    ).lean();
    if (!previous) throw ApiError.notFound('Repair job card not found');
  } catch (err) {
    await deleteFileQuietly(record.fileId);
    throw err;
  }

  await deleteFileQuietly(previous.images?.[slot]?.fileId);
  logger.info(
    { jobId: String(jobId), slot, adminId: admin.id, contentType: record.contentType, size: record.size },
    'Repair image uploaded'
  );
};

/** Appends an additional intake photo to `images.extras` (up to MAX_REPAIR_EXTRA_IMAGES including legacy `extra`). */
export const addRepairExtraImage = async (jobId, buffer, admin) => {
  const existing = await RepairJob.findById(jobId, { images: 1 }).lean();
  if (!existing) throw ApiError.notFound('Repair job card not found');

  const currentCount =
    (existing.images?.extra?.key ? 1 : 0) + (existing.images?.extras?.length ?? 0);
  if (currentCount >= MAX_REPAIR_EXTRA_IMAGES) {
    throw ApiError.unprocessable(`Maximum ${MAX_REPAIR_EXTRA_IMAGES} extra photos allowed.`);
  }

  const record = await validateAndStoreImage(jobId, 'extras', buffer, admin);
  try {
    const updated = await RepairJob.findOneAndUpdate(
      { _id: jobId },
      {
        $push: { 'images.extras': record },
        $set: { updatedBy: admin._id },
      },
      { returnDocument: 'after', projection: { _id: 1 } }
    ).lean();
    if (!updated) throw ApiError.notFound('Repair job card not found');
  } catch (err) {
    await deleteFileQuietly(record.fileId);
    throw err;
  }

  logger.info(
    { jobId: String(jobId), slot: 'extras', adminId: admin.id, contentType: record.contentType, size: record.size },
    'Repair extra image uploaded'
  );
};

export const removeRepairImage = async (jobId, slot, admin) => {
  assertSlot(slot);
  const job = await RepairJob.findById(jobId, { images: 1 }).lean();
  if (!job) throw ApiError.notFound('Repair job card not found');
  const img = job.images?.[slot];
  if (!img?.fileId) throw ApiError.notFound(`No ${slot} image is attached to this job card`);

  const fieldPath = `images.${slot}`;
  await RepairJob.updateOne(
    { _id: jobId, [`${fieldPath}.fileId`]: img.fileId },
    { $set: { [fieldPath]: null, updatedBy: admin._id } }
  );
  await deleteFileQuietly(img.fileId);
  logger.info({ jobId: String(jobId), slot, adminId: admin.id }, 'Repair image removed');
};

/** Removes an extra photo by its 32-hex key (handles both legacy `images.extra` and `images.extras[]`). */
export const removeRepairExtraImage = async (jobId, key, admin) => {
  const job = await RepairJob.findById(jobId, { images: 1 }).lean();
  if (!job) throw ApiError.notFound('Repair job card not found');

  if (job.images?.extra?.key === key) {
    const fileId = job.images.extra.fileId;
    await RepairJob.updateOne(
      { _id: jobId, 'images.extra.key': key },
      { $set: { 'images.extra': null, updatedBy: admin._id } }
    );
    await deleteFileQuietly(fileId);
    logger.info({ jobId: String(jobId), slot: 'extra', adminId: admin.id }, 'Repair extra image removed');
    return;
  }

  const found = (job.images?.extras ?? []).find((img) => img?.key === key);
  if (!found?.fileId) throw ApiError.notFound('Extra image not found on this job card');

  await RepairJob.updateOne(
    { _id: jobId },
    { $pull: { 'images.extras': { key } }, $set: { updatedBy: admin._id } }
  );
  await deleteFileQuietly(found.fileId);
  logger.info({ jobId: String(jobId), slot: 'extras', adminId: admin.id }, 'Repair extra image removed');
};

/** Streams a repair job device photo by its unguessable 32-hex key. */
export const sendRepairImage = async (res, key) => {
  const job = await RepairJob.findOne(
    {
      $or: [
        { 'images.front.key': key },
        { 'images.back.key': key },
        { 'images.extra.key': key },
        { 'images.extras.key': key },
      ],
    },
    { images: 1 }
  ).lean();

  const image =
    REPAIR_IMAGE_SLOTS.map((s) => job?.images?.[s]).find((img) => img?.key === key) ||
    (job?.images?.extras ?? []).find((img) => img?.key === key);
  const [file] = image ? await getBucket().find({ _id: image.fileId }).limit(1).toArray() : [];
  if (!file) throw ApiError.notFound('Image not found');

  res.set({
    'Content-Type': image.contentType,
    'Content-Length': String(file.length),
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  await pipeline(getBucket().openDownloadStream(image.fileId), res);
};
