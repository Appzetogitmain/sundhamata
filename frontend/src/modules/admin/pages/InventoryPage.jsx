import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  History,
  Package,
  PackageMinus,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Smartphone,
  X,
} from 'lucide-react';
import {
  MOVEMENT_TYPE_META,
  STOCK_STATUS_META,
  adminInventoryService,
} from '../../../services/adminInventoryService';
import { catalogImageUrl } from '../../../services/adminProductService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';

const CATEGORY_LABELS = {
  phones: 'Mobile',
  laptop: 'Laptop',
  accessories: 'Accessories',
};

const ADJUST_TYPES = [
  { value: 'purchase_in', label: 'Stock In (Purchase / Opening Stock)' },
  { value: 'return_in', label: 'Customer Return (+)' },
  { value: 'adjustment_in', label: 'Audit Adjustment (+)' },
  { value: 'adjustment_out', label: 'Audit Adjustment (−)' },
  { value: 'damage_out', label: 'Damaged / Write-off (−)' },
  { value: 'set', label: 'Set Exact Count (Physical Audit)' },
];

const inputClass =
  'w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs';

const primaryThumb = (p) =>
  catalogImageUrl(p?.images?.front || p?.images?.back || p?.images?.infographic);

const AdjustStockModal = ({ item, initialType = 'purchase_in', onClose, onSaved }) => {
  const { showError } = useToast();
  const variants = item.variantPricing ?? [];
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [type, setType] = useState(initialType);
  const [qty, setQty] = useState(initialType === 'set' ? String(item.totalStock ?? 0) : '1');
  const [unitCost, setUnitCost] = useState(item.unitCostPrice !== null ? String(item.unitCostPrice) : '');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedVariant = variants.length > 0 ? variants[selectedIdx] : null;
  const currentQty = selectedVariant ? Number(selectedVariant.stockQty) || 0 : Number(item.stockQty) || 0;
  const parsedQty = Number(qty);
  const isAdding = type === 'purchase_in' || type === 'return_in' || type === 'adjustment_in';
  const nextQty =
    Number.isInteger(parsedQty) && parsedQty >= 0
      ? type === 'set'
        ? parsedQty
        : isAdding
          ? currentQty + parsedQty
          : currentQty - parsedQty
      : currentQty;

  const submit = async (e) => {
    e.preventDefault();
    if (!Number.isInteger(parsedQty) || (type !== 'set' && parsedQty < 1) || parsedQty < 0) {
      showError('Invalid quantity', type === 'set' ? 'Enter 0 or a positive whole number.' : 'Enter at least 1.');
      return;
    }
    if (nextQty < 0) {
      showError('Insufficient stock', `Only ${currentQty} unit(s) currently in stock.`);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        type,
        qty: parsedQty,
        ...(selectedVariant
          ? { variant: selectedVariant.variant || '', color: selectedVariant.color || '' }
          : {}),
        ...(type === 'purchase_in' && unitCost !== '' ? { unitCost: Number(unitCost) } : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      };
      const res = await adminInventoryService.adjust(item.id, payload);
      onSaved(res);
    } catch (err) {
      showError('Update failed', err.message || 'Could not adjust stock.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-xl border border-stone-200 shadow-xl p-5 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-stone-900">Adjust Stock</h3>
            <p className="text-[11px] text-stone-500 truncate mt-0.5">{item.name}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        {variants.length > 0 && (
          <div className="space-y-1">
            <label className="font-medium text-stone-700 block">Variant / Colour</label>
            <select
              value={selectedIdx}
              onChange={(e) => setSelectedIdx(Number(e.target.value))}
              className={`${inputClass} cursor-pointer`}
            >
              {variants.map((v, i) => (
                <option key={`${v.variant}-${v.color}-${i}`} value={i}>
                  {[v.variant, v.color].filter(Boolean).join(' · ') || 'Default'} (Current: {v.stockQty})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1">
          <label className="font-medium text-stone-700 block">Adjustment Type</label>
          <select value={type} onChange={(e) => setType(e.target.value)} className={`${inputClass} cursor-pointer`}>
            {ADJUST_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="font-medium text-stone-700 block">
              {type === 'set' ? 'Actual Count *' : 'Quantity *'}
            </label>
            <input
              type="number"
              min={type === 'set' ? 0 : 1}
              step="1"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className={`${inputClass} tabular-nums font-semibold`}
              required
            />
          </div>
          <div className="space-y-1">
            <span className="font-medium text-stone-700 block">Result Preview</span>
            <div
              className={`px-3 py-2 rounded-lg border font-semibold tabular-nums flex items-center justify-center gap-1.5 ${
                nextQty < 0
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : nextQty === 0
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <span>{currentQty}</span>
              <ArrowRight className="w-3 h-3" />
              <span>{nextQty}</span>
            </div>
          </div>
        </div>

        {type === 'purchase_in' && (
          <div className="space-y-1">
            <label className="font-medium text-stone-700 block">Unit Purchase Cost (₹, optional)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              placeholder="Updates cost price for inventory valuation"
              className={`${inputClass} tabular-nums`}
            />
          </div>
        )}

        <div className="space-y-1">
          <label className="font-medium text-stone-700 block">Note / Reason (optional)</label>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            placeholder="e.g. Vendor invoice #124, opening stock, broken box..."
            className={inputClass}
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="py-2 px-3.5 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || nextQty < 0}
            className="py-2 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Update Stock'}
          </button>
        </div>
      </form>
    </div>
  );
};

const SettingsModal = ({ item, onClose, onSaved }) => {
  const { showError } = useToast();
  const [sku, setSku] = useState(item.sku ?? '');
  const [costPrice, setCostPrice] = useState(item.unitCostPrice !== null ? String(item.unitCostPrice) : '');
  const [lowStockThreshold, setLowStockThreshold] = useState(String(item.lowStockThreshold ?? 3));
  const [trackStock, setTrackStock] = useState(item.trackStock !== false);
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await adminInventoryService.updateSettings(item.id, {
        sku: sku.trim() || null,
        costPrice: costPrice === '' ? null : Number(costPrice),
        lowStockThreshold: lowStockThreshold === '' ? 3 : Number(lowStockThreshold),
        trackStock,
      });
      onSaved(updated);
    } catch (err) {
      showError('Save failed', err.message || 'Could not update settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white rounded-xl border border-stone-200 shadow-xl p-5 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-stone-900">Inventory Settings</h3>
            <p className="text-[11px] text-stone-500 truncate mt-0.5">{item.name}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <label className="font-medium text-stone-700 block">SKU Code (optional)</label>
            <input
              value={sku}
              onChange={(e) => setSku(e.target.value.toUpperCase())}
              maxLength={40}
              placeholder="e.g. SM-A55-256-BLK"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700 block">Cost Price (₹)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="Landing cost"
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700 block">Low Stock Alert</label>
              <input
                type="number"
                min="0"
                max="10000"
                step="1"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>
          </div>
          <label className="flex items-start gap-2 pt-1 cursor-pointer text-stone-700">
            <input
              type="checkbox"
              checked={trackStock}
              onChange={(e) => setTrackStock(e.target.checked)}
              className="w-4 h-4 accent-brand-600 mt-0.5 shrink-0"
            />
            <span>
              <strong className="block">Track inventory quantity</strong>
              <span className="text-[11px] text-stone-500">
                Auto-deducts stock on both direct sales bills and online orders.
              </span>
            </span>
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="py-2 px-3.5 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="py-2 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
};

const MovementsTable = ({ rows, loading }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-xs text-left">
      <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
        <tr>
          <th className="py-2.5 px-4 font-medium">Product</th>
          <th className="py-2.5 px-3 font-medium">Type</th>
          <th className="py-2.5 px-3 font-medium text-right">Change</th>
          <th className="py-2.5 px-3 font-medium text-right">Stock</th>
          <th className="py-2.5 px-3 font-medium">Reference / Note</th>
          <th className="py-2.5 px-4 font-medium text-right">When</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-stone-100">
        {loading &&
          [0, 1, 2].map((i) => (
            <tr key={i}>
              <td colSpan={6} className="px-4 py-3"><div className="h-4 bg-stone-100 rounded animate-pulse" /></td>
            </tr>
          ))}
        {!loading && rows.length === 0 && (
          <tr>
            <td colSpan={6} className="px-4 py-10 text-center text-stone-400">
              <History className="w-6 h-6 mx-auto mb-2 opacity-60" />
              No stock movements recorded yet.
            </td>
          </tr>
        )}
        {!loading &&
          rows.map((m) => {
            const meta = MOVEMENT_TYPE_META[m.type] ?? { label: m.typeLabel, className: 'bg-stone-100 text-stone-700 border-stone-200' };
            const refLink =
              m.referenceType === 'purchase' && m.referenceId
                ? `/admin/purchases/${m.referenceId}`
                : m.referenceType === 'order' && m.referenceId
                  ? `/admin/orders/${m.referenceId}`
                  : null;
            return (
              <tr key={m.id} className="hover:bg-stone-50/60">
                <td className="py-2.5 px-4">
                  <span className="font-medium text-stone-900 block">{m.productName}</span>
                  {(m.variant || m.color) && (
                    <span className="text-[10.5px] text-stone-400">
                      {[m.variant, m.color].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </td>
                <td className="py-2.5 px-3 whitespace-nowrap">
                  <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${meta.className}`}>
                    {meta.label}
                  </span>
                </td>
                <td className={`py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${m.delta >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {m.delta >= 0 ? `+${m.delta}` : m.delta}
                </td>
                <td className="py-2.5 px-3 text-right text-stone-600 tabular-nums whitespace-nowrap">
                  {m.previousQty} → <strong className="text-stone-900">{m.newQty}</strong>
                </td>
                <td className="py-2.5 px-3 text-stone-600 max-w-[260px]">
                  {refLink && m.invoiceNumber ? (
                    <Link to={refLink} className="font-mono font-semibold text-brand-700 hover:underline mr-1.5">
                      {m.invoiceNumber}
                    </Link>
                  ) : m.invoiceNumber ? (
                    <span className="font-mono font-semibold text-stone-700 mr-1.5">{m.invoiceNumber}</span>
                  ) : null}
                  <span className="text-[11px] text-stone-500">{m.reason || '—'}</span>
                </td>
                <td className="py-2.5 px-4 text-right text-stone-500 whitespace-nowrap">
                  <span className="block">{formatDate(m.createdAt)}</span>
                  {m.createdByName && <span className="text-[10px] text-stone-400">{m.createdByName}</span>}
                </td>
              </tr>
            );
          })}
      </tbody>
    </table>
  </div>
);

const ProductHistoryModal = ({ item, onClose }) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    adminInventoryService
      .listMovements({ productId: item.id, limit: 50 })
      .then((res) => active && setRows(res.items ?? []))
      .catch(() => active && setRows([]))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [item.id]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[85vh] flex flex-col bg-white rounded-xl border border-stone-200 shadow-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-stone-900">Stock History</h3>
            <p className="text-[11px] text-stone-500 truncate">{item.name} · Current stock: <strong className="text-stone-900">{item.totalStock}</strong></p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto flex-1">
          <MovementsTable rows={rows} loading={loading} />
        </div>
      </div>
    </div>
  );
};

export const InventoryPage = () => {
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();

  const [tab, setTab] = useState('stock'); // 'stock' | 'ledger' | 'refurbished'
  const [summary, setSummary] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [stockStatus, setStockStatus] = useState('all');
  const [sort, setSort] = useState('qty_asc');
  const [data, setData] = useState(null);

  const [ledgerType, setLedgerType] = useState('all');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerRows, setLedgerRows] = useState([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  const [reloadKey, setReloadKey] = useState(0);
  const [adjusting, setAdjusting] = useState(null); // { item, type }
  const [settingsItem, setSettingsItem] = useState(null);
  const [historyItem, setHistoryItem] = useState(null);

  const loadSummary = useCallback(() => {
    adminInventoryService
      .getSummary()
      .then(setSummary)
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, reloadKey]);

  useEffect(() => {
    if (tab !== 'stock') return undefined;
    let active = true;
    const timer = setTimeout(() => {
      adminInventoryService
        .list({ search, category, stockStatus, sort, limit: 100 })
        .then((res) => active && setData(res))
        .catch((err) => active && showError('Error', err.message || 'Could not load inventory.'));
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, search, category, stockStatus, sort, reloadKey, showError]);

  useEffect(() => {
    if (tab !== 'ledger') return undefined;
    let active = true;
    const timer = setTimeout(() => {
      setLedgerLoading(true);
      adminInventoryService
        .listMovements({ type: ledgerType, search: ledgerSearch, limit: 60 })
        .then((res) => active && setLedgerRows(res.items ?? []))
        .catch((err) => active && showError('Error', err.message || 'Could not load stock ledger.'))
        .finally(() => active && setLedgerLoading(false));
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, ledgerType, ledgerSearch, reloadKey, showError]);

  const applyFilterCard = (status) => {
    setTab('stock');
    setStockStatus((prev) => (prev === status ? 'all' : status));
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-200/80 text-brand-600 flex items-center justify-center shrink-0">
            <Boxes className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">Stock Inventory</h1>
            <p className="text-xs text-stone-500 mt-0.5">
              Single-vendor inventory synced automatically with both direct counter sales and online orders.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="py-2 px-3 rounded-lg bg-white border border-stone-200 hover:bg-stone-50 text-stone-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <Link
            to="/admin/products"
            className="py-2 px-3 rounded-lg bg-white border border-stone-200 hover:bg-stone-50 text-stone-700 text-xs font-medium cursor-pointer shadow-2xs"
          >
            Manage Products
          </Link>
          <button
            type="button"
            onClick={() => navigate('/admin/purchases/new')}
            className="py-2 px-3.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" /> Add Sale
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => applyFilterCard('all')}
          className={`text-left bg-white rounded-xl border shadow-2xs p-4 space-y-1 cursor-pointer transition-colors ${
            tab === 'stock' && stockStatus === 'all' ? 'border-brand-300' : 'border-stone-200/80 hover:border-stone-300'
          }`}
        >
          <p className="text-[11px] font-medium text-stone-500">Total Stock Units</p>
          <p className="text-2xl font-semibold text-stone-900 tabular-nums">
            {summary ? summary.totalUnits.toLocaleString('en-IN') : '—'}
          </p>
          <p className="text-[10.5px] text-stone-400 tabular-nums">
            {summary ? `${summary.totalSkus} tracked SKUs · ${summary.untrackedCount} untracked` : 'Loading...'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => applyFilterCard('low_stock')}
          className={`text-left bg-white rounded-xl border shadow-2xs p-4 space-y-1 cursor-pointer transition-colors ${
            summary?.lowStockCount > 0
              ? tab === 'stock' && stockStatus === 'low_stock'
                ? 'border-amber-400 bg-amber-50/40'
                : 'border-amber-200 hover:border-amber-300'
              : 'border-stone-200/80'
          }`}
        >
          <p className="text-[11px] font-medium text-amber-800 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Low Stock Items
          </p>
          <p className="text-2xl font-semibold text-amber-900 tabular-nums">
            {summary ? summary.lowStockCount : '—'}
          </p>
          <p className="text-[10.5px] text-stone-400">At or below alert threshold</p>
        </button>

        <button
          type="button"
          onClick={() => applyFilterCard('out_of_stock')}
          className={`text-left bg-white rounded-xl border shadow-2xs p-4 space-y-1 cursor-pointer transition-colors ${
            summary?.outOfStockCount > 0
              ? tab === 'stock' && stockStatus === 'out_of_stock'
                ? 'border-rose-400 bg-rose-50/40'
                : 'border-rose-200 hover:border-rose-300'
              : 'border-stone-200/80'
          }`}
        >
          <p className="text-[11px] font-medium text-rose-700 flex items-center gap-1">
            <PackageMinus className="w-3.5 h-3.5 text-rose-600" /> Out of Stock
          </p>
          <p className="text-2xl font-semibold text-rose-800 tabular-nums">
            {summary ? summary.outOfStockCount : '—'}
          </p>
          <p className="text-[10.5px] text-stone-400">Needs restocking</p>
        </button>

        <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs p-4 space-y-1">
          <p className="text-[11px] font-medium text-stone-500">Inventory Value (Retail)</p>
          <p className="text-2xl font-semibold text-stone-900 tabular-nums">
            {summary ? formatINR(summary.inventoryRetailValue) : '—'}
          </p>
          <p className="text-[10.5px] text-stone-400 tabular-nums">
            {summary
              ? summary.hasAnyCostPrice
                ? `Cost: ${formatINR(summary.inventoryCostValue)}`
                : `+ ${summary.refurbishedInStock} refurbished (${formatINR(summary.refurbishedValue)})`
              : 'Loading...'}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-stone-200 overflow-x-auto">
        <button
          type="button"
          onClick={() => setTab('stock')}
          className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
            tab === 'stock' ? 'border-brand-600 text-brand-700' : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          Stock Levels
        </button>
        <button
          type="button"
          onClick={() => setTab('ledger')}
          className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
            tab === 'ledger' ? 'border-brand-600 text-brand-700' : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          Stock Ledger
          {summary?.recentMovementsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-stone-100 text-stone-600 text-[10px] font-semibold tabular-nums">
              {summary.recentMovementsCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('refurbished')}
          className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
            tab === 'refurbished' ? 'border-brand-600 text-brand-700' : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          Refurbished Units
          {summary?.refurbishedInStock > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold tabular-nums">
              {summary.refurbishedInStock}
            </span>
          )}
        </button>
      </div>

      {/* Tab: Stock Levels */}
      {tab === 'stock' && (
        <>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by product name, brand, model or SKU..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs"
              />
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer"
            >
              <option value="all">All categories</option>
              <option value="phones">Mobiles</option>
              <option value="laptop">Laptops</option>
              <option value="accessories">Accessories</option>
            </select>
            <select
              value={stockStatus}
              onChange={(e) => setStockStatus(e.target.value)}
              className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer"
            >
              <option value="all">All statuses</option>
              <option value="out_of_stock">Out of Stock</option>
              <option value="low_stock">Low Stock</option>
              <option value="in_stock">In Stock</option>
              <option value="untracked">Untracked</option>
            </select>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer"
            >
              <option value="qty_asc">Low Stock First</option>
              <option value="qty_desc">Highest Stock</option>
              <option value="value_desc">Highest Value</option>
              <option value="sold_desc">Most Sold</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>

          <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
                  <tr>
                    <th className="py-2.5 px-5 font-medium">Product / SKU</th>
                    <th className="py-2.5 px-4 font-medium">Category</th>
                    <th className="py-2.5 px-4 font-medium text-right">Stock</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Cost / Retail</th>
                    <th className="py-2.5 px-4 font-medium text-right">Stock Value</th>
                    <th className="py-2.5 px-4 font-medium text-right">Sold</th>
                    <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {!data &&
                    [0, 1, 2, 3].map((i) => (
                      <tr key={i}>
                        <td colSpan={8} className="px-5 py-3"><div className="h-4 bg-stone-100 rounded animate-pulse" /></td>
                      </tr>
                    ))}
                  {data?.items.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-5 py-12 text-center text-stone-400">
                        <Package className="w-7 h-7 mx-auto mb-2 opacity-60" />
                        No inventory items match your filters.
                      </td>
                    </tr>
                  )}
                  {data?.items.map((p) => {
                    const thumb = primaryThumb(p);
                    const meta = STOCK_STATUS_META[p.stockStatus] ?? STOCK_STATUS_META.untracked;
                    return (
                      <tr key={p.id} className="hover:bg-stone-50/70 transition-colors">
                        <td className="py-3 px-5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-lg border border-stone-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                              {thumb ? (
                                <img src={thumb} alt={p.name} className="w-full h-full object-contain p-0.5" />
                              ) : (
                                <Package className="w-4 h-4 text-stone-300" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-medium text-stone-900 truncate">{p.name}</span>
                                {p.showInApp && (
                                  <span className="px-1.5 py-0.5 rounded bg-brand-50 border border-brand-200 text-[9.5px] font-semibold text-brand-700 shrink-0">
                                    Live
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-stone-400 block truncate">
                                {[p.sku ? `SKU: ${p.sku}` : null, p.brand, p.model].filter(Boolean).join(' · ') || '—'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-stone-600 whitespace-nowrap">
                          {CATEGORY_LABELS[p.category] ?? p.category}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span className="font-bold text-stone-900 tabular-nums text-sm">
                            {p.trackStock === false ? '∞' : p.totalStock}
                          </span>
                          {p.trackStock !== false && (
                            <span className="block text-[10px] text-stone-400 tabular-nums">
                              Alert ≤ {p.lowStockThreshold}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${meta.className}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                          <span className="block text-stone-900">
                            {p.unitRetailPrice > 0 ? formatINR(p.unitRetailPrice) : '—'}
                          </span>
                          <span className="block text-[10.5px] text-stone-400">
                            Cost: {p.unitCostPrice !== null ? formatINR(p.unitCostPrice) : '—'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-medium text-stone-800 whitespace-nowrap">
                          {p.stockStatus === 'untracked' ? '—' : formatINR(p.stockValueRetail)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-stone-600 whitespace-nowrap">
                          {p.timesSold}×
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setAdjusting({ item: p, type: 'purchase_in' })}
                              className="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Add stock"
                            >
                              <PackagePlus className="w-3 h-3" /> Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => setAdjusting({ item: p, type: 'set' })}
                              className="p-1.5 text-stone-400 hover:text-brand-700 rounded-md hover:bg-stone-100 cursor-pointer"
                              title="Set exact count / adjust"
                              aria-label={`Adjust ${p.name}`}
                            >
                              <Boxes className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSettingsItem(p)}
                              className="p-1.5 text-stone-400 hover:text-stone-800 rounded-md hover:bg-stone-100 cursor-pointer"
                              title="SKU, cost & alert settings"
                              aria-label={`Settings for ${p.name}`}
                            >
                              <Settings2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryItem(p)}
                              className="p-1.5 text-stone-400 hover:text-blue-700 rounded-md hover:bg-stone-100 cursor-pointer"
                              title="Stock history"
                              aria-label={`History for ${p.name}`}
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {data && data.pagination.total > data.items.length && (
              <p className="px-5 py-2.5 text-[11px] text-stone-400 border-t border-stone-100">
                Showing {data.items.length} of {data.pagination.total} items. Search to filter further.
              </p>
            )}
          </div>
        </>
      )}

      {/* Tab: Stock Ledger */}
      {tab === 'ledger' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search product, invoice number, order code, or reason..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs"
              />
            </div>
            <select
              value={ledgerType}
              onChange={(e) => setLedgerType(e.target.value)}
              className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer"
            >
              <option value="all">All movements</option>
              {Object.entries(MOVEMENT_TYPE_META).map(([value, meta]) => (
                <option key={value} value={value}>{meta.label}</option>
              ))}
            </select>
          </div>
          <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
            <MovementsTable rows={ledgerRows} loading={ledgerLoading} />
          </div>
        </div>
      )}

      {/* Tab: Refurbished Units */}
      {tab === 'refurbished' && (
        <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-stone-900">IMEI-Tracked Refurbished Phones</h2>
              <p className="text-xs text-stone-500 max-w-xl">
                Each pre-owned / refurbished unit is tracked individually by IMEI, QC checklist, battery health, and grade inside Refurbished Phones.
              </p>
              <div className="flex flex-wrap gap-4 pt-1 text-xs tabular-nums">
                <span className="text-stone-700">In Stock: <strong className="text-stone-900">{summary?.refurbishedInStock ?? 0} units</strong></span>
                <span className="text-stone-700">Retail Value: <strong className="text-emerald-700">{formatINR(summary?.refurbishedValue ?? 0)}</strong></span>
                <span className="text-stone-700">Buy-in Cost: <strong className="text-stone-900">{formatINR(summary?.refurbishedCostValue ?? 0)}</strong></span>
              </div>
            </div>
          </div>
          <Link
            to="/admin/refurbished"
            className="py-2.5 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold shrink-0 whitespace-nowrap"
          >
            Open Refurbished Phones →
          </Link>
        </div>
      )}

      {adjusting && (
        <AdjustStockModal
          item={adjusting.item}
          initialType={adjusting.type}
          onClose={() => setAdjusting(null)}
          onSaved={({ item, movement }) => {
            showSuccess(
              'Stock updated',
              movement
                ? `${item.name}: ${movement.previousQty} → ${movement.newQty}`
                : `${item.name}: no change`
            );
            setAdjusting(null);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {settingsItem && (
        <SettingsModal
          item={settingsItem}
          onClose={() => setSettingsItem(null)}
          onSaved={(updated) => {
            showSuccess('Settings saved', updated.name);
            setSettingsItem(null);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {historyItem && (
        <ProductHistoryModal item={historyItem} onClose={() => setHistoryItem(null)} />
      )}
    </div>
  );
};
