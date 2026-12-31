import { Product, RefurbishedPhone, StockMovement } from '../models/index.js';
import { productKeyOf } from '../models/Product.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPagination, containsRegex, paginated } from '../utils/query.js';
import { serializeProduct } from '../utils/serializers.js';
import { runAtomic } from '../utils/transaction.js';

const roundMoney = (v) => Math.round((Number(v) || 0) * 100) / 100;

export const MOVEMENT_TYPE_LABELS = Object.freeze({
  purchase_in: 'Stock In (Purchase)',
  sale_out: 'Direct Sale',
  sale_cancel_in: 'Sale Cancelled / Deleted',
  online_order_out: 'Online Order',
  online_order_in: 'Order Cancelled',
  adjustment_in: 'Audit Adjustment (+)',
  adjustment_out: 'Audit Adjustment (−)',
  damage_out: 'Damage / Write-off',
  return_in: 'Customer Return',
});

export const findMatchingVariantIndex = (product, variant = '', color = '') => {
  const list = product?.variantPricing ?? [];
  if (!list.length) return -1;
  const normV = String(variant ?? '').trim().toLowerCase();
  const normC = String(color ?? '').trim().toLowerCase();
  const exact = list.findIndex(
    (vp) =>
      String(vp.variant ?? '').trim().toLowerCase() === normV &&
      String(vp.color ?? '').trim().toLowerCase() === normC
  );
  if (exact >= 0) return exact;
  // When color is omitted (e.g. legacy counter sale), match only if uniquely one row matches the variant
  if (!normC) {
    const matches = list
      .map((vp, idx) => ({ vp, idx }))
      .filter(({ vp }) => String(vp.variant ?? '').trim().toLowerCase() === normV);
    if (matches.length === 1) return matches[0].idx;
  }
  return -1;
};

export const effectiveStockOf = (product) => {
  if (product.variantPricing?.length > 0) {
    return product.variantPricing.reduce((sum, vp) => sum + (Number(vp.stockQty) || 0), 0);
  }
  return Number(product.stockQty) || 0;
};

export const stockStatusOf = (product, qty = effectiveStockOf(product)) => {
  if (product.category === 'service' || product.trackStock === false) return 'untracked';
  if (qty <= 0) return 'out_of_stock';
  const threshold = Number(product.lowStockThreshold ?? 3);
  if (qty <= threshold) return 'low_stock';
  return 'in_stock';
};

export const syncProductTotalStock = async (productId, session = null) => {
  const prod = await Product.findById(productId, { variantPricing: 1 }).session(session).lean();
  if (!prod?.variantPricing?.length) return null;
  const total = prod.variantPricing.reduce((sum, vp) => sum + (Number(vp.stockQty) || 0), 0);
  await Product.updateOne({ _id: productId }, { $set: { stockQty: total } }, { session });
  return total;
};

const serializeMovement = (m) => ({
  id: m._id.toString(),
  productId: m.productId.toString(),
  productName: m.productName,
  category: m.category,
  variant: m.variant || null,
  color: m.color || null,
  type: m.type,
  typeLabel: MOVEMENT_TYPE_LABELS[m.type] ?? m.type,
  delta: m.delta,
  previousQty: m.previousQty,
  newQty: m.newQty,
  unitCost: m.unitCost ?? null,
  reason: m.reason ?? null,
  referenceType: m.referenceType ?? null,
  referenceId: m.referenceId ? m.referenceId.toString() : null,
  invoiceNumber: m.invoiceNumber ?? null,
  createdByName: m.createdByName ?? null,
  createdAt: m.createdAt,
});

const serializeInventoryItem = (p) => {
  const base = serializeProduct(p);
  const totalStock = effectiveStockOf(p);
  const unitRetailPrice = roundMoney(p.sellingPrice ?? p.lastPrice ?? 0);
  const unitCostPrice = p.costPrice !== null && p.costPrice !== undefined ? roundMoney(p.costPrice) : null;
  const unitValPrice = unitCostPrice ?? unitRetailPrice;
  const status = stockStatusOf(p, totalStock);
  return {
    ...base,
    totalStock,
    stockStatus: status,
    lowStockThreshold: Number(p.lowStockThreshold ?? 3),
    unitRetailPrice,
    unitCostPrice,
    stockValueRetail: status === 'untracked' ? 0 : roundMoney(totalStock * unitRetailPrice),
    stockValueCost: status === 'untracked' ? 0 : roundMoney(totalStock * (unitCostPrice ?? 0)),
    stockValue: status === 'untracked' ? 0 : roundMoney(totalStock * unitValPrice),
  };
};

