import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { Product } from '../models/index.js';
import { PRODUCT_IMAGE_SLOTS, colorKeyOf } from '../models/Product.js';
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

/**
 * Uploads (or replaces) a per-color catalog image slot (front | back | infographic).
 */
export const setColorCatalogImage = async (productId, rawColor, slot, buffer) => {
  assertSlot(slot);
  const color = String(rawColor ?? '').trim().replace(/\s+/g, ' ');
  const colorKey = colorKeyOf(color);
  if (!colorKey || color.length > 40) {
    throw ApiError.unprocessable('Invalid color name', [{ field: 'color', message: 'Enter a color name (1–40 chars)' }]);
  }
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

  const product = await Product.findById(productId);
  if (!product) throw ApiError.notFound('Product not found');

  const key = crypto.randomBytes(16).toString('hex');
  const upload = getBucket().openUploadStream(`${key}.${type.exts[0]}`, {
    contentType: type.mime,
    metadata: { productId: String(productId), color, colorKey, slot },
  });
  await pipeline(Readable.from(buffer), upload);

  const imageDoc = {
    key,
    fileId: upload.id,
    contentType: type.mime,
    size: buffer.length,
    uploadedAt: new Date(),
  };

  let previousFileId = null;
  try {
    let entry = (product.colorImages ?? []).find((c) => c.colorKey === colorKey);
    if (entry) {
      previousFileId = entry.images?.[slot]?.fileId ?? null;
      entry.color = color;
      entry.images = entry.images ?? { front: null, back: null, infographic: null };
      entry.images[slot] = imageDoc;
    } else {
      product.colorImages.push({
        color,
        colorKey,
        images: {
          front: slot === 'front' ? imageDoc : null,
          back: slot === 'back' ? imageDoc : null,
          infographic: slot === 'infographic' ? imageDoc : null,
        },
      });
    }
    product.markModified('colorImages');
    await product.save();
  } catch (err) {
    await deleteCatalogImageFile(upload.id);
    throw err;
  }

  await deleteCatalogImageFile(previousFileId);
  logger.info({ productId: String(productId), color, slot, size: buffer.length }, 'Catalog color image saved');
  return product.toObject();
};

export const removeColorCatalogImage = async (productId, rawColor, slot) => {
  assertSlot(slot);
  const colorKey = colorKeyOf(rawColor);
  if (!colorKey) throw ApiError.unprocessable('Invalid color name');

  const product = await Product.findById(productId);
  if (!product) throw ApiError.notFound('Product not found');

  const entry = (product.colorImages ?? []).find((c) => c.colorKey === colorKey);
  if (!entry || !entry.images?.[slot]) return product.toObject();

  const previousFileId = entry.images[slot]?.fileId ?? null;
  entry.images[slot] = null;

  const hasAnyRemaining = PRODUCT_IMAGE_SLOTS.some((s) => Boolean(entry.images?.[s]?.key));
  if (!hasAnyRemaining) {
    product.colorImages = product.colorImages.filter((c) => c.colorKey !== colorKey);
  }
  product.markModified('colorImages');
  await product.save();
  await deleteCatalogImageFile(previousFileId);
  return product.toObject();
};

/** Streams a catalog product image (default or per-color) by its unguessable 32-hex key. */
export const sendCatalogImage = async (res, key) => {
  const orQuery = [
    ...PRODUCT_IMAGE_SLOTS.map((slot) => ({ [`images.${slot}.key`]: key })),
    ...PRODUCT_IMAGE_SLOTS.map((slot) => ({ [`colorImages.images.${slot}.key`]: key })),
  ];
  const product = await Product.findOne(
    { $or: orQuery },
    { images: 1, colorImages: 1 }
  ).lean();

  let img = PRODUCT_IMAGE_SLOTS.map((slot) => product?.images?.[slot]).find((i) => i?.key === key);
  if (!img && product?.colorImages?.length) {
    for (const entry of product.colorImages) {
      const found = PRODUCT_IMAGE_SLOTS.map((slot) => entry.images?.[slot]).find((i) => i?.key === key);
      if (found) {
        img = found;
        break;
      }
    }
  }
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
