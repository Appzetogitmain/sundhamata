import { logger } from '../config/logger.js';
import { CatalogBrand, CatalogModel } from '../models/index.js';
import {
  DEFAULT_BRAND_PRESETS,
  HEADER_CATEGORIES,
  HEADER_CATEGORY_META,
  catalogKeyOf,
  cleanCatalogLabel,
  toHeaderCategory,
} from '../models/CatalogBrand.js';
import { ApiError } from '../utils/ApiError.js';
import { containsRegex } from '../utils/query.js';

const serializeBrand = (b, modelCount = 0) => ({
  id: b._id.toString(),
  category: b.category,
  name: b.name,
  normalizedKey: b.normalizedKey,
  sortOrder: b.sortOrder ?? 100,
  isActive: b.isActive !== false,
  usageCount: b.usageCount ?? 0,
  source: b.source ?? 'admin',
  modelCount,
  createdAt: b.createdAt,
  updatedAt: b.updatedAt,
});

const serializeModel = (m) => ({
  id: m._id.toString(),
  category: m.category,
  brandId: m.brandId.toString(),
  name: m.name,
  normalizedKey: m.normalizedKey,
  hsn: m.hsn ?? null,
  defaultWarrantyMonths: m.defaultWarrantyMonths ?? null,
  sortOrder: m.sortOrder ?? 100,
  isActive: m.isActive !== false,
  usageCount: m.usageCount ?? 0,
  source: m.source ?? 'admin',
  createdAt: m.createdAt,
  updatedAt: m.updatedAt,
});

const duplicateBrandError = (name, category) =>
  ApiError.conflict(`Brand "${name}" already exists under ${HEADER_CATEGORY_META[category]?.label ?? category}`, [
    { field: 'name', message: 'Brand already exists in this category' },
  ]);

const duplicateModelError = (name) =>
  ApiError.conflict(`Model "${name}" already exists under this brand`, [
    { field: 'name', message: 'Model already exists under this brand' },
  ]);

let seedPromise = null;

/** Seeds default starter brands once when the CatalogBrand collection is empty. */
export const ensureDefaultBrands = async () => {
  if (await CatalogBrand.estimatedDocumentCount()) return;
  seedPromise ??= (async () => {
    const ops = [];
    for (const category of HEADER_CATEGORIES) {
      const names = DEFAULT_BRAND_PRESETS[category] ?? [];
      names.forEach((name, idx) => {
        const normalizedKey = catalogKeyOf(name);
        ops.push({
          updateOne: {
            filter: { category, normalizedKey },
            update: {
              $setOnInsert: {
                category,
                name,
                normalizedKey,
                sortOrder: (idx + 1) * 10,
                isActive: true,
                usageCount: 0,
                source: 'default',
              },
            },
            upsert: true,
          },
        });
      });
    }
    if (ops.length) await CatalogBrand.bulkWrite(ops, { ordered: false });
    logger.info({ count: ops.length }, 'Default category brands seeded');
  })().finally(() => {
    seedPromise = null;
  });
  await seedPromise;
};

export const seedDefaultBrands = async () => {
  const ops = [];
  for (const category of HEADER_CATEGORIES) {
    const names = DEFAULT_BRAND_PRESETS[category] ?? [];
    names.forEach((name, idx) => {
      const normalizedKey = catalogKeyOf(name);
      ops.push({
        updateOne: {
          filter: { category, normalizedKey },
          update: {
            $setOnInsert: {
              category,
              name,
              normalizedKey,
              sortOrder: (idx + 1) * 10,
              isActive: true,
              usageCount: 0,
              source: 'default',
            },
          },
          upsert: true,
        },
      });
    });
  }
  const result = ops.length ? await CatalogBrand.bulkWrite(ops, { ordered: false }) : null;
  const tree = await getCategoryTree({ includeInactive: true });
  return { added: result?.upsertedCount ?? 0, categories: tree };
};

