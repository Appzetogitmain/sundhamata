import { Product, RefurbishedPhone } from '../models/index.js';
import { CHECKLIST_KEYS, formatRefurbishedCode } from '../models/RefurbishedPhone.js';
import { toHeaderCategory } from '../models/CatalogBrand.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';

const GRADE_LABELS = Object.freeze({
  A: 'Grade A (Like New)',
  B: 'Grade B (Good)',
  C: 'Grade C (Fair)',
});

const roundMoney = (v) => Math.round((Number(v) || 0) * 100) / 100;

const discountPercentOf = (price, mrp) => {
  if (!mrp || !price || mrp <= price) return null;
  return Math.round(((mrp - price) / mrp) * 100);
};

const catalogImgPath = (slot) => (slot?.key ? `/catalog-images/${slot.key}` : null);
const refurbImgPath = (slot) => (slot?.key ? `/refurbished-images/${slot.key}` : null);

/** Finds exact (variant, color) index in variantPricing (no silent fallback to wrong color). */
const findStrictVariantRow = (product, variant = '', color = '') => {
  const list = product?.variantPricing ?? [];
  if (!list.length) return null;
  const normV = String(variant ?? '').trim().toLowerCase();
  const normC = String(color ?? '').trim().toLowerCase();
  const exact = list.find(
    (vp) =>
      String(vp.variant ?? '').trim().toLowerCase() === normV &&
      String(vp.color ?? '').trim().toLowerCase() === normC
  );
  if (exact) return exact;
  // If color is omitted, allow match only when exactly one row has that variant
  if (!normC) {
    const matches = list.filter((vp) => String(vp.variant ?? '').trim().toLowerCase() === normV);
    if (matches.length === 1) return matches[0];
  }
  return null;
};

/** Effective selling price/MRP/stock for a Product, strictly matching variant & color when variants exist. */
export const resolveProductPricing = (product, variant = '', color = '') => {
  const hasVariants = (product.variantPricing?.length ?? 0) > 0;
  if (hasVariants) {
    const match = findStrictVariantRow(product, variant, color);
    if (!match) {
      return {
        price: 0,
        mrp: null,
        stockQty: 0,
        inStock: false,
        validVariant: false,
        matchedVariant: null,
        matchedColor: null,
      };
    }
    const price = roundMoney(match.price);
    const mrp = match.mrp ?? product.mrp ?? null;
    const stockQty = match.stockQty ?? 0;
    const inStock = product.trackStock === false ? true : stockQty > 0;
    return {
      price,
      mrp: mrp !== null && mrp !== undefined ? roundMoney(mrp) : null,
      stockQty,
      inStock,
      validVariant: true,
      matchedVariant: match.variant ?? '',
      matchedColor: match.color ?? '',
    };
  }
  const price = roundMoney(product.sellingPrice ?? product.lastPrice ?? 0);
  const mrp = product.mrp ?? null;
  const stockQty = product.stockQty ?? 0;
  const inStock = product.trackStock === false ? true : stockQty > 0;
  return {
    price,
    mrp: mrp !== null && mrp !== undefined ? roundMoney(mrp) : null,
    stockQty,
    inStock,
    validVariant: true,
    matchedVariant: String(variant ?? '').trim(),
    matchedColor: String(color ?? '').trim(),
  };
};

/** Strictly allow-listed public serializer for catalog products (phones / laptop / accessories). */
const uniqueNonEmpty = (items = []) => {
  const seen = new Set();
  const out = [];
  for (const raw of items) {
    const val = String(raw ?? '').trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
  }
  return out;
};

