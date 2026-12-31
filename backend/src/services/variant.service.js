import { logger } from '../config/logger.js';
import { VariantOption } from '../models/index.js';
import {
  DEFAULT_VARIANT_PRESETS,
  cleanVariantLabel,
  variantKeyOf,
} from '../models/VariantOption.js';
import { ApiError } from '../utils/ApiError.js';
import { containsRegex } from '../utils/query.js';

const serializeVariant = (v) => ({
  id: v._id.toString(),
  label: v.label,
  normalizedKey: v.normalizedKey,
  sortOrder: v.sortOrder ?? 100,
  isActive: v.isActive !== false,
  usageCount: v.usageCount ?? 0,
  source: v.source ?? 'admin',
  createdAt: v.createdAt,
  updatedAt: v.updatedAt,
});

const duplicateError = (label) =>
  ApiError.conflict(`Variant "${label}" already exists`, [
    { field: 'label', message: 'Already exists' },
  ]);

let seedPromise = null;

/** Seeds default RAM/ROM presets once when the collection is empty. */
export const ensureDefaultVariants = async () => {
  if (await VariantOption.estimatedDocumentCount()) return;
  seedPromise ??= (async () => {
    const ops = DEFAULT_VARIANT_PRESETS.map((label, idx) => {
      const normalizedKey = variantKeyOf(label);
      return {
        updateOne: {
          filter: { normalizedKey },
          update: {
            $setOnInsert: {
              label,
              normalizedKey,
              sortOrder: (idx + 1) * 10,
              isActive: true,
              usageCount: 0,
              source: 'default',
            },
          },
          upsert: true,
        },
      };
    });
    if (ops.length) await VariantOption.bulkWrite(ops, { ordered: false });
    logger.info({ count: ops.length }, 'Default phone variant presets seeded');
  })().finally(() => {
    seedPromise = null;
  });
  await seedPromise;
};

export const listVariants = async ({ search, includeInactive = false } = {}) => {
  await ensureDefaultVariants();
  const filter = {};
  if (!includeInactive) filter.isActive = true;
  if (search) filter.label = containsRegex(search);
  const rows = await VariantOption.find(filter)
    .sort({ sortOrder: 1, usageCount: -1, label: 1 })
    .lean();
  return rows.map(serializeVariant);
};

export const listPublicVariants = async () => {
  const items = await listVariants({ includeInactive: false });
  return items.map((v) => v.label);
};

export const createVariant = async (data) => {
  await ensureDefaultVariants();
  const label = cleanVariantLabel(data.label);
  const normalizedKey = variantKeyOf(label);
  if (!label || !normalizedKey) {
    throw ApiError.unprocessable('Variant label is required', [
      { field: 'label', message: 'Variant label is required' },
    ]);
  }
  if (await VariantOption.exists({ normalizedKey })) throw duplicateError(label);
  try {
    const created = await VariantOption.create({
      label,
      normalizedKey,
      sortOrder: data.sortOrder ?? 200,
      isActive: data.isActive ?? true,
      source: 'admin',
    });
    return serializeVariant(created.toObject());
  } catch (err) {
    if (err?.code === 11000) throw duplicateError(label);
    throw err;
  }
};

export const updateVariant = async (id, patch) => {
  const $set = {};
  if (patch.label !== undefined) {
    const label = cleanVariantLabel(patch.label);
    const normalizedKey = variantKeyOf(label);
    if (!label || !normalizedKey) {
      throw ApiError.unprocessable('Variant label is required', [
        { field: 'label', message: 'Variant label is required' },
      ]);
    }
    if (await VariantOption.exists({ normalizedKey, _id: { $ne: id } })) {
      throw duplicateError(label);
    }
    $set.label = label;
    $set.normalizedKey = normalizedKey;
  }
  if (patch.sortOrder !== undefined) $set.sortOrder = patch.sortOrder;
  if (patch.isActive !== undefined) $set.isActive = patch.isActive;

  try {
    const updated = await VariantOption.findByIdAndUpdate(
      id,
      { $set },
      { returnDocument: 'after', runValidators: true }
    ).lean();
    if (!updated) throw ApiError.notFound('Variant not found');
    return serializeVariant(updated);
  } catch (err) {
    if (err?.code === 11000) throw duplicateError($set.label ?? patch.label);
    throw err;
  }
};

export const deleteVariant = async (id) => {
  const deleted = await VariantOption.findByIdAndDelete(id).lean();
  if (!deleted) throw ApiError.notFound('Variant not found');
  return { deleted: true, id: deleted._id.toString(), label: deleted.label };
};

export const restoreDefaultVariants = async () => {
  const ops = DEFAULT_VARIANT_PRESETS.map((label, idx) => {
    const normalizedKey = variantKeyOf(label);
    return {
      updateOne: {
        filter: { normalizedKey },
        update: {
          $setOnInsert: {
            label,
            normalizedKey,
            sortOrder: (idx + 1) * 10,
            isActive: true,
            usageCount: 0,
            source: 'default',
          },
        },
        upsert: true,
      },
    };
  });
  const result = ops.length ? await VariantOption.bulkWrite(ops, { ordered: false }) : null;
  const items = await listVariants({ includeInactive: true });
  return { added: result?.upsertedCount ?? 0, items };
};

/**
 * Best-effort auto-remember for variants submitted on sales, exchanges, or refurbished listings.
 * Never throws so primary billing/inventory actions stay resilient.
 */
export const rememberVariants = async (labels = []) => {
  const unique = new Map();
  for (const raw of labels) {
    const label = cleanVariantLabel(raw);
    if (!label || label.length > 60) continue;
    const normalizedKey = variantKeyOf(label);
    if (!normalizedKey || unique.has(normalizedKey)) continue;
    unique.set(normalizedKey, label);
  }
  if (unique.size === 0) return;

  try {
    await ensureDefaultVariants();
    const ops = [...unique.entries()].map(([normalizedKey, label]) => ({
      updateOne: {
        filter: { normalizedKey },
        update: {
          $setOnInsert: {
            label,
            normalizedKey,
            sortOrder: 500,
            isActive: true,
            source: 'auto',
          },
          $inc: { usageCount: 1 },
        },
        upsert: true,
      },
    }));
    await VariantOption.bulkWrite(ops, { ordered: false });
  } catch (err) {
    logger.warn({ err, count: unique.size }, 'Could not remember variant options');
  }
};
