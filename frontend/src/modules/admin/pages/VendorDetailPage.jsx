import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Image as ImageIcon, Lock, Save, Trash2, Upload, X } from 'lucide-react';
import { API_BASE_URL } from '../../../services/api/apiClient';
import {
  adminVendorService,
  VENDOR_CATEGORY_OPTIONS,
  VENDOR_PAYMENT_STATUS_META,
  VENDOR_PAYMENT_STATUS_OPTIONS,
  VENDOR_PAYMENT_TERM_OPTIONS,
  VENDOR_STATUS_META,
} from '../../../services/adminVendorService';
import { formatFileSize, IMAGE_ACCEPT, validateImageFile } from '../../../utils/billFile';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';

export const VendorDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();

  const [vendor, setVendor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [paymentPin, setPaymentPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [proofFile, setProofFile] = useState(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');
  const [viewingProof, setViewingProof] = useState(null);
  const proofInputRef = useRef(null);

  const [form, setForm] = useState({
    name: '',
    contactPerson: '',
    mobile: '',
    alternateMobile: '',
    email: '',
    categories: [],
    line1: '',
    line2: '',
    city: '',
    state: '',
    pincode: '',
    paymentTerms: 'immediate',
    paymentStatus: 'pending',
    currentBalance: '0',
    status: 'active',
    notes: '',
  });

  const hydrate = useCallback((v) => {
    setVendor(v);
    setForm({
      name: v.name ?? '',
      contactPerson: v.contactPerson ?? '',
      mobile: v.mobile ?? '',
      alternateMobile: v.alternateMobile ?? '',
      email: v.email ?? '',
      categories: v.categories ?? [],
      line1: v.address?.line1 ?? '',
      line2: v.address?.line2 ?? '',
      city: v.address?.city ?? '',
      state: v.address?.state ?? '',
      pincode: v.address?.pincode ?? '',
      paymentTerms: v.paymentTerms ?? 'immediate',
      paymentStatus: v.paymentStatus ?? 'pending',
      currentBalance: String(v.currentBalance ?? 0),
      status: v.status ?? 'active',
      notes: v.notes ?? '',
    });
    setPaymentPin('');
    setProofFile(null);
    setProofPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
  }, []);

  useEffect(() => {
    return () => {
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    };
  }, [proofPreviewUrl]);

  const handleProofPicked = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) {
      showError('Invalid image', problem);
      return;
    }
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setProofFile(file);
    setProofPreviewUrl(URL.createObjectURL(file));
  };

  const clearProofFile = () => {
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setProofFile(null);
    setProofPreviewUrl('');
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminVendorService.get(id);
      hydrate(data);
    } catch (err) {
      showError('Not Found', err.message || 'Vendor not found');
    } finally {
      setLoading(false);
    }
  }, [id, hydrate, showError]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleCategory = (key) => {
    setForm((f) => ({
      ...f,
      categories: f.categories.includes(key)
        ? f.categories.filter((c) => c !== key)
        : [...f.categories, key],
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const paymentStatusChanged = form.paymentStatus !== (vendor?.paymentStatus ?? 'pending');
    const needsProof =
      paymentStatusChanged &&
      (form.paymentStatus === 'partially_paid' || form.paymentStatus === 'paid');
    if (paymentStatusChanged && !/^\d{4,8}$/.test(paymentPin.trim())) {
      showError('Secret PIN Required', 'Enter the 4–8 digit admin secret PIN to update payment status.');
      return;
    }
    if (needsProof && !proofFile) {
      showError(
        'Proof Image Required',
        `Upload a payment proof image when setting status to ${
          form.paymentStatus === 'paid' ? 'Paid' : 'Partially Paid'
        }.`
      );
      return;
    }
    setSaving(true);
    try {
      let updated = await adminVendorService.update(id, {
        name: form.name.trim(),
        contactPerson: form.contactPerson.trim() || null,
        mobile: form.mobile.trim(),
        alternateMobile: form.alternateMobile.trim() || null,
        email: form.email.trim() || null,
        categories: form.categories,
        address: {
          line1: form.line1.trim() || null,
          line2: form.line2.trim() || null,
          city: form.city.trim() || null,
          state: form.state.trim() || null,
          pincode: form.pincode.trim() || null,
        },
        paymentTerms: form.paymentTerms,
        ...(paymentStatusChanged
          ? { paymentStatus: form.paymentStatus, paymentPin: paymentPin.trim() }
          : {}),
        currentBalance: Number(form.currentBalance) || 0,
        status: form.status,
        notes: form.notes.trim() || null,
      });
      if (needsProof && proofFile) {
        try {
          updated = await adminVendorService.uploadPaymentProof(id, proofFile, form.paymentStatus);
        } catch (uploadErr) {
          hydrate(updated);
          showError(
            'Proof Upload Failed',
            uploadErr.message || 'Status updated, but the proof image failed to upload. Please try again.'
          );
          return;
        }
      }
      hydrate(updated);
      showSuccess('Saved', 'Vendor details updated.');
    } catch (err) {
      showError('Error', err.message || 'Could not update vendor');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete vendor ${vendor.vendorCode} (${vendor.name})?`)) return;
    try {
      await adminVendorService.remove(id);
      showSuccess('Deleted', `${vendor.vendorCode} deleted.`);
      navigate('/admin/vendors');
    } catch (err) {
      showError('Error', err.message || 'Could not delete vendor');
    }
  };

  if (loading) return <div className="p-10 text-center text-xs text-stone-500">Loading vendor...</div>;
  if (!vendor) return <div className="p-10 text-center text-xs text-stone-500">Vendor not found.</div>;

  const sMeta = VENDOR_STATUS_META[vendor.status] ?? VENDOR_STATUS_META.active;

  return (
    <form onSubmit={handleSave} className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div className="flex items-start gap-3">
          <Link to="/admin/vendors" className="p-2 rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-stone-900 font-mono">{vendor.vendorCode}</h1>
              <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${sMeta.color}`}>{sMeta.label}</span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              {vendor.name} · Added {formatDate(vendor.createdAt)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDelete}
            className="p-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
            title="Delete vendor"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5 text-xs">
          {/* Profile */}
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-4 shadow-2xs">
            <h2 className="text-sm font-semibold text-stone-900 pb-2 border-b border-stone-100">Vendor Profile</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block font-medium text-stone-700">Vendor / Business Name *</label>
                <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
              </div>
              <div className="space-y-1.5">
                <label className="block font-medium text-stone-700">Contact Person</label>
                <input value={form.contactPerson} onChange={(e) => setForm((f) => ({ ...f, contactPerson: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block font-medium text-stone-700">Mobile *</label>
                <input required value={form.mobile} onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono" />
              </div>
              <div className="space-y-1.5">
                <label className="block font-medium text-stone-700">Alternate Mobile</label>
                <input value={form.alternateMobile} onChange={(e) => setForm((f) => ({ ...f, alternateMobile: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono" />
              </div>
              <div className="space-y-1.5">
                <label className="block font-medium text-stone-700">Email</label>
                <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block font-medium text-stone-700">Supplied Categories</label>
              <div className="flex flex-wrap gap-1.5">
                {VENDOR_CATEGORY_OPTIONS.map((cat) => {
                  const selected = form.categories.includes(cat.key);
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => toggleCategory(cat.key)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                        selected
                          ? 'bg-brand-600 border-brand-600 text-white'
                          : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="pt-3 border-t border-stone-100">
              <div className="space-y-1.5 sm:w-1/3">
                <label className="block font-medium text-stone-700">Status</label>
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white">
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
          </div>

          {/* Address */}
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-4 shadow-2xs">
            <h2 className="text-sm font-semibold text-stone-900 pb-2 border-b border-stone-100">Address</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <input value={form.line1} onChange={(e) => setForm((f) => ({ ...f, line1: e.target.value }))} placeholder="Address Line 1" className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
              <input value={form.line2} onChange={(e) => setForm((f) => ({ ...f, line2: e.target.value }))} placeholder="Area / Landmark" className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <input value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} placeholder="City" className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
              <input value={form.state} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))} placeholder="State" className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
              <input maxLength={6} value={form.pincode} onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))} placeholder="Pincode" className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono" />
            </div>
          </div>

          {/* Notes */}
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-3 shadow-2xs">
            <h2 className="text-sm font-semibold text-stone-900 pb-2 border-b border-stone-100">Internal Notes</h2>
            <textarea rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Payment reminders, dispatch terms, warranty policy..." className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
          </div>
        </div>

        {/* Right: Payment Terms & Balance */}
        <div className="space-y-5 text-xs">
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-3.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100">
              <h2 className="text-sm font-semibold text-stone-900">Payables Summary</h2>
              {(() => {
                const pMeta =
                  VENDOR_PAYMENT_STATUS_META[vendor.paymentStatus ?? 'pending'] ??
                  VENDOR_PAYMENT_STATUS_META.pending;
                return (
                  <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${pMeta.color}`}>
                    {pMeta.label}
                  </span>
                );
              })()}
            </div>
            <div className="rounded-lg bg-stone-50 border border-stone-100 p-3">
              <p className="text-[11px] text-stone-500">Current Payable Balance</p>
              <p className={`text-xl font-bold tabular-nums mt-0.5 ${Number(form.currentBalance) > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                {formatINR(Number(form.currentBalance) || 0)}
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="block font-medium text-stone-700">Payment Status</label>
              <select
                value={form.paymentStatus}
                onChange={(e) => setForm((f) => ({ ...f, paymentStatus: e.target.value }))}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
              >
                {VENDOR_PAYMENT_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            {form.paymentStatus !== (vendor.paymentStatus ?? 'pending') && (
              <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                <div className="space-y-1.5">
                  <label className="font-semibold text-amber-900 flex items-center gap-1.5" htmlFor="vendor-update-pin">
                    <Lock className="w-3.5 h-3.5 text-amber-700" />
                    Secret PIN Required
                  </label>
                  <div className="relative">
                    <input
                      id="vendor-update-pin"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={8}
                      value={paymentPin}
                      onChange={(e) => setPaymentPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      placeholder="Enter admin secret PIN"
                      className="w-full pl-3 pr-9 py-2 bg-white border border-amber-300 rounded-lg font-mono text-stone-900 focus:outline-hidden focus:border-amber-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                      aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                    >
                      {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="text-[10.5px] text-amber-800">
                    Enter the secret PIN set by Admin in Store Settings to save this payment status change.
                  </p>
                </div>

                {(form.paymentStatus === 'partially_paid' || form.paymentStatus === 'paid') && (
                  <div className="space-y-1.5 pt-2.5 border-t border-amber-200/80">
                    <label className="font-semibold text-amber-900 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-amber-700" />
                      Payment Proof Image *
                    </label>
                    <input
                      ref={proofInputRef}
                      type="file"
                      accept={IMAGE_ACCEPT}
                      aria-label="Payment proof image"
                      className="sr-only"
                      onChange={handleProofPicked}
                    />
                    {proofPreviewUrl && proofFile ? (
                      <div className="flex items-center gap-2.5 rounded-lg bg-white border border-amber-200 p-2">
                        <img
                          src={proofPreviewUrl}
                          alt="Payment proof preview"
                          className="w-12 h-12 rounded-md object-cover border border-stone-200 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-[11px] font-medium text-stone-800 truncate">{proofFile.name}</p>
                          <p className="text-[10px] text-stone-500">{formatFileSize(proofFile.size)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={clearProofFile}
                          className="p-1 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                          title="Remove selected image"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => proofInputRef.current?.click()}
                        className="w-full py-2.5 px-3 rounded-lg border border-dashed border-amber-400 bg-white hover:bg-amber-50 text-amber-900 font-medium text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Proof (JPG, PNG, WebP)</span>
                      </button>
                    )}
                    <p className="text-[10.5px] text-amber-800">
                      Attach a receipt or payment screenshot for{' '}
                      <strong>{form.paymentStatus === 'paid' ? 'Paid' : 'Partially Paid'}</strong>.
                    </p>
                  </div>
                )}
              </div>
            )}
            <div className="space-y-1.5">
              <label className="block font-medium text-stone-700">Payment Terms</label>
              <select value={form.paymentTerms} onChange={(e) => setForm((f) => ({ ...f, paymentTerms: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white">
                {VENDOR_PAYMENT_TERM_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block font-medium text-stone-700">Current Balance (₹)</label>
              <input type="number" step="0.01" value={form.currentBalance} onChange={(e) => setForm((f) => ({ ...f, currentBalance: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>

          {vendor.paymentProofs?.length > 0 && (
            <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-brand-600" />
                  Payment Proofs
                </h2>
                <span className="text-[10.5px] font-medium text-stone-500 tabular-nums">
                  {vendor.paymentProofs.length}
                </span>
              </div>
              <div className="space-y-2.5">
                {vendor.paymentProofs.map((proof) => {
                  const pMeta =
                    VENDOR_PAYMENT_STATUS_META[proof.status] ??
                    VENDOR_PAYMENT_STATUS_META.pending;
                  const url = `${API_BASE_URL}${proof.path}`;
                  return (
                    <button
                      key={proof.id}
                      type="button"
                      onClick={() => setViewingProof({ ...proof, url })}
                      className="w-full flex items-center gap-3 p-2 rounded-lg border border-stone-200 bg-stone-50/70 hover:bg-stone-100/80 text-left cursor-pointer transition-colors"
                    >
                      <img
                        src={url}
                        alt={`Payment proof (${pMeta.label})`}
                        className="w-12 h-12 rounded-md object-cover border border-stone-200 bg-white shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <span className={`inline-flex px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${pMeta.color}`}>
                          {pMeta.label}
                        </span>
                        <p className="text-[10.5px] text-stone-600 mt-1">
                          {formatDate(proof.uploadedAt)} · {formatFileSize(proof.size)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {viewingProof && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Payment proof image"
          onClick={() => setViewingProof(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-stone-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-100 bg-stone-50">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-stone-900">Payment Proof</span>
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                    (VENDOR_PAYMENT_STATUS_META[viewingProof.status] ?? VENDOR_PAYMENT_STATUS_META.pending).color
                  }`}
                >
                  {viewingProof.statusLabel}
                </span>
                <span className="text-stone-500">{formatDate(viewingProof.uploadedAt)}</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingProof(null)}
                className="p-1.5 rounded-full bg-stone-200/70 hover:bg-stone-300 text-stone-700 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-stone-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={viewingProof.url}
                alt="Payment proof"
                className="max-w-full max-h-[68vh] object-contain rounded-lg border border-stone-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