// ---- Atomic Hooks for Sales & Online Orders -----------------------------

/**
 * Deducts inventory stock for one direct sale bill line (POST /admin/purchases).
 * Clamps at 0 so counter billing is never blocked if opening stock wasn't entered yet,
 * while atomically preventing negative stock and returning a warning when short.
 */
export const deductStockForSaleLine = async ({ line, purchaseId, invoiceNumber, admin, ctx }) => {
  const { session, onRollback } = ctx;
  if (!line || line.category === 'service') {
    return { stockDeducted: false, stockProductId: null, stockDeductedQty: 0, stockVariantKey: null, warning: null };
  }

  const nameKey = productKeyOf(line.product?.name);
  if (!nameKey) {
    return { stockDeducted: false, stockProductId: null, stockDeductedQty: 0, stockVariantKey: null, warning: null };
  }

  const requestedQty = Math.max(1, Number(line.product?.quantity) || 1);
  const variant = String(line.product?.variant ?? '').trim();
  const color = String(line.product?.color ?? '').trim();

  let prod = await Product.findOne({ nameKey }).session(session).lean();
  if (!prod || prod.trackStock === false) {
    return { stockDeducted: false, stockProductId: null, stockDeductedQty: 0, stockVariantKey: null, warning: null };
  }

  let vpIdx = findMatchingVariantIndex(prod, variant, color);
  let path = vpIdx >= 0 ? `variantPricing.${vpIdx}.stockQty` : 'stockQty';
  let currentQty = vpIdx >= 0 ? Number(prod.variantPricing[vpIdx].stockQty) || 0 : Number(prod.stockQty) || 0;
  let deductQty = Math.min(Math.max(0, currentQty), requestedQty);

  if (deductQty === 0) {
    return {
      stockDeducted: false,
      stockProductId: prod._id,
      stockDeductedQty: 0,
      stockVariantKey: { variant, color },
      warning: `${prod.name} is at 0 stock in Inventory (sold ${requestedQty}, update stock count).`,
    };
  }

  let before = await Product.findOneAndUpdate(
    { _id: prod._id, [path]: { $gte: deductQty } },
    { $inc: { [path]: -deductQty } },
    { session, returnDocument: 'before' }
  ).lean();

  // Standalone Mongo fallback if a concurrent sale reduced stock right before our update
  if (!before) {
    prod = await Product.findById(prod._id).session(session).lean();
    if (!prod || prod.trackStock === false) {
      return { stockDeducted: false, stockProductId: null, stockDeductedQty: 0, stockVariantKey: null, warning: null };
    }
    vpIdx = findMatchingVariantIndex(prod, variant, color);
    path = vpIdx >= 0 ? `variantPricing.${vpIdx}.stockQty` : 'stockQty';
    currentQty = vpIdx >= 0 ? Number(prod.variantPricing[vpIdx].stockQty) || 0 : Number(prod.stockQty) || 0;
    deductQty = Math.min(Math.max(0, currentQty), requestedQty);
    if (deductQty === 0) {
      return {
        stockDeducted: false,
        stockProductId: prod._id,
        stockDeductedQty: 0,
        stockVariantKey: { variant, color },
        warning: `${prod.name} is at 0 stock in Inventory (sold ${requestedQty}, update stock count).`,
      };
    }
    before = await Product.findOneAndUpdate(
      { _id: prod._id, [path]: { $gte: deductQty } },
      { $inc: { [path]: -deductQty } },
      { session, returnDocument: 'before' }
    ).lean();
    if (!before) {
      return {
        stockDeducted: false,
        stockProductId: prod._id,
        stockDeductedQty: 0,
        stockVariantKey: { variant, color },
        warning: `Stock changed concurrently for ${prod.name}. Please verify Inventory.`,
      };
    }
  }

  const prevQty = vpIdx >= 0 ? Number(before.variantPricing[vpIdx]?.stockQty) || 0 : Number(before.stockQty) || 0;
  const newQty = Math.max(0, prevQty - deductQty);

  onRollback(async () => {
    await Product.updateOne({ _id: prod._id }, { $inc: { [path]: deductQty } });
    if (vpIdx >= 0) await syncProductTotalStock(prod._id, null);
  });

  if (vpIdx >= 0) {
    await syncProductTotalStock(prod._id, session);
  }

  const shortQty = requestedQty - deductQty;
  const reason =
    shortQty > 0
      ? `Direct sale bill ${invoiceNumber} (requested ${requestedQty}, ${shortQty} short)`
      : `Direct sale bill ${invoiceNumber}`;

  const [mv] = await StockMovement.create(
    [
      {
        productId: prod._id,
        productName: prod.name,
        category: prod.category,
        variant: vpIdx >= 0 ? prod.variantPricing[vpIdx].variant || '' : variant,
        color: vpIdx >= 0 ? prod.variantPricing[vpIdx].color || '' : color,
        type: 'sale_out',
        delta: -deductQty,
        previousQty: prevQty,
        newQty,
        unitCost: prod.costPrice ?? null,
        reason,
        referenceType: 'purchase',
        referenceId: purchaseId,
        invoiceNumber,
        createdBy: admin?._id ?? null,
        createdByName: admin?.name ?? null,
      },
    ],
    { session }
  );
  onRollback(() => StockMovement.deleteOne({ _id: mv._id }));

  const warning =
    shortQty > 0
      ? `${prod.name} reached 0 stock (${shortQty} unit${shortQty === 1 ? '' : 's'} short — restock in Inventory).`
      : newQty === 0
        ? `${prod.name} is now Out of Stock.`
        : newQty <= Number(prod.lowStockThreshold ?? 3)
          ? `${prod.name} is running low (${newQty} left in stock).`
          : null;

  return {
    stockDeducted: true,
    stockProductId: prod._id,
    stockDeductedQty: deductQty,
    stockVariantKey: {
      variant: vpIdx >= 0 ? prod.variantPricing[vpIdx].variant || '' : variant,
      color: vpIdx >= 0 ? prod.variantPricing[vpIdx].color || '' : color,
    },
    warning,
  };
};