export const serializePublicProduct = (p) => {
  const images = [
    catalogImgPath(p.images?.front),
    catalogImgPath(p.images?.back),
    catalogImgPath(p.images?.infographic),
  ].filter(Boolean);
  const vpRows = p.variantPricing ?? [];
  const hasVariantPricing = vpRows.length > 0;
  const fallbackVariantPrice = hasVariantPricing
    ? Math.min(...vpRows.map((vp) => Number(vp.price) || 0))
    : 0;
  const price = roundMoney(p.sellingPrice ?? (hasVariantPricing ? fallbackVariantPrice : p.lastPrice) ?? 0);
  const mrp = p.mrp !== null && p.mrp !== undefined ? roundMoney(p.mrp) : null;
  const trackStock = p.trackStock !== false;
  const stockQty = hasVariantPricing
    ? vpRows.reduce((sum, vp) => sum + (Number(vp.stockQty) || 0), 0)
    : (p.stockQty ?? 0);
  const inStock = !trackStock || stockQty > 0;
  const variants = uniqueNonEmpty([...(p.variants ?? []), ...vpRows.map((vp) => vp.variant)]);
  const colors = uniqueNonEmpty([...(p.colors ?? []), ...vpRows.map((vp) => vp.color)]);
  const highlights = p.highlights?.length
    ? p.highlights
    : [
        '100% Genuine Brand-Sealed Product',
        p.warrantyMonths ? `${p.warrantyMonths} Months Brand Warranty` : 'GST Tax Invoice Included',
        p.brand && p.model ? `${p.brand} ${p.model}` : null,
        'Store Support & Easy Warranty Claims',
      ].filter(Boolean);

  return {
    id: p._id.toString(),
    itemType: 'product',
    kind: p.category === 'phones' ? 'mobile' : p.category,
    category: p.category,
    headerCategory: toHeaderCategory(p.category),
    name: p.name,
    brand: p.brand ?? null,
    model: p.model ?? null,
    brandId: p.brandId ? p.brandId.toString() : null,
    modelId: p.modelId ? p.modelId.toString() : null,
    variants,
    colors,
    variantPricing: vpRows.map((vp) => ({
      variant: vp.variant ?? '',
      color: vp.color ?? '',
      price: roundMoney(vp.price),
      mrp: vp.mrp !== null && vp.mrp !== undefined ? roundMoney(vp.mrp) : null,
      stockQty: vp.stockQty ?? 0,
      discountPercent: discountPercentOf(vp.price, vp.mrp),
    })),
    price,
    mrp,
    discountPercent: discountPercentOf(price, mrp),
    warrantyMonths: p.warrantyMonths ?? 0,
    stockQty,
    trackStock,
    inStock,
    isFeatured: Boolean(p.isFeatured),
    shortDescription: p.shortDescription ?? null,
    highlights,
    images,
    primaryImage: images[0] ?? null,
    colorImages: (p.colorImages ?? [])
      .map((entry) => {
        const entryImages = [
          catalogImgPath(entry.images?.front),
          catalogImgPath(entry.images?.back),
          catalogImgPath(entry.images?.infographic),
        ].filter(Boolean);
        if (!entryImages.length) return null;
        return {
          color: entry.color,
          colorKey: entry.colorKey,
          images: entryImages,
          primaryImage: entryImages[0] ?? null,
        };
      })
      .filter(Boolean),
  };
};

/** Strictly allow-listed public serializer for RefurbishedPhone (NO seller, cost, profit, or IMEI leaks). */
export const serializePublicRefurbished = (u) => {
  const images = [
    refurbImgPath(u.images?.front),
    refurbImgPath(u.images?.back),
    refurbImgPath(u.images?.extra),
  ].filter(Boolean);
  const price = roundMoney(u.pricing?.sellingPrice ?? 0);
  const mrp = u.pricing?.mrp !== null && u.pricing?.mrp !== undefined ? roundMoney(u.pricing.mrp) : null;
  const passedChecks = CHECKLIST_KEYS.filter((k) => u.checklist?.[k]?.status === 'pass').length;
  const inStock = u.status === 'in_stock' && u.showInApp !== false && price > 0;
  const accessories = u.accessories ?? [];
  const highlights = [
    GRADE_LABELS[u.grade] ?? `Grade ${u.grade}`,
    u.batteryHealth !== null && u.batteryHealth !== undefined ? `Battery Health: ${u.batteryHealth}%` : null,
    `Fully Tested (${passedChecks}/${CHECKLIST_KEYS.length} Quality Checks Passed)`,
    accessories.length ? `Includes: Phone + ${accessories.join(', ')}` : 'Includes: Phone Only (Tested)',
    u.conditionNotes ? u.conditionNotes : null,
  ].filter(Boolean);

  return {
    id: u._id.toString(),
    itemType: 'refurbished',
    kind: 'refurbished',
    unitCode: formatRefurbishedCode(u.unitNumber),
    name: `${u.brand} ${u.model} (Refurbished)`,
    brand: u.brand,
    model: u.model,
    variant: u.variant ?? null,
    color: u.color ?? null,
    grade: u.grade,
    gradeLabel: GRADE_LABELS[u.grade] ?? `Grade ${u.grade}`,
    batteryHealth: u.batteryHealth ?? null,
    conditionNotes: u.conditionNotes ?? null,
    accessories,
    passedChecks,
    totalChecks: CHECKLIST_KEYS.length,
    warrantyMonths: u.warrantyMonths ?? 0,
    price,
    mrp,
    discountPercent: discountPercentOf(price, mrp),
    inStock,
    stockQty: inStock ? 1 : 0,
    highlights,
    images,
    primaryImage: images[0] ?? null,
  };
};

