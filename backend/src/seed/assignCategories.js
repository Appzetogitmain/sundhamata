/**
 * Idempotent migration/backfill script:
 * 1) Renames existing Mobile -> Apple -> "17pro" to "iPhone 17 Pro"
 * 2) Creates missing Brand ("GO BOULT" under Accessories) and clean Models matching existing real products
 * 3) Links the 14 real Product records with clean brand/model names + brandId + modelId
 *
 * Skips test/dummy products ("test product", "xyz yy") and service records.
 * Historical Purchase bills and RefurbishedPhone records are NOT modified.
 *
 * Usage:
 *   node src/seed/assignCategories.js --dry-run
 *   node src/seed/assignCategories.js
 */
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import { CatalogBrand, CatalogModel, Product } from '../models/index.js';
import { catalogKeyOf } from '../models/CatalogBrand.js';
import { productKeyOf } from '../models/Product.js';
import { ensureDefaultBrands } from '../services/category.service.js';

const DRY_RUN = process.argv.includes('--dry-run');

// Brands to ensure exist beyond the default starter brands
const EXTRA_BRANDS = [{ category: 'accessories', name: 'GO BOULT' }];

// Models to ensure exist (renaming Mobile -> Apple -> "17pro" if found)
const MODELS_TO_ENSURE = [
  // Mobile (9)
  { category: 'mobile', brand: 'Apple', name: 'iPhone 16 Pro' },
  { category: 'mobile', brand: 'Apple', name: 'iPhone 17 Pro', renameFrom: '17pro' },
  { category: 'mobile', brand: 'Google', name: 'Pixel 9' },
  { category: 'mobile', brand: 'Motorola', name: 'G45' },
  { category: 'mobile', brand: 'OnePlus', name: 'OnePlus 13' },
  { category: 'mobile', brand: 'Samsung', name: 'Galaxy S23 Ultra' },
  { category: 'mobile', brand: 'Samsung', name: 'Galaxy S25 Ultra' },
  { category: 'mobile', brand: 'Vivo', name: 'V27' },
  { category: 'mobile', brand: 'Vivo', name: 'X300' },
  // Accessories (6)
  { category: 'accessories', brand: 'Apple', name: 'AirPods Pro 2' },
  { category: 'accessories', brand: 'boAt', name: 'Airdopes 141' },
  { category: 'accessories', brand: 'boAt', name: 'Stone Vibe' },
  { category: 'accessories', brand: 'GO BOULT', name: 'Y1 V2.0 Earbuds' },
  { category: 'accessories', brand: 'Samsung', name: 'Galaxy Buds3 Pro' },
  { category: 'accessories', brand: 'Samsung', name: 'Galaxy Watch7 Classic' },
];

// Existing real Product records -> clean (category, brand, model) link
const PRODUCT_ASSIGNMENTS = [
  // Mobile (8 existing Product records)
  { productName: 'Apple iPhone 16 Pro', headerCategory: 'mobile', brand: 'Apple', model: 'iPhone 16 Pro' },
  { productName: 'Iphone 17 pro', headerCategory: 'mobile', brand: 'Apple', model: 'iPhone 17 Pro' },
  { productName: 'Google Pixel 9', headerCategory: 'mobile', brand: 'Google', model: 'Pixel 9' },
  { productName: 'Moto rola g45 (Refurbished · Grade B)', headerCategory: 'mobile', brand: 'Motorola', model: 'G45' },
  { productName: 'OnePlus 13', headerCategory: 'mobile', brand: 'OnePlus', model: 'OnePlus 13' },
  { productName: 'Samsung s23 ultra', headerCategory: 'mobile', brand: 'Samsung', model: 'Galaxy S23 Ultra' },
  { productName: 'Vivo v 27', headerCategory: 'mobile', brand: 'Vivo', model: 'V27' },
  { productName: 'VIvo x300', headerCategory: 'mobile', brand: 'Vivo', model: 'X300' },
  // Accessories (6 existing Product records)
  { productName: 'Apple AirPods Pro 2', headerCategory: 'accessories', brand: 'Apple', model: 'AirPods Pro 2' },
  { productName: 'Boat AIRDOPES 141', headerCategory: 'accessories', brand: 'boAt', model: 'Airdopes 141' },
  { productName: 'Boat Stone Vibe', headerCategory: 'accessories', brand: 'boAt', model: 'Stone Vibe' },
  { productName: 'GO BOULT Y1 V2.0 EARBUDS', headerCategory: 'accessories', brand: 'GO BOULT', model: 'Y1 V2.0 Earbuds' },
  { productName: 'Samsung Galaxy Buds3 Pro', headerCategory: 'accessories', brand: 'Samsung', model: 'Galaxy Buds3 Pro' },
  { productName: 'Samsung Galaxy Watch7 Classic', headerCategory: 'accessories', brand: 'Samsung', model: 'Galaxy Watch7 Classic' },
];

