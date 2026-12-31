import { logger } from '../config/logger.js';
import { Product, Purchase } from '../models/index.js';
import { productKeyOf } from '../models/Product.js';
import { PURCHASE_STATUSES } from '../models/Purchase.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';
import { serializeProduct } from '../utils/serializers.js';
import { resolveBrandAndModelRefs } from './category.service.js';

const MAX_CHOICES = 12;

/** Adds `value` to the front of a most-recent-first list (no duplicates, ignoring case). */
const pushRecent = (list = [], value) => {
  if (!value) return list;
  const rest = list.filter((item) => item.toLowerCase() !== value.toLowerCase());
  return [value, ...rest].slice(0, MAX_CHOICES);
};

/**
 * Remembers the products of a recorded purchase (one entry per product name).
 * Best effort: the purchase is already saved, so a catalog problem never fails it.
 * @param {Array<{ product, category, pricing, warranty, purchaseDate }>} lines
 */
export const learnFromPurchaseLines = async (lines) => {
  for (const line of lines) {
    try {
      const nameKey = productKeyOf(line.product.name);
      if (!nameKey) continue;
      const existing = await Product.findOne({ nameKey }).lean();
      const soldAt = line.purchaseDate ?? new Date();
      const isLatest = !existing?.lastSoldAt || soldAt >= existing.lastSoldAt;
      const update = {
        $setOnInsert: { name: line.product.name.trim().replace(/\s+/g, ' '), nameKey, source: 'purchase' },
        $inc: { timesSold: 1 },
        $set: {
          variants: pushRecent(existing?.variants, line.product.variant),
          colors: pushRecent(existing?.colors, line.product.color),
        },
      };
      // The newest sale decides the suggested category, brand, model, price and warranty
      if (isLatest) {
        const refs = await resolveBrandAndModelRefs({
          category: line.category,
          brand: line.product.brand,
          model: line.product.model,
          createIfMissing: true,
        }).catch(() => ({ brandId: null, modelId: null }));
        Object.assign(update.$set, {
          category: line.category,
          lastSoldAt: soldAt,
          lastPrice: line.pricing?.purchaseAmount ?? existing?.lastPrice ?? null,
          warrantyMonths: line.warranty?.months ?? 0,
          ...(line.product.brand ? { brand: refs.brandName || line.product.brand } : {}),
          ...(line.product.model ? { model: refs.modelName || line.product.model } : {}),
          ...(refs.brandId ? { brandId: refs.brandId } : {}),
          ...(refs.modelId ? { modelId: refs.modelId } : {}),
          ...(line.product.hsn ? { hsn: line.product.hsn } : {}),
        });
      }
      await Product.updateOne({ nameKey }, update, { upsert: true });
    } catch (err) {
      logger.warn({ err, product: line?.product?.name }, 'Could not update the product catalog');
    }
  }
};

let rebuildPromise = null;

/** Fills an empty catalog from all past purchases (runs once, e.g. right after this feature ships). */
export const ensureCatalogBuilt = async () => {
  if (await Product.estimatedDocumentCount()) return;
  rebuildPromise ??= (async () => {
    const lines = await Purchase.find(
      { status: PURCHASE_STATUSES.PURCHASED },
      { product: 1, category: 1, pricing: 1, warranty: 1, purchaseDate: 1 }
    )
      .sort({ purchaseDate: 1 })
      .lean();
    await learnFromPurchaseLines(lines);
    logger.info({ purchases: lines.length }, 'Product catalog built from past purchases');
  })().finally(() => {
    rebuildPromise = null;
  });
  await rebuildPromise;
};

/** Catalog for the Products page and the Record Purchase suggestions (most sold first). */
export const listProducts = async ({ page, limit, search, category, assigned = 'all', published = 'all' }) => {
  await ensureCatalogBuilt();
  const and = [];
  if (category && category !== 'all') and.push({ category });
  if (published === 'live') and.push({ showInApp: true });
  else if (published === 'hidden') and.push({ showInApp: { $ne: true } });
  if (assigned === 'assigned') {
    and.push({ brandId: { $ne: null }, modelId: { $ne: null } });
  } else if (assigned === 'unassigned') {
    and.push({
      category: { $in: ['phones', 'laptop', 'accessories'] },
      $or: [{ brandId: null }, { modelId: null }],
    });
  }
  if (search) {
    const regex = containsRegex(search);
    and.push({ $or: [{ name: regex }, { brand: regex }, { model: regex }] });
  }
  const filter = and.length ? { $and: and } : {};
  const { skip } = buildPagination({ page, limit });
  const [rows, total] = await Promise.all([
    Product.find(filter).sort({ timesSold: -1, lastSoldAt: -1, name: 1 }).skip(skip).limit(limit).lean(),
    Product.countDocuments(filter),
  ]);
  return paginated(rows.map(serializeProduct), { page, limit }, total);
};

