import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  ExternalLink,
  ImagePlus,
  IndianRupee,
  PackageCheck,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  PO_STATUS_META,
  adminVendorPurchaseService,
} from '../../../services/adminVendorPurchaseService';
import { adminProductService } from '../../../services/adminProductService';
import { adminVendorService } from '../../../services/adminVendorService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';
import { ImeiChipInput } from '../components/ImeiChipInput';

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'ordered', label: 'Ordered' },
  { id: 'partially_received', label: 'Partial' },
  { id: 'received', label: 'Received' },
  { id: 'cancelled', label: 'Cancelled' },
];

const inputClass =
  'w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs';

const makeEmptyLine = () => ({
  key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  productId: '',
  variant: '',
  color: '',
  orderedQty: '1',
  unitCost: '',
  gstRatePercent: '18',
  sellingPrice: '',
  showInApp: false,
  imeis: [],
});

const normText = (v) => String(v ?? '').trim().toLowerCase();

const resolveCatalogMatch = (prod, variant = '', color = '') => {
  if (!prod) return null;
  const list = prod.variantPricing ?? [];
  if (!list.length) {
    return {
      hasVariantPricing: false,
      variantMatched: true,
      currentPrice:
        prod.sellingPrice !== null && prod.sellingPrice !== undefined
          ? prod.sellingPrice
          : null,
      showInApp: Boolean(prod.showInApp),
    };
  }
  const nv = normText(variant);
  const nc = normText(color);
  let idx = list.findIndex((vp) => normText(vp.variant) === nv && normText(vp.color) === nc);
  if (idx < 0 && !nc) {
    const matches = list
      .map((vp, i) => ({ vp, i }))
      .filter(({ vp }) => normText(vp.variant) === nv);
    if (matches.length === 1) idx = matches[0].i;
  }
  return {
    hasVariantPricing: true,
    variantMatched: idx >= 0,
    currentPrice: idx >= 0 ? list[idx].price : prod.sellingPrice ?? null,
    showInApp: Boolean(prod.showInApp),
  };
};

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const NewPurchaseModal = ({ vendors, products, onClose, onCreated }) => {
  const { showSuccess, showError } = useToast();
  const todayStr = new Date().toISOString().slice(0, 10);
  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? '');
  const [vendorInvoiceNumber, setVendorInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayStr);
  const [notes, setNotes] = useState('');
  const [billFile, setBillFile] = useState(null);
  const [billPreviewUrl, setBillPreviewUrl] = useState('');
  const [lines, setLines] = useState([makeEmptyLine()]);

  const pickBillFile = (file) => {
    setBillPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return file ? URL.createObjectURL(file) : '';
    });
    setBillFile(file || null);
  };

  useEffect(() => {
    return () => {
      if (billPreviewUrl) URL.revokeObjectURL(billPreviewUrl);
    };
  }, [billPreviewUrl]);
  const [error, setError] = useState('');
  const [savingMode, setSavingMode] = useState(null);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const totals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    let units = 0;
    for (const line of lines) {
      const qty = Math.max(0, Number(line.orderedQty) || 0);
      const cost = Math.max(0, Number(line.unitCost) || 0);
      const gst = Math.max(0, Number(line.gstRatePercent) || 0);
      const lineSub = round2(qty * cost);
      const lineTax = round2(lineSub * (gst / 100));
      subtotal += lineSub;
      tax += lineTax;
      units += qty;
    }
    return {
      units,
      subtotal: round2(subtotal),
      tax: round2(tax),
      total: round2(subtotal + tax),
    };
  }, [lines]);

  const updateLine = (key, patch) => {
    setLines((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  };

  const selectProduct = (key, productId) => {
    const prod = productMap.get(productId);
    const firstVp = prod?.variantPricing?.[0] ?? null;
    const defaultVariant = firstVp?.variant ?? prod?.variants?.[0] ?? '';
    const defaultColor = firstVp?.color ?? prod?.colors?.[0] ?? '';
    const defaultSelling =
      firstVp?.price !== undefined && firstVp?.price !== null
        ? firstVp.price
        : prod?.sellingPrice;
    updateLine(key, {
      productId,
      variant: defaultVariant,
      color: defaultColor,
      unitCost:
        prod?.costPrice !== null && prod?.costPrice !== undefined
          ? String(prod.costPrice)
          : '',
      sellingPrice:
        defaultSelling !== null && defaultSelling !== undefined
          ? String(defaultSelling)
          : '',
      showInApp: Boolean(prod?.showInApp),
    });
  };

  const submit = async (receiveNow) => {
    setError('');
    if (!vendorId) {
      setError('Select a vendor.');
      return;
    }

    const payloadItems = [];
    for (let i = 0; i < lines.length; i += 1) {
      const row = lines[i];
      if (!row.productId) {
        setError(`Row ${i + 1}: Please select a product.`);
        return;
      }
      const qty = Number(row.orderedQty);
      if (!Number.isInteger(qty) || qty < 1) {
        setError(`Row ${i + 1}: Quantity must be a whole number >= 1.`);
        return;
      }
      const unitCost = Number(row.unitCost);
      if (row.unitCost === '' || Number.isNaN(unitCost) || unitCost < 0) {
        setError(`Row ${i + 1}: Enter a valid ex-GST unit cost.`);
        return;
      }
      const gst = Number(row.gstRatePercent);
      if (Number.isNaN(gst) || gst < 0 || gst > 100) {
        setError(`Row ${i + 1}: GST % must be between 0 and 100.`);
        return;
      }
      const imeis = row.imeis ?? [];
      const invalidImei = imeis.find((im) => !/^\d{15}$/.test(im));
      if (invalidImei) {
        setError(`Row ${i + 1}: IMEI "${invalidImei}" must be exactly 15 digits.`);
        return;
      }
      if (imeis.length > qty) {
        setError(`Row ${i + 1}: You entered ${imeis.length} IMEIs, more than qty ${qty}.`);
        return;
      }
      const spTrim = String(row.sellingPrice ?? '').trim();
      const spNum = spTrim !== '' ? Number(spTrim) : undefined;
      if (spNum !== undefined && (Number.isNaN(spNum) || spNum < 0)) {
        setError(`Row ${i + 1}: Enter a valid customer selling price.`);
        return;
      }
      const prod = productMap.get(row.productId);
      const spChanged =
        spNum !== undefined &&
        resolveCatalogMatch(prod, row.variant, row.color)?.currentPrice !== spNum;
      const showChanged = Boolean(row.showInApp) !== Boolean(prod?.showInApp);

      payloadItems.push({
        productId: row.productId,
        variant: row.variant.trim(),
        color: row.color.trim(),
        orderedQty: qty,
        unitCost: round2(unitCost),
        gstRatePercent: gst,
        ...(spChanged ? { sellingPrice: round2(spNum) } : {}),
        ...(showChanged ? { showInApp: Boolean(row.showInApp) } : {}),
        imeis,
      });
    }

    setSavingMode(receiveNow ? 'receive' : 'order');
    try {
      const res = await adminVendorPurchaseService.create({
        vendorId,
        ...(vendorInvoiceNumber.trim() ? { vendorInvoiceNumber: vendorInvoiceNumber.trim() } : {}),
        purchaseDate,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        items: payloadItems,
        receiveNow,
      });
      const po = res.purchaseOrder;
      if (billFile) {
        try {
          await adminVendorPurchaseService.uploadBillImage(po.id, billFile);
        } catch (imgErr) {
          showError(
            'Bill image upload failed',
            `${po.poCode} was saved, but the bill image could not be uploaded: ${imgErr.message || 'Please retry from the purchase detail page.'}`
          );
        }
      }
      showSuccess(
        receiveNow ? 'Purchase Received' : 'Purchase Order Created',
        receiveNow
          ? `${po.poCode} added to stock (+₹${res.receiptTotal.toLocaleString('en-IN')} vendor payable).`
          : `${po.poCode} saved as Ordered.`
      );
      onCreated(po);
    } catch (err) {
      const msg = err.message || 'Could not save purchase order';
      setError(msg);
      showError('Save failed', msg);
    } finally {
      setSavingMode(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-stone-900">New Vendor Purchase</h2>
            <p className="text-xs text-stone-500">
              Create a PO or receive stock immediately (costs are entered ex-GST for profit tracking)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs flex-1">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Vendor *</label>
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className={inputClass}
              >
                <option value="">Select vendor...</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vendorCode} — {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Vendor Invoice No.</label>
              <input
                value={vendorInvoiceNumber}
                onChange={(e) => setVendorInvoiceNumber(e.target.value)}
                placeholder="e.g. INV-2027-044"
                className={inputClass}
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Purchase Date</label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-stone-800 uppercase tracking-wide">
                  Products from This Vendor ({lines.length})
                </h3>
                <p className="text-[11px] text-stone-400">
                  Add multiple phones or accessories from the same vendor bill in one purchase order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, makeEmptyLine()])}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-50 border border-brand-200 text-xs font-semibold text-brand-700 hover:bg-brand-100 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Add Product
              </button>
            </div>

            {lines.map((row, idx) => {
              const prod = productMap.get(row.productId);
              const vpOptions = prod?.variantPricing ?? [];
              const variantSuggestions = Array.from(
                new Set([...(prod?.variants ?? []), ...vpOptions.map((v) => v.variant).filter(Boolean)])
              );
              const colorSuggestions = Array.from(
                new Set([...(prod?.colors ?? []), ...vpOptions.map((v) => v.color).filter(Boolean)])
              );
              const lineSub = round2((Number(row.orderedQty) || 0) * (Number(row.unitCost) || 0));
              const lineTax = round2(lineSub * ((Number(row.gstRatePercent) || 0) / 100));
              const lineTotal = round2(lineSub + lineTax);
              const catalogMatch = resolveCatalogMatch(prod, row.variant, row.color);
              const otherLineImeis = lines
                .filter((other) => other.key !== row.key)
                .flatMap((other) => other.imeis ?? []);
              const unitCostNum = Number(row.unitCost);
              const sellNum = Number(row.sellingPrice);
              const hasMargin =
                row.unitCost !== '' &&
                row.sellingPrice !== '' &&
                !Number.isNaN(unitCostNum) &&
                !Number.isNaN(sellNum) &&
                sellNum > 0;
              const estExGstSell = hasMargin
                ? round2(sellNum / (1 + (Number(row.gstRatePercent) || 0) / 100))
                : 0;
              const estProfit = hasMargin ? round2(estExGstSell - unitCostNum) : 0;

              return (
                <div
                  key={row.key}
                  className="p-3.5 rounded-xl border border-stone-200 bg-stone-50/60 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-stone-700">Line #{idx + 1}</span>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) => prev.filter((item) => item.key !== row.key))
                        }
                        className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
                        title="Remove line"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-6 space-y-1">
                      <label className="text-[11px] font-medium text-stone-600">Product *</label>
                      <select
                        value={row.productId}
                        onChange={(e) => selectProduct(row.key, e.target.value)}
                        className={inputClass}
                      >
                        <option value="">Choose catalog product...</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.category})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="text-[11px] font-medium text-stone-600">Variant</label>
                      <input
                        list={`variant-opts-${row.key}`}
                        value={row.variant}
                        onChange={(e) => updateLine(row.key, { variant: e.target.value })}
                        placeholder="e.g. 8/128GB"
                        className={inputClass}
                      />
                      {variantSuggestions.length > 0 && (
                        <datalist id={`variant-opts-${row.key}`}>
                          {variantSuggestions.map((v) => (
                            <option key={v} value={v} />
                          ))}
                        </datalist>
                      )}
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="text-[11px] font-medium text-stone-600">Color</label>
                      <input
                        list={`color-opts-${row.key}`}
                        value={row.color}
                        onChange={(e) => updateLine(row.key, { color: e.target.value })}
                        placeholder="e.g. Black"
                        className={inputClass}
                      />
                      {colorSuggestions.length > 0 && (
                        <datalist id={`color-opts-${row.key}`}>
                          {colorSuggestions.map((c) => (
                            <option key={c} value={c} />
                          ))}
                        </datalist>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-[11px] font-medium text-stone-600">Qty *</label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={row.orderedQty}
                        onChange={(e) => updateLine(row.key, { orderedQty: e.target.value })}
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                    <div className="sm:col-span-5 space-y-1">
                      <label className="text-[11px] font-medium text-stone-600">Unit Cost ₹ (ex-GST) *</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.unitCost}
                        onChange={(e) => updateLine(row.key, { unitCost: e.target.value })}
                        placeholder="e.g. 70000"
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-[11px] font-medium text-stone-600">GST %</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={row.gstRatePercent}
                        onChange={(e) => updateLine(row.key, { gstRatePercent: e.target.value })}
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="text-[11px] font-medium text-stone-600">Line Total (incl. GST)</label>
                      <div className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs font-semibold text-stone-900 tabular-nums">
                        {formatINR(lineTotal)}
                      </div>
                    </div>
                  </div>

                  {prod && (
                    <div className="p-3 rounded-lg bg-white border border-stone-200 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-stone-700">
                            Customer / E-commerce Price
                          </span>
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                              prod.showInApp
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {prod.showInApp ? 'Live on App' : 'Hidden from App'}
                          </span>
                        </div>
                        <a
                          href={`/admin/products/${prod.id}/edit`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:underline"
                        >
                          Edit Photos / Details <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      <div className="grid sm:grid-cols-12 gap-3 items-end">
                        <div className="sm:col-span-5 space-y-1">
                          <label className="text-[11px] text-stone-600">
                            Selling Price ₹ (incl. GST, updates on Receive Now)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.sellingPrice}
                            onChange={(e) =>
                              updateLine(row.key, { sellingPrice: e.target.value })
                            }
                            placeholder={
                              catalogMatch?.currentPrice != null
                                ? String(catalogMatch.currentPrice)
                                : 'e.g. 120000'
                            }
                            className={`${inputClass} tabular-nums`}
                          />
                        </div>
                        <div className="sm:col-span-3 pb-2">
                          <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-medium text-stone-700">
                            <input
                              type="checkbox"
                              checked={Boolean(row.showInApp)}
                              onChange={(e) =>
                                updateLine(row.key, { showInApp: e.target.checked })
                              }
                              className="rounded border-stone-300 text-brand-600 focus:ring-brand-500"
                            />
                            Show on E-commerce
                          </label>
                        </div>
                        <div className="sm:col-span-4 pb-2 text-[11px] text-stone-600">
                          {hasMargin ? (
                            <span>
                              Est. profit/unit (ex-GST):{' '}
                              <strong
                                className={
                                  estProfit < 0 ? 'text-rose-600' : 'text-emerald-700'
                                }
                              >
                                {formatINR(estProfit)}
                              </strong>
                            </span>
                          ) : (
                            <span className="text-stone-400">
                              Keeps existing storefront price if unchanged.
                            </span>
                          )}
                        </div>
                      </div>

                      {catalogMatch?.hasVariantPricing && !catalogMatch.variantMatched && (
                        <div className="flex items-start gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>
                            Variant <strong>{row.variant || '(blank)'}</strong> /{' '}
                            <strong>{row.color || '(blank)'}</strong> is not in this product&apos;s
                            variant pricing yet — E-commerce stock needs an exact match to go live.
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <ImeiChipInput
                    imeis={row.imeis ?? []}
                    maxQty={Number(row.orderedQty) || 0}
                    label={prod?.name || `Line #${idx + 1}`}
                    otherLineImeis={otherLineImeis}
                    onChange={(nextImeis) => updateLine(row.key, { imeis: nextImeis })}
                  />
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setLines((prev) => [...prev, makeEmptyLine()])}
              className="w-full py-2.5 rounded-xl border-2 border-dashed border-stone-300 text-xs font-semibold text-stone-600 hover:border-brand-400 hover:text-brand-700 hover:bg-brand-50/40 cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" /> Add Another Product from This Vendor
            </button>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-stone-700">Notes (Optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery instructions, batch notes, credit terms..."
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-medium text-stone-700">Bill Image (Optional)</label>
            {billFile && billPreviewUrl ? (
              <div className="flex items-center gap-3 p-2.5 rounded-xl border border-stone-200 bg-stone-50">
                <img
                  src={billPreviewUrl}
                  alt="Purchase bill preview"
                  className="w-16 h-16 rounded-lg object-cover border border-stone-200 bg-white shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-stone-900 truncate">{billFile.name}</div>
                  <div className="text-[11px] text-stone-500">
                    {(billFile.size / 1024).toFixed(1)} KB · Admin purchase bill photo
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer">
                    Replace
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) pickBillFile(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => pickBillFile(null)}
                    className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-[11px] font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 px-4 py-4 rounded-xl border-2 border-dashed border-stone-300 bg-stone-50/50 text-xs font-medium text-stone-600 hover:border-brand-400 hover:text-brand-700 hover:bg-brand-50/40 cursor-pointer transition-colors">
                <ImagePlus className="w-4 h-4" />
                <span>Upload Bill Image (Camera or Gallery · JPG, PNG, WebP)</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) pickBillFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-stone-100 bg-stone-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-stone-600 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Units: <strong className="text-stone-900">{totals.units}</strong>
            </span>
            <span>
              Subtotal (ex-GST): <strong className="text-stone-900">{formatINR(totals.subtotal)}</strong>
            </span>
            <span>
              GST: <strong className="text-stone-900">{formatINR(totals.tax)}</strong>
            </span>
            <span>
              Total: <strong className="text-stone-900 text-sm">{formatINR(totals.total)}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={Boolean(savingMode)}
              className="px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => submit(false)}
              disabled={Boolean(savingMode)}
              className="px-3.5 py-2 rounded-lg border border-brand-600 text-brand-700 bg-white text-xs font-semibold hover:bg-brand-50 cursor-pointer disabled:opacity-50"
            >
              {savingMode === 'order' ? 'Saving...' : 'Create Order'}
            </button>
            <button
              type="button"
              onClick={() => submit(true)}
              disabled={Boolean(savingMode)}
              className="px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              {savingMode === 'receive' ? 'Receiving...' : 'Save & Receive Now'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PurchaseOrdersPage = () => {
  const navigate = useNavigate();
  const { showError } = useToast();
  const [summary, setSummary] = useState(null);
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [vendors, setVendors] = useState([]);
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState('all');
  const [vendorFilter, setVendorFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let active = true;
    const fetchAllPages = async (fetchPage) => {
      const first = await fetchPage(1);
      const collected = [...(first.items ?? [])];
      const totalPages = first.pagination?.totalPages ?? 1;
      for (let p = 2; p <= totalPages; p += 1) {
        const next = await fetchPage(p);
        collected.push(...(next.items ?? []));
      }
      return collected;
    };

    Promise.all([
      fetchAllPages((page) => adminVendorService.list({ status: 'active', page, limit: 100 })),
      fetchAllPages((page) => adminProductService.list({ page, limit: 100 })),
    ])
      .then(([allVendors, allProducts]) => {
        if (!active) return;
        setVendors(allVendors);
        setProducts(
          allProducts
            .filter((p) => p.category !== 'service')
            .sort((a, b) =>
              String(a.name ?? '').localeCompare(String(b.name ?? ''), 'en', {
                sensitivity: 'base',
                numeric: true,
              })
            )
        );
      })
      .catch((err) => {
        if (active) showError('Load warning', err.message || 'Could not load vendors/products');
      });
    return () => {
      active = false;
    };
  }, [showError]);

  useEffect(() => {
    let active = true;
    Promise.all([
      adminVendorPurchaseService.summary(),
      adminVendorPurchaseService.list({
        status,
        ...(vendorFilter ? { vendorId: vendorFilter } : {}),
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        limit: 50,
      }),
    ])
      .then(([sumRes, listRes]) => {
        if (!active) return;
        setSummary(sumRes);
        setItems(listRes.items ?? []);
        setCounts(listRes.counts ?? {});
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoading(false);
        showError('Error', err.message || 'Could not load purchase orders');
      });
    return () => {
      active = false;
    };
  }, [status, vendorFilter, debouncedSearch, refreshKey, showError]);

  const handleCreated = (po) => {
    setShowCreate(false);
    setRefreshKey((k) => k + 1);
    navigate(`/admin/purchase-orders/${po.id}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-stone-900 flex items-center gap-2">
            <ShoppingCart className="w-5 h-5 text-brand-600" />
            Vendor Purchases
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Track PO-coded stock purchases, IMEI/FIFO batch costing, vendor payables, and Counter vs E-commerce profit.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 cursor-pointer shadow-2xs"
        >
          <Plus className="w-4 h-4" /> New Purchase
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Open POs</span>
            <ShoppingCart className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-bold text-stone-900 mt-1">
            {summary?.openPoCount ?? '—'}
          </div>
          <div className="text-[11px] text-stone-500 mt-0.5">
            {summary?.pendingReceiptUnits ?? 0} unit(s) awaiting receipt
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Total Purchases</span>
            <IndianRupee className="w-4 h-4 text-brand-600" />
          </div>
          <div className="text-2xl font-bold text-stone-900 mt-1">
            {summary ? formatINR(summary.totalReceivedSpend) : '—'}
          </div>
          <div className="text-[11px] text-stone-500 mt-0.5">
            Ex-GST: {summary ? formatINR(summary.totalReceivedSubtotal) : '—'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Remaining Stock Value</span>
            <Boxes className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-stone-900 mt-1">
            {summary ? formatINR(summary.totalRemainingStockValue) : '—'}
          </div>
          <div className="text-[11px] text-stone-500 mt-0.5">
            Unsold batch inventory (ex-GST cost)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Realized Gross Profit</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div
            className={`text-2xl font-bold mt-1 ${
              (summary?.totalGrossProfit ?? 0) < 0 ? 'text-rose-600' : 'text-emerald-700'
            }`}
          >
            {summary ? formatINR(summary.totalGrossProfit) : '—'}
          </div>
          <div className="text-[11px] text-stone-500 mt-0.5">
            Counter: {summary ? formatINR(summary.counterSales?.profit ?? 0) : '—'} · E-com:{' '}
            {summary ? formatINR(summary.ecommerceSales?.profit ?? 0) : '—'} (
            {summary?.marginPercent ?? 0}%)
          </div>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
        <div className="p-4 border-b border-stone-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_TABS.map((tab) => {
              const active = status === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatus(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  {tab.label} ({counts[tab.id] ?? 0})
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="px-3 py-1.5 bg-white border border-stone-300 rounded-lg text-xs text-stone-700 focus:outline-hidden focus:border-brand-600"
            >
              <option value="">All Vendors</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PO-001, vendor, IMEI..."
                className="pl-8 pr-3 py-1.5 w-full sm:w-60 bg-white border border-stone-300 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50/80 border-b border-stone-100 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                <th className="px-4 py-3">PO Code</th>
                <th className="px-4 py-3">Vendor</th>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Received</th>
                <th className="px-4 py-3">Stock Left</th>
                <th className="px-4 py-3">Received Spend</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-stone-400">
                    Loading purchase orders...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-stone-500">
                    No purchase orders match your filter. Click <strong>New Purchase</strong> to create one.
                  </td>
                </tr>
              ) : (
                items.map((po) => {
                  const meta = PO_STATUS_META[po.status] ?? PO_STATUS_META.ordered;
                  return (
                    <tr key={po.id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="px-4 py-3 font-semibold text-brand-700 whitespace-nowrap">
                        <Link to={`/admin/purchase-orders/${po.id}`} className="hover:underline">
                          {po.poCode}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-stone-900">{po.vendorName}</div>
                        <div className="text-[11px] text-stone-500">{po.vendorCode}</div>
                      </td>
                      <td className="px-4 py-3 text-stone-600">
                        {po.vendorInvoiceNumber || '—'}
                      </td>
                      <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                        <span className="font-medium">{po.receivedUnits}</span> / {po.orderedUnits}
                        <span className="text-[11px] text-stone-400 ml-1">
                          ({po.itemCount} line{po.itemCount === 1 ? '' : 's'})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                        <span className="font-medium">{po.remainingUnits}</span>
                        {po.soldUnits > 0 && (
                          <span className="text-[11px] text-emerald-700 ml-1">
                            ({po.soldUnits} sold)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-medium text-stone-900">
                          {formatINR(po.receivedTotal > 0 ? po.receivedTotal : po.orderedTotal)}
                        </div>
                        <div className="text-[11px] text-stone-400">
                          {po.receivedTotal > 0 ? 'Received incl. GST' : 'Ordered est.'}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${meta.color}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-stone-500 whitespace-nowrap">
                        {formatDate(po.purchaseDate)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Link
                          to={`/admin/purchase-orders/${po.id}`}
                          className="inline-flex items-center gap-1 text-brand-700 hover:text-brand-800 font-medium"
                        >
                          Open <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <NewPurchaseModal
          vendors={vendors}
          products={products}
          onClose={() => setShowCreate(false)}
          onCreated={handleCreated}
        />
      )}
    </div>
  );
};