/**
 * Restores stock that was previously deducted by a direct sale bill when cancelled or deleted.
 */
export const restoreStockForSaleLine = async ({ purchase, reason, admin, ctx }) => {
  const { session, onRollback } = ctx;
  if (!purchase?.stockDeducted || !purchase.stockProductId || !(purchase.stockDeductedQty > 0)) {
    return null;
  }

  const prod = await Product.findById(purchase.stockProductId).session(session).lean();
  if (!prod) return null;

  const qty = Number(purchase.stockDeductedQty);
  const variant = purchase.stockVariantKey?.variant ?? purchase.product?.variant ?? '';
  const color = purchase.stockVariantKey?.color ?? purchase.product?.color ?? '';
  const vpIdx = findMatchingVariantIndex(prod, variant, color);
  const path = vpIdx >= 0 ? `variantPricing.${vpIdx}.stockQty` : 'stockQty';

  const before = await Product.findOneAndUpdate(
    { _id: prod._id },
    { $inc: { [path]: qty } },
    { session, returnDocument: 'before' }
  ).lean();
  if (!before) return null;

  const prevQty = vpIdx >= 0 ? Number(before.variantPricing[vpIdx]?.stockQty) || 0 : Number(before.stockQty) || 0;
  const newQty = prevQty + qty;

  onRollback(async () => {
    await Product.updateOne({ _id: prod._id }, { $inc: { [path]: -qty } });
    if (vpIdx >= 0) await syncProductTotalStock(prod._id, null);
  });

  if (vpIdx >= 0) {
    await syncProductTotalStock(prod._id, session);
  }

  const [mv] = await StockMovement.create(
    [
      {
        productId: prod._id,
        productName: prod.name,
        category: prod.category,
        variant: vpIdx >= 0 ? prod.variantPricing[vpIdx].variant || '' : variant,
        color: vpIdx >= 0 ? prod.variantPricing[vpIdx].color || '' : color,
        type: 'sale_cancel_in',
        delta: qty,
        previousQty: prevQty,
        newQty,
        unitCost: prod.costPrice ?? null,
        reason: reason || `Restored from cancelled/deleted bill ${purchase.invoiceNumber}`,
        referenceType: 'purchase',
        referenceId: purchase._id,
        invoiceNumber: purchase.invoiceNumber ?? null,
        createdBy: admin?._id ?? null,
        createdByName: admin?.name ?? null,
      },
    ],
    { session }
  );
  onRollback(() => StockMovement.deleteOne({ _id: mv._id }));

  return mv;
};

/**
 * Records a stock movement for online orders placed or cancelled (called from commerce.service.js).
 */