const duplicateName = () =>
  ApiError.conflict('A product with this name already exists', [{ field: 'name', message: 'Already in the catalog' }]);

export const getProduct = async (id) => {
  const product = await Product.findById(id).lean();
  if (!product) throw ApiError.notFound('Product not found');
  return serializeProduct(product);
};

const validateAndNormalizeVariantPricing = (rows) => {
  if (!Array.isArray(rows)) return [];
  const seen = new Set();
  return rows.map((vp) => {
    const variant = String(vp.variant ?? '').trim();
    const color = String(vp.color ?? '').trim();
    const key = `${variant.toLowerCase()}::${color.toLowerCase()}`;
    if (seen.has(key)) {
      throw ApiError.unprocessable(
        `Duplicate variant combination: ${[variant, color].filter(Boolean).join(' / ') || 'Default'}`,
        [{ field: 'variantPricing', message: 'Each variant and color combination must be unique' }]
      );
    }
    seen.add(key);
    return {
      variant,
      color,
      price: vp.price,
      mrp: vp.mrp ?? null,
      stockQty: Math.max(0, Math.floor(Number(vp.stockQty) || 0)),
    };
  });
};

export const createProduct = async (data) => {
  const nameKey = productKeyOf(data.name);
  if (await Product.exists({ nameKey })) throw duplicateName();
  const variantPricing = validateAndNormalizeVariantPricing(data.variantPricing);
  const syncedStockQty = variantPricing.length
    ? variantPricing.reduce((sum, vp) => sum + vp.stockQty, 0)
    : data.stockQty;
  const refs = await resolveBrandAndModelRefs({
    category: data.category ?? 'phones',
    brand: data.brand,
    model: data.model,
    createIfMissing: true,
  }).catch(() => ({ brandId: null, brandName: null, modelId: null, modelName: null }));
  try {
    const product = await Product.create({
      ...data,
      variantPricing,
      ...(syncedStockQty !== undefined ? { stockQty: syncedStockQty } : {}),
      brand: refs.brandName ?? data.brand ?? null,
      model: refs.modelName ?? data.model ?? null,
      brandId: refs.brandId ?? null,
      modelId: refs.modelId ?? null,
      nameKey,
      source: 'admin',
    });
    return serializeProduct(product.toObject());
  } catch (err) {
    if (err?.code === 11000) throw duplicateName();
    throw err;
  }
};

export const updateProduct = async (id, patch) => {
  const existing = await Product.findById(id).lean();
  if (!existing) throw ApiError.notFound('Product not found');
  const $set = { ...patch };
  if (patch.variantPricing !== undefined) {
    const variantPricing = validateAndNormalizeVariantPricing(patch.variantPricing);
    $set.variantPricing = variantPricing;
    if (variantPricing.length > 0) {
      $set.stockQty = variantPricing.reduce((sum, vp) => sum + vp.stockQty, 0);
    }
  } else if ((existing.variantPricing?.length ?? 0) > 0 && patch.stockQty !== undefined) {
    // Keep base stockQty synced to variants when product uses variant-level stock
    $set.stockQty = existing.variantPricing.reduce((sum, vp) => sum + (Number(vp.stockQty) || 0), 0);
  }
  if (patch.name) {
    $set.nameKey = productKeyOf(patch.name);
    if (await Product.exists({ nameKey: $set.nameKey, _id: { $ne: id } })) throw duplicateName();
  }
  if (patch.category !== undefined || patch.brand !== undefined || patch.model !== undefined) {
    const refs = await resolveBrandAndModelRefs({
      category: patch.category ?? existing.category,
      brand: patch.brand !== undefined ? patch.brand : existing.brand,
      model: patch.model !== undefined ? patch.model : existing.model,
      createIfMissing: true,
    }).catch(() => ({ brandId: null, brandName: null, modelId: null, modelName: null }));
    $set.brandId = refs.brandId ?? null;
    $set.modelId = refs.modelId ?? null;
    if (refs.brandName) $set.brand = refs.brandName;
    if (refs.modelName) $set.model = refs.modelName;
  }
  try {
    const product = await Product.findByIdAndUpdate(id, { $set }, { returnDocument: 'after', runValidators: true }).lean();
    if (!product) throw ApiError.notFound('Product not found');
    return serializeProduct(product);
  } catch (err) {
    if (err?.code === 11000) throw duplicateName();
    throw err;
  }
};

/** Removes a product from the suggestions (past purchases are not affected). */
export const deleteProduct = async (id) => {
  const deleted = await Product.findByIdAndDelete(id).lean();
  if (!deleted) throw ApiError.notFound('Product not found');
};
