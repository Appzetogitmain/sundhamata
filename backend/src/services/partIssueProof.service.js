import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { PartIssue } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_IMAGE_MB } from './productImage.service.js';

// Damage / mismatch proof photos for WhatsApp spare-parts returns, exchanges & rejections
// live in GridFS ("partIssueProofs") and are served by an unguessable 32-hex key.
const BUCKET_NAME = 'partIssueProofs';
const getBucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET_NAME });

/** Validates and stores a proof image before creating the return/exchange/rejection record. */
export const uploadPartIssueProof = async (buffer, admin) => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw ApiError.unprocessable('No image received', [
      { field: 'file', message: 'Upload a damage proof photo' },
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
    metadata: { key, uploadedBy: String(admin._id) },
  });
  await pipeline(Readable.from(buffer), upload);

  logger.info(
    { key, adminId: admin.id, contentType: type.mime, size: buffer.length },
    'Part issue proof image uploaded'
  );
  return {
    key,
    path: `/part-issue-proofs/${key}`,
    contentType: type.mime,
    size: buffer.length,
    uploadedAt: new Date(),
  };
};

/** Looks up a previously uploaded proof file by key; throws 422 if missing. */
export const resolveProofByKey = async (key, admin, { required = false } = {}) => {
  if (!key) {
    if (required) {
      throw ApiError.unprocessable('Damage proof photo is required for damaged/broken parts.', [
        { field: 'proofKey', message: 'Upload a damage proof photo' },
      ]);
    }
    return null;
  }
  const [file] = await getBucket().find({ 'metadata.key': key }).limit(1).toArray();
  if (!file) {
    throw ApiError.unprocessable('Uploaded damage proof photo was not found. Please upload it again.', [
      { field: 'proofKey', message: 'Invalid proof photo key' },
    ]);
  }
  return {
    key,
    fileId: file._id,
    contentType: file.contentType || 'image/jpeg',
    size: file.length,
    uploadedAt: file.uploadDate || new Date(),
    uploadedBy: admin._id,
  };
};

/** Streams a proof image by its unguessable 32-hex key. */
export const sendPartIssueProof = async (res, key) => {
  const issue = await PartIssue.findOne({ 'proofImage.key': key }, { proofImage: 1 }).lean();
  let fileId = issue?.proofImage?.fileId ?? null;
  let contentType = issue?.proofImage?.contentType ?? null;

  if (!fileId) {
    const [pendingFile] = await getBucket().find({ 'metadata.key': key }).limit(1).toArray();
    if (!pendingFile) throw ApiError.notFound('Proof image not found');
    fileId = pendingFile._id;
    contentType = pendingFile.contentType || 'image/jpeg';
  }

  const [file] = await getBucket().find({ _id: fileId }).limit(1).toArray();
  if (!file) throw ApiError.notFound('Proof image not found');

  res.set({
    'Content-Type': contentType,
    'Content-Length': String(file.length),
    'Cache-Control': 'private, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  await pipeline(getBucket().openDownloadStream(fileId), res);
};
