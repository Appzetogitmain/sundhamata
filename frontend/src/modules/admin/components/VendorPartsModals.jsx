import React, { useEffect, useState } from 'react';
import { Check, MessageCircle, PackageCheck, X } from 'lucide-react';
import { adminVendorService } from '../../../services/adminVendorService';
import { formatINR } from '../../../utils/formatters';

export const PartStatusBadge = ({ source, status, vendorName }) => {
  if (source !== 'vendor' || status === 'self') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold bg-stone-100 text-stone-700 border-stone-200">
        Self Spare
      </span>
    );
  }
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold bg-amber-50 text-amber-700 border-amber-200">
        Pending Vendor
      </span>
    );
  }
  if (status === 'requested') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold bg-violet-50 text-violet-700 border-violet-200">
        Requested{vendorName ? ` · ${vendorName}` : ''}
      </span>
    );
  }
  if (status === 'received') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-200">
        Received{vendorName ? ` · ${vendorName}` : ''}
      </span>
    );
  }
  if (status === 'exchange_pending') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold bg-orange-50 text-orange-800 border-orange-200">
        Exchange Pending{vendorName ? ` · ${vendorName}` : ''}
      </span>
    );
  }
  return null;
};

/**
 * Shared modal to pick a registered vendor and send a list of pending spare parts
 * directly on WhatsApp (no prices included).
 */
