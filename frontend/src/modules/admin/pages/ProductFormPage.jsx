import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Headphones,
  ImagePlus,
  Laptop,
  Plus,
  Save,
  Smartphone,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { adminProductService, catalogImageUrl } from '../../../services/adminProductService';
import { formatINR } from '../../../utils/formatters';
import { BrandAutocomplete, ModelAutocomplete } from '../components/BrandModelAutocomplete';
import { useToast } from '../context/ToastContext';

const CATEGORY_OPTIONS = [
  { key: 'phones', label: 'Mobile', icon: Smartphone },
  { key: 'laptop', label: 'Laptop', icon: Laptop },
  { key: 'accessories', label: 'Accessories', icon: Headphones },
  { key: 'service', label: 'Service', icon: Wrench },
];

const IMAGE_SLOTS = [
  { key: 'front', label: 'Front', hint: 'Main photo' },
  { key: 'back', label: 'Back', hint: 'Rear shot' },
  { key: 'infographic', label: 'Detail', hint: 'Specs / box' },
];

const cardClass = 'bg-white rounded-2xl border border-stone-200/80 p-5 space-y-4 shadow-2xs';
const cardTitleClass = 'text-sm font-semibold text-stone-900 pb-2.5 border-b border-stone-100';
const labelClass = 'block text-[10.5px] font-bold uppercase tracking-wider text-stone-400 mb-1.5';
const fieldClass =
  'w-full px-3.5 py-2.5 bg-stone-100/80 border border-transparent rounded-xl text-[13px] font-medium text-stone-900 placeholder:text-stone-400 focus:outline-hidden focus:bg-white focus:border-brand-500 transition-colors';
const smallFieldClass =
  'w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg text-xs font-medium text-stone-900 placeholder:text-stone-400 focus:outline-hidden focus:border-brand-500';