export const recordOrderStockMovement = async ({
  product,
  variant = '',
  color = '',
  type,
  delta,
  previousQty,
  newQty,
  orderId,
  orderCode,
  reason,
  actorName = null,
  adminId = null,
  ctx,
}) => {
  const { session, onRollback } = ctx;
  const [mv] = await StockMovement.create(
    [
      {
        productId: product._id,
        productName: product.name,
        category: product.category,
        variant: variant || '',
        color: color || '',
        type,
        delta,
        previousQty: Math.max(0, previousQty),
        newQty: Math.max(0, newQty),
        unitCost: product.costPrice ?? null,
        reason: reason || null,
        referenceType: 'order',
        referenceId: orderId,
        invoiceNumber: orderCode ?? null,
        createdBy: adminId,
        createdByName: actorName,
      },
    ],
    { session }
  );
  onRollback(() => StockMovement.deleteOne({ _id: mv._id }));
  return mv;
};

// ---- Admin Inventory APIs -----------------------------------------------

export const getInventorySummary = async () => {
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000);
  const [products, refurbishedRows, recentMovementsCount] = await Promise.all([
    Product.find({ category: { $in: ['phones', 'laptop', 'accessories'] } }).lean(),
    RefurbishedPhone.find({ status: 'in_stock' }, { 'pricing.sellingPrice': 1, 'pricing.buyInPrice': 1 }).lean(),
    StockMovement.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
  ]);

  let totalSkus = 0;
  let totalUnits = 0;
  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let untrackedCount = 0;
  let inventoryRetailValue = 0;
  let inventoryCostValue = 0;
  let hasAnyCostPrice = false;

  for (const p of products) {
    const qty = effectiveStockOf(p);
    const status = stockStatusOf(p, qty);
    if (status === 'untracked') {
      untrackedCount += 1;
      continue;
    }
    totalSkus += 1;
    totalUnits += qty;
    if (status === 'in_stock') inStockCount += 1;
    else if (status === 'low_stock') lowStockCount += 1;
    else if (status === 'out_of_stock') outOfStockCount += 1;

    const retail = Number(p.sellingPrice ?? p.lastPrice ?? 0);
    inventoryRetailValue = roundMoney(inventoryRetailValue + qty * retail);
    if (p.costPrice !== null && p.costPrice !== undefined && Number(p.costPrice) > 0) {
      hasAnyCostPrice = true;
      inventoryCostValue = roundMoney(inventoryCostValue + qty * Number(p.costPrice));
    }
  }

  const refurbishedInStock = refurbishedRows.length;
  const refurbishedValue = roundMoney(
    refurbishedRows.reduce((sum, u) => sum + (Number(u.pricing?.sellingPrice) || 0), 0)
  );
  const refurbishedCostValue = roundMoney(
    refurbishedRows.reduce((sum, u) => sum + (Number(u.pricing?.buyInPrice) || 0), 0)
  );

  return {
    totalSkus,
    totalUnits,
    inStockCount,
    lowStockCount,
    outOfStockCount,
    untrackedCount,
    inventoryRetailValue,
    inventoryCostValue,
    hasAnyCostPrice,
    refurbishedInStock,
    refurbishedValue,
    refurbishedCostValue,
    recentMovementsCount,
  };
};

export const listInventory = async ({
  page = 1,
  limit = 50,
  search,
  category = 'all',
  stockStatus = 'all',
  sort = 'qty_asc',
}) => {
  const filter = { category: category === 'all' ? { $in: ['phones', 'laptop', 'accessories'] } : category };
  if (search) {
    const regex = containsRegex(search);
    filter.$or = [{ name: regex }, { brand: regex }, { model: regex }, { sku: regex }];
  }

  const rows = await Product.find(filter).lean();
  let items = rows.map(serializeInventoryItem);

  if (stockStatus !== 'all') {
    items = items.filter((item) => item.stockStatus === stockStatus);
  }

  items.sort((a, b) => {
    if (sort === 'qty_desc') return b.totalStock - a.totalStock || a.name.localeCompare(b.name);
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'value_desc') return b.stockValueRetail - a.stockValueRetail || a.name.localeCompare(b.name);
    if (sort === 'sold_desc') return b.timesSold - a.timesSold || a.name.localeCompare(b.name);
    // qty_asc default: out of stock & low stock bubble straight to the top
    const rank = { out_of_stock: 0, low_stock: 1, in_stock: 2, untracked: 3 };
    return (rank[a.stockStatus] ?? 4) - (rank[b.stockStatus] ?? 4) || a.totalStock - b.totalStock || a.name.localeCompare(b.name);
  });

  const total = items.length;
  const { skip } = buildPagination({ page, limit });
  return paginated(items.slice(skip, skip + limit), { page, limit }, total);
};