export const getCategoryTree = async ({ category, includeInactive = false } = {}) => {
  await ensureDefaultBrands();
  const categories = category ? [category] : HEADER_CATEGORIES;
  const brandFilter = { category: { $in: categories } };
  const modelFilter = { category: { $in: categories } };
  if (!includeInactive) {
    brandFilter.isActive = true;
    modelFilter.isActive = true;
  }

  const [brands, models] = await Promise.all([
    CatalogBrand.find(brandFilter).sort({ sortOrder: 1, usageCount: -1, name: 1 }).lean(),
    CatalogModel.find(modelFilter).sort({ sortOrder: 1, usageCount: -1, name: 1 }).lean(),
  ]);

  const modelsByBrand = new Map();
  for (const m of models) {
    const bId = m.brandId.toString();
    if (!modelsByBrand.has(bId)) modelsByBrand.set(bId, []);
    modelsByBrand.get(bId).push(serializeModel(m));
  }

  return categories.map((cat) => {
    const catBrands = brands
      .filter((b) => b.category === cat)
      .map((b) => {
        const bModels = modelsByBrand.get(b._id.toString()) ?? [];
        return { ...serializeBrand(b, bModels.length), models: bModels };
      });
    const modelCount = catBrands.reduce((sum, b) => sum + b.models.length, 0);
    return {
      ...HEADER_CATEGORY_META[cat],
      brandCount: catBrands.length,
      modelCount,
      brands: catBrands,
    };
  });
};

export const listBrands = async ({ category, search, includeInactive = false } = {}) => {
  await ensureDefaultBrands();
  const filter = {};
  if (category) filter.category = category;
  if (!includeInactive) filter.isActive = true;
  if (search) filter.name = containsRegex(search);

  const brands = await CatalogBrand.find(filter).sort({ sortOrder: 1, usageCount: -1, name: 1 }).lean();
  const brandIds = brands.map((b) => b._id);
  const countMatch = { brandId: { $in: brandIds } };
  if (!includeInactive) countMatch.isActive = true;
  const counts = brandIds.length
    ? await CatalogModel.aggregate([
        { $match: countMatch },
        { $group: { _id: '$brandId', count: { $sum: 1 } } },
      ])
    : [];
  const countMap = new Map(counts.map((c) => [c._id.toString(), c.count]));

  return brands.map((b) => serializeBrand(b, countMap.get(b._id.toString()) ?? 0));
};

export const createBrand = async (data) => {
  await ensureDefaultBrands();
  const name = cleanCatalogLabel(data.name);
  const normalizedKey = catalogKeyOf(name);
  if (!name || !normalizedKey) {
    throw ApiError.unprocessable('Brand name is required', [{ field: 'name', message: 'Brand name is required' }]);
  }
  if (await CatalogBrand.exists({ category: data.category, normalizedKey })) {
    throw duplicateBrandError(name, data.category);
  }
  try {
    const created = await CatalogBrand.create({
      category: data.category,
      name,
      normalizedKey,
      sortOrder: data.sortOrder ?? 200,
      isActive: data.isActive ?? true,
      source: 'admin',
    });
    return serializeBrand(created.toObject(), 0);
  } catch (err) {
    if (err?.code === 11000) throw duplicateBrandError(name, data.category);
    throw err;
  }
};

export const updateBrand = async (id, patch) => {
  const existing = await CatalogBrand.findById(id).lean();
  if (!existing) throw ApiError.notFound('Brand not found');

  const $set = {};
  if (patch.name !== undefined) {
    const name = cleanCatalogLabel(patch.name);
    const normalizedKey = catalogKeyOf(name);
    if (!name || !normalizedKey) {
      throw ApiError.unprocessable('Brand name is required', [{ field: 'name', message: 'Brand name is required' }]);
    }
    if (await CatalogBrand.exists({ category: existing.category, normalizedKey, _id: { $ne: id } })) {
      throw duplicateBrandError(name, existing.category);
    }
    $set.name = name;
    $set.normalizedKey = normalizedKey;
  }
  if (patch.sortOrder !== undefined) $set.sortOrder = patch.sortOrder;
  if (patch.isActive !== undefined) $set.isActive = patch.isActive;

  try {
    const [updated, modelCount] = await Promise.all([
      CatalogBrand.findByIdAndUpdate(id, { $set }, { returnDocument: 'after', runValidators: true }).lean(),
      CatalogModel.countDocuments({ brandId: id }),
    ]);
    return serializeBrand(updated, modelCount);
  } catch (err) {
    if (err?.code === 11000) throw duplicateBrandError($set.name ?? patch.name, existing.category);
    throw err;
  }
};

export const deleteBrand = async (id, { cascade = false } = {}) => {
  const brand = await CatalogBrand.findById(id).lean();
  if (!brand) throw ApiError.notFound('Brand not found');
  const modelCount = await CatalogModel.countDocuments({ brandId: id });
  if (modelCount > 0 && !cascade) {
    throw ApiError.conflict(
      `${brand.name} has ${modelCount} model(s). Remove or move them first, or confirm deleting the brand with all its models.`
    );
  }
  let deletedModels = 0;
  if (modelCount > 0 && cascade) {
    const res = await CatalogModel.deleteMany({ brandId: id });
    deletedModels = res.deletedCount ?? 0;
  }
  await CatalogBrand.deleteOne({ _id: id });
  return { deleted: true, id: brand._id.toString(), name: brand.name, deletedModels };
};

