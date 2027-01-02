import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  ImagePlus,
  MessageCircle,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Search,
  Smartphone,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { BATCH_STATUS_META, adminPartsBatchService } from '../../../services/adminPartsBatchService';
import {
  PART_ISSUE_REASON_LABELS,
  PART_ISSUE_REASON_OPTIONS,
  PART_ISSUE_TYPE_META,
  adminPartIssueService,
  partIssueProofUrl,
} from '../../../services/adminPartIssueService';
import { REPAIR_STATUS_META, adminRepairService } from '../../../services/adminRepairService';
import { adminVendorService } from '../../../services/adminVendorService';
import { validateImageFile } from '../../../utils/billFile';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';
import { WhatsAppJobOrderModal } from '../components/WhatsAppJobOrderModal';
import {
  PartReturnExchangeModal,
  ResolveExchangeModal,
} from '../components/PartIssueModals';

const keyOfPart = (sourceType, sourceId, partId) => `${sourceType}:${sourceId}:${partId}`;

const linkOfSource = (sourceType, sourceId) =>
  sourceType === 'repair' ? `/admin/services/${sourceId}` : `/admin/refurbished/${sourceId}`;

const ReceiveBatchModal = ({ batch, onClose, onSaved }) => {
  const { showError } = useToast();
  const [rows, setRows] = useState(() =>
    (batch.items ?? [])
      .filter((it) => it.status === 'requested')
      .map((it) => ({
        itemId: it.id,
        sourceType: it.sourceType,
        refCode: it.refCode,
        deviceLabel: it.deviceLabel,
        name: it.name,
        qty: it.qty || 1,
        action: 'receive', // 'receive' | 'missing' | 'reject'
        vendorCost: '',
        customerPrice: '',
        reason: 'damaged',
        note: '',
        requeue: true,
        proof: null,
        uploadingProof: false,
      }))
  );
  const [saving, setSaving] = useState(false);

  const updateRow = (itemId, patch) =>
    setRows((prev) => prev.map((r) => (r.itemId === itemId ? { ...r, ...patch } : r)));

  const handleUploadProof = async (itemId, file) => {
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) {
      showError('Invalid image', problem);
      return;
    }
    updateRow(itemId, { uploadingProof: true });
    try {
      const uploaded = await adminPartIssueService.uploadProof(file);
      updateRow(itemId, { proof: uploaded, uploadingProof: false });
    } catch (err) {
      updateRow(itemId, { uploadingProof: false });
      showError('Upload failed', err.message || 'Could not upload proof photo.');
    }
  };

  const receivedRows = rows.filter((r) => r.action === 'receive');
  const missingCount = rows.filter((r) => r.action === 'missing').length;
  const rejectedRows = rows.filter((r) => r.action === 'reject');
  const totalVendor = receivedRows.reduce(
    (sum, r) => sum + (Number(r.qty) || 1) * (Number(r.vendorCost) || 0),
    0
  );

  // Group rows by job/unit for crystal-clear receiving
  const grouped = useMemo(() => {
    const map = new Map();
    for (const r of rows) {
      if (!map.has(r.refCode)) {
        map.set(r.refCode, { refCode: r.refCode, deviceLabel: r.deviceLabel, sourceType: r.sourceType, rows: [] });
      }
      map.get(r.refCode).rows.push(r);
    }
    return [...map.values()];
  }, [rows]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    for (const r of receivedRows) {
      if (r.vendorCost === '' || Number(r.vendorCost) < 0 || Number.isNaN(Number(r.vendorCost))) {
        showError('Invalid cost', `Enter a valid Vendor Cost for "${r.name}" (${r.refCode}).`);
        return;
      }
      if (r.customerPrice !== '' && (Number(r.customerPrice) < 0 || Number.isNaN(Number(r.customerPrice)))) {
        showError('Invalid price', `Enter a valid Customer Price for "${r.name}" (${r.refCode}).`);
        return;
      }
    }
    for (const r of rejectedRows) {
      if (r.reason === 'damaged' && !r.proof?.key) {
        showError('Damage photo required', `Upload a proof photo for damaged "${r.name}" (${r.refCode}).`);
        return;
      }
    }
    setSaving(true);
    try {
      const items = receivedRows.map((r) => ({
        itemId: r.itemId,
        vendorCost: Number(r.vendorCost) || 0,
        ...(r.customerPrice !== '' ? { customerPrice: Number(r.customerPrice) } : {}),
      }));
      const rejections = rejectedRows.map((r) => ({
        itemId: r.itemId,
        reason: r.reason,
        note: r.note.trim() || undefined,
        ...(r.proof?.key ? { proofKey: r.proof.key } : {}),
        requeue: r.requeue,
      }));
      const res = await adminPartsBatchService.receive(batch.id, items, rejections);
      onSaved(res);
    } catch (err) {
      showError('Receive failed', err.message || 'Could not record received parts.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/45 backdrop-blur-[1px] p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              Receive Batch <span className="font-mono">{batch.batchCode}</span> — {batch.vendorName}
            </h2>
            <p className="text-xs text-stone-500">
              Mark each part as <strong>Received</strong>, <strong>Not Brought</strong>, or <strong>Rejected</strong> (damaged / wrong size — proof photo required for damaged).
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs flex-1">
          {grouped.map((g) => (
            <div key={g.refCode} className="rounded-xl border border-stone-200 overflow-hidden">
              <div className="px-3.5 py-2 bg-stone-50 border-b border-stone-100 flex items-center gap-2">
                {g.sourceType === 'repair' ? (
                  <Wrench className="w-3.5 h-3.5 text-brand-600" />
                ) : (
                  <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                )}
                <span className="font-mono font-bold text-stone-900">{g.refCode}</span>
                <span className="text-stone-500 truncate">{g.deviceLabel}</span>
              </div>
              <div className="divide-y divide-stone-100">
                {g.rows.map((row) => (
                  <div
                    key={row.itemId}
                    className={`p-3 space-y-2.5 ${
                      row.action === 'receive'
                        ? 'bg-white'
                        : row.action === 'reject'
                          ? 'bg-rose-50/40'
                          : 'bg-stone-50/70 opacity-85'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-stone-900 truncate">{row.name}</span>
                        <span className="text-[11px] text-stone-500 shrink-0">Qty: {row.qty}</span>
                      </span>
                      <div className="inline-flex rounded-lg border border-stone-200 bg-stone-100 p-0.5 text-[10.5px] font-semibold">
                        {[
                          { id: 'receive', label: 'Received', cls: 'bg-emerald-600 text-white' },
                          { id: 'missing', label: 'Not Brought', cls: 'bg-amber-600 text-white' },
                          { id: 'reject', label: 'Rejected', cls: 'bg-rose-600 text-white' },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateRow(row.itemId, { action: opt.id })}
                            className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${
                              row.action === opt.id ? opt.cls : 'text-stone-600 hover:text-stone-900'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {row.action === 'receive' && (
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-stone-600">Vendor Cost / unit (₹) *</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            required
                            value={row.vendorCost}
                            onWheel={(e) => e.currentTarget.blur()}
                            onChange={(e) => updateRow(row.itemId, { vendorCost: e.target.value })}
                            placeholder="Cost paid to vendor"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600 tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-stone-600">Customer / Refurb Price (₹)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.customerPrice}
                            onWheel={(e) => e.currentTarget.blur()}
                            onChange={(e) => updateRow(row.itemId, { customerPrice: e.target.value })}
                            placeholder="Blank = same as vendor cost"
                            className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600 tabular-nums"
                          />
                        </div>
                      </div>
                    )}

                    {row.action === 'reject' && (
                      <div className="space-y-2.5 pt-1">
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <label className="text-[11px] font-medium text-stone-600">Rejection Reason *</label>
                            <select
                              value={row.reason}
                              onChange={(e) => updateRow(row.itemId, { reason: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-rose-300 rounded-lg bg-white focus:outline-hidden focus:border-rose-500"
                            >
                              {PART_ISSUE_REASON_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-medium text-stone-600">Note (optional)</label>
                            <input
                              maxLength={300}
                              value={row.note}
                              onChange={(e) => updateRow(row.itemId, { note: e.target.value })}
                              placeholder="e.g. Glass cracked / size too large"
                              className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {row.proof ? (
                              <span className="inline-flex items-center gap-2 px-2 py-1 rounded-lg border border-emerald-200 bg-white">
                                <img
                                  src={partIssueProofUrl(row.proof)}
                                  alt="Damage proof"
                                  className="w-7 h-7 rounded object-cover"
                                />
                                <span className="text-[11px] font-semibold text-emerald-700">Proof attached</span>
                                <button
                                  type="button"
                                  onClick={() => updateRow(row.itemId, { proof: null })}
                                  className="text-stone-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </span>
                            ) : (
                              <label
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed cursor-pointer text-[11px] font-semibold ${
                                  row.reason === 'damaged'
                                    ? 'border-rose-400 bg-white text-rose-700'
                                    : 'border-stone-300 bg-white text-stone-600'
                                } ${row.uploadingProof ? 'opacity-60 pointer-events-none' : ''}`}
                              >
                                <ImagePlus className="w-3.5 h-3.5" />
                                {row.uploadingProof
                                  ? 'Uploading...'
                                  : row.reason === 'damaged'
                                    ? 'Upload Damage Photo *'
                                    : 'Upload Photo (optional)'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={row.uploadingProof}
                                  className="hidden"
                                  onChange={(e) => {
                                    handleUploadProof(row.itemId, e.target.files?.[0]);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                          </div>

                          <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.requeue}
                              onChange={(e) => updateRow(row.itemId, { requeue: e.target.checked })}
                              className="rounded border-stone-300 accent-emerald-600"
                            />
                            Re-queue in Pending
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="rounded-lg bg-stone-50 border border-stone-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <span>
              Added to <strong>{batch.vendorName}</strong> payable balance:{' '}
              <strong className="text-stone-900 tabular-nums">{formatINR(totalVendor)}</strong>
            </span>
            <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
              {missingCount > 0 && (
                <span className="text-amber-700">{missingCount} not brought → Pending</span>
              )}
              {rejectedRows.length > 0 && (
                <span className="text-rose-700">{rejectedRows.length} rejected (₹0 charged)</span>
              )}
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2 border-t border-stone-100">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || rows.some((r) => r.uploadingProof)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Confirm Delivery'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const ITEM_STATUS_META = {
  received: {
    label: 'Received',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: CheckCircle2,
  },
  returned_pending: {
    label: 'Not Received · Returned to Pending',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: AlertTriangle,
  },
  rejected: {
    label: 'Rejected on Delivery',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: XCircle,
  },
  returned: {
    label: 'Returned to Vendor',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: RotateCcw,
  },
  requested: {
    label: 'Waiting on Vendor',
    className: 'bg-violet-50 text-violet-700 border-violet-200',
    icon: Clock,
  },
};

const BatchDetailModal = ({ batch, onClose, onCopy, onReceive, onOpenIssue }) => {
  const meta = BATCH_STATUS_META[batch.status] ?? BATCH_STATUS_META.requested;

  const grouped = useMemo(() => {
    const map = new Map();
    for (const it of batch.items ?? []) {
      const key = `${it.sourceType}:${it.sourceId}`;
      if (!map.has(key)) {
        map.set(key, {
          sourceType: it.sourceType,
          sourceId: it.sourceId,
          refCode: it.refCode,
          deviceLabel: it.deviceLabel,
          items: [],
        });
      }
      map.get(key).items.push(it);
    }
    return [...map.values()];
  }, [batch.items]);

  const missingItems = (batch.items ?? []).filter((it) => it.status === 'returned_pending');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/45 backdrop-blur-[1px] p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-stone-900 font-mono">{batch.batchCode}</h2>
              <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${meta.className}`}>
                {meta.label}
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Vendor: <strong className="text-stone-800">{batch.vendorName}</strong> ({batch.vendorMobile}) · Sent {formatDate(batch.requestedAt)}
              {batch.receivedAt ? ` · Processed ${formatDate(batch.receivedAt)}` : ''}
            </p>
            {batch.note && (
              <p className="text-[11px] text-stone-500 mt-1 italic">Note: “{batch.note}”</p>
            )}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer shrink-0" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs flex-1">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
              <p className="text-[10.5px] text-stone-500 font-medium">Total Parts</p>
              <p className="text-lg font-bold text-stone-900 tabular-nums">{batch.partCount}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
              <p className="text-[10.5px] text-emerald-700 font-medium">Received</p>
              <p className="text-lg font-bold text-emerald-800 tabular-nums">{batch.receivedCount}</p>
            </div>
            <div className={`rounded-xl border p-3 ${batch.returnedCount > 0 ? 'border-rose-200 bg-rose-50/70' : 'border-stone-200 bg-stone-50/70'}`}>
              <p className={`text-[10.5px] font-medium ${batch.returnedCount > 0 ? 'text-rose-700' : 'text-stone-500'}`}>Returned / Missing</p>
              <p className={`text-lg font-bold tabular-nums ${batch.returnedCount > 0 ? 'text-rose-800' : 'text-stone-700'}`}>{batch.returnedCount}</p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
              <p className="text-[10.5px] text-stone-500 font-medium">Vendor Payable</p>
              <p className="text-lg font-bold text-stone-900 tabular-nums">{formatINR(batch.totalVendorAmount)}</p>
            </div>
          </div>

          {/* Highlight Missing / Not Received Items */}
          {missingItems.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-1.5">
              <p className="font-semibold text-rose-800 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                {missingItems.length} part{missingItems.length === 1 ? '' : 's'} did NOT arrive (returned to Pending Queue)
              </p>
              <ul className="space-y-1 pl-5 list-disc text-rose-900 text-[11.5px]">
                {missingItems.map((it) => (
                  <li key={it.id}>
                    <strong className="font-mono">{it.refCode}</strong> ({it.deviceLabel}) — <strong>{it.name}</strong> × {it.qty}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Grouped Item-by-Item Breakdown */}
          <div className="space-y-2.5">
            <h3 className="font-semibold text-stone-900">Order &amp; Part Breakdown</h3>
            {grouped.map((g) => (
              <div key={`${g.sourceType}-${g.sourceId}`} className="rounded-xl border border-stone-200 overflow-hidden">
                <div className="px-3.5 py-2 bg-stone-50 border-b border-stone-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {g.sourceType === 'repair' ? (
                      <Wrench className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    ) : (
                      <Smartphone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    <Link
                      to={linkOfSource(g.sourceType, g.sourceId)}
                      className="font-mono font-bold text-brand-700 hover:underline shrink-0"
                    >
                      {g.refCode}
                    </Link>
                    <span className="text-stone-700 font-medium truncate">{g.deviceLabel}</span>
                  </div>
                  <Link
                    to={linkOfSource(g.sourceType, g.sourceId)}
                    className="text-[10.5px] font-semibold text-brand-700 hover:underline shrink-0"
                  >
                    Open →
                  </Link>
                </div>
                <div className="divide-y divide-stone-100">
                  {g.items.map((it) => {
                    const sMeta = ITEM_STATUS_META[it.status] ?? ITEM_STATUS_META.requested;
                    const SIcon = sMeta.icon;
                    const remainingForIssue = Math.max(
                      0,
                      (Number(it.qty) || 0) - (Number(it.returnedQty) || 0) - (Number(it.openExchangeQty) || 0)
                    );
                    return (
                      <div key={it.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-stone-900">{it.name}</span>
                            <span className="text-[11px] text-stone-500">Qty: {it.qty}</span>
                            {it.returnedQty > 0 && it.status === 'received' && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold">
                                {it.returnedQty} returned
                              </span>
                            )}
                            {it.openExchangeQty > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200 text-orange-800 text-[10px] font-semibold">
                                {it.openExchangeQty} exchange pending
                              </span>
                            )}
                            {it.exchangedQty > 0 && !it.openExchangeQty && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800 text-[10px] font-semibold">
                                {it.exchangedQty} exchanged
                              </span>
                            )}
                          </div>
                          {it.status === 'received' && (
                            <p className="text-[11px] text-stone-500 tabular-nums">
                              Vendor Cost: <strong className="text-stone-800">{formatINR(it.vendorCost)}/unit</strong> (Total {formatINR(it.vendorAmount)})
                              {' · '}Customer/Refurb Price: <strong className="text-stone-800">{formatINR(it.customerPrice)}/unit</strong>
                              {it.adjustmentAmount ? (
                                <span className={`font-semibold ${it.adjustmentAmount < 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                                  {' · '}Adj: {it.adjustmentAmount > 0 ? '+' : ''}{formatINR(it.adjustmentAmount)}
                                </span>
                              ) : null}
                              {it.receivedAt ? ` · ${formatDate(it.receivedAt)}` : ''}
                            </p>
                          )}
                          {it.status === 'returned' && (
                            <p className="text-[11px] text-rose-700 tabular-nums">
                              Originally {formatINR(it.vendorAmount)} · Credited{' '}
                              <strong>{formatINR(it.adjustmentAmount || -it.vendorAmount)}</strong> (Net{' '}
                              <strong>{formatINR(Math.max(0, (it.vendorAmount || 0) + (it.adjustmentAmount || -it.vendorAmount)))}</strong>)
                            </p>
                          )}
                          {it.status === 'rejected' && it.rejectedReason && (
                            <p className="text-[11px] text-rose-700">
                              Reason: <strong>{PART_ISSUE_REASON_LABELS[it.rejectedReason] ?? it.rejectedReason}</strong> · ₹0 charged
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${sMeta.className}`}>
                            <SIcon className="w-3 h-3" />
                            {sMeta.label}
                          </span>
                          {it.status === 'received' && remainingForIssue > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenIssue({ batch, item: it, mode: 'return', maxQty: remainingForIssue })}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-semibold cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" /> Return
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenIssue({ batch, item: it, mode: 'exchange', maxQty: remainingForIssue })}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-800 text-[10px] font-semibold cursor-pointer"
                              >
                                <ArrowLeftRight className="w-3 h-3" /> Exchange
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Original WhatsApp Message */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-stone-900">WhatsApp Message Sent</h3>
              <button
                type="button"
                onClick={() => onCopy(batch.messageText)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                <Copy className="w-3 h-3" /> Copy Message
              </button>
            </div>
            <pre className="whitespace-pre-wrap rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-[11px] text-emerald-950 font-sans leading-relaxed max-h-56 overflow-y-auto">
              {batch.messageText}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-stone-100 bg-stone-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-stone-300 bg-white text-stone-700 font-medium hover:bg-stone-50 cursor-pointer">
            Close
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {batch.requestedCount > 0 && (batch.status === 'requested' || batch.status === 'partial') && (
              <button
                type="button"
                onClick={() => onReceive(batch)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
              >
                <PackageCheck className="w-3.5 h-3.5" /> Receive Remaining Parts
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const JOB_STATUS_FILTERS = [
  { id: 'all', label: 'All Jobs' },
  { id: 'active', label: 'Active Jobs' },
  { id: 'received', label: 'Received' },
  { id: 'approved', label: 'Approved' },
  { id: 'repairing', label: 'Repairing' },
  { id: 'ready', label: 'Ready' },
];

const summarizeJobParts = (parts = []) => {
  let pending = 0;
  let requested = 0;
  let received = 0;
  let self = 0;
  for (const p of parts) {
    if (p.source === 'vendor') {
      if (p.status === 'pending') pending += 1;
      else if (p.status === 'requested') requested += 1;
      else if (p.status === 'received') received += 1;
    } else {
      self += 1;
    }
  }
  return { total: parts.length, pending, requested, received, self };
};

export const PartsMessagesPage = () => {
  const { showSuccess, showError } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState('jobs'); // 'jobs' | 'pending' | 'active' | 'history'
  const [jobStatusFilter, setJobStatusFilter] = useState('active');
  const [jobSearch, setJobSearch] = useState('');
  const [jobPage, setJobPage] = useState(1);
  const [jobsData, setJobsData] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const openRepairParam = searchParams.get('openRepair');
  const activeJobId = selectedJobId || openRepairParam || null;
  const setActiveJobId = setSelectedJobId;

  const [sourceFilter, setSourceFilter] = useState('all'); // 'all' | 'repair' | 'refurbished'
  const [pendingData, setPendingData] = useState(null);
  const [selectedKeys, setSelectedKeys] = useState(new Set());
  const [vendors, setVendors] = useState([]);
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  const [batchSearch, setBatchSearch] = useState('');
  const [batchesData, setBatchesData] = useState(null);
  const [batchCounts, setBatchCounts] = useState({});
  const [reloadKey, setReloadKey] = useState(0);

  const [receivingBatch, setReceivingBatch] = useState(null);
  const [viewingBatch, setViewingBatch] = useState(null);
  const [cancellingBatch, setCancellingBatch] = useState(null);
  const [copied, setCopied] = useState(false);

  const [issueFilter, setIssueFilter] = useState('all');
  const [issueSearch, setIssueSearch] = useState('');
  const [issuesData, setIssuesData] = useState(null);
  const [issueCounts, setIssueCounts] = useState({});
  const [issueTarget, setIssueTarget] = useState(null); // { batch, item, mode, maxQty }
  const [resolvingIssue, setResolvingIssue] = useState(null);
  const [viewingProofUrl, setViewingProofUrl] = useState(null);
  const [recentRejectionIssues, setRecentRejectionIssues] = useState([]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      adminPartIssueService
        .list({ filter: issueFilter, search: issueSearch, limit: 50 })
        .then((res) => {
          if (!active) return;
          setIssuesData(res.items ?? []);
          setIssueCounts(res.counts ?? {});
        })
        .catch(() => {});
    }, issueSearch ? 180 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [issueFilter, issueSearch, reloadKey]);

  const handleConvertExchange = async (issue) => {
    if (!window.confirm(`Convert ${issue.issueCode} to a Return? ${formatINR(issue.oldVendorAmount)} will be credited from ${issue.vendorName} and the part will return to Pending.`)) {
      return;
    }
    try {
      const res = await adminPartIssueService.convertToReturn(issue.id, { requeue: true });
      if (res.whatsappUrl) window.open(res.whatsappUrl, '_blank', 'noopener,noreferrer');
      showSuccess('Converted to Return', `${res.issue.issueCode}: ${formatINR(Math.abs(res.issue.vendorDelta))} credited from ${res.issue.vendorName}.`);
      setReloadKey((k) => k + 1);
    } catch (err) {
      showError('Failed', err.message || 'Could not convert exchange to return.');
    }
  };

  const closeJobModal = () => {
    setSelectedJobId(null);
    if (searchParams.get('openRepair')) {
      const next = new URLSearchParams(searchParams);
      next.delete('openRepair');
      setSearchParams(next, { replace: true });
    }
  };

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      adminRepairService
        .list({
          status: jobStatusFilter,
          search: jobSearch.trim() || undefined,
          page: jobPage,
          limit: 25,
        })
        .then((res) => {
          if (active) setJobsData(res);
        })
        .catch((err) => {
          if (active) showError('Error', err.message || 'Could not load repair jobs.');
        });
    }, jobSearch ? 220 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [jobStatusFilter, jobSearch, jobPage, reloadKey, showError]);

  useEffect(() => {
    let active = true;
    adminPartsBatchService
      .getPending(sourceFilter)
      .then((res) => {
        if (!active) return;
        setPendingData(res);
        // Select all available pending parts by default for fast 1-click combined WhatsApp
        const allKeys = new Set();
        for (const g of res.groups ?? []) {
          for (const p of g.parts ?? []) {
            allKeys.add(keyOfPart(g.sourceType, g.sourceId, p.partId));
          }
        }
        setSelectedKeys(allKeys);
      })
      .catch((err) => {
        if (active) showError('Error', err.message || 'Could not load pending spare parts.');
      });
    return () => {
      active = false;
    };
  }, [sourceFilter, reloadKey, showError]);

  useEffect(() => {
    adminVendorService
      .list({ status: 'active', limit: 100 })
      .then((res) => {
        const list = res.items ?? [];
        setVendors(list);
        if (list.length > 0) setSelectedVendorId((prev) => prev || list[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const statusParam = tab === 'history' ? 'history' : 'active';
    const timer = setTimeout(() => {
      adminPartsBatchService
        .list({ status: statusParam, search: batchSearch, limit: 50 })
        .then((res) => {
          if (!active) return;
          setBatchCounts(res.counts ?? {});
          setBatchesData(res.items ?? []);
        })
        .catch((err) => active && showError('Error', err.message || 'Could not load WhatsApp batches.'));
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, batchSearch, reloadKey, showError]);

  const groups = useMemo(() => pendingData?.groups ?? [], [pendingData]);
  const selectedVendor = vendors.find((v) => v.id === selectedVendorId) || null;

  const allPartKeys = useMemo(() => {
    const keys = [];
    for (const g of groups) {
      for (const p of g.parts) keys.push(keyOfPart(g.sourceType, g.sourceId, p.partId));
    }
    return keys;
  }, [groups]);

  const selectedGroups = useMemo(() => {
    const out = [];
    for (const g of groups) {
      const picked = g.parts.filter((p) => selectedKeys.has(keyOfPart(g.sourceType, g.sourceId, p.partId)));
      if (picked.length > 0) out.push({ ...g, parts: picked });
    }
    return out;
  }, [groups, selectedKeys]);

  const selectedPartCount = selectedGroups.reduce((sum, g) => sum + g.parts.length, 0);

  const previewText = useMemo(() => {
    if (!selectedGroups.length) return '';
    const jobLabel = selectedGroups.length === 1 ? '1 Job' : `${selectedGroups.length} Jobs`;
    const lines = [
      `Hello ${selectedVendor?.contactPerson || selectedVendor?.name || 'Vendor'},`,
      '',
      `Please arrange the following spare parts (*Combined Batch* · ${jobLabel}):`,
    ];
    selectedGroups.forEach((g, idx) => {
      lines.push('', `*${idx + 1}. ${g.refCode} — ${g.deviceLabel}*`);
      if (g.customerName) lines.push(`Customer: ${g.customerName}`);
      for (const p of g.parts) lines.push(`• ${p.name} — Qty: ${p.qty || 1}`);
    });
    if (note.trim()) lines.push('', `Note: ${note.trim()}`);
    lines.push('', 'Please confirm availability and bring them to the store. Thank you!');
    return lines.join('\n');
  }, [selectedGroups, selectedVendor, note]);

  const previewTooLong = encodeURIComponent(previewText).length > 1900;

  const togglePart = (key) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleGroup = (g) => {
    const keys = g.parts.map((p) => keyOfPart(g.sourceType, g.sourceId, p.partId));
    const allOn = keys.every((k) => selectedKeys.has(k));
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const k of keys) {
        if (allOn) next.delete(k);
        else next.add(k);
      }
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedPartCount === allPartKeys.length) setSelectedKeys(new Set());
    else setSelectedKeys(new Set(allPartKeys));
  };

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showSuccess('Copied', 'WhatsApp message copied to clipboard.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showError('Copy failed', 'Select and copy the message text manually.');
    }
  };

  const handleSendBatch = async () => {
    if (!selectedVendorId) {
      showError('Select vendor', 'Choose a registered vendor first.');
      return;
    }
    if (!selectedGroups.length) {
      showError('No parts selected', 'Select at least one spare part to send.');
      return;
    }
    setSending(true);
    try {
      const items = selectedGroups.flatMap((g) =>
        g.parts.map((p) => ({
          sourceType: g.sourceType,
          sourceId: g.sourceId,
          partId: p.partId,
        }))
      );
      const res = await adminPartsBatchService.createBatch({
        vendorId: selectedVendorId,
        items,
        note: note.trim() || undefined,
      });
      if (res.whatsappUrl) {
        window.open(res.whatsappUrl, '_blank', 'noopener,noreferrer');
      }
      setNote('');
      showSuccess(
        'Batch created',
        `${res.batch.batchCode} prepared for ${res.batch.vendorName} (${res.batch.jobCount} jobs, ${res.batch.partCount} parts).`
      );
      setTab('active');
      setReloadKey((k) => k + 1);
    } catch (err) {
      showError('Failed', err.message || 'Could not create WhatsApp batch.');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancellingBatch) return;
    try {
      await adminPartsBatchService.cancel(cancellingBatch.id, 'Cancelled by store');
      showSuccess('Batch cancelled', `${cancellingBatch.batchCode} parts returned to Pending Queue.`);
      setCancellingBatch(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      showError('Cancel failed', err.message || 'Could not cancel batch.');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">Part Order</h1>
            <p className="text-xs text-stone-500 mt-0.5">
              Open any repair job to view full details and add required spare parts, then send one combined WhatsApp order to a single vendor.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="py-2 px-3 rounded-lg bg-white border border-stone-200 hover:bg-stone-50 text-stone-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <Link
            to="/admin/services"
            className="py-2 px-3 rounded-lg bg-white border border-stone-200 hover:bg-stone-50 text-stone-700 text-xs font-medium shadow-2xs"
          >
            Repair Jobs
          </Link>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setTab('jobs')}
          className="text-left bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs space-y-1 cursor-pointer hover:border-brand-300"
        >
          <p className="text-[11px] font-medium text-stone-500">Active Repair Jobs</p>
          <p className="text-2xl font-semibold text-stone-900 tabular-nums">{jobsData?.counts?.active ?? 0}</p>
          <p className="text-[10.5px] text-stone-400">Open any job to add spare parts</p>
        </button>

        <button
          type="button"
          onClick={() => setTab('pending')}
          className="text-left bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs space-y-1 cursor-pointer hover:border-amber-300"
        >
          <p className="text-[11px] font-medium text-stone-500">Pending Parts Queue</p>
          <p className="text-2xl font-semibold text-amber-800 tabular-nums">{pendingData?.counts?.totalParts ?? 0}</p>
          <p className="text-[10.5px] text-stone-400 tabular-nums">
            Across {pendingData?.counts?.totalJobs ?? 0} job(s)
          </p>
        </button>

        <button
          type="button"
          onClick={() => setTab('active')}
          className="text-left bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs space-y-1 cursor-pointer hover:border-violet-300"
        >
          <p className="text-[11px] font-medium text-stone-500">Active Batches</p>
          <p className="text-2xl font-semibold text-violet-700 tabular-nums">{batchCounts.active ?? 0}</p>
          <p className="text-[10.5px] text-stone-400">Waiting on vendor delivery</p>
        </button>

        <button
          type="button"
          onClick={() => setTab('history')}
          className="text-left bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs space-y-1 cursor-pointer hover:border-emerald-300"
        >
          <p className="text-[11px] font-medium text-stone-500">History Batches</p>
          <p className="text-2xl font-semibold text-emerald-700 tabular-nums">{batchCounts.history ?? 0}</p>
          <p className="text-[10.5px] text-stone-400">Received, partial &amp; cancelled</p>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-stone-200 overflow-x-auto">
        {[
          { id: 'jobs', label: 'Jobs', badge: jobsData?.counts?.active },
          { id: 'pending', label: 'Pending Queue', badge: pendingData?.counts?.totalParts },
          { id: 'active', label: 'Active Batches', badge: batchCounts.active },
          { id: 'history', label: 'History', badge: batchCounts.history },
          { id: 'issues', label: 'Returns & Exchanges', badge: issueCounts.openExchanges },
        ].map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                active ? 'border-brand-600 text-brand-700' : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              {t.label}
              {t.badge > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${active ? 'bg-brand-100 text-brand-700' : 'bg-stone-100 text-stone-600'}`}>
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 0: Jobs (Open any job fully & add spare parts) */}
      {tab === 'jobs' && (
        <div className="space-y-3">
          {pendingData?.counts?.totalParts > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-900">
                <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <strong>{pendingData.counts.totalParts}</strong> pending vendor spare part{pendingData.counts.totalParts === 1 ? '' : 's'} across{' '}
                  <strong>{pendingData.counts.totalJobs}</strong> job{pendingData.counts.totalJobs === 1 ? '' : 's'} ready to send in one WhatsApp message.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTab('pending')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shrink-0 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Open Pending Queue →
              </button>
            </div>
          )}

          <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
            <div className="p-3 border-b border-stone-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {JOB_STATUS_FILTERS.map((f) => {
                  const active = jobStatusFilter === f.id;
                  const count = jobsData?.counts?.[f.id];
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setJobStatusFilter(f.id);
                        setJobPage(1);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                        active ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {f.label}
                      {count !== undefined ? ` (${count})` : ''}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={jobSearch}
                  onChange={(e) => {
                    setJobSearch(e.target.value);
                    setJobPage(1);
                  }}
                  placeholder="Search REP-001, queue, customer, device, IMEI..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              {!jobsData ? (
                <div className="p-6 space-y-2.5">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-10 rounded-lg bg-stone-100 animate-pulse" />
                  ))}
                </div>
              ) : (jobsData.items ?? []).length === 0 ? (
                <div className="p-10 text-center space-y-2 text-xs">
                  <ClipboardList className="w-8 h-8 text-stone-300 mx-auto" />
                  <p className="font-semibold text-stone-800">No repair jobs found</p>
                  <p className="text-stone-400">
                    Create a job card under <Link to="/admin/services" className="text-brand-700 font-semibold hover:underline">Repairing &amp; Service</Link>, then open it here to add spare parts.
                  </p>
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-100 bg-stone-50/80 text-[10.5px] uppercase tracking-wider text-stone-500">
                      <th className="py-2.5 px-4 font-semibold">Job #</th>
                      <th className="py-2.5 px-4 font-semibold">Customer</th>
                      <th className="py-2.5 px-4 font-semibold">Device &amp; Issue</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 font-semibold">Spare Parts</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {jobsData.items.map((job) => {
                      const sMeta = REPAIR_STATUS_META[job.status] ?? REPAIR_STATUS_META.received;
                      const ps = summarizeJobParts(job.parts ?? []);
                      return (
                        <tr
                          key={job.id}
                          onClick={() => setActiveJobId(job.id)}
                          className="hover:bg-emerald-50/35 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-mono font-semibold text-brand-700 block">{job.jobCode}</span>
                            <span className="text-[10.5px] text-stone-400 block">{formatDate(job.createdAt)}</span>
                            {job.queueNumber && (
                              <span className="text-[10px] font-mono text-stone-500 block">Q: {job.queueNumber}</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-medium text-stone-900 block">{job.customer?.name ?? '—'}</span>
                            <span className="text-[10.5px] text-stone-500 tabular-nums">{job.customer?.mobile ?? ''}</span>
                          </td>
                          <td className="py-3 px-4 max-w-[280px]">
                            <span className="font-medium text-stone-900 block truncate">
                              {job.device?.brand} {job.device?.model !== '—' ? job.device?.model : ''}
                            </span>
                            <span className="text-[10.5px] text-stone-500 line-clamp-1">{job.issue?.problem}</span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${sMeta.color}`}>
                              {sMeta.label}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {ps.total === 0 ? (
                              <span className="text-[11px] text-stone-400 italic">No parts yet</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {ps.pending > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-semibold">
                                    {ps.pending} Pending
                                  </span>
                                )}
                                {ps.requested > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-violet-50 border border-violet-200 text-violet-700 text-[10px] font-semibold">
                                    {ps.requested} Requested
                                  </span>
                                )}
                                {ps.received > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                                    {ps.received} Received
                                  </span>
                                )}
                                {ps.self > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-600 text-[10px] font-semibold">
                                    {ps.self} Self
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => setActiveJobId(job.id)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                ps.total === 0 && job.status !== 'delivered' && job.status !== 'cancelled'
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'border border-stone-200 bg-white hover:bg-stone-50 text-stone-700'
                              }`}
                            >
                              {ps.total === 0 && job.status !== 'delivered' && job.status !== 'cancelled'
                                ? 'Open & Add Parts'
                                : 'Open Job'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {jobsData?.pagination?.totalPages > 1 && (
              <div className="px-4 py-2.5 border-t border-stone-100 bg-stone-50/60 flex items-center justify-between text-[11px] text-stone-600">
                <span>
                  Page <strong>{jobsData.pagination.page}</strong> of <strong>{jobsData.pagination.totalPages}</strong> ({jobsData.pagination.total} jobs)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={jobPage <= 1}
                    onClick={() => setJobPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-md border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={jobPage >= jobsData.pagination.totalPages}
                    onClick={() => setJobPage((p) => p + 1)}
                    className="px-2.5 py-1 rounded-md border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 1: Pending Queue */}
      {tab === 'pending' && (
        <div className="grid lg:grid-cols-5 gap-5 items-start">
          {/* Left: Checkable Jobs List */}
          <div className="lg:col-span-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'all', label: 'All Sources' },
                  { id: 'repair', label: 'Repair Jobs' },
                  { id: 'refurbished', label: 'Refurbished' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSourceFilter(f.id)}
                    className={`px-3 py-1.5 rounded-full border text-[11px] font-semibold cursor-pointer ${
                      sourceFilter === f.id
                        ? 'bg-stone-900 border-stone-900 text-white'
                        : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {allPartKeys.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAll}
                  className="text-[11px] font-semibold text-brand-700 hover:underline cursor-pointer"
                >
                  {selectedPartCount === allPartKeys.length ? 'Deselect All' : 'Select All'}
                </button>
              )}
            </div>

            {!pendingData && <div className="h-32 rounded-xl bg-white border border-stone-200 animate-pulse" />}

            {pendingData && groups.length === 0 && (
              <div className="bg-white rounded-xl border border-stone-200/80 p-10 text-center space-y-2 text-xs">
                <MessageCircle className="w-8 h-8 text-stone-300 mx-auto" />
                <p className="font-semibold text-stone-800">No pending vendor spare parts right now</p>
                <p className="text-stone-400">
                  Open any job from the <button type="button" onClick={() => setTab('jobs')} className="text-brand-700 font-semibold hover:underline cursor-pointer">Jobs tab</button> to add spare parts marked <strong>Vendor</strong>, and they will gather here for one combined WhatsApp order.
                </p>
              </div>
            )}

            {groups.map((g) => {
              const gKeys = g.parts.map((p) => keyOfPart(g.sourceType, g.sourceId, p.partId));
              const allChecked = gKeys.every((k) => selectedKeys.has(k));
              return (
                <div key={`${g.sourceType}-${g.sourceId}`} className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden text-xs">
                  <div className="px-4 py-2.5 bg-stone-50/80 border-b border-stone-100 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allChecked}
                        onChange={() => toggleGroup(g)}
                        className="rounded border-stone-300 accent-brand-600"
                      />
                      {g.sourceType === 'repair' ? (
                        <Wrench className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                      ) : (
                        <Smartphone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                      {g.sourceType === 'repair' ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setActiveJobId(g.sourceId);
                          }}
                          className="font-mono font-bold text-brand-700 hover:underline shrink-0 cursor-pointer"
                        >
                          {g.refCode}
                        </button>
                      ) : (
                        <Link
                          to={linkOfSource(g.sourceType, g.sourceId)}
                          onClick={(e) => e.stopPropagation()}
                          className="font-mono font-bold text-brand-700 hover:underline shrink-0"
                        >
                          {g.refCode}
                        </Link>
                      )}
                      <div className="min-w-0">
                        <span className="font-medium text-stone-900 truncate block">{g.deviceLabel}</span>
                        {g.customerName && (
                          <span className="text-[10.5px] text-stone-500 truncate block">Customer: {g.customerName}</span>
                        )}
                      </div>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10.5px] text-stone-400">{g.parts.length} part(s)</span>
                      {g.sourceType === 'repair' && (
                        <button
                          type="button"
                          onClick={() => setActiveJobId(g.sourceId)}
                          className="px-2 py-0.5 rounded-md border border-stone-200 bg-white hover:bg-stone-100 text-[10.5px] font-semibold text-stone-700 cursor-pointer"
                        >
                          Open Job
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="divide-y divide-stone-100">
                    {g.parts.map((p) => {
                      const k = keyOfPart(g.sourceType, g.sourceId, p.partId);
                      const checked = selectedKeys.has(k);
                      return (
                        <label
                          key={p.partId}
                          className="px-4 py-2.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-stone-50/70"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePart(k)}
                              className="rounded border-stone-300 accent-emerald-600"
                            />
                            <span className="text-stone-800 font-medium truncate">{p.name}</span>
                          </span>
                          <span className="text-[11px] font-semibold text-stone-500 tabular-nums shrink-0">
                            Qty: {p.qty || 1}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Single Consolidated WhatsApp Composer */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-stone-200/80 shadow-2xs p-4 space-y-3.5 text-xs lg:sticky lg:top-4">
            <div>
              <h2 className="text-sm font-semibold text-stone-900">Combined WhatsApp Message</h2>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {selectedPartCount} part(s) across {selectedGroups.length} job(s) · No prices sent
              </p>
            </div>

            <div className="space-y-1">
              <label className="font-medium text-stone-700 block">Registered Vendor *</label>
              {vendors.length === 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                  No active vendors found. Add one in <Link to="/admin/vendors" className="underline font-semibold">Vendors</Link> first.
                </div>
              ) : (
                <select
                  value={selectedVendorId}
                  onChange={(e) => setSelectedVendorId(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
                >
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vendorCode} · {v.name} ({v.mobile})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1">
              <label className="font-medium text-stone-700 block">Optional Note</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={250}
                placeholder="e.g. Urgent today, original quality only"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>

            {previewText ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-medium text-stone-500">Live Preview</label>
                  <button
                    type="button"
                    onClick={() => copyText(previewText)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="whitespace-pre-wrap rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] text-emerald-950 font-sans leading-relaxed max-h-64 overflow-y-auto">
                  {previewText}
                </pre>
                {previewTooLong && (
                  <p className="flex items-start gap-1.5 text-[10.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                    Long message: if WhatsApp truncates the link, use <strong>Copy</strong> and paste into WhatsApp.
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-stone-400">
                Select one or more pending parts to preview your combined message.
              </div>
            )}

            <button
              type="button"
              disabled={sending || !selectedVendorId || selectedPartCount === 0}
              onClick={handleSendBatch}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <MessageCircle className="w-4 h-4" />
              {sending ? 'Creating Batch...' : `Send Combined WhatsApp (${selectedPartCount} Parts)`}
            </button>
          </div>
        </div>
      )}

      {/* Tab 2 & 3: Active Batches / History */}
      {(tab === 'active' || tab === 'history') && (
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input
              value={batchSearch}
              onChange={(e) => setBatchSearch(e.target.value)}
              placeholder="Search WPO-001, REP-004, vendor or part..."
              className="w-full pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-lg text-xs focus:outline-hidden focus:border-brand-600 shadow-2xs"
            />
          </div>

          <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
                  <tr>
                    <th className="py-2.5 px-5 font-medium">Batch</th>
                    <th className="py-2.5 px-4 font-medium">Vendor</th>
                    <th className="py-2.5 px-4 font-medium">Jobs / Units</th>
                    <th className="py-2.5 px-4 font-medium text-right">Parts</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Vendor Total</th>
                    <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {!batchesData &&
                    [0, 1].map((i) => (
                      <tr key={i}><td colSpan={7} className="px-5 py-3"><div className="h-4 bg-stone-100 rounded animate-pulse" /></td></tr>
                    ))}
                  {batchesData?.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center text-stone-400">
                        {tab === 'active' ? 'No active batches waiting on vendors.' : 'No completed or cancelled batches yet.'}
                      </td>
                    </tr>
                  )}
                  {batchesData?.map((b) => {
                    const meta = BATCH_STATUS_META[b.status] ?? BATCH_STATUS_META.requested;
                    const refCodes = [...new Set((b.items ?? []).map((i) => `${i.sourceType}:${i.sourceId}:${i.refCode}`))];
                    return (
                      <tr
                        key={b.id}
                        onClick={() => setViewingBatch(b)}
                        className="hover:bg-stone-50/80 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-5 whitespace-nowrap">
                          <span className="font-mono font-semibold text-brand-700 hover:underline block">{b.batchCode}</span>
                          <span className="text-[10.5px] text-stone-400">{formatDate(b.requestedAt)}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-medium text-stone-900 block">{b.vendorName}</span>
                          <span className="text-[10.5px] text-stone-400 tabular-nums">{b.vendorMobile}</span>
                        </td>
                        <td className="py-3 px-4 max-w-[260px]">
                          <div className="flex flex-wrap gap-1">
                            {refCodes.map((entry) => {
                              const [sType, sId, rCode] = entry.split(':');
                              return (
                                <Link
                                  key={entry}
                                  to={linkOfSource(sType, sId)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="px-1.5 py-0.5 rounded bg-stone-100 hover:bg-brand-50 text-stone-700 hover:text-brand-700 font-mono text-[10px] font-semibold"
                                >
                                  {rCode}
                                </Link>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-stone-900">{b.receivedCount}/{b.partCount}</span>
                          {b.returnedCount > 0 && (
                            <span className="block text-[10px] font-medium text-rose-600">
                              {b.returnedCount} not received
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${meta.className}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-stone-900 tabular-nums whitespace-nowrap">
                          {b.totalVendorAmount > 0 ? formatINR(b.totalVendorAmount) : '—'}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingBatch(b)}
                              className="px-2.5 py-1 rounded-md border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-[10.5px] font-semibold cursor-pointer"
                            >
                              Details
                            </button>
                            {(b.status === 'requested' || b.status === 'partial') && b.requestedCount > 0 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setReceivingBatch(b)}
                                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-semibold cursor-pointer"
                                >
                                  Receive
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCancellingBatch(b)}
                                  className="p-1 text-stone-400 hover:text-rose-600 rounded-md hover:bg-stone-100 cursor-pointer"
                                  title="Cancel batch & return unreceived parts to Pending"
                                  aria-label={`Cancel ${b.batchCode}`}
                                >
                                  <XCircle className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Returns & Exchanges */}
      {tab === 'issues' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'All', count: issueCounts.all },
                { id: 'open_exchanges', label: 'Open Exchanges', count: issueCounts.openExchanges },
                { id: 'returns', label: 'Returns', count: issueCounts.returns },
                { id: 'rejections', label: 'Rejected on Delivery', count: issueCounts.rejections },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setIssueFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    issueFilter === f.id
                      ? 'bg-stone-900 text-white'
                      : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  {f.label}
                  {f.count > 0 ? ` (${f.count})` : ''}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={issueSearch}
                onChange={(e) => setIssueSearch(e.target.value)}
                placeholder="Search batch, job, vendor, part..."
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-stone-200 rounded-lg text-xs focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>

          <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Code</th>
                    <th className="py-2.5 px-4 font-medium">Job &amp; Part</th>
                    <th className="py-2.5 px-4 font-medium">Vendor</th>
                    <th className="py-2.5 px-4 font-medium">Reason &amp; Proof</th>
                    <th className="py-2.5 px-4 font-medium text-right">Payable Impact</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {!issuesData && (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-400">Loading...</td></tr>
                  )}
                  {issuesData?.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-12 text-center text-stone-400">No returns, rejections, or exchanges yet.</td></tr>
                  )}
                  {issuesData?.map((iss) => {
                    const tMeta = PART_ISSUE_TYPE_META[iss.type] ?? PART_ISSUE_TYPE_META.return;
                    const proofUrl = partIssueProofUrl(iss.proofImage);
                    return (
                      <tr key={iss.id} className="hover:bg-stone-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-mono font-semibold text-stone-900 block">{iss.issueCode}</span>
                          <span className={`inline-flex mt-0.5 px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${tMeta.className}`}>
                            {iss.type === 'exchange' ? (iss.status === 'open' ? 'Exchange Pending' : 'Exchanged') : tMeta.label}
                          </span>
                          <span className="block text-[10px] text-stone-400 mt-0.5">{formatDate(iss.createdAt)}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono font-semibold text-brand-700">{iss.refCode}</span>
                          <span className="text-stone-400"> · {iss.batchCode}</span>
                          <p className="font-medium text-stone-900">
                            {iss.newPartName ? `${iss.partName} → ${iss.newPartName}` : iss.partName}{' '}
                            <span className="text-stone-500">× {iss.qty}</span>
                          </p>
                          <span className="text-[10.5px] text-stone-500">{iss.deviceLabel}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-medium text-stone-900 block">{iss.vendorName}</span>
                          <span className="text-[10.5px] text-stone-400 tabular-nums">{iss.vendorMobile}</span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            {proofUrl && (
                              <button
                                type="button"
                                onClick={() => setViewingProofUrl(proofUrl)}
                                className="w-9 h-9 rounded-lg border border-stone-200 overflow-hidden shrink-0 cursor-pointer hover:ring-2 hover:ring-brand-400"
                                title="View proof photo"
                              >
                                <img src={proofUrl} alt="Proof" className="w-full h-full object-cover" />
                              </button>
                            )}
                            <div className="min-w-0">
                              <span className="font-medium text-stone-800 block">{iss.reasonLabel}</span>
                              {iss.note && <span className="text-[10.5px] text-stone-500 block line-clamp-2">{iss.note}</span>}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap tabular-nums">
                          {iss.type === 'exchange' && iss.status === 'open' ? (
                            <span className="text-[11px] text-amber-700 font-medium">Pending receipt</span>
                          ) : iss.vendorDelta < 0 ? (
                            <span className="font-semibold text-emerald-700">−{formatINR(Math.abs(iss.vendorDelta))} credit</span>
                          ) : iss.vendorDelta > 0 ? (
                            <span className="font-semibold text-amber-700">+{formatINR(iss.vendorDelta)}</span>
                          ) : (
                            <span className="text-stone-400">₹0</span>
                          )}
                          {iss.billedGuardApplied && (
                            <span className="block text-[9.5px] text-stone-400">Billed job unchanged</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {iss.whatsappUrl && (
                              <a
                                href={iss.whatsappUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                title="Open WhatsApp message (no prices)"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {iss.type === 'exchange' && iss.status === 'open' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setResolvingIssue(iss)}
                                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-semibold cursor-pointer"
                                >
                                  Receive
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleConvertExchange(iss)}
                                  className="px-2 py-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10.5px] font-semibold cursor-pointer"
                                >
                                  To Return
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeJobId && (
        <WhatsAppJobOrderModal
          key={activeJobId}
          jobId={activeJobId}
          onClose={closeJobModal}
          onSaved={(_updated, opts) => {
            setReloadKey((k) => k + 1);
            if (opts?.goToQueue) {
              closeJobModal();
              setTab('pending');
            }
          }}
        />
      )}

      {receivingBatch && (
        <ReceiveBatchModal
          batch={receivingBatch}
          onClose={() => setReceivingBatch(null)}
          onSaved={(res) => {
            showSuccess(
              'Delivery recorded',
              [
                `${res.receivedCount} received (${formatINR(res.addedToVendorBalance)} added to ${res.batch.vendorName})`,
                res.returnedCount ? `${res.returnedCount} returned to Pending` : null,
                res.rejectedCount ? `${res.rejectedCount} rejected (₹0 charged)` : null,
              ]
                .filter(Boolean)
                .join(' · ')
            );
            setReceivingBatch(null);
            if (res.issues?.length) {
              setRecentRejectionIssues(res.issues);
            }
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {viewingBatch && (
        <BatchDetailModal
          batch={viewingBatch}
          onClose={() => setViewingBatch(null)}
          onCopy={copyText}
          onReceive={(b) => {
            setViewingBatch(null);
            setReceivingBatch(b);
          }}
          onOpenIssue={(target) => setIssueTarget(target)}
        />
      )}

      {issueTarget && (
        <PartReturnExchangeModal
          batch={issueTarget.batch}
          item={issueTarget.item}
          initialMode={issueTarget.mode}
          maxQty={issueTarget.maxQty}
          onClose={() => setIssueTarget(null)}
          onSaved={(res) => {
            const msg =
              res.issue.type === 'exchange'
                ? `${res.issue.issueCode} started — waiting on replacement.`
                : `${res.issue.issueCode} recorded (${formatINR(Math.abs(res.issue.vendorDelta))} credited from ${res.issue.vendorName}).`;
            showSuccess('Saved', msg);
            setIssueTarget(null);
            setViewingBatch(null);
            setTab('issues');
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {resolvingIssue && (
        <ResolveExchangeModal
          issue={resolvingIssue}
          onClose={() => setResolvingIssue(null)}
          onSaved={(res) => {
            const d = res.vendorDelta ?? 0;
            showSuccess(
              'Replacement received',
              d > 0
                ? `${res.issue.issueCode} resolved (+${formatINR(d)} added to ${res.issue.vendorName}).`
                : d < 0
                  ? `${res.issue.issueCode} resolved (−${formatINR(Math.abs(d))} credited from ${res.issue.vendorName}).`
                  : `${res.issue.issueCode} resolved (₹0 payable difference).`
            );
            setResolvingIssue(null);
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      {recentRejectionIssues.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50"
          onClick={() => setRecentRejectionIssues([])}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl border border-stone-200 shadow-xl p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-semibold text-stone-900">
              Send Rejection Message{recentRejectionIssues.length > 1 ? 's' : ''} on WhatsApp
            </h3>
            <p className="text-stone-500">No prices are included in these messages.</p>
            <div className="space-y-2">
              {recentRejectionIssues.map((iss) => (
                <div key={iss.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-rose-200 bg-rose-50/50">
                  <div className="min-w-0">
                    <p className="font-semibold text-stone-900 truncate">
                      {iss.issueCode} · {iss.partName}
                    </p>
                    <p className="text-[10.5px] text-rose-700">{iss.reasonLabel} · {iss.refCode}</p>
                  </div>
                  {iss.whatsappUrl && (
                    <a
                      href={iss.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                    </a>
                  )}
                </div>
              ))}
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setRecentRejectionIssues([])}
                className="px-4 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {viewingProofUrl && (
        <div
          className="fixed inset-0 z-[70] bg-stone-900/80 flex items-center justify-center p-4"
          onClick={() => setViewingProofUrl(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl border border-stone-200"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-100 bg-stone-50 text-xs">
              <span className="font-semibold text-stone-900">Damage / Mismatch Proof Photo</span>
              <button
                type="button"
                onClick={() => setViewingProofUrl(null)}
                className="p-1.5 rounded-full bg-stone-200/70 hover:bg-stone-300 text-stone-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-stone-100 flex items-center justify-center">
              <img src={viewingProofUrl} alt="Proof" className="max-w-full max-h-[70vh] object-contain rounded-lg bg-white" />
            </div>
          </div>
        </div>
      )}

      {cancellingBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50" onClick={() => setCancellingBatch(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-white rounded-xl border border-stone-200 shadow-xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-stone-900">Cancel {cancellingBatch.batchCode}?</h3>
            <p className="text-stone-500">
              Any parts not yet received will return to the <strong>Pending Queue</strong> so you can include them in a new WhatsApp batch.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancellingBatch(null)} className="px-3.5 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium cursor-pointer">
                Keep Batch
              </button>
              <button type="button" onClick={handleConfirmCancel} className="px-4 py-2 rounded-lg bg-rose-600 text-white font-medium cursor-pointer">
                Cancel Batch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