export const adjustStock = async (productId, input, admin) => {
  const { type, qty, variant = '', color = '', unitCost, reason } = input;

  const result = await runAtomic(async (ctx) => {
    const { session, onRollback } = ctx;
    const prod = await Product.findById(productId).session(session).lean();
    if (!prod) throw ApiError.notFound('Product not found');
    if (prod.category === 'service') {
      throw ApiError.unprocessable('Services do not have stock quantities');
    }

    const vpIdx = findMatchingVariantIndex(prod, variant, color);
    const hasVariants = (prod.variantPricing?.length ?? 0) > 0;
    if (hasVariants && vpIdx < 0 && (variant || color)) {
      throw ApiError.unprocessable('Selected variant/colour was not found on this product');
    }
    const path = vpIdx >= 0 ? `variantPricing.${vpIdx}.stockQty` : 'stockQty';
    const prevQty = vpIdx >= 0 ? Number(prod.variantPricing[vpIdx].stockQty) || 0 : Number(prod.stockQty) || 0;

    let delta;
    let movementType;
    if (type === 'set') {
      delta = qty - prevQty;
      if (delta === 0) {
        return { product: prod, movement: null };
      }
      movementType = delta > 0 ? 'adjustment_in' : 'adjustment_out';
    } else if (type === 'purchase_in' || type === 'adjustment_in' || type === 'return_in') {
      delta = qty;
      movementType = type;
    } else {
      delta = -qty;
      movementType = type;
    }

    const newQty = prevQty + delta;
    if (newQty < 0) {
      throw ApiError.unprocessable(`Cannot deduct ${qty} unit(s). Only ${prevQty} currently in stock.`);
    }

    const updateDoc = { $inc: { [path]: delta } };
    if (type === 'purchase_in' && unitCost !== null && unitCost !== undefined) {
      updateDoc.$set = { costPrice: unitCost };
    }
    if (prod.trackStock === false && delta > 0) {
      updateDoc.$set = { ...(updateDoc.$set ?? {}), trackStock: true };
    }

    const condition = delta < 0 ? { _id: prod._id, [path]: { $gte: Math.abs(delta) } } : { _id: prod._id };
    const updated = await Product.findOneAndUpdate(condition, updateDoc, { session, returnDocument: 'after' }).lean();
    if (!updated) {
      throw ApiError.conflict('Stock changed concurrently. Please refresh and try again.');
    }

    onRollback(async () => {
      await Product.updateOne({ _id: prod._id }, { $inc: { [path]: -delta } });
      if (vpIdx >= 0) await syncProductTotalStock(prod._id, null);
    });

    let finalProd = updated;
    if (vpIdx >= 0) {
      await syncProductTotalStock(prod._id, session);
      finalProd = await Product.findById(prod._id).session(session).lean();
    }

    const [mv] = await StockMovement.create(
      [
        {
          productId: prod._id,
          productName: prod.name,
          category: prod.category,
          variant: vpIdx >= 0 ? prod.variantPricing[vpIdx].variant || '' : variant,
          color: vpIdx >= 0 ? prod.variantPricing[vpIdx].color || '' : color,
          type: movementType,
          delta,
          previousQty: prevQty,
          newQty,
          unitCost: unitCost ?? prod.costPrice ?? null,
          reason: reason || (type === 'set' ? `Physical stock count set to ${qty}` : MOVEMENT_TYPE_LABELS[movementType]),
          referenceType: 'manual',
          referenceId: null,
          invoiceNumber: null,
          createdBy: admin._id,
          createdByName: admin.name,
        },
      ],
      { session }
    );
    onRollback(() => StockMovement.deleteOne({ _id: mv._id }));

    return { product: finalProd, movement: mv.toObject() };
  });

  return {
    item: serializeInventoryItem(result.product),
    movement: result.movement ? serializeMovement(result.movement) : null,
  };
};

export const updateInventorySettings = async (productId, patch) => {
  const updated = await Product.findByIdAndUpdate(
    productId,
    { $set: patch },
    { returnDocument: 'after', runValidators: true }
  ).lean();
  if (!updated) throw ApiError.notFound('Product not found');
  return serializeInventoryItem(updated);
};

export const listStockMovements = async ({ page = 1, limit = 30, productId, type = 'all', search }) => {
  const filter = {};
  if (productId) filter.productId = productId;
  if (type !== 'all') filter.type = type;
  if (search) {
    const regex = containsRegex(search);
    filter.$or = [{ productName: regex }, { invoiceNumber: regex }, { reason: regex }, { createdByName: regex }];
  }
  const { skip } = buildPagination({ page, limit });
  const [rows, total] = await Promise.all([
    StockMovement.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    StockMovement.countDocuments(filter),
  ]);
  return paginated(rows.map(serializeMovement), { page, limit }, total);
};
