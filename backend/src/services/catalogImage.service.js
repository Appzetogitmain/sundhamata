import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { Product } from '../models/index.js';
import { PRODUCT_IMAGE_SLOTS } from '../models/Product.js';
import { ApiError } from '../utils/ApiError.js';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_MB } from './productImage.service.js';

const getBucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'catalogImages' });

export const deleteCatalogImageFile = async (fileId) => {
  if (!fileId) return;
  try {
    await getBucket().delete(fileId);
  } catch (err) {
    logger.warn({ err, fileId: String(fileId) }, 'Could not delete catalog image file');
  }
};

const assertSlot = (slot) => {
  if (!PRODUCT_IMAGE_SLOTS.includes(slot)) {
    throw ApiError.unprocessable('Invalid image slot', [{ field: 'slot', message: `Use one of: ${PRODUCT_IMAGE_SLOTS.join(', ')}` }]);
  }
};

/**
 * Uploads (or replaces) a catalog image slot (front | back | infographic) for a Product.
 */
export const setCatalogImage = async (productId, slot, buffer) => {
  assertSlot(slot);
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw ApiError.unprocessable('No image received', [{ field: 'file', message: 'Choose an image to upload' }]);
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new ApiError(413, `Image is too large. Maximum size is ${MAX_IMAGE_MB} MB.`);
  }
  const type = IMAGE_TYPES.find((t) => t.matches(buffer, ''));
  if (!type) {
    throw ApiError.unprocessable('Unsupported image type', [{ field: 'file', message: 'Upload a JPG, PNG, WebP or GIF image' }]);
  }

  const product = await Product.findById(productId, { images: 1 }).lean();
  if (!product) throw ApiError.notFound('Product not found');

  const key = crypto.randomBytes(16).toString('hex');
  const upload = getBucket().openUploadStream(`${key}.${type.exts[0]}`, {
    contentType: type.mime,
    metadata: { productId: String(productId), slot },
  });
  await pipeline(Readable.from(buffer), upload);

  const imageDoc = {
    key,
    fileId: upload.id,
    contentType: type.mime,
    size: buffer.length,
    uploadedAt: new Date(),
  };

  const before = await Product.findByIdAndUpdate(
    productId,
    { $set: { [`images.${slot}`]: imageDoc } },
    { returnDocument: 'before', projection: { images: 1 } }
  ).lean();

  if (!before) {
    await deleteCatalogImageFile(upload.id);
    throw ApiError.notFound('Product not found');
  }
  await deleteCatalogImageFile(before.images?.[slot]?.fileId);
  logger.info({ productId: String(productId), slot, size: buffer.length }, 'Catalog product image saved');
  return Product.findById(productId).lean();
};

export const removeCatalogImage = async (productId, slot) => {
  assertSlot(slot);
  const before = await Product.findByIdAndUpdate(
    productId,
    { $set: { [`images.${slot}`]: null } },
    { returnDocument: 'before', projection: { images: 1 } }
  ).lean();
  if (!before) throw ApiError.notFound('Product not found');
  await deleteCatalogImageFile(before.images?.[slot]?.fileId);
  return Product.findById(productId).lean();
};

/** Streams a catalog product image by its unguessable 32-hex key. */
export const sendCatalogImage = async (res, key) => {
  const product = await Product.findOne(
    { $or: PRODUCT_IMAGE_SLOTS.map((slot) => ({ [`images.${slot}.key`]: key })) },
    { images: 1 }
  ).lean();

  const img = PRODUCT_IMAGE_SLOTS.map((slot) => product?.images?.[slot]).find((i) => i?.key === key);
  const [file] = img ? await getBucket().find({ _id: img.fileId }).limit(1).toArray() : [];
  if (!file) throw ApiError.notFound('Image not found');

  res.set({
    'Content-Type': img.contentType,
    'Content-Length': String(file.length),
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  await pipeline(getBucket().openDownloadStream(img.fileId), res);
};