export const listModels = async ({ category, brandId, search, includeInactive = false } = {}) => {
  const filter = {};
  if (category) filter.category = category;
  if (brandId) filter.brandId = brandId;
  if (!includeInactive) filter.isActive = true;
  if (search) filter.name = containsRegex(search);
  const rows = await CatalogModel.find(filter).sort({ sortOrder: 1, usageCount: -1, name: 1 }).lean();
  return rows.map(serializeModel);
};

export const createModels = async (data) => {
  const brand = await CatalogBrand.findById(data.brandId).lean();
  if (!brand) throw ApiError.notFound('Brand not found');

  // Single create vs bulk list
  if (data.name && !data.names?.length) {
    const name = cleanCatalogLabel(data.name);
    const normalizedKey = catalogKeyOf(name);
    if (!name || !normalizedKey) {
      throw ApiError.unprocessable('Model name is required', [{ field: 'name', message: 'Model name is required' }]);
    }
    if (await CatalogModel.exists({ brandId: brand._id, normalizedKey })) {
      throw duplicateModelError(name);
    }
    try {
      const created = await CatalogModel.create({
        category: brand.category,
        brandId: brand._id,
        name,
        normalizedKey,
        hsn: data.hsn ?? null,
        defaultWarrantyMonths: data.defaultWarrantyMonths ?? null,
        sortOrder: data.sortOrder ?? 100,
        isActive: data.isActive ?? true,
        source: 'admin',
      });
      return { model: serializeModel(created.toObject()), added: 1, skipped: 0 };
    } catch (err) {
      if (err?.code === 11000) throw duplicateModelError(name);
      throw err;
    }
  }

  // Bulk add: skip duplicates cleanly
  const unique = new Map();
  for (const raw of data.names ?? []) {
    const name = cleanCatalogLabel(raw);
    const key = catalogKeyOf(name);
    if (!name || !key || unique.has(key)) continue;
    unique.set(key, name);
  }
  if (unique.size === 0) {
    throw ApiError.unprocessable('Provide at least one valid model name');
  }
  const ops = [...unique.entries()].map(([normalizedKey, name]) => ({
    updateOne: {
      filter: { brandId: brand._id, normalizedKey },
      update: {
        $setOnInsert: {
          category: brand.category,
          brandId: brand._id,
          name,
          normalizedKey,
          hsn: data.hsn ?? null,
          defaultWarrantyMonths: data.defaultWarrantyMonths ?? null,
          sortOrder: data.sortOrder ?? 100,
          isActive: data.isActive ?? true,
          source: 'admin',
        },
      },
      upsert: true,
    },
  }));
  const result = await CatalogModel.bulkWrite(ops, { ordered: false });
  const added = result.upsertedCount ?? 0;
  const skipped = unique.size - added;
  const models = await listModels({ brandId: brand._id, includeInactive: true });
  return { models, added, skipped };
};

export const updateModel = async (id, patch) => {
  const existing = await CatalogModel.findById(id).lean();
  if (!existing) throw ApiError.notFound('Model not found');

  let targetBrandId = existing.brandId;
  let targetCategory = existing.category;
  if (patch.brandId && patch.brandId !== existing.brandId.toString()) {
    const brand = await CatalogBrand.findById(patch.brandId).lean();
    if (!brand) throw ApiError.notFound('Target brand not found');
    targetBrandId = brand._id;
    targetCategory = brand.category;
  }

  const name = patch.name !== undefined ? cleanCatalogLabel(patch.name) : existing.name;
  const normalizedKey = catalogKeyOf(name);
  if (!name || !normalizedKey) {
    throw ApiError.unprocessable('Model name is required', [{ field: 'name', message: 'Model name is required' }]);
  }
  if (
    (patch.name !== undefined || patch.brandId !== undefined) &&
    (await CatalogModel.exists({ brandId: targetBrandId, normalizedKey, _id: { $ne: id } }))
  ) {
    throw duplicateModelError(name);
  }

  const $set = {
    brandId: targetBrandId,
    category: targetCategory,
    name,
    normalizedKey,
  };
  if (patch.hsn !== undefined) $set.hsn = patch.hsn;
  if (patch.defaultWarrantyMonths !== undefined) $set.defaultWarrantyMonths = patch.defaultWarrantyMonths;
  if (patch.sortOrder !== undefined) $set.sortOrder = patch.sortOrder;
  if (patch.isActive !== undefined) $set.isActive = patch.isActive;

  try {
    const updated = await CatalogModel.findByIdAndUpdate(
      id,
      { $set },
      { returnDocument: 'after', runValidators: true }
    ).lean();
    return serializeModel(updated);
  } catch (err) {
    if (err?.code === 11000) throw duplicateModelError(name);
    throw err;
  }
};