export const listPublicProducts = async ({ page = 1, limit = 20, category = 'all', brandId, modelId, search, featured, sort = 'featured' }) => {
  const filter = { showInApp: true, category: { $in: ['phones', 'laptop', 'accessories'] } };
  if (category !== 'all') filter.category = category;
  if (brandId) filter.brandId = brandId;
  if (modelId) filter.modelId = modelId;
  if (featured) filter.isFeatured = true;
  if (search) {
    const regex = containsRegex(search);
    filter.$or = [{ name: regex }, { brand: regex }, { model: regex }];
  }

  let sortSpec = { isFeatured: -1, createdAt: -1 };
  if (sort === 'price_asc') sortSpec = { sellingPrice: 1, lastPrice: 1 };
  else if (sort === 'price_desc') sortSpec = { sellingPrice: -1, lastPrice: -1 };
  else if (sort === 'newest') sortSpec = { createdAt: -1 };

  const { skip } = buildPagination({ page, limit });
  const [rows, total] = await Promise.all([
    Product.find(filter).sort(sortSpec).skip(skip).limit(limit).lean(),
    Product.countDocuments(filter),
  ]);

  return paginated(rows.map(serializePublicProduct), { page, limit }, total);
};

export const getPublicProduct = async (id) => {
  const p = await Product.findOne({ _id: id, showInApp: true, category: { $in: ['phones', 'laptop', 'accessories'] } }).lean();
  if (!p) throw ApiError.notFound('Product not found');
  return serializePublicProduct(p);
};

export const listPublicRefurbished = async ({ page = 1, limit = 20, brand, grade = 'all', search, sort = 'newest' }) => {
  const filter = {
    status: 'in_stock',
    showInApp: { $ne: false },
    'pricing.sellingPrice': { $gt: 0 },
  };
  if (brand) filter.brand = containsRegex(brand);
  if (grade !== 'all') filter.grade = grade;
  if (search) {
    const regex = containsRegex(search);
    filter.$or = [{ brand: regex }, { model: regex }, { variant: regex }, { color: regex }];
  }

  let sortSpec = { createdAt: -1, _id: -1 };
  if (sort === 'price_asc') sortSpec = { 'pricing.sellingPrice': 1 };
  else if (sort === 'price_desc') sortSpec = { 'pricing.sellingPrice': -1 };

  const { skip } = buildPagination({ page, limit });
  const [rows, total] = await Promise.all([
    RefurbishedPhone.find(filter).sort(sortSpec).skip(skip).limit(limit).lean(),
    RefurbishedPhone.countDocuments(filter),
  ]);

  return paginated(rows.map(serializePublicRefurbished), { page, limit }, total);
};

export const getPublicRefurbished = async (id) => {
  const u = await RefurbishedPhone.findOne({
    _id: id,
    status: 'in_stock',
    showInApp: { $ne: false },
    'pricing.sellingPrice': { $gt: 0 },
  }).lean();
  if (!u) throw ApiError.notFound('Refurbished phone is no longer available');
  return serializePublicRefurbished(u);
};