const colorKeyOf = (raw) => String(raw ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

const mapColorImages = (list = []) => {
  const map = {};
  for (const entry of list ?? []) {
    if (!entry?.colorKey) continue;
    map[entry.colorKey] = entry.images ?? { front: null, back: null, infographic: null };
  }
  return map;
};

const EMPTY_FORM = {
  name: '',
  category: 'phones',
  brand: '',
  model: '',
  hsn: '',
  warrantyMonths: '',
  showInApp: false,
  isFeatured: false,
  sellingPrice: '',
  mrp: '',
  sku: '',
  costPrice: '',
  lowStockThreshold: '3',
  stockQty: '0',
  trackStock: true,
  shortDescription: '',
  highlightsText: '',
  variantPricing: [],
};

const formFromProduct = (p) => ({
  name: p.name ?? '',
  category: p.category ?? 'phones',
  brand: p.brand ?? '',
  model: p.model ?? '',
  hsn: p.hsn ?? '',
  warrantyMonths: p.warrantyMonths ?? '',
  showInApp: Boolean(p.showInApp),
  isFeatured: Boolean(p.isFeatured),
  sellingPrice: p.sellingPrice ?? p.lastPrice ?? '',
  mrp: p.mrp ?? '',
  sku: p.sku ?? '',
  costPrice: p.costPrice ?? '',
  lowStockThreshold: String(p.lowStockThreshold ?? 3),
  stockQty: String(p.stockQty ?? 0),
  trackStock: p.trackStock !== false,
  shortDescription: p.shortDescription ?? '',
  highlightsText: (
    p.highlights?.length ? p.highlights : p.effectiveHighlights ?? []
  ).join('\n'),
  variantPricing: (p.variantPricing ?? []).map((vp) => ({
    variant: vp.variant ?? '',
    color: vp.color ?? '',
    price: vp.price ?? '',
    mrp: vp.mrp ?? '',
    stockQty: vp.stockQty ?? 0,
  })),
});

/**
 * Single-page 2-column Product Listing & Editor (no tabs) for:
 * - /admin/products/new
 * - /admin/products/:id/edit
 */
export const ProductFormPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const isEdit = Boolean(id);

  const [loading, setLoading] = useState(isEdit);
  const [notFound, setNotFound] = useState(false);
  const [product, setProduct] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [images, setImages] = useState({ front: null, back: null, infographic: null });
  const [colorImagesMap, setColorImagesMap] = useState({});
  const [pendingFiles, setPendingFiles] = useState({ front: null, back: null, infographic: null });
  const [pendingPreviews, setPendingPreviews] = useState({ front: '', back: '', infographic: '' });
  const [pendingColorFiles, setPendingColorFiles] = useState({});
  const [pendingColorPreviews, setPendingColorPreviews] = useState({});
  const pendingPreviewsRef = useRef(pendingPreviews);
  const pendingColorPreviewsRef = useRef(pendingColorPreviews);
  const [uploadingSlot, setUploadingSlot] = useState(null);
  const [uploadingColorSlot, setUploadingColorSlot] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    pendingPreviewsRef.current = pendingPreviews;
  }, [pendingPreviews]);

  useEffect(() => {
    pendingColorPreviewsRef.current = pendingColorPreviews;
  }, [pendingColorPreviews]);

  useEffect(() => {
    return () => {
      Object.values(pendingPreviewsRef.current).forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
      Object.values(pendingColorPreviewsRef.current).forEach((slotMap) => {
        Object.values(slotMap ?? {}).forEach((url) => {
          if (url) URL.revokeObjectURL(url);
        });
      });
    };
  }, []);

  useEffect(() => {
    if (!id) return undefined;
    let active = true;
    adminProductService
      .get(id)
      .then((data) => {
        if (!active) return;
        setProduct(data);
        setForm(formFromProduct(data));
        setImages(data.images ?? { front: null, back: null, infographic: null });
        setColorImagesMap(mapColorImages(data.colorImages));
      })
      .catch((err) => {
        if (!active) return;
        setNotFound(true);
        showError('Not Found', err.message || 'Product not found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, showError]);

  const isService = form.category === 'service';
  const set = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const sellNum = form.sellingPrice === '' ? null : Number(form.sellingPrice);
  const mrpNum = form.mrp === '' ? null : Number(form.mrp);
  const costNum = form.costPrice === '' ? null : Number(form.costPrice);
  const discountPct =
    sellNum !== null && mrpNum !== null && mrpNum > sellNum && mrpNum > 0
      ? Math.round(((mrpNum - sellNum) / mrpNum) * 100)
      : null;
  const marginRs =
    sellNum !== null && costNum !== null && sellNum > 0 && costNum >= 0
      ? Math.round((sellNum - costNum) * 100) / 100
      : null;

  const hasVariants = form.variantPricing.length > 0;
  const variantStockSum = form.variantPricing.reduce(
    (sum, vp) => sum + Math.max(0, Number(vp.stockQty) || 0),
    0
  );
  const effectiveStock = hasVariants ? variantStockSum : Math.max(0, Number(form.stockQty) || 0);
  const categoryLabel = CATEGORY_OPTIONS.find((c) => c.key === form.category)?.label ?? form.category;

  const handleUploadSlot = async (slot, file) => {
    if (!file) return;
    if (!isEdit) {
      setPendingPreviews((prev) => {
        if (prev[slot]) URL.revokeObjectURL(prev[slot]);
        return { ...prev, [slot]: URL.createObjectURL(file) };
      });
      setPendingFiles((prev) => ({ ...prev, [slot]: file }));
      return;
    }
    setUploadingSlot(slot);
    try {
      const updated = await adminProductService.uploadImage(id, slot, file);
      setImages(updated.images ?? images);
      showSuccess('Image saved', `${slot} image updated.`);
    } catch (err) {
      showError('Upload failed', err.message || 'Could not upload image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveSlot = async (slot) => {
    if (!isEdit) {
      setPendingPreviews((prev) => {
        if (prev[slot]) URL.revokeObjectURL(prev[slot]);
        return { ...prev, [slot]: '' };
      });
      setPendingFiles((prev) => ({ ...prev, [slot]: null }));
      return;
    }
    setUploadingSlot(slot);
    try {
      const updated = await adminProductService.removeImage(id, slot);
      setImages(updated.images ?? images);
      showSuccess('Removed', `${slot} image removed.`);
    } catch (err) {
      showError('Error', err.message || 'Could not remove image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const uniqueColors = (() => {
    const seen = new Set();
    const out = [];
    for (const vp of form.variantPricing) {
      const label = String(vp.color ?? '').trim().replace(/\s+/g, ' ');
      const key = colorKeyOf(label);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({ color: label, colorKey: key });
    }
    return out;
  })();

  const handleUploadColorSlot = async (colorLabel, cKey, slot, file) => {
    if (!file) return;
    if (!isEdit) {
      setPendingColorPreviews((prev) => {
        const prevSlotUrl = prev[cKey]?.[slot];
        if (prevSlotUrl) URL.revokeObjectURL(prevSlotUrl);
        return {
          ...prev,
          [cKey]: { ...(prev[cKey] ?? {}), [slot]: URL.createObjectURL(file) },
        };
      });
      setPendingColorFiles((prev) => ({
        ...prev,
        [cKey]: { ...(prev[cKey] ?? {}), label: colorLabel, [slot]: file },
      }));
      return;
    }
    const busyKey = `${cKey}::${slot}`;
    setUploadingColorSlot(busyKey);
    try {
      const updated = await adminProductService.uploadColorImage(id, colorLabel, slot, file);
      setColorImagesMap(mapColorImages(updated.colorImages));
      showSuccess('Color image saved', `${colorLabel} (${slot}) updated.`);
    } catch (err) {
      showError('Upload failed', err.message || 'Could not upload color image.');
    } finally {
      setUploadingColorSlot(null);
    }
  };

  const handleRemoveColorSlot = async (colorLabel, cKey, slot) => {
    if (!isEdit) {
      setPendingColorPreviews((prev) => {
        const prevSlotUrl = prev[cKey]?.[slot];
        if (prevSlotUrl) URL.revokeObjectURL(prevSlotUrl);
        return { ...prev, [cKey]: { ...(prev[cKey] ?? {}), [slot]: '' } };
      });
      setPendingColorFiles((prev) => ({
        ...prev,
        [cKey]: { ...(prev[cKey] ?? {}), [slot]: null },
      }));
      return;
    }
    const busyKey = `${cKey}::${slot}`;
    setUploadingColorSlot(busyKey);
    try {
      const updated = await adminProductService.removeColorImage(id, colorLabel, slot);
      setColorImagesMap(mapColorImages(updated.colorImages));
      showSuccess('Removed', `${colorLabel} (${slot}) removed.`);
    } catch (err) {
      showError('Error', err.message || 'Could not remove color image.');
    } finally {
      setUploadingColorSlot(null);
    }
  };

  const addVariantRow = () => {
    setForm((prev) => ({
      ...prev,
      variantPricing: [
        ...prev.variantPricing,
        {
          variant: '',
          color: '',
          price: prev.sellingPrice || '',
          mrp: prev.mrp || '',
          stockQty: 0,
        },
      ],
    }));
  };

  const updateVariantRow = (idx, field, value) => {
    setForm((prev) => ({
      ...prev,
      variantPricing: prev.variantPricing.map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
    }));
  };

  const removeVariantRow = (idx) => {
    setForm((prev) => ({
      ...prev,
      variantPricing: prev.variantPricing.filter((_, i) => i !== idx),
    }));
  };

  const handleDelete = async () => {
    if (!product || !window.confirm(`Remove "${product.name}" from the product catalog?`)) return;
    try {
      await adminProductService.remove(product.id);
      showSuccess('Product removed', `${product.name} will no longer be suggested.`);
      navigate('/admin/products');
    } catch (err) {
      showError('Error', err.message || 'Could not remove the product.');
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    if (trimmedName.length < 2) {
      showError('Product title required', 'Enter a product title (at least 2 characters).');
      document.getElementById('product-name')?.focus();
      return;
    }

    const cleanVariants = [];
    if (!isService) {
      for (let i = 0; i < form.variantPricing.length; i += 1) {
        const vp = form.variantPricing[i];
        const parsedPrice = Number(vp.price);
        if (vp.price === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
          showError('Variant price required', `Enter a valid price for variant row #${i + 1}.`);
          return;
        }
        cleanVariants.push({
          variant: String(vp.variant ?? '').trim(),
          color: String(vp.color ?? '').trim(),
          price: parsedPrice,
          mrp: vp.mrp === '' || vp.mrp === null ? null : Number(vp.mrp),
          stockQty: Math.max(0, Math.floor(Number(vp.stockQty) || 0)),
        });
      }
    }

    setSaving(true);
    try {
      const body = {
        name: trimmedName,
        category: form.category,
        brand: form.brand.trim(),
        model: form.model.trim(),
        hsn: form.hsn.trim(),
        warrantyMonths: form.warrantyMonths === '' ? null : Number(form.warrantyMonths),
        showInApp: isService ? false : Boolean(form.showInApp),
        isFeatured: isService ? false : Boolean(form.isFeatured),
        sellingPrice: form.sellingPrice === '' ? null : Number(form.sellingPrice),
        mrp: form.mrp === '' ? null : Number(form.mrp),
        sku: form.sku.trim().toUpperCase() || null,
        costPrice: form.costPrice === '' ? null : Number(form.costPrice),
        lowStockThreshold: form.lowStockThreshold === '' ? 3 : Number(form.lowStockThreshold),
        stockQty: form.stockQty === '' ? 0 : Number(form.stockQty),
        trackStock: isService ? false : Boolean(form.trackStock),
        shortDescription: form.shortDescription.trim() || null,
        highlights: form.highlightsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        variantPricing: cleanVariants,
      };

      let saved = isEdit
        ? await adminProductService.update(id, body)
        : await adminProductService.create(body);

      if (!isEdit && saved?.id) {
        for (const { key } of IMAGE_SLOTS) {
          const queued = pendingFiles[key];
          if (!queued) continue;
          try {
            saved = await adminProductService.uploadImage(saved.id, key, queued);
          } catch (uploadErr) {
            showError(
              'Photo upload skipped',
              uploadErr.message || `Product saved, but ${key} photo failed to upload.`
            );
          }
        }
        for (const { color, colorKey } of uniqueColors) {
          const queuedMap = pendingColorFiles[colorKey];
          if (!queuedMap) continue;
          for (const { key } of IMAGE_SLOTS) {
            const queuedFile = queuedMap[key];
            if (!queuedFile) continue;
            try {
              saved = await adminProductService.uploadColorImage(saved.id, color, key, queuedFile);
            } catch (uploadErr) {
              showError(
                'Color photo skipped',
                uploadErr.message || `Product saved, but ${color} (${key}) failed to upload.`
              );
            }
          }
        }
      }

      showSuccess(isEdit ? 'Product updated' : 'Product added', saved.name);
      navigate('/admin/products');
    } catch (err) {
      showError('Error', err.message || 'Could not save the product.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-10 text-center text-xs text-stone-500">
        Loading product...
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="max-w-6xl mx-auto p-10 text-center space-y-3">
        <p className="text-sm font-medium text-stone-700">Product not found.</p>
        <Link
          to="/admin/products"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Products
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/admin/products"
            className="p-2 rounded-xl border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 shadow-2xs shrink-0"
            aria-label="Back to Products"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-stone-900 tracking-tight truncate">
                {isEdit ? product?.name || 'Edit Product' : 'Add New Product'}
              </h1>
              <span className="px-2 py-0.5 rounded-md border border-stone-200 bg-white text-[10.5px] font-semibold text-stone-600 shrink-0">
                {categoryLabel}
              </span>
              {!isService && (
                <span
                  className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold shrink-0 ${
                    form.showInApp
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-stone-100 border-stone-200 text-stone-600'
                  }`}
                >
                  {form.showInApp ? 'Published' : 'Hidden'}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Everything on one page — fill details, set pricing &amp; stock, upload photos, and save.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isEdit && product && (
            <button
              type="button"
              onClick={handleDelete}
              className="p-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
              title="Remove product"
              aria-label="Remove product"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <Link
            to="/admin/products"
            className="px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-stone-700 text-xs font-medium hover:bg-stone-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            form="product-form"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Product'}
          </button>
        </div>
      </div>

      {/* Single-Scroll 2-Column Layout (Zero Tabs) */}
      <form
        id="product-form"
        onSubmit={submit}
        noValidate
        className="grid lg:grid-cols-3 gap-5 lg:items-start text-xs"
      >
        {/* Left Main Column */}
        <div className="lg:col-span-2 min-w-0 space-y-5">
          {/* 1. Product Details */}
          <section className={cardClass}>
            <h2 className={cardTitleClass}>Product Details</h2>

            <div>
              <label className={labelClass} htmlFor="product-name">Product Title *</label>
              <input
                id="product-name"
                value={form.name}
                onChange={set('name')}
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Apple iPhone 16 Pro 256GB"
                className={fieldClass}
              />
            </div>

            <div>
              <span className={labelClass}>Category</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {CATEGORY_OPTIONS.map(({ key, label, icon: Icon }) => {
                  const selected = form.category === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, category: key }))}
                      className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        selected
                          ? 'bg-brand-600 border-brand-600 text-white shadow-2xs'
                          : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass} htmlFor="product-brand">Brand Name</label>
                <BrandAutocomplete
                  inputId="product-brand"
                  category={form.category}
                  value={form.brand}
                  onChange={(brand) => setForm((prev) => ({ ...prev, brand }))}
                  maxLength={40}
                  placeholder="e.g. Apple, Samsung, boAt..."
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="product-model">Model</label>
                <ModelAutocomplete
                  inputId="product-model"
                  category={form.category}
                  brand={form.brand}
                  value={form.model}
                  onChange={(model) => setForm((prev) => ({ ...prev, model }))}
                  maxLength={80}
                  placeholder="Select or type model"
                  className={fieldClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass} htmlFor="product-desc">About This Item</label>
              <textarea
                id="product-desc"
                rows={3}
                value={form.shortDescription}
                onChange={set('shortDescription')}
                maxLength={500}
                placeholder="Describe the item, key specs, box contents..."
                className={`${fieldClass} resize-none`}
              />
            </div>
          </section>

          {/* 2. Pricing, Stock & Variants */}
          <section className={cardClass}>
            <h2 className={cardTitleClass}>Pricing &amp; Stock</h2>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className={labelClass} htmlFor="product-selling-price">Selling Price (₹)</label>
                <input
                  id="product-selling-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.sellingPrice}
                  onChange={set('sellingPrice')}
                  placeholder="Customer price"
                  className={`${fieldClass} tabular-nums`}
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-[10.5px] font-bold uppercase tracking-wider text-stone-400" htmlFor="product-mrp">
                    MRP (₹)
                  </label>
                  {discountPct !== null && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[9px] font-bold">
                      {discountPct}% OFF
                    </span>
                  )}
                </div>
                <input
                  id="product-mrp"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.mrp}
                  onChange={set('mrp')}
                  placeholder="Optional"
                  className={`${fieldClass} tabular-nums`}
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-[10.5px] font-bold uppercase tracking-wider text-stone-400" htmlFor="product-cost">
                    Cost Price (₹)
                  </label>
                  {marginRs !== null && (
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold tabular-nums ${
                      marginRs >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                    }`}>
                      {marginRs >= 0 ? `+${formatINR(marginRs)}` : formatINR(marginRs)}
                    </span>
                  )}
                </div>
                <input
                  id="product-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.costPrice}
                  onChange={set('costPrice')}
                  placeholder="Purchase cost"
                  className={`${fieldClass} tabular-nums`}
                />
              </div>
            </div>

            {!isService && (
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass} htmlFor="product-stock-qty">
                    {hasVariants ? 'Total Stock (From Variants)' : 'Stock Qty'}
                  </label>
                  {hasVariants ? (
                    <div className="px-3.5 py-2.5 rounded-xl bg-stone-100 text-[13px] font-bold text-stone-900 tabular-nums">
                      {variantStockSum} units
                    </div>
                  ) : (
                    <input
                      id="product-stock-qty"
                      type="number"
                      min="0"
                      value={form.stockQty}
                      onChange={set('stockQty')}
                      disabled={!form.trackStock}
                      className={`${fieldClass} tabular-nums disabled:opacity-50`}
                    />
                  )}
                </div>

                <div>
                  <label className={labelClass} htmlFor="product-threshold">Low Stock Alert ≤</label>
                  <input
                    id="product-threshold"
                    type="number"
                    min="0"
                    max="10000"
                    value={form.lowStockThreshold}
                    onChange={set('lowStockThreshold')}
                    disabled={!form.trackStock}
                    className={`${fieldClass} tabular-nums disabled:opacity-50`}
                  />
                </div>
              </div>
            )}

            {!isService && (
              <div className="pt-3 border-t border-stone-100 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-stone-800">Variants (RAM / Storage / Colour)</h3>
                    <p className="text-[11px] text-stone-400">
                      Optional — add separate prices and stock per variant.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addVariantRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Variant
                  </button>
                </div>

                {form.variantPricing.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50/60 px-3.5 py-3 text-[11px] text-stone-400 text-center">
                    No variants added — uses the main Selling Price and Stock Qty above.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {form.variantPricing.map((row, idx) => {
                      const rowColorLabel = String(row.color ?? '').trim().replace(/\s+/g, ' ');
                      const rowColorKey = colorKeyOf(rowColorLabel);
                      const entryImages = rowColorKey ? (colorImagesMap[rowColorKey] ?? {}) : {};
                      const colorPhotoUrl = rowColorKey
                        ? isEdit
                          ? catalogImageUrl(entryImages?.front)
                          : pendingColorPreviews[rowColorKey]?.front || null
                        : null;
                      const busy = Boolean(rowColorKey) && uploadingColorSlot === `${rowColorKey}::front`;

                      return (
                        <div
                          key={idx}
                          className="grid grid-cols-12 gap-2 items-end rounded-xl border border-stone-200/90 bg-stone-50/60 p-2.5"
                        >
                          <div className="col-span-5 sm:col-span-2">
                            <span className="block text-[9.5px] font-bold uppercase text-stone-400 mb-1">Variant</span>
                            <input
                              value={row.variant}
                              onChange={(e) => updateVariantRow(idx, 'variant', e.target.value)}
                              placeholder="8/128GB"
                              className={smallFieldClass}
                            />
                          </div>
                          <div className="col-span-7 sm:col-span-4">
                            <span className="block text-[9.5px] font-bold uppercase text-stone-400 mb-1">Colour &amp; Photo</span>
                            <div className="flex items-center gap-1.5">
                              <input
                                value={row.color}
                                onChange={(e) => updateVariantRow(idx, 'color', e.target.value)}
                                placeholder="e.g. Black"
                                className={`${smallFieldClass} flex-1 min-w-0`}
                              />
                              <div className="relative w-8.5 h-8.5 shrink-0">
                                <label
                                  title={
                                    !rowColorKey
                                      ? 'Enter a colour name first'
                                      : colorPhotoUrl
                                        ? `Replace ${rowColorLabel} image`
                                        : `Upload ${rowColorLabel} image`
                                  }
                                  className={`w-full h-full rounded-lg border bg-white overflow-hidden flex items-center justify-center transition-colors ${
                                    !rowColorKey
                                      ? 'border-dashed border-stone-200 text-stone-300 opacity-60 cursor-not-allowed'
                                      : colorPhotoUrl
                                        ? 'border-brand-300 hover:border-brand-500 cursor-pointer'
                                        : 'border-dashed border-stone-300 text-stone-400 hover:border-brand-400 hover:text-brand-600 cursor-pointer'
                                  }`}
                                >
                                  {colorPhotoUrl ? (
                                    <img
                                      src={colorPhotoUrl}
                                      alt={`${rowColorLabel} preview`}
                                      className="w-full h-full object-contain p-0.5 bg-white"
                                    />
                                  ) : (
                                    <ImagePlus className="w-3.5 h-3.5" />
                                  )}
                                  <input
                                    type="file"
                                    className="hidden"
                                    accept="image/png,image/jpeg,image/webp,image/gif"
                                    disabled={!rowColorKey || busy}
                                    onChange={(e) => {
                                      handleUploadColorSlot(rowColorLabel, rowColorKey, 'front', e.target.files?.[0]);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                                {colorPhotoUrl && !busy && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveColorSlot(rowColorLabel, rowColorKey, 'front')}
                                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-stone-900/85 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                                    aria-label={`Remove ${rowColorLabel} image`}
                                  >
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="col-span-4 sm:col-span-2">
                            <span className="block text-[9.5px] font-bold uppercase text-stone-400 mb-1">Price (₹) *</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              required
                              value={row.price}
                              onChange={(e) => updateVariantRow(idx, 'price', e.target.value)}
                              className={`${smallFieldClass} tabular-nums`}
                            />
                          </div>
                          <div className="col-span-4 sm:col-span-2">
                            <span className="block text-[9.5px] font-bold uppercase text-stone-400 mb-1">MRP (₹)</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={row.mrp}
                              onChange={(e) => updateVariantRow(idx, 'mrp', e.target.value)}
                              className={`${smallFieldClass} tabular-nums`}
                            />
                          </div>
                          <div className="col-span-3 sm:col-span-1">
                            <span className="block text-[9.5px] font-bold uppercase text-stone-400 mb-1">Qty</span>
                            <input
                              type="number"
                              min="0"
                              value={row.stockQty}
                              onChange={(e) => updateVariantRow(idx, 'stockQty', e.target.value)}
                              className={`${smallFieldClass} tabular-nums px-1.5`}
                            />
                          </div>
                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => removeVariantRow(idx)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                              aria-label="Remove variant"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 3. Default Photos */}
          <section className={cardClass}>
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-100">
              <div>
                <h2 className="text-sm font-semibold text-stone-900">Default Photos</h2>
                <p className="text-[11px] text-stone-400">Fallback gallery when a colour has no custom photos above.</p>
              </div>
              <span className="text-[11px] text-stone-400 shrink-0">
                {isEdit ? 'Saves immediately' : 'Uploads when product is created'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3.5">
              {IMAGE_SLOTS.map(({ key, label, hint }) => {
                const url = isEdit ? catalogImageUrl(images?.[key]) : pendingPreviews[key] || null;
                const busy = uploadingSlot === key;
                return (
                  <div key={key} className="space-y-1.5">
                    <div className="relative aspect-square rounded-2xl border-2 border-dashed border-stone-200 bg-stone-50/70 overflow-hidden flex items-center justify-center hover:border-brand-300 transition-colors">
                      {url ? (
                        <>
                          <img
                            src={url}
                            alt={`${form.name || 'Product'} ${label}`}
                            className="w-full h-full object-contain p-2 bg-white"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRemoveSlot(key)}
                            className="absolute top-2 right-2 w-6 h-6 rounded-full bg-stone-900/75 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                            aria-label={`Remove ${label}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <label className="w-full h-full flex flex-col items-center justify-center gap-1 text-stone-400 hover:text-brand-600 cursor-pointer px-2 text-center">
                          <div className="w-9 h-9 rounded-xl bg-white border border-stone-200 flex items-center justify-center shadow-2xs">
                            <ImagePlus className="w-4 h-4" />
                          </div>
                          <span className="text-xs font-semibold text-stone-700">
                            {busy ? 'Uploading...' : label}
                          </span>
                          <span className="text-[10px] text-stone-400 hidden sm:block">{hint}</span>
                          <input
                            type="file"
                            className="hidden"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            disabled={busy}
                            onChange={(e) => {
                              handleUploadSlot(key, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[10.5px] font-semibold text-stone-600">{label}</span>
                      {url && (
                        <label className="text-[10.5px] font-semibold text-brand-600 hover:underline cursor-pointer">
                          {busy ? '...' : 'Replace'}
                          <input
                            type="file"
                            className="hidden"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            disabled={busy}
                            onChange={(e) => {
                              handleUploadSlot(key, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Sticky Sidebar */}
        <aside className="min-w-0 space-y-5 lg:sticky lg:top-4">
          {/* Status & Inventory Controls */}
          <section className={cardClass}>
            <h2 className={cardTitleClass}>Visibility &amp; Status</h2>

            <div className="rounded-xl border border-stone-200/90 bg-stone-50/70 p-3">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">App Status</span>
                <span className={`w-2 h-2 rounded-full ${!isService && form.showInApp ? 'bg-emerald-500' : 'bg-stone-300'}`} />
              </div>
              <select
                value={isService ? 'hidden' : form.showInApp ? 'published' : 'hidden'}
                disabled={isService}
                onChange={(e) => setForm((prev) => ({ ...prev, showInApp: e.target.value === 'published' }))}
                className="w-full bg-transparent text-xs font-bold uppercase tracking-wide text-stone-900 focus:outline-hidden cursor-pointer disabled:text-stone-400 disabled:cursor-not-allowed"
                aria-label="Storefront status"
              >
                <option value="published">Published (Live in App)</option>
                <option value="hidden">Hidden (Counter Only)</option>
              </select>
            </div>

            <label
              className={`rounded-xl border border-stone-200/90 bg-stone-50/70 px-3 py-2.5 flex items-center justify-between gap-2 ${
                isService ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:border-stone-300'
              }`}
            >
              <div>
                <span className="block font-semibold text-stone-800">Featured Product</span>
                <span className="block text-[10.5px] text-stone-400">Pin on Customer App home</span>
              </div>
              <input
                type="checkbox"
                disabled={isService}
                checked={!isService && form.isFeatured}
                onChange={(e) => setForm((prev) => ({ ...prev, isFeatured: e.target.checked }))}
                className="w-4 h-4 accent-brand-600 rounded cursor-pointer disabled:cursor-not-allowed"
              />
            </label>

            {!isService && (
              <div className="pt-2 border-t border-stone-100">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.trackStock}
                    onChange={(e) => setForm((prev) => ({ ...prev, trackStock: e.target.checked }))}
                    className="w-4 h-4 accent-brand-600 mt-0.5 rounded"
                  />
                  <div>
                    <span className="block font-semibold text-stone-800">Track Inventory Stock</span>
                    <span className="block text-[10.5px] text-stone-400">
                      Auto-deducts on direct sales &amp; online orders.
                    </span>
                  </div>
                </label>
              </div>
            )}
          </section>

          {/* Catalog & Extra Details */}
          <section className={cardClass}>
            <h2 className={cardTitleClass}>Codes &amp; Specs</h2>

            <div>
              <label className={labelClass} htmlFor="product-sku">Product Code (SKU)</label>
              <input
                id="product-sku"
                value={form.sku}
                onChange={(e) => setForm((prev) => ({ ...prev, sku: e.target.value.toUpperCase() }))}
                maxLength={40}
                placeholder="e.g. SM-IP16P-256"
                className={`${fieldClass} font-mono uppercase`}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClass} htmlFor="product-hsn">
                  {isService ? 'SAC Code' : 'HSN Code'}
                </label>
                <input
                  id="product-hsn"
                  inputMode="numeric"
                  maxLength={8}
                  value={form.hsn}
                  onChange={(e) => setForm((prev) => ({ ...prev, hsn: e.target.value.replace(/\D/g, '') }))}
                  placeholder="4–8 digits"
                  className={`${fieldClass} font-mono`}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="product-warranty">Warranty (Mo)</label>
                <input
                  id="product-warranty"
                  type="number"
                  min="0"
                  max="120"
                  value={form.warrantyMonths}
                  onChange={set('warrantyMonths')}
                  placeholder="e.g. 12"
                  className={`${fieldClass} tabular-nums`}
                />
              </div>
            </div>

            {!isService && (
              <div className="space-y-1.5">
                <label className={labelClass} htmlFor="product-highlights">Highlights (One Per Line)</label>
                <textarea
                  id="product-highlights"
                  rows={4}
                  value={form.highlightsText}
                  onChange={set('highlightsText')}
                  placeholder={'100% Genuine Brand-Sealed Product\nGST Tax Invoice Included\nStore Support & Easy Warranty Claims'}
                  className={`${fieldClass} resize-none`}
                />
                {isEdit && !(product?.highlights?.length > 0) && form.highlightsText.trim() !== '' && (
                  <p className="text-[10.5px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    Currently showing the default highlights visible to customers. Edit any line and click <strong>Save Changes</strong> to customize.
                  </p>
                )}
                {form.highlightsText.trim() === '' && (
                  <div className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-2 space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-500">
                      Customer view preview (default highlights when left blank)
                    </p>
                    <ul className="space-y-0.5 text-[11px] text-stone-700 list-disc pl-4">
                      {[
                        '100% Genuine Brand-Sealed Product',
                        Number(form.warrantyMonths) > 0
                          ? `${Number(form.warrantyMonths)} Months Brand Warranty`
                          : 'GST Tax Invoice Included',
                        form.brand.trim() && form.model.trim()
                          ? `${form.brand.trim()} ${form.model.trim()}`
                          : null,
                        'Store Support & Easy Warranty Claims',
                      ]
                        .filter(Boolean)
                        .map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Bottom Save Card */}
          <div className="bg-white rounded-2xl border border-stone-200/80 p-4 space-y-2.5 shadow-2xs">
            <p className="text-[11px] text-stone-500 text-center tabular-nums">
              <strong className="text-stone-800">{categoryLabel}</strong>
              {' · '}
              {isService ? 'Counter Only' : form.showInApp ? 'Published' : 'Hidden'}
              {!isService && form.trackStock ? ` · ${effectiveStock} in stock` : ''}
            </p>
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Product'}
            </button>
            <Link
              to="/admin/products"
              className="block w-full text-center py-1.5 text-[11px] font-medium text-stone-500 hover:text-stone-900"
            >
              Cancel &amp; go back
            </Link>
          </div>
        </aside>
      </form>
    </div>
  );
};