export const RequestVendorPartsModal = ({
  refCode,
  deviceLabel,
  pendingParts = [],
  onClose,
  onSubmit,
}) => {
  const [vendors, setVendors] = useState([]);
  const [loadingVendors, setLoadingVendors] = useState(true);
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [selectedPartIds, setSelectedPartIds] = useState(() => pendingParts.map((p) => p.id));
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoadingVendors(true);
    adminVendorService
      .list({ status: 'active', limit: 100 })
      .then((res) => {
        const list = res.items ?? [];
        setVendors(list);
        if (list.length > 0) setSelectedVendorId(list[0].id);
      })
      .catch(() => setError('Could not load registered vendors.'))
      .finally(() => setLoadingVendors(false));
  }, []);

  const selectedVendor = vendors.find((v) => v.id === selectedVendorId) || null;
  const chosenParts = pendingParts.filter((p) => selectedPartIds.includes(p.id));

  const togglePart = (pid) => {
    setSelectedPartIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const previewLines = [
    `Hello ${selectedVendor?.contactPerson || selectedVendor?.name || 'Vendor'},`,
    '',
    `Please arrange the following spare parts for *${refCode}* (${deviceLabel}):`,
    '',
    ...chosenParts.map((p, idx) => `${idx + 1}. ${p.name} — Qty: ${p.qty || 1}`),
    ...(note.trim() ? ['', `Note: ${note.trim()}`] : []),
    '',
    'Please confirm availability and bring them to the store. Thank you!',
  ].join('\n');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!selectedVendorId) {
      setError('Please select a registered vendor.');
      return;
    }
    if (selectedPartIds.length === 0) {
      setError('Select at least one spare part to request.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onSubmit({
        vendorId: selectedVendorId,
        partIds: selectedPartIds,
        note: note.trim() || undefined,
      });
      if (res?.whatsappUrl) {
        window.open(res.whatsappUrl, '_blank', 'noopener,noreferrer');
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Could not send request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Request Spare Parts on WhatsApp</h2>
            <p className="text-xs text-stone-500">Select a registered vendor and parts (no price sent)</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Vendor picker */}
          <div className="space-y-1">
            <label className="font-medium text-stone-700">Select Registered Vendor *</label>
            {loadingVendors ? (
              <p className="text-stone-400">Loading vendors...</p>
            ) : vendors.length === 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                No active vendors found. Add a vendor under <strong>Vendors</strong> first.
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

          {/* Parts checklist */}
          <div className="space-y-1.5">
            <label className="font-medium text-stone-700">Spare Parts to Request *</label>
            <div className="space-y-1.5 rounded-lg border border-stone-200 bg-stone-50/50 p-2.5">
              {pendingParts.map((part) => {
                const checked = selectedPartIds.includes(part.id);
                return (
                  <label
                    key={part.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
                      checked ? 'bg-white border-brand-300' : 'bg-transparent border-transparent hover:bg-white/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePart(part.id)}
                        className="rounded border-stone-300 text-brand-600"
                      />
                      <span className="font-medium text-stone-900 truncate">{part.name}</span>
                    </div>
                    <span className="text-[11px] font-semibold text-stone-500 shrink-0">Qty: {part.qty || 1}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-stone-700">Optional Note</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Need original quality, urgent today"
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>

          {chosenParts.length > 0 && selectedVendor && (
            <div className="space-y-1">
              <label className="font-medium text-stone-500">WhatsApp Message Preview</label>
              <pre className="whitespace-pre-wrap rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-[11px] text-emerald-950 font-sans leading-relaxed">
                {previewLines}
              </pre>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 font-medium">
              {error}
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2 border-t border-stone-100">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedVendorId || selectedPartIds.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {submitting ? 'Preparing...' : 'Send on WhatsApp'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/**
 * Shared modal shown when a vendor brings spare parts to the store.
 * Checked parts require Vendor Cost (and optional Customer Price, defaulting to Vendor Cost).
 * Unchecked parts automatically revert to pending so they can be requested from another vendor.
 */
export const ReceiveVendorPartsModal = ({
  request,
  customerPriceLabel = 'Customer Price (₹)',
  onClose,
  onSubmit,
}) => {
  const [rows, setRows] = useState(() =>
    (request?.parts ?? []).map((p) => ({
      partId: p.partId,
      name: p.name,
      qty: p.qty || 1,
      checked: true,
      vendorCost: '',
      customerPrice: '',
    }))
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const updateRow = (partId, patch) => {
    setRows((prev) => prev.map((r) => (r.partId === partId ? { ...r, ...patch } : r)));
  };

  const checkedRows = rows.filter((r) => r.checked);
  const uncheckedCount = rows.length - checkedRows.length;
  const vendorTotal = checkedRows.reduce(
    (sum, r) => sum + (Number(r.qty) || 1) * (Number(r.vendorCost) || 0),
    0
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    for (const r of checkedRows) {
      if (r.vendorCost === '' || Number(r.vendorCost) < 0 || Number.isNaN(Number(r.vendorCost))) {
        setError(`Enter a valid Vendor Cost for "${r.name}".`);
        return;
      }
      if (
        r.customerPrice !== '' &&
        (Number(r.customerPrice) < 0 || Number.isNaN(Number(r.customerPrice)))
      ) {
        setError(`Enter a valid ${customerPriceLabel} for "${r.name}".`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const items = checkedRows.map((r) => ({
        partId: r.partId,
        vendorCost: Number(r.vendorCost) || 0,
        customerPrice: r.customerPrice !== '' ? Number(r.customerPrice) : Number(r.vendorCost) || 0,
      }));
      await onSubmit({ requestId: request.id, items });
      onClose();
    } catch (err) {
      setError(err.message || 'Could not record received parts.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Receive Parts from {request.vendorName}</h2>
            <p className="text-xs text-stone-500">
              Check the parts received and enter Vendor Cost &amp; {customerPriceLabel}. Unchecked parts go back to Pending.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          <div className="space-y-2.5">
            {rows.map((row) => (
              <div
                key={row.partId}
                className={`rounded-xl border p-3 space-y-2 transition-colors ${
                  row.checked ? 'bg-white border-emerald-200' : 'bg-stone-50 border-stone-200 opacity-75'
                }`}
              >
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={row.checked}
                      onChange={(e) => updateRow(row.partId, { checked: e.target.checked })}
                      className="rounded border-stone-300 text-emerald-600"
                    />
                    <span className="font-semibold text-stone-900 truncate">{row.name}</span>
                    <span className="text-[11px] text-stone-500 shrink-0">Qty: {row.qty}</span>
                  </div>
                  <span className={`text-[10.5px] font-semibold ${row.checked ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {row.checked ? 'Received' : 'Not received (re-request)'}
                  </span>
                </label>

                {row.checked && (
                  <div className="grid sm:grid-cols-2 gap-3 pl-6">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-stone-600">Vendor Cost / unit (₹) *</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required={row.checked}
                        value={row.vendorCost}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) => updateRow(row.partId, { vendorCost: e.target.value })}
                        placeholder="Price paid to vendor"
                        className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-stone-600">{customerPriceLabel}</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.customerPrice}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) => updateRow(row.partId, { customerPrice: e.target.value })}
                        placeholder="Blank = same as vendor cost"
                        className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-lg bg-stone-50 border border-stone-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-stone-600">Added to {request.vendorName} payable balance: </span>
              <span className="font-bold text-stone-900 tabular-nums">{formatINR(vendorTotal)}</span>
            </div>
            {uncheckedCount > 0 && (
              <span className="text-[11px] font-semibold text-amber-700">
                {uncheckedCount} unchecked part{uncheckedCount > 1 ? 's' : ''} will return to Pending
              </span>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 font-medium">
              {error}
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2 border-t border-stone-100">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {checkedRows.length > 0 ? <PackageCheck className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
              {submitting ? 'Saving...' : 'Confirm Received'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