const main = async () => {
  await connectDatabase(env.MONGODB_URI);
  console.log(DRY_RUN ? '=== DRY RUN (no writes) ===' : '=== APPLYING CATEGORY ASSIGNMENT ===');

  if (!DRY_RUN) await ensureDefaultBrands();

  // 1. Ensure extra brands
  const brandDocs = new Map();
  const loadBrand = async (category, name) => {
    const key = catalogKeyOf(name);
    const cacheKey = `${category}|${key}`;
    if (brandDocs.has(cacheKey)) return brandDocs.get(cacheKey);
    const found = await CatalogBrand.findOne({ category, normalizedKey: key }).lean();
    if (found) brandDocs.set(cacheKey, found);
    return found;
  };

  for (const { category, name } of EXTRA_BRANDS) {
    const existing = await loadBrand(category, name);
    if (existing) {
      console.log(`[brand exists] ${category} -> ${existing.name}`);
      continue;
    }
    console.log(`[brand create] ${category} -> ${name}`);
    if (!DRY_RUN) {
      const created = await CatalogBrand.create({
        category,
        name,
        normalizedKey: catalogKeyOf(name),
        sortOrder: 150,
        isActive: true,
        source: 'admin',
      });
      brandDocs.set(`${category}|${catalogKeyOf(name)}`, created.toObject());
    }
  }

  // 2. Ensure models (and rename existing "17pro" -> "iPhone 17 Pro")
  const modelDocs = new Map();
  for (const entry of MODELS_TO_ENSURE) {
    const brandDoc = await loadBrand(entry.category, entry.brand);
    const modelKey = catalogKeyOf(entry.name);
    const cacheKey = `${entry.category}|${catalogKeyOf(entry.brand)}|${modelKey}`;

    if (!brandDoc) {
      console.log(`[model pending brand] ${entry.category} -> ${entry.brand} -> ${entry.name}`);
      continue;
    }

    let existing = await CatalogModel.findOne({ brandId: brandDoc._id, normalizedKey: modelKey }).lean();
    if (!existing && entry.renameFrom) {
      const oldDoc = await CatalogModel.findOne({
        brandId: brandDoc._id,
        normalizedKey: catalogKeyOf(entry.renameFrom),
      }).lean();
      if (oldDoc) {
        console.log(`[model rename] ${entry.category} -> ${brandDoc.name}: "${oldDoc.name}" -> "${entry.name}"`);
        if (!DRY_RUN) {
          existing = await CatalogModel.findByIdAndUpdate(
            oldDoc._id,
            { $set: { name: entry.name, normalizedKey: modelKey } },
            { returnDocument: 'after' }
          ).lean();
        } else {
          existing = { ...oldDoc, name: entry.name, normalizedKey: modelKey };
        }
      }
    }

    if (existing) {
      modelDocs.set(cacheKey, existing);
      console.log(`[model exists] ${entry.category} -> ${brandDoc.name} -> ${existing.name}`);
    } else {
      console.log(`[model create] ${entry.category} -> ${brandDoc.name} -> ${entry.name}`);
      if (!DRY_RUN) {
        const created = await CatalogModel.create({
          category: entry.category,
          brandId: brandDoc._id,
          name: entry.name,
          normalizedKey: modelKey,
          sortOrder: 100,
          isActive: true,
          source: 'admin',
        });
        modelDocs.set(cacheKey, created.toObject());
      }
    }
  }

  // 3. Assign existing real Product records
  let assignedCount = 0;
  for (const row of PRODUCT_ASSIGNMENTS) {
    const prod = await Product.findOne({ nameKey: productKeyOf(row.productName) }).lean();
    if (!prod) {
      console.log(`[product missing] ${row.productName}`);
      continue;
    }
    const brandDoc = await loadBrand(row.headerCategory, row.brand);
    const modelDoc = modelDocs.get(
      `${row.headerCategory}|${catalogKeyOf(row.brand)}|${catalogKeyOf(row.model)}`
    );
    console.log(
      `[product assign] "${prod.name}": (${prod.brand ?? 'null'} / ${prod.model ?? 'null'}) -> (${brandDoc?.name ?? row.brand} / ${modelDoc?.name ?? row.model})`
    );
    if (!DRY_RUN && brandDoc && modelDoc) {
      await Product.updateOne(
        { _id: prod._id },
        {
          $set: {
            brand: brandDoc.name,
            model: modelDoc.name,
            brandId: brandDoc._id,
            modelId: modelDoc._id,
          },
        }
      );
      assignedCount += 1;
    }
  }

  console.log(
    DRY_RUN
      ? '=== DRY RUN COMPLETE (nothing written) ==='
      : `=== DONE: assigned ${assignedCount}/${PRODUCT_ASSIGNMENTS.length} products ===`
  );
};

main()
  .catch((err) => {
    console.error('assignCategories failed:', err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDatabase());
