import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Boxes,
  ExternalLink,
  Globe,
  ImagePlus,
  PackageCheck,
  Store,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  ALLOCATION_SOURCE_META,
  PO_STATUS_META,
  adminVendorPurchaseService,
  vendorPurchaseBillUrl,
} from '../../../services/adminVendorPurchaseService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';
import { ImeiChipInput } from '../components/ImeiChipInput';

const inputClass =
  'w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const ReceiveStockModal = ({ po, onClose, onReceived }) => {
  const { showSuccess, showError } = useToast();
  const pendingItems = useMemo(
    () => (po.items ?? []).filter((it) => it.pendingQty > 0),
    [po.items]
  );

  const [vendorInvoiceNumber, setVendorInvoiceNumber] = useState(po.vendorInvoiceNumber || '');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState(() =>
    pendingItems.map((it) => ({
      itemId: it.id,
      include: true,
      qty: String(it.pendingQty),
      unitCost: String(it.unitCost),
      gstRatePercent: String(it.gstRatePercent ?? 18),
      sellingPrice:
        it.catalogInfo?.sellingPrice !== null && it.catalogInfo?.sellingPrice !== undefined
          ? String(it.catalogInfo.sellingPrice)
          : '',
      showInApp: Boolean(it.catalogInfo?.showInApp),
      imeis: [],
    }))
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const itemMap = useMemo(
    () => new Map(pendingItems.map((it) => [it.id, it])),
    [pendingItems]
  );

  const payableImpact = useMemo(() => {
    let total = 0;
    for (const r of rows) {
      if (!r.include) continue;
      const q = Math.max(0, Number(r.qty) || 0);
      const cost = Math.max(0, Number(r.unitCost) || 0);
      const gst = Math.max(0, Number(r.gstRatePercent) || 0);
      const sub = round2(q * cost);
      total += round2(sub + round2(sub * (gst / 100)));
    }
    return round2(total);
  }, [rows]);

  const updateRow = (itemId, patch) => {
    setRows((prev) =>
      prev.map((r) => (r.itemId === itemId ? { ...r, ...patch } : r))
    );
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const selected = rows.filter((r) => r.include);
    if (!selected.length) {
      setError('Select at least one pending item to receive.');
      return;
    }

    const payloadItems = [];
    for (const r of selected) {
      const meta = itemMap.get(r.itemId);
      const qty = Number(r.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > meta.pendingQty) {
        setError(`${meta.productName}: Qty must be between 1 and ${meta.pendingQty}.`);
        return;
      }
      const imeis = r.imeis ?? [];
      const badImei = imeis.find((im) => !/^\d{15}$/.test(im));
      if (badImei) {
        setError(`${meta.productName}: IMEI "${badImei}" must be 15 digits.`);
        return;
      }
      if (imeis.length > qty) {
        setError(`${meta.productName}: Entered ${imeis.length} IMEIs, more than qty ${qty}.`);
        return;
      }
      const spTrim = String(r.sellingPrice ?? '').trim();
      const spNum = spTrim !== '' ? Number(spTrim) : undefined;
      if (spNum !== undefined && (Number.isNaN(spNum) || spNum < 0)) {
        setError(`${meta.productName}: Enter a valid customer selling price.`);
        return;
      }
      const spChanged =
        spNum !== undefined && meta.catalogInfo?.sellingPrice !== spNum;
      const showChanged =
        Boolean(r.showInApp) !== Boolean(meta.catalogInfo?.showInApp);

      payloadItems.push({
        itemId: r.itemId,
        qty,
        unitCost: round2(Number(r.unitCost)),
        gstRatePercent: Number(r.gstRatePercent),
        ...(spChanged ? { sellingPrice: round2(spNum) } : {}),
        ...(showChanged ? { showInApp: Boolean(r.showInApp) } : {}),
        imeis,
      });
    }

    setSaving(true);
    try {
      const res = await adminVendorPurchaseService.receive(po.id, {
        ...(vendorInvoiceNumber.trim() ? { vendorInvoiceNumber: vendorInvoiceNumber.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        items: payloadItems,
      });
      showSuccess(
        'Stock Received',
        `Added to inventory. Vendor payable increased by ${formatINR(res.receiptTotal)}.`
      );
      onReceived(res.purchaseOrder);
    } catch (err) {
      const msg = err.message || 'Could not receive stock';
      setError(msg);
      showError('Receive failed', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              Receive Stock — {po.poCode}
            </h2>
            <p className="text-xs text-stone-500">
              Partial or full delivery receipt updates inventory, weighted cost price & vendor payable.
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

        <form onSubmit={submit} className="p-5 space-y-4 overflow-y-auto text-xs flex-1">
          <div className="grid sm:grid-cols-2 gap-3">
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
              <label className="font-medium text-stone-700">Receipt Note (Optional)</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Carton 1 received"
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-3">
            {rows.map((r) => {
              const meta = itemMap.get(r.itemId);
              return (
                <div
                  key={r.itemId}
                  className={`p-3.5 rounded-xl border transition-colors space-y-2.5 ${
                    r.include ? 'border-stone-200 bg-stone-50/70' : 'border-stone-100 bg-white opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={r.include}
                        onChange={(e) => updateRow(r.itemId, { include: e.target.checked })}
                        className="rounded border-stone-300 text-brand-600 focus:ring-brand-500"
                      />
                      <div>
                        <div className="font-semibold text-stone-900">{meta.productName}</div>
                        <div className="text-[11px] text-stone-500">
                          {[meta.variant, meta.color].filter(Boolean).join(' · ') || 'Standard'} · Pending:{' '}
                          <strong className="text-amber-700">{meta.pendingQty}</strong> unit(s)
                        </div>
                      </div>
                    </label>
                  </div>

                  {r.include && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] text-stone-600">
                            Receive Qty (max {meta.pendingQty})
                          </label>
                          <input
                            type="number"
                            min="1"
                            max={meta.pendingQty}
                            step="1"
                            value={r.qty}
                            onChange={(e) => updateRow(r.itemId, { qty: e.target.value })}
                            className={`${inputClass} tabular-nums`}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-stone-600">Unit Cost ₹ (ex-GST)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={r.unitCost}
                            onChange={(e) => updateRow(r.itemId, { unitCost: e.target.value })}
                            className={`${inputClass} tabular-nums`}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-stone-600">GST %</label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={r.gstRatePercent}
                            onChange={(e) =>
                              updateRow(r.itemId, { gstRatePercent: e.target.value })
                            }
                            className={`${inputClass} tabular-nums`}
                          />
                        </div>
                      </div>

                      <div className="p-2.5 rounded-lg bg-white border border-stone-200 grid sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-6 space-y-1">
                          <label className="text-[11px] text-stone-600">
                            Customer Selling Price ₹ (incl. GST)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={r.sellingPrice}
                            onChange={(e) =>
                              updateRow(r.itemId, { sellingPrice: e.target.value })
                            }
                            placeholder={
                              meta.catalogInfo?.sellingPrice != null
                                ? String(meta.catalogInfo.sellingPrice)
                                : 'Keep existing or set new price'
                            }
                            className={`${inputClass} tabular-nums`}
                          />
                        </div>
                        <div className="sm:col-span-6 pb-2 flex items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-medium text-stone-700">
                            <input
                              type="checkbox"
                              checked={Boolean(r.showInApp)}
                              onChange={(e) =>
                                updateRow(r.itemId, { showInApp: e.target.checked })
                              }
                              className="rounded border-stone-300 text-brand-600 focus:ring-brand-500"
                            />
                            Show on E-commerce App
                          </label>
                        </div>
                      </div>

                      <ImeiChipInput
                        imeis={r.imeis ?? []}
                        maxQty={Number(r.qty) || 0}
                        label={meta.productName}
                        otherLineImeis={rows
                          .filter((o) => o.itemId !== r.itemId && o.include)
                          .flatMap((o) => o.imeis ?? [])}
                        onChange={(nextImeis) => updateRow(r.itemId, { imeis: nextImeis })}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between">
            <span>Vendor payable impact on {po.vendorName}:</span>
            <strong className="text-sm">+{formatINR(payableImpact)}</strong>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-3.5 py-2 rounded-lg border border-stone-300 bg-white font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              {saving ? 'Receiving...' : 'Confirm Receipt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const CancelPoModal = ({ po, onClose, onCancelled }) => {
  const { showSuccess, showError } = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await adminVendorPurchaseService.cancel(po.id, {
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      showSuccess('PO Cancelled', `${po.poCode} has been cancelled.`);
      onCancelled(res.purchaseOrder);
    } catch (err) {
      showError('Cancel failed', err.message || 'Could not cancel PO');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <h2 className="text-base font-semibold text-stone-900">Cancel {po.poCode}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-4 text-xs">
          <p className="text-stone-600">
            No stock has been received yet. Cancelling marks this purchase order as cancelled with no inventory or vendor balance change.
          </p>
          <div className="space-y-1">
            <label className="font-medium text-stone-700">Reason (Optional)</label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Ordered from alternate vendor"
              className={inputClass}
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-stone-300 bg-white font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              Keep PO
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Cancelling...' : 'Cancel PO'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const PurchaseOrderDetailPage = () => {
  const { id } = useParams();
  const { showSuccess, showError } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showReceive, setShowReceive] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [billBusy, setBillBusy] = useState(false);
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleUploadBill = async (file) => {
    if (!file) return;
    setBillBusy(true);
    try {
      const res = await adminVendorPurchaseService.uploadBillImage(id, file);
      setData((prev) => (prev ? { ...prev, purchaseOrder: { ...prev.purchaseOrder, billImage: res.purchaseOrder.billImage } } : prev));
      showSuccess('Bill Image Saved', 'Purchase bill image attached to this PO.');
    } catch (err) {
      showError('Upload failed', err.message || 'Could not upload bill image.');
    } finally {
      setBillBusy(false);
    }
  };

  const handleRemoveBill = async () => {
    setBillBusy(true);
    try {
      await adminVendorPurchaseService.removeBillImage(id);
      setData((prev) => (prev ? { ...prev, purchaseOrder: { ...prev.purchaseOrder, billImage: null } } : prev));
      setBillModalOpen(false);
      showSuccess('Bill Image Removed', 'Bill photo deleted from this PO.');
    } catch (err) {
      showError('Remove failed', err.message || 'Could not remove bill image.');
    } finally {
      setBillBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    adminVendorPurchaseService
      .get(id)
      .then((res) => {
        if (!active) return;
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoading(false);
        showError('Error', err.message || 'Could not load purchase order');
      });
    return () => {
      active = false;
    };
  }, [id, refreshKey, showError]);

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-stone-400">
        Loading purchase order...
      </div>
    );
  }

  if (!data?.purchaseOrder) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-sm text-stone-600">Purchase order not found.</p>
        <Link to="/admin/purchase-orders" className="text-xs font-medium text-brand-700 hover:underline">
          Back to Vendor Purchases
        </Link>
      </div>
    );
  }

  const { purchaseOrder: po, analytics } = data;
  const meta = PO_STATUS_META[po.status] ?? PO_STATUS_META.ordered;
  const canReceive = po.status === 'ordered' || po.status === 'partially_received';
  const canCancel = po.status === 'ordered' && po.receivedUnits === 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <Link
            to="/admin/purchase-orders"
            className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-stone-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Vendor Purchases
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold text-stone-900">{po.poCode}</h1>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${meta.color}`}
            >
              {meta.label}
            </span>
          </div>
          <p className="text-xs text-stone-500">
            Vendor:{' '}
            <Link
              to={`/admin/vendors/${po.vendorId}`}
              className="font-medium text-brand-700 hover:underline"
            >
              {po.vendorName} ({po.vendorCode})
            </Link>
            {po.vendorInvoiceNumber ? ` · Invoice: ${po.vendorInvoiceNumber}` : ''}
            {` · Date: ${formatDate(po.purchaseDate)}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canCancel && (
            <button
              type="button"
              onClick={() => setShowCancel(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
            >
              <Ban className="w-3.5 h-3.5" /> Cancel PO
            </button>
          )}
          {canReceive && (
            <button
              type="button"
              onClick={() => setShowReceive(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 cursor-pointer shadow-2xs"
            >
              <PackageCheck className="w-4 h-4" /> Receive Stock
            </button>
          )}
        </div>
      </div>

      {/* Profit & Channel Breakdown */}
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Counter Sales</span>
            <Store className="w-4 h-4 text-sky-600" />
          </div>
          <div
            className={`text-xl font-bold mt-1 ${
              (analytics?.counterSales?.profit ?? 0) < 0 ? 'text-rose-600' : 'text-stone-900'
            }`}
          >
            {formatINR(analytics?.counterSales?.profit ?? 0)}
          </div>
          <div className="text-[11px] text-stone-500 mt-0.5">
            {analytics?.counterSales?.units ?? 0} sold · Rev (ex-GST){' '}
            {formatINR(analytics?.counterSales?.revenueExGst ?? 0)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>E-commerce Sales</span>
            <Globe className="w-4 h-4 text-indigo-600" />
          </div>
          <div
            className={`text-xl font-bold mt-1 ${
              (analytics?.ecommerceSales?.profit ?? 0) < 0 ? 'text-rose-600' : 'text-stone-900'
            }`}
          >
            {formatINR(analytics?.ecommerceSales?.profit ?? 0)}
          </div>
          <div className="text-[11px] text-stone-500 mt-0.5">
            {analytics?.ecommerceSales?.units ?? 0} sold · Rev (ex-GST){' '}
            {formatINR(analytics?.ecommerceSales?.revenueExGst ?? 0)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Combined Gross Profit</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div
            className={`text-xl font-bold mt-1 ${
              (analytics?.totalGrossProfit ?? 0) < 0 ? 'text-rose-600' : 'text-emerald-700'
            }`}
          >
            {formatINR(analytics?.totalGrossProfit ?? 0)}
          </div>
          <div className="text-[11px] text-stone-500 mt-0.5">
            Margin: {analytics?.marginPercent ?? 0}% · Cost:{' '}
            {formatINR(analytics?.totalSoldCost ?? 0)}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Remaining Stock Value</span>
            <Boxes className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold text-stone-900 mt-1">
            {formatINR(po.remainingStockValue)}
          </div>
          <div className="text-[11px] text-stone-500 mt-0.5">
            {po.remainingUnits} unsold / {po.receivedUnits} received
          </div>
        </div>
      </div>

      {/* PO Summary Bar */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 grid sm:grid-cols-3 gap-4 text-xs">
        <div>
          <span className="text-stone-500">Ordered Value (incl. GST)</span>
          <div className="font-semibold text-stone-900 mt-0.5 text-sm">
            {formatINR(po.orderedTotal)}
          </div>
          <div className="text-[11px] text-stone-400">
            Subtotal {formatINR(po.orderedSubtotal)} + GST {formatINR(po.orderedTaxAmount)}
          </div>
        </div>
        <div>
          <span className="text-stone-500">Received Value (Vendor Payable Added)</span>
          <div className="font-semibold text-stone-900 mt-0.5 text-sm">
            {formatINR(po.receivedTotal)}
          </div>
          <div className="text-[11px] text-stone-400">
            Subtotal {formatINR(po.receivedSubtotal)} + GST {formatINR(po.receivedTaxAmount)}
          </div>
        </div>
        <div>
          <span className="text-stone-500">Notes</span>
          <div className="text-stone-700 mt-0.5">
            {po.cancelReason ? `Cancelled: ${po.cancelReason}` : po.notes || '—'}
          </div>
        </div>
      </div>

      {/* Purchase Bill Image (Admin Record) */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {po.billImage ? (
            <button
              type="button"
              onClick={() => setBillModalOpen(true)}
              className="w-16 h-16 rounded-xl overflow-hidden border border-stone-200 bg-stone-50 shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
              title="Click to preview full bill"
            >
              <img
                src={vendorPurchaseBillUrl(po.billImage)}
                alt={`${po.poCode} bill`}
                className="w-full h-full object-cover"
              />
            </button>
          ) : (
            <div className="w-12 h-12 rounded-xl bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-400 shrink-0">
              <ImagePlus className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-stone-900">Purchase Bill Image</h2>
            <p className="text-[11px] text-stone-500 mt-0.5">
              {po.billImage
                ? `Uploaded ${formatDate(po.billImage.uploadedAt)} · ${(po.billImage.size / 1024).toFixed(1)} KB`
                : 'Attach a photo of the vendor invoice / bill for admin records.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {po.billImage && (
            <button
              type="button"
              onClick={() => setBillModalOpen(true)}
              className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              View Full
            </button>
          )}
          <label
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-200 bg-brand-50 text-xs font-semibold text-brand-700 hover:bg-brand-100 cursor-pointer ${
              billBusy ? 'opacity-50 pointer-events-none' : ''
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            {billBusy ? 'Uploading...' : po.billImage ? 'Replace Image' : 'Upload Bill Image'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={billBusy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUploadBill(file);
                e.target.value = '';
              }}
            />
          </label>
          {po.billImage && (
            <button
              type="button"
              disabled={billBusy}
              onClick={handleRemoveBill}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remove
            </button>
          )}
        </div>
      </div>

      {/* Line Items */}
      <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-100">
          <h2 className="text-sm font-semibold text-stone-900">Purchase Line Items</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50/80 border-b border-stone-100 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Ordered</th>
                <th className="px-4 py-3">Received</th>
                <th className="px-4 py-3">Remaining</th>
                <th className="px-4 py-3">Unit Cost (ex-GST)</th>
                <th className="px-4 py-3">GST %</th>
                <th className="px-4 py-3">Received Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {po.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-stone-900">{item.productName}</div>
                    <div className="text-[11px] text-stone-500">
                      {[item.variant, item.color].filter(Boolean).join(' · ') || 'Standard'}
                      {item.hsn ? ` · HSN ${item.hsn}` : ''}
                    </div>
                    {item.catalogInfo && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                            item.catalogInfo.showInApp
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {item.catalogInfo.showInApp ? 'Live on App' : 'Hidden'}
                          {item.catalogInfo.sellingPrice != null
                            ? ` · ${formatINR(item.catalogInfo.sellingPrice)}`
                            : ''}
                        </span>
                        <Link
                          to={`/admin/products/${item.productId}/edit`}
                          className="inline-flex items-center gap-0.5 text-[10px] font-medium text-brand-700 hover:underline"
                        >
                          {item.catalogInfo.showInApp ? 'Edit Listing' : 'Publish to App'}
                          <ExternalLink className="w-2.5 h-2.5" />
                        </Link>
                        {item.catalogInfo.hasVariantPricing && !item.catalogInfo.variantMatched && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-rose-50 text-rose-700 border border-rose-200">
                            <AlertTriangle className="w-2.5 h-2.5" /> Variant mismatch
                          </span>
                        )}
                      </div>
                    )}
                    {item.imeis?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {item.imeis.map((em) => {
                          const soldHref =
                            em.status === 'sold' && em.soldRefId
                              ? em.soldRefType === 'order'
                                ? `/admin/orders/${em.soldRefId}`
                                : `/admin/purchases/${em.soldRefId}`
                              : null;
                          const badgeClass =
                            em.status === 'sold'
                              ? 'bg-stone-100 text-stone-600 border-stone-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                          return soldHref ? (
                            <Link
                              key={em.imei}
                              to={soldHref}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono border hover:underline ${badgeClass}`}
                            >
                              {em.imei} · Sold
                            </Link>
                          ) : (
                            <span
                              key={em.imei}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono border ${badgeClass}`}
                            >
                              {em.imei} · In Stock
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-stone-700">{item.orderedQty}</td>
                  <td className="px-4 py-3 text-stone-700">
                    {item.receivedQty}
                    {item.pendingQty > 0 && (
                      <span className="text-[11px] text-amber-700 ml-1">
                        ({item.pendingQty} pending)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-stone-700">
                    <span className="font-medium">{item.remainingQty}</span>
                    {item.soldQty > 0 && (
                      <span className="text-[11px] text-emerald-700 ml-1">
                        ({item.soldQty} sold)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-stone-900 font-medium">
                    {formatINR(item.unitCost)}
                  </td>
                  <td className="px-4 py-3 text-stone-600">{item.gstRatePercent}%</td>
                  <td className="px-4 py-3 text-stone-900 font-medium">
                    {formatINR(item.receivedTotal > 0 ? item.receivedTotal : item.orderedTotal)}
                    {item.receivedTotal === 0 && (
                      <span className="text-[10px] text-stone-400 block">Estimated</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Allocated Sales Log */}
      <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-stone-900">
            Sales Allocated to {po.poCode}
          </h2>
          <span className="text-xs text-stone-500">
            {analytics?.totalUnitsSold ?? 0} unit(s) sold across Counter & E-commerce
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50/80 border-b border-stone-100 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Ref</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Qty</th>
                <th className="px-4 py-3">Match</th>
                <th className="px-4 py-3">Revenue (ex-GST)</th>
                <th className="px-4 py-3">Batch Cost</th>
                <th className="px-4 py-3">Profit</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {!analytics?.salesLog?.length ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-stone-500">
                    No Counter Sales or E-commerce orders have drawn stock from {po.poCode} yet.
                  </td>
                </tr>
              ) : (
                analytics.salesLog.map((s, idx) => {
                  const sourceMeta =
                    ALLOCATION_SOURCE_META[s.source] ?? ALLOCATION_SOURCE_META.fifo;
                  const href =
                    s.channel === 'ecommerce'
                      ? `/admin/orders/${s.refId}`
                      : `/admin/purchases/${s.refId}`;
                  return (
                    <tr key={`${s.channel}-${s.refId}-${idx}`} className="hover:bg-stone-50/60">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                            s.channel === 'ecommerce'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-sky-50 text-sky-700 border-sky-200'
                          }`}
                        >
                          {s.channel === 'ecommerce' ? 'E-commerce' : 'Counter'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-brand-700 whitespace-nowrap">
                        <Link to={href} className="hover:underline">
                          {s.code}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-stone-900">{s.productName}</div>
                        {s.imei && (
                          <div className="text-[10px] font-mono text-stone-500">{s.imei}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-stone-700">{s.qty}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium border ${sourceMeta.color}`}
                        >
                          {sourceMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                        {formatINR(s.revenueExGst)}
                      </td>
                      <td className="px-4 py-3 text-stone-700 whitespace-nowrap">
                        {formatINR(s.cost)}
                      </td>
                      <td
                        className={`px-4 py-3 font-semibold whitespace-nowrap ${
                          s.profit < 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(s.profit)}
                      </td>
                      <td className="px-4 py-3 text-stone-500 whitespace-nowrap">
                        {formatDate(s.date)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showReceive && (
        <ReceiveStockModal
          po={po}
          onClose={() => setShowReceive(false)}
          onReceived={() => {
            setShowReceive(false);
            setRefreshKey((k) => k + 1);
          }}
        />
      )}

      {showCancel && (
        <CancelPoModal
          po={po}
          onClose={() => setShowCancel(false)}
          onCancelled={() => {
            setShowCancel(false);
            setRefreshKey((k) => k + 1);
          }}
        />
      )}

      {billModalOpen && po.billImage && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-stone-950/80 p-4"
          onClick={() => setBillModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-stone-200 shadow-2xl max-w-4xl max-h-[92vh] w-full flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-stone-900">
                  {po.poCode} — Vendor Bill Image
                </h3>
                <p className="text-[11px] text-stone-500">
                  {po.vendorName}
                  {po.vendorInvoiceNumber ? ` · Invoice ${po.vendorInvoiceNumber}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={vendorPurchaseBillUrl(po.billImage)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  Open Original <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setBillModalOpen(false)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-stone-900 flex items-center justify-center overflow-auto flex-1">
              <img
                src={vendorPurchaseBillUrl(po.billImage)}
                alt={`${po.poCode} vendor bill`}
                className="max-h-[75vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
