import { useState } from 'react';
import {
  ArrowLeftRight,
  ImagePlus,
  MessageCircle,
  PackageCheck,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  PART_ISSUE_REASON_LABELS,
  PART_ISSUE_REASON_OPTIONS,
  adminPartIssueService,
  partIssueProofUrl,
} from '../../../services/adminPartIssueService';
import { validateImageFile } from '../../../utils/billFile';
import { formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';

/**
 * Modal to log a Return or Exchange for a received batch item.
 * - Supports partial quantities.
 * - Requires damage proof photo when reason === 'damaged'.
 * - Live WhatsApp preview strictly omits all pricing.
 */
export const PartReturnExchangeModal = ({
  batch,
  item,
  initialMode = 'return', // 'return' | 'exchange'
  maxQty,
  onClose,
  onSaved,
}) => {
  const { showError } = useToast();
  const [mode, setMode] = useState(initialMode);
  const [qty, setQty] = useState(String(maxQty));
  const [reason, setReason] = useState(initialMode === 'exchange' ? 'wrong_size' : 'damaged');
  const [note, setNote] = useState('');
  const [requeue, setRequeue] = useState(true);
  const [proof, setProof] = useState(null); // { key, path }
  const [uploadingProof, setUploadingProof] = useState(false);
  const [saving, setSaving] = useState(false);

  const numericQty = Number(qty) || 0;
  const requiresProof = reason === 'damaged';
  const creditAmount = numericQty * (Number(item.vendorCost) || 0);

  const previewText = [
    `Hello ${batch.vendorContactPerson || batch.vendorName},`,
    '',
    mode === 'exchange'
      ? `We need to *exchange* the following spare part (Batch ${batch.batchCode}):`
      : `We are *returning* the following spare part (Batch ${batch.batchCode}):`,
    '',
    `*${item.refCode} — ${item.deviceLabel}*`,
    `• Part: ${item.name} — Qty: ${numericQty || 1}`,
    `• Reason: ${PART_ISSUE_REASON_LABELS[reason] ?? reason}`,
    ...(note.trim() ? [`• Note: ${note.trim()}`] : []),
    '',
    mode === 'exchange'
      ? 'Please arrange the correct replacement and confirm availability. Thank you!'
      : 'Please collect the part and update your records accordingly. Thank you!',
  ].join('\n');

  const handleUploadProof = async (file) => {
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) {
      showError('Invalid image', problem);
      return;
    }
    setUploadingProof(true);
    try {
      const uploaded = await adminPartIssueService.uploadProof(file);
      setProof(uploaded);
    } catch (err) {
      showError('Upload failed', err.message || 'Could not upload proof photo.');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!Number.isInteger(numericQty) || numericQty < 1 || numericQty > maxQty) {
      showError('Invalid quantity', `Enter a quantity between 1 and ${maxQty}.`);
      return;
    }
    if (requiresProof && !proof?.key) {
      showError('Damage photo required', 'Please upload a proof photo for damaged/broken parts.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        qty: numericQty,
        reason,
        note: note.trim() || undefined,
        ...(proof?.key ? { proofKey: proof.key } : {}),
        ...(mode === 'return' ? { requeue } : {}),
      };
      const res =
        mode === 'exchange'
          ? await adminPartIssueService.createExchange(batch.id, item.id, payload)
          : await adminPartIssueService.createReturn(batch.id, item.id, payload);

      if (res?.whatsappUrl) {
        window.open(res.whatsappUrl, '_blank', 'noopener,noreferrer');
      }
      onSaved?.(res);
    } catch (err) {
      showError('Failed', err.message || `Could not record ${mode}.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-900/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] bg-white rounded-2xl border border-stone-200 shadow-2xl flex flex-col overflow-hidden text-xs"
      >
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              {mode === 'exchange' ? 'Exchange Spare Part' : 'Return Spare Part'}
            </h2>
            <p className="text-stone-500 mt-0.5">
              <strong className="font-mono text-stone-800">{item.refCode}</strong> · {item.name} ({batch.batchCode})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-stone-100">
            <button
              type="button"
              onClick={() => setMode('return')}
              className={`py-2 px-3 rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                mode === 'return'
                  ? 'bg-white text-rose-700 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Return (Credit)
            </button>
            <button
              type="button"
              onClick={() => setMode('exchange')}
              className={`py-2 px-3 rounded-lg font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                mode === 'exchange'
                  ? 'bg-white text-orange-700 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Exchange (Replace)
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Quantity (max {maxQty}) *</label>
              <input
                type="number"
                min="1"
                max={maxQty}
                required
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600 tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label className="font-medium text-stone-700">Reason *</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
              >
                {PART_ISSUE_REASON_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Proof Photo (Required when Damaged / Broken) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="font-medium text-stone-700">
                Proof Photo {requiresProof ? <span className="text-rose-600 font-bold">* (Required for damaged)</span> : '(Optional)'}
              </label>
              {proof && (
                <button
                  type="button"
                  onClick={() => setProof(null)}
                  className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
            {proof ? (
              <div className="flex items-center gap-3 p-2 rounded-xl border border-emerald-200 bg-emerald-50/50">
                <img
                  src={partIssueProofUrl(proof)}
                  alt="Damage proof"
                  className="w-16 h-16 rounded-lg object-cover border border-stone-200 bg-white"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-emerald-800">Proof photo attached</p>
                  <label className="text-[11px] font-semibold text-brand-700 hover:underline cursor-pointer">
                    Replace photo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        handleUploadProof(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            ) : (
              <label
                className={`flex items-center justify-center gap-2 py-4 px-3 rounded-xl border-2 border-dashed cursor-pointer transition-colors ${
                  requiresProof
                    ? 'border-rose-300 bg-rose-50/40 text-rose-700 hover:border-rose-400'
                    : 'border-stone-300 bg-stone-50 text-stone-500 hover:border-brand-400'
                } ${uploadingProof ? 'opacity-60 pointer-events-none' : ''}`}
              >
                <ImagePlus className="w-4 h-4" />
                <span className="font-semibold">
                  {uploadingProof ? 'Uploading...' : 'Take Photo or Choose from Gallery'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingProof}
                  className="hidden"
                  onChange={(e) => {
                    handleUploadProof(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>

          <div className="space-y-1">
            <label className="font-medium text-stone-700">Note (Optional)</label>
            <input
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                mode === 'exchange'
                  ? 'e.g. Received 6.5" display, need 6.1"'
                  : 'e.g. Screen glass cracked inside box'
              }
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>

          {mode === 'return' && (
            <label className="flex items-start gap-2 p-2.5 rounded-lg bg-stone-50 border border-stone-200 cursor-pointer">
              <input
                type="checkbox"
                checked={requeue}
                onChange={(e) => setRequeue(e.target.checked)}
                className="mt-0.5 rounded border-stone-300 accent-emerald-600"
              />
              <span>
                <strong className="text-stone-900">Put back into Pending Queue</strong>
                <span className="block text-[10.5px] text-stone-500">
                  Uncheck if this part is no longer needed on {item.refCode}.
                </span>
              </span>
            </label>
          )}

          {/* Payable impact strip */}
          <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2.5 text-[11.5px]">
            {mode === 'return' ? (
              <span className="text-stone-700">
                Vendor payable impact:{' '}
                <strong className="text-emerald-700 tabular-nums">
                  −{formatINR(creditAmount)}
                </strong>{' '}
                credited from <strong>{batch.vendorName}</strong> immediately.
              </span>
            ) : (
              <span className="text-stone-700">
                Vendor payable stays unchanged until the replacement arrives (you enter the new cost then, and the exact price difference adjusts automatically).
              </span>
            )}
          </div>

          {/* No-price WhatsApp preview */}
          <div className="space-y-1">
            <label className="font-medium text-stone-500">WhatsApp Preview (No Prices Sent)</label>
            <pre className="whitespace-pre-wrap rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] text-emerald-950 font-sans leading-relaxed">
              {previewText}
            </pre>
          </div>

          <div className="pt-2 flex justify-end gap-2 border-t border-stone-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingProof}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white font-semibold disabled:opacity-50 cursor-pointer ${
                mode === 'exchange' ? 'bg-orange-600 hover:bg-orange-700' : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {saving
                ? 'Saving...'
                : mode === 'exchange'
                  ? 'Request Exchange on WhatsApp'
                  : 'Confirm Return & WhatsApp'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/**
 * Modal shown when the vendor delivers the replacement part for an open Exchange.
 * Shows live payable difference (+extra / -credit / ₹0).
 */
export const ResolveExchangeModal = ({ issue, onClose, onSaved }) => {
  const { showError } = useToast();
  const [newVendorCost, setNewVendorCost] = useState(String(issue.oldVendorCost ?? 0));
  const [newCustomerPrice, setNewCustomerPrice] = useState(
    issue.oldCustomerPrice != null ? String(issue.oldCustomerPrice) : ''
  );
  const [newPartName, setNewPartName] = useState(issue.partName ?? '');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const oldTotal = (Number(issue.qty) || 1) * (Number(issue.oldVendorCost) || 0);
  const newTotal = (Number(issue.qty) || 1) * (Number(newVendorCost) || 0);
  const diff = Math.round((newTotal - oldTotal) * 100) / 100;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (newVendorCost === '' || Number(newVendorCost) < 0 || Number.isNaN(Number(newVendorCost))) {
      showError('Invalid cost', 'Enter a valid new vendor cost.');
      return;
    }
    setSaving(true);
    try {
      const res = await adminPartIssueService.resolveExchange(issue.id, {
        newVendorCost: Number(newVendorCost),
        ...(newCustomerPrice !== '' ? { newCustomerPrice: Number(newCustomerPrice) } : {}),
        ...(newPartName.trim() && newPartName.trim() !== issue.partName
          ? { newPartName: newPartName.trim() }
          : {}),
        note: note.trim() || undefined,
      });
      onSaved?.(res);
    } catch (err) {
      showError('Failed', err.message || 'Could not resolve exchange.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-900/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-2xl border border-stone-200 shadow-2xl overflow-hidden text-xs"
      >
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              Receive Replacement <span className="font-mono">{issue.issueCode}</span>
            </h2>
            <p className="text-stone-500">
              {issue.refCode} · {issue.partName} × {issue.qty}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-stone-400 hover:bg-stone-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div className="rounded-lg bg-stone-50 border border-stone-200 px-3 py-2 flex justify-between">
            <span className="text-stone-500">Previous Vendor Cost</span>
            <span className="font-semibold text-stone-900 tabular-nums">
              {formatINR(issue.oldVendorCost)}/unit (Total {formatINR(oldTotal)})
            </span>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-stone-700">Replacement Part Name (Optional)</label>
            <input
              maxLength={120}
              value={newPartName}
              onChange={(e) => setNewPartName(e.target.value)}
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">New Vendor Cost (₹) *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={newVendorCost}
                onWheel={(e) => e.currentTarget.blur()}
                onChange={(e) => setNewVendorCost(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600 tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">New Customer Price (₹)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={newCustomerPrice}
                onWheel={(e) => e.currentTarget.blur()}
                onChange={(e) => setNewCustomerPrice(e.target.value)}
                placeholder="Blank = vendor cost"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600 tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-stone-700">Note (Optional)</label>
            <input
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Correct size arrived & verified"
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>

          <div
            className={`rounded-lg border px-3 py-2.5 font-medium tabular-nums ${
              diff > 0
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : diff < 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-stone-50 border-stone-200 text-stone-700'
            }`}
          >
            {diff > 0
              ? `Payable adjustment: +${formatINR(diff)} added to ${issue.vendorName}`
              : diff < 0
                ? `Payable credit: −${formatINR(Math.abs(diff))} deducted from ${issue.vendorName}`
                : 'No change in vendor payable (₹0 difference).'}
          </div>

          <div className="pt-2 flex justify-end gap-2 border-t border-stone-100">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 cursor-pointer"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Confirm Replacement'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