export const deleteModel = async (id) => {
  const deleted = await CatalogModel.findByIdAndDelete(id).lean();
  if (!deleted) throw ApiError.notFound('Model not found');
  return { deleted: true, id: deleted._id.toString(), name: deleted.name };
};

/**
 * Best-effort auto-remember for (category, brand, model) submitted on refurbished units,
 * exchanges, sales lines, or repair jobs. Never throws.
 */
export const rememberBrandAndModels = async (entries = []) => {
  for (const entry of entries) {
    const category = toHeaderCategory(entry?.category);
    const brandName = cleanCatalogLabel(entry?.brand);
    const modelName = cleanCatalogLabel(entry?.model);
    if (!category || !brandName || brandName.length > 60) continue;

    try {
      await ensureDefaultBrands();
      const brandKey = catalogKeyOf(brandName);
      if (!brandKey) continue;
      const brand = await CatalogBrand.findOneAndUpdate(
        { category, normalizedKey: brandKey },
        {
          $setOnInsert: {
            category,
            name: brandName,
            normalizedKey: brandKey,
            sortOrder: 500,
            isActive: true,
            source: 'auto',
          },
          $inc: { usageCount: 1 },
        },
        { upsert: true, returnDocument: 'after' }
      ).lean();

      if (modelName && modelName.length <= 80 && brand?._id) {
        const modelKey = catalogKeyOf(modelName);
        if (modelKey) {
          await CatalogModel.updateOne(
            { brandId: brand._id, normalizedKey: modelKey },
            {
              $setOnInsert: {
                category,
                brandId: brand._id,
                name: modelName,
                normalizedKey: modelKey,
                sortOrder: 500,
                isActive: true,
                source: 'auto',
              },
              $inc: { usageCount: 1 },
            },
            { upsert: true }
          );
        }
      }
    } catch (err) {
      logger.warn({ err, category, brandName, modelName }, 'Could not remember category brand/model');
    }
  }
};

/**
 * Resolves (and optionally creates) CatalogBrand & CatalogModel links for a product.
 * Best-effort: returns nulls when category is "service" or brand/model is missing.
 */
export const resolveBrandAndModelRefs = async ({
  category,
  brand,
  model,
  createIfMissing = false,
} = {}) => {
  const headerCategory = toHeaderCategory(category);
  const cleanBrand = cleanCatalogLabel(brand);
  const cleanModel = cleanCatalogLabel(model);
  if (!headerCategory || !cleanBrand || cleanBrand.length > 60) {
    return { headerCategory, brandId: null, brandName: null, modelId: null, modelName: null };
  }

  await ensureDefaultBrands();
  const brandKey = catalogKeyOf(cleanBrand);
  let brandDoc = await CatalogBrand.findOne({ category: headerCategory, normalizedKey: brandKey }).lean();
  if (!brandDoc && createIfMissing) {
    brandDoc = await CatalogBrand.findOneAndUpdate(
      { category: headerCategory, normalizedKey: brandKey },
      {
        $setOnInsert: {
          category: headerCategory,
          name: cleanBrand,
          normalizedKey: brandKey,
          sortOrder: 500,
          isActive: true,
          source: 'auto',
        },
      },
      { upsert: true, returnDocument: 'after' }
    ).lean();
  }
  if (!brandDoc) {
    return { headerCategory, brandId: null, brandName: null, modelId: null, modelName: null };
  }

  let modelDoc = null;
  if (cleanModel && cleanModel.length <= 80) {
    const modelKey = catalogKeyOf(cleanModel);
    modelDoc = await CatalogModel.findOne({ brandId: brandDoc._id, normalizedKey: modelKey }).lean();
    if (!modelDoc && createIfMissing) {
      modelDoc = await CatalogModel.findOneAndUpdate(
        { brandId: brandDoc._id, normalizedKey: modelKey },
        {
          $setOnInsert: {
            category: headerCategory,
            brandId: brandDoc._id,
            name: cleanModel,
            normalizedKey: modelKey,
            sortOrder: 500,
            isActive: true,
            source: 'auto',
          },
        },
        { upsert: true, returnDocument: 'after' }
      ).lean();
    }
  }

  return {
    headerCategory,
    brandId: brandDoc._id,
    brandName: brandDoc.name,
    modelId: modelDoc?._id ?? null,
    modelName: modelDoc?.name ?? null,
  };
};
