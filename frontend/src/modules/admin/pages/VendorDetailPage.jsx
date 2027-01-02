import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  History,
  Image as ImageIcon,
  IndianRupee,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Phone,
  Save,
  Search,
  Smartphone,
  Trash2,
  Upload,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { API_BASE_URL } from '../../../services/api/apiClient';
import {
  adminVendorService,
  VENDOR_CATEGORY_OPTIONS,
  VENDOR_PAYMENT_MODE_OPTIONS,
  VENDOR_PAYMENT_STATUS_META,
  VENDOR_PAYMENT_STATUS_OPTIONS,
  VENDOR_PAYMENT_TERM_OPTIONS,
  VENDOR_STATUS_META,
} from '../../../services/adminVendorService';
import { formatFileSize, IMAGE_ACCEPT, validateImageFile } from '../../../utils/billFile';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';

const toLocalDateInput = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const formFromVendor = (v) => ({
  name: v?.name ?? '',
  contactPerson: v?.contactPerson ?? '',
  mobile: v?.mobile ?? '',
  alternateMobile: v?.alternateMobile ?? '',
  email: v?.email ?? '',
  categories: v?.categories ?? [],
  line1: v?.address?.line1 ?? '',
  line2: v?.address?.line2 ?? '',
  city: v?.address?.city ?? '',
  state: v?.address?.state ?? '',
  pincode: v?.address?.pincode ?? '',
  paymentTerms: v?.paymentTerms ?? 'immediate',
  paymentStatus: v?.paymentStatus ?? 'pending',
  currentBalance: String(v?.currentBalance ?? 0),
  status: v?.status ?? 'active',
  notes: v?.notes ?? '',
});

const ReadField = ({ label, value, children, className = '' }) => (
  <div className={`space-y-1 min-w-0 ${className}`}>
    <p className="text-[10.5px] font-medium uppercase tracking-wide text-stone-400">{label}</p>
    {children ?? (
      <p className={`text-[13px] font-medium break-words ${value ? 'text-stone-900' : 'text-stone-400'}`}>
        {value || '—'}
      </p>
    )}
  </div>
);

export const VendorDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();

  const [vendor, setVendor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingOverride, setSavingOverride] = useState(false);
  const [paymentPin, setPaymentPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [proofFile, setProofFile] = useState(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');
  const [viewingProof, setViewingProof] = useState(null);
  const [showRecordPayment, setShowRecordPayment] = useState(false);
  const [showManualOverride, setShowManualOverride] = useState(false);
  const [bottomTab, setBottomTab] = useState('imports');
  const [showLegacyProofs, setShowLegacyProofs] = useState(false);
  const proofInputRef = useRef(null);
  const ledgerRef = useRef(null);

  const jumpToPaymentHistory = () => {
    setBottomTab('payments');
    setTimeout(() => {
      ledgerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 20);
  };

  const [form, setForm] = useState(() => formFromVendor(null));

  const hydrate = useCallback((v) => {
    setVendor(v);
    setForm(formFromVendor(v));
    setPaymentPin('');
    setProofFile(null);
    setProofPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
  }, []);

  const handleStartEdit = () => {
    setForm((prev) => ({
      ...formFromVendor(vendor),
      // Keep any in-progress override values untouched
      paymentStatus: prev.paymentStatus,
      currentBalance: prev.currentBalance,
    }));
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setForm((prev) => ({
      ...formFromVendor(vendor),
      paymentStatus: prev.paymentStatus,
      currentBalance: prev.currentBalance,
    }));
    setIsEditing(false);
  };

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

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await adminVendorService.update(id, {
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
        status: form.status,
        notes: form.notes.trim() || null,
      });
      hydrate(updated);
      setIsEditing(false);
      showSuccess('Saved', 'Vendor profile updated.');
    } catch (err) {
      showError('Error', err.message || 'Could not update vendor');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOverride = async () => {
    const paymentStatusChanged = form.paymentStatus !== (vendor?.paymentStatus ?? 'pending');
    const balanceChanged = (Number(form.currentBalance) || 0) !== Number(vendor?.currentBalance ?? 0);
    if (!paymentStatusChanged && !balanceChanged) return;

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
    setSavingOverride(true);
    try {
      let updated = await adminVendorService.update(id, {
        ...(balanceChanged ? { currentBalance: Number(form.currentBalance) || 0 } : {}),
        ...(paymentStatusChanged
          ? { paymentStatus: form.paymentStatus, paymentPin: paymentPin.trim() }
          : {}),
      });
      if (needsProof && proofFile) {
        try {
          updated = await adminVendorService.uploadPaymentProof(id, proofFile, form.paymentStatus);
        } catch (uploadErr) {
          hydrate(updated);
          setShowManualOverride(false);
          showError(
            'Proof Upload Failed',
            uploadErr.message || 'Status updated, but the proof image failed to upload. Please try again.'
          );
          return;
        }
      }
      hydrate(updated);
      setShowManualOverride(false);
      showSuccess('Updated', 'Vendor balance / payment status updated.');
    } catch (err) {
      showError('Error', err.message || 'Could not update payable override');
    } finally {
      setSavingOverride(false);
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

  const allPayments = vendor.payments ?? [];
  const latestPayment = allPayments[0] ?? null;
  const linkedProofPaths = new Set(allPayments.map((p) => p.proofPath).filter(Boolean));
  const legacyProofs = (vendor.paymentProofs ?? []).filter((p) => !linkedProofPaths.has(p.path));

  const sMeta = VENDOR_STATUS_META[vendor.status] ?? VENDOR_STATUS_META.active;
  const vendorCategories = VENDOR_CATEGORY_OPTIONS.filter((c) => (vendor.categories ?? []).includes(c.key));
  const streetLines = [vendor.address?.line1, vendor.address?.line2].filter(Boolean).join(', ');
  const cityState = [vendor.address?.city, vendor.address?.state].filter(Boolean).join(', ');
  const cityStatePin = [cityState, vendor.address?.pincode].filter(Boolean).join(' – ');
  const hasAddress = Boolean(streetLines || cityStatePin);
  const overrideDirty =
    form.paymentStatus !== (vendor.paymentStatus ?? 'pending') ||
    (Number(form.currentBalance) || 0) !== Number(vendor.currentBalance ?? 0);

  return (
    <>
    <div className="space-y-5 max-w-6xl mx-auto">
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
          {isEditing ? (
            <>
              <button
                type="button"
                onClick={handleCancelEdit}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-stone-700 text-xs font-medium hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="submit"
                form="vendor-profile-form"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 disabled:opacity-50 cursor-pointer shadow-2xs"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleStartEdit}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-stone-800 text-xs font-semibold hover:bg-stone-50 cursor-pointer shadow-2xs"
            >
              <Pencil className="w-3.5 h-3.5 text-brand-600" />
              Edit Profile
            </button>
          )}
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

      <div className="grid lg:grid-cols-3 gap-5 lg:items-start">
        <form id="vendor-profile-form" onSubmit={handleSaveProfile} className="lg:col-span-2 space-y-5 text-xs">
          {isEditing && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50/80 text-amber-900">
              <Pencil className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <p className="text-[11.5px] font-medium">
                Edit mode active — update the vendor details below and click <strong>Save Profile</strong>. Click <strong>Cancel</strong> to discard changes.
              </p>
            </div>
          )}

          {/* Profile */}
          <div className={`bg-white rounded-xl border p-5 space-y-4 shadow-2xs ${
            isEditing ? 'border-brand-300 ring-1 ring-brand-100' : 'border-stone-200/80'
          }`}>
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100">
              <h2 className="text-sm font-semibold text-stone-900">Vendor Profile</h2>
              {isEditing ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-200 bg-amber-50 text-amber-800 text-[10px] font-semibold">
                  <Pencil className="w-2.5 h-2.5" /> Editing
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-stone-200 bg-stone-50 text-stone-500 text-[10px] font-medium">
                  <Lock className="w-2.5 h-2.5" /> View only
                </span>
              )}
            </div>

            {!isEditing ? (
              <>
                <div className="grid sm:grid-cols-2 gap-4">
                  <ReadField label="Vendor / Business Name" value={vendor.name} />
                  <ReadField label="Contact Person" value={vendor.contactPerson} />
                </div>
                <div className="grid sm:grid-cols-3 gap-4 pt-1">
                  <ReadField label="Mobile">
                    {vendor.mobile ? (
                      <a href={`tel:${vendor.mobile}`} className="inline-flex items-center gap-1.5 text-[13px] font-mono font-medium text-stone-900 hover:text-brand-700 hover:underline">
                        <Phone className="w-3 h-3 text-stone-400 shrink-0" />
                        {vendor.mobile}
                      </a>
                    ) : (
                      <span className="text-[13px] text-stone-400">—</span>
                    )}
                  </ReadField>
                  <ReadField label="Alternate Mobile">
                    {vendor.alternateMobile ? (
                      <a href={`tel:${vendor.alternateMobile}`} className="inline-flex items-center gap-1.5 text-[13px] font-mono font-medium text-stone-900 hover:text-brand-700 hover:underline">
                        <Phone className="w-3 h-3 text-stone-400 shrink-0" />
                        {vendor.alternateMobile}
                      </a>
                    ) : (
                      <span className="text-[13px] text-stone-400">—</span>
                    )}
                  </ReadField>
                  <ReadField label="Email">
                    {vendor.email ? (
                      <a href={`mailto:${vendor.email}`} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-stone-900 hover:text-brand-700 hover:underline truncate max-w-full">
                        <Mail className="w-3 h-3 text-stone-400 shrink-0" />
                        <span className="truncate">{vendor.email}</span>
                      </a>
                    ) : (
                      <span className="text-[13px] text-stone-400">—</span>
                    )}
                  </ReadField>
                </div>
                <div className="space-y-1.5 pt-1">
                  <p className="text-[10.5px] font-medium uppercase tracking-wide text-stone-400">Supplied Categories</p>
                  {vendorCategories.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {vendorCategories.map((cat) => (
                        <span
                          key={cat.key}
                          className="px-2.5 py-1 rounded-lg border border-brand-200 bg-brand-50 text-brand-800 text-[11px] font-semibold"
                        >
                          {cat.label}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-stone-400 italic">No categories selected.</p>
                  )}
                </div>
                <div className="grid sm:grid-cols-2 gap-4 pt-3 border-t border-stone-100">
                  <ReadField label="Status">
                    <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${sMeta.color}`}>
                      {sMeta.label}
                    </span>
                  </ReadField>
                  <ReadField label="Payment Terms" value={vendor.paymentTermsLabel} />
                </div>
              </>
            ) : (
              <>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block font-medium text-stone-700">Vendor / Business Name *</label>
                    <input required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-medium text-stone-700">Contact Person</label>
                    <input value={form.contactPerson} onChange={(e) => setForm((f) => ({ ...f, contactPerson: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
                  </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="block font-medium text-stone-700">Mobile *</label>
                    <input required value={form.mobile} onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono focus:outline-hidden focus:border-brand-600" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-medium text-stone-700">Alternate Mobile</label>
                    <input value={form.alternateMobile} onChange={(e) => setForm((f) => ({ ...f, alternateMobile: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono focus:outline-hidden focus:border-brand-600" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-medium text-stone-700">Email</label>
                    <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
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
                <div className="grid sm:grid-cols-2 gap-4 pt-3 border-t border-stone-100">
                  <div className="space-y-1.5">
                    <label className="block font-medium text-stone-700">Status</label>
                    <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600">
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-medium text-stone-700">Payment Terms</label>
                    <select value={form.paymentTerms} onChange={(e) => setForm((f) => ({ ...f, paymentTerms: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600">
                      {VENDOR_PAYMENT_TERM_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Address & Internal Notes side-by-side in view mode to eliminate dead vertical space */}
          <div className={isEditing ? 'space-y-5' : 'grid sm:grid-cols-2 gap-5'}>
            {/* Address */}
            <div className={`bg-white rounded-xl border p-5 space-y-3 shadow-2xs ${
              isEditing ? 'border-brand-300 ring-1 ring-brand-100' : 'border-stone-200/80'
            }`}>
              <h2 className="text-sm font-semibold text-stone-900 pb-2 border-b border-stone-100">Address</h2>
              {!isEditing ? (
                hasAddress ? (
                  <div className="flex items-start gap-2.5 text-[13px] text-stone-800">
                    <MapPin className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      {streetLines && <p className="font-medium text-stone-900">{streetLines}</p>}
                      {cityStatePin && <p className="text-stone-600">{cityStatePin}</p>}
                    </div>
                  </div>
                ) : (
                  <p className="text-stone-400 italic">No address added yet.</p>
                )
              ) : (
                <>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input value={form.line1} onChange={(e) => setForm((f) => ({ ...f, line1: e.target.value }))} placeholder="Address Line 1" className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
                    <input value={form.line2} onChange={(e) => setForm((f) => ({ ...f, line2: e.target.value }))} placeholder="Area / Landmark" className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} placeholder="City" className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
                    <input value={form.state} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))} placeholder="State" className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
                    <input maxLength={6} value={form.pincode} onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))} placeholder="Pincode" className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono focus:outline-hidden focus:border-brand-600" />
                  </div>
                </>
              )}
            </div>

            {/* Notes */}
            <div className={`bg-white rounded-xl border p-5 space-y-3 shadow-2xs ${
              isEditing ? 'border-brand-300 ring-1 ring-brand-100' : 'border-stone-200/80'
            }`}>
              <h2 className="text-sm font-semibold text-stone-900 pb-2 border-b border-stone-100">Internal Notes</h2>
              {!isEditing ? (
                vendor.notes ? (
                  <div className="rounded-lg border border-stone-100 bg-stone-50/70 px-3.5 py-2.5 text-[12.5px] text-stone-700 whitespace-pre-wrap leading-relaxed">
                    {vendor.notes}
                  </div>
                ) : (
                  <p className="text-stone-400 italic">No internal notes added.</p>
                )
              ) : (
                <textarea rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Payment reminders, dispatch terms, warranty policy..." className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
              )}
            </div>
          </div>

          {isEditing && (
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleCancelEdit}
                disabled={saving}
                className="px-4 py-2 rounded-lg border border-stone-300 bg-white text-stone-700 text-xs font-medium hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 disabled:opacity-50 cursor-pointer shadow-2xs"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          )}
        </form>

        {/* Right: Payment Console, History & Proofs */}
        <div className="space-y-5 text-xs">
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100">
              <h2 className="text-sm font-semibold text-stone-900 flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-brand-600" />
                Payables Summary
              </h2>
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

            {/* Clear Hero Balance Panel */}
            <div className={`rounded-xl border p-4 space-y-3 ${
              (vendor.currentBalance ?? 0) > 0
                ? 'bg-amber-50/50 border-amber-200/90'
                : 'bg-emerald-50/50 border-emerald-200/90'
            }`}>
              <div>
                <p className="text-[11px] font-medium text-stone-500">
                  {(vendor.currentBalance ?? 0) < 0 ? 'Vendor Credit Available' : 'Remaining Payable Balance'}
                </p>
                <p className={`text-2xl font-bold tabular-nums tracking-tight mt-0.5 ${
                  (vendor.currentBalance ?? 0) > 0 ? 'text-amber-800' : 'text-emerald-700'
                }`}>
                  {formatINR(Math.abs(vendor.currentBalance ?? 0))}
                </p>
                {(vendor.currentBalance ?? 0) < 0 && (
                  <p className="text-[10.5px] font-medium text-emerald-700 mt-0.5">
                    Credit from returned/exchanged parts — deductible from future orders.
                  </p>
                )}
                {(vendor.currentBalance ?? 0) === 0 && (
                  <p className="text-[10.5px] font-medium text-emerald-700 mt-0.5">All cleared — no pending balance due.</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-stone-200/70">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold block">Total Paid</span>
                  <span className="text-xs font-bold text-emerald-700 tabular-nums">{formatINR(vendor.totalPaid ?? 0)}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold block">Terms</span>
                  <span className="text-xs font-semibold text-stone-800">{vendor.paymentTermsLabel}</span>
                </div>
              </div>
            </div>

            {/* Compact Last Payment Strip (links straight to full Payment History tab below) */}
            <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-stone-50/70 px-3 py-2">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">Last Payment</p>
                {latestPayment ? (
                  <p className="text-[11px] font-medium text-stone-800 truncate tabular-nums">
                    <strong className="text-emerald-700">− {formatINR(latestPayment.amount)}</strong>
                    {' · '}{latestPayment.modeLabel}{' · '}{formatDate(latestPayment.paidAt)}
                  </p>
                ) : (
                  <p className="text-[11px] text-stone-400">No payments yet</p>
                )}
              </div>
              {allPayments.length > 0 && (
                <button
                  type="button"
                  onClick={jumpToPaymentHistory}
                  className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-brand-700 hover:underline shrink-0 cursor-pointer"
                >
                  History ({allPayments.length})
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Primary Record Payment Button */}
            <button
              type="button"
              disabled={(vendor.currentBalance ?? 0) <= 0}
              onClick={() => setShowRecordPayment(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <IndianRupee className="w-3.5 h-3.5" />
              {(vendor.currentBalance ?? 0) > 0 ? 'Record Payment' : 'No Balance Due'}
            </button>

            {/* Collapsible Manual Override (for opening balances / corrections) */}
            <div className="rounded-lg border border-stone-200 bg-stone-50/50 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowManualOverride((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
              >
                <span>Manual balance / status override</span>
                {showManualOverride ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
              {showManualOverride && (
                <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-stone-200/70">
                  <p className="text-[10.5px] text-stone-500">
                    Use <strong>Record Payment</strong> above to log payments with history. Use this only for opening balance adjustments.
                  </p>
                  <div className="space-y-1">
                    <label className="block font-medium text-stone-700">Set Current Balance (₹)</label>
                    <input type="number" step="0.01" value={form.currentBalance} onChange={(e) => setForm((f) => ({ ...f, currentBalance: e.target.value }))} className="w-full px-3 py-2 bg-white border border-stone-300 rounded-lg tabular-nums" />
                  </div>
                  <div className="space-y-1">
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
                              <img src={proofPreviewUrl} alt="Payment proof preview" className="w-12 h-12 rounded-md object-cover border border-stone-200 shrink-0" />
                              <div className="flex-1 min-w-0">
                                <p className="text-[11px] font-medium text-stone-800 truncate">{proofFile.name}</p>
                                <p className="text-[10px] text-stone-500">{formatFileSize(proofFile.size)}</p>
                              </div>
                              <button type="button" onClick={clearProofFile} className="p-1 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0">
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
                        </div>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveOverride}
                    disabled={savingOverride || !overrideDirty}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 text-white text-[11px] font-semibold hover:bg-stone-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Save className="w-3 h-3" />
                    {savingOverride ? 'Applying...' : 'Apply Override'}
                  </button>
                </div>
              )}
            </div>
            {/* Unlinked / Legacy Proofs tucked neatly inside Payables Summary */}
            {legacyProofs.length > 0 && (
              <div className="rounded-lg border border-stone-200 bg-stone-50/50 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowLegacyProofs((v) => !v)}
                  className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-brand-600" />
                    Other / Legacy Proofs
                    <span className="px-1.5 py-0.5 rounded bg-white border border-stone-200 text-stone-600 text-[9.5px] font-semibold tabular-nums">
                      {legacyProofs.length}
                    </span>
                  </span>
                  {showLegacyProofs ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </button>
                {showLegacyProofs && (
                  <div className="px-3 pb-3 pt-1.5 border-t border-stone-200/70 space-y-2 max-h-48 overflow-y-auto">
                    <p className="text-[10px] text-stone-400">
                      Proofs from manual overrides. Payment proofs open directly inside Payment History.
                    </p>
                    {legacyProofs.map((proof) => {
                      const pMeta =
                        VENDOR_PAYMENT_STATUS_META[proof.status] ??
                        VENDOR_PAYMENT_STATUS_META.pending;
                      const url = `${API_BASE_URL}${proof.path}`;
                      return (
                        <button
                          key={proof.id}
                          type="button"
                          onClick={() => setViewingProof({ ...proof, url })}
                          className="w-full flex items-center gap-2.5 p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-left cursor-pointer transition-colors"
                        >
                          <img
                            src={url}
                            alt={`Payment proof (${pMeta.label})`}
                            className="w-9 h-9 rounded object-cover border border-stone-200 bg-white shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <span className={`inline-flex px-1.5 py-0.5 rounded border text-[9px] font-semibold ${pMeta.color}`}>
                              {pMeta.label}
                            </span>
                            <p className="text-[10px] text-stone-500 mt-0.5">
                              {formatDate(proof.uploadedAt)} · {formatFileSize(proof.size)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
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
    </div>

    <div ref={ledgerRef} className="max-w-6xl mx-auto mt-6 scroll-mt-4">
      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        {/* Ledger Tabs */}
        <div className="px-5 pt-3 border-b border-stone-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 -mb-px">
            <button
              type="button"
              onClick={() => setBottomTab('imports')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 cursor-pointer transition-colors ${
                bottomTab === 'imports'
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Imports &amp; Supplied Parts
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('payments')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 cursor-pointer transition-colors ${
                bottomTab === 'payments'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Payment History
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                bottomTab === 'payments'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-stone-100 text-stone-600'
              }`}>
                {allPayments.length}
              </span>
            </button>
          </div>

          {bottomTab === 'imports' ? (
            <Link
              to="/admin/parts-messages"
              className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold"
            >
              <MessageCircle className="w-3.5 h-3.5" /> Part Order
            </Link>
          ) : (
            (vendor.currentBalance ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => setShowRecordPayment(true)}
                className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
              >
                <IndianRupee className="w-3.5 h-3.5" /> Record Payment
              </button>
            )
          )}
        </div>

        {bottomTab === 'imports' ? (
          <VendorImportsSection vendorId={id} />
        ) : (
          <VendorPaymentHistoryTable
            payments={allPayments}
            totalPaid={vendor.totalPaid ?? 0}
            currentBalance={vendor.currentBalance ?? 0}
            onViewProof={(proof) => setViewingProof(proof)}
          />
        )}
      </div>
    </div>

    {showRecordPayment && (
      <RecordVendorPaymentModal
        vendor={vendor}
        onClose={() => setShowRecordPayment(false)}
        onSaved={(updatedVendor, payment) => {
          hydrate(updatedVendor);
          setShowRecordPayment(false);
          showSuccess(
            'Payment Recorded',
            `Paid ${formatINR(payment.amount)}. Remaining balance: ${formatINR(updatedVendor.currentBalance)}.`
          );
        }}
      />
    )}
    </>
  );
};

const RecordVendorPaymentModal = ({ vendor, onClose, onSaved }) => {
  const { showError } = useToast();
  const balance = Number(vendor.currentBalance ?? 0);
  const half = Math.round((balance / 2) * 100) / 100;

  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('upi');
  const [paidAt, setPaidAt] = useState(() => toLocalDateInput());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const numericAmount = Number(amount);
  const validAmount = Number.isFinite(numericAmount) && numericAmount > 0 && numericAmount <= balance;
  const exceedsBalance = Number.isFinite(numericAmount) && numericAmount > balance;
  const remaining = validAmount ? Math.round((balance - numericAmount) * 100) / 100 : balance;
  const nextStatus = validAmount ? (remaining === 0 ? 'paid' : 'partially_paid') : vendor.paymentStatus;
  const nextMeta = VENDOR_PAYMENT_STATUS_META[nextStatus] ?? VENDOR_PAYMENT_STATUS_META.pending;

  const pickProof = (e) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    const problem = validateImageFile(picked);
    if (problem) {
      showError('Invalid image', problem);
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(picked);
    setPreviewUrl(URL.createObjectURL(picked));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validAmount) {
      showError('Invalid amount', exceedsBalance ? `Cannot exceed ${formatINR(balance)}.` : 'Enter an amount greater than ₹0.');
      return;
    }
    if (!/^\d{4,8}$/.test(pin.trim())) {
      showError('Secret PIN Required', 'Enter the 4–8 digit admin secret PIN to record this payment.');
      return;
    }
    setSaving(true);
    try {
      const isToday = paidAt === toLocalDateInput();
      const res = await adminVendorService.recordPayment(vendor.id, {
        amount: numericAmount,
        mode,
        ...(paidAt && !isToday ? { paidAt: `${paidAt}T12:00:00.000Z` } : {}),
        ...(reference.trim() ? { reference: reference.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        paymentPin: pin.trim(),
      });
      let updatedVendor = res.vendor;
      if (file && res.payment?.id) {
        try {
          updatedVendor = await adminVendorService.uploadPaymentProof(
            vendor.id,
            file,
            res.payment.statusAfter,
            res.payment.id
          );
        } catch (uploadErr) {
          showError('Proof upload failed', uploadErr.message || 'Payment was recorded, but proof upload failed.');
        }
      }
      onSaved(updatedVendor, res.payment);
    } catch (err) {
      showError('Payment failed', err.message || 'Could not record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 backdrop-blur-[1px] p-4" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden text-xs"
      >
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Record Vendor Payment</h2>
            <p className="text-[11px] text-stone-500">{vendor.vendorCode} · {vendor.name}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Amount Input + Quick Chips */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-stone-800" htmlFor="vendor-pay-amount">Amount Paying Now (₹) *</label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAmount(String(half))}
                  className="px-2 py-0.5 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 text-[10px] font-semibold cursor-pointer tabular-nums"
                >
                  Half ({formatINR(half)})
                </button>
                <button
                  type="button"
                  onClick={() => setAmount(String(balance))}
                  className="px-2 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-[10px] font-semibold cursor-pointer tabular-nums"
                >
                  Full ({formatINR(balance)})
                </button>
              </div>
            </div>
            <input
              id="vendor-pay-amount"
              type="number"
              min="0.01"
              max={balance}
              step="0.01"
              autoFocus
              required
              value={amount}
              onWheel={(e) => e.currentTarget.blur()}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`e.g. ${balance >= 3700 ? 3500 : Math.floor(balance)}`}
              className={`w-full px-3 py-2.5 border rounded-xl text-base font-bold tabular-nums focus:outline-hidden ${
                exceedsBalance ? 'border-rose-400 bg-rose-50/40 text-rose-800' : 'border-stone-300 focus:border-emerald-600 text-stone-900'
              }`}
            />
            {exceedsBalance && (
              <p className="text-[11px] font-medium text-rose-600">
                Amount cannot exceed remaining balance of {formatINR(balance)}.
              </p>
            )}
          </div>

          {/* Crystal-Clear Live Math Box */}
          <div className={`rounded-xl border p-3.5 space-y-2 ${
            exceedsBalance
              ? 'bg-rose-50/70 border-rose-200'
              : validAmount && remaining === 0
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-stone-50 border-stone-200'
          }`}>
            <div className="flex justify-between text-stone-600">
              <span>Current Balance</span>
              <span className="font-semibold text-stone-900 tabular-nums">{formatINR(balance)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Paying Now</span>
              <span className="font-bold tabular-nums">− {formatINR(validAmount ? numericAmount : 0)}</span>
            </div>
            <div className="pt-2 border-t border-stone-200/80 flex items-center justify-between gap-2">
              <span className="font-bold text-stone-900">Remaining Left</span>
              <div className="flex items-center gap-2">
                <span className={`text-base font-black tabular-nums ${
                  remaining === 0 ? 'text-emerald-700' : 'text-amber-800'
                }`}>
                  {formatINR(remaining)}
                </span>
                <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${nextMeta.color}`}>
                  {nextMeta.label}
                </span>
              </div>
            </div>
          </div>

          {/* Payment Mode */}
          <div className="space-y-1.5">
            <label className="font-medium text-stone-700 block">Payment Mode</label>
            <div className="grid grid-cols-3 gap-1.5">
              {VENDOR_PAYMENT_MODE_OPTIONS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMode(m.value)}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    mode === m.value
                      ? 'bg-brand-600 border-brand-600 text-white'
                      : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="font-medium text-stone-700 block">Payment Date</label>
              <input
                type="date"
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700 block">Ref / UTR (opt)</label>
              <input
                value={reference}
                maxLength={80}
                onChange={(e) => setReference(e.target.value)}
                placeholder="UPI ref / cheque #"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-stone-700 block">Note (optional)</label>
            <input
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Paid via GPay, ₹200 left for next visit"
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>

          {/* Optional Proof Image */}
          <div className="space-y-1.5">
            <label className="font-medium text-stone-700 block">Payment Proof Screenshot (optional)</label>
            <input ref={inputRef} type="file" accept={IMAGE_ACCEPT} className="sr-only" onChange={pickProof} />
            {previewUrl && file ? (
              <div className="flex items-center gap-2.5 rounded-lg border border-stone-200 bg-stone-50 p-2">
                <img src={previewUrl} alt="Proof preview" className="w-11 h-11 rounded object-cover border border-stone-200 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-medium text-stone-800 truncate">{file.name}</p>
                  <p className="text-[10px] text-stone-500">{formatFileSize(file.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (previewUrl) URL.revokeObjectURL(previewUrl);
                    setFile(null);
                    setPreviewUrl('');
                  }}
                  className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="w-full py-2 px-3 rounded-lg border border-dashed border-stone-300 bg-stone-50 hover:bg-stone-100 text-stone-600 font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" /> Attach Screenshot / Receipt
              </button>
            )}
          </div>

          {/* Admin Secret PIN */}
          <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
            <label className="font-semibold text-amber-900 flex items-center gap-1.5" htmlFor="record-pay-pin">
              <Lock className="w-3.5 h-3.5 text-amber-700" />
              Admin Secret PIN *
            </label>
            <div className="relative">
              <input
                id="record-pay-pin"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="off"
                maxLength={8}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="Enter 4–8 digit secret PIN"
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
          </div>
        </div>

        <div className="px-5 py-3 border-t border-stone-100 bg-stone-50/60 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-stone-300 bg-white text-stone-700 font-medium hover:bg-stone-50 cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !validAmount || pin.length < 4}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50 tabular-nums"
          >
            {saving ? 'Recording...' : `Confirm Payment${validAmount ? ` · ${formatINR(numericAmount)}` : ''}`}
          </button>
        </div>
      </form>
    </div>
  );
};

const IMPORT_STATUS_META = {
  received: { label: 'Received', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  partial: { label: 'Partial', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  requested: { label: 'Waiting', className: 'bg-violet-50 text-violet-700 border-violet-200' },
};

const PART_STATUS_META = {
  received: { label: 'Received', className: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
  not_received: { label: 'Not Received', className: 'bg-rose-50 text-rose-700 border-rose-200', icon: AlertTriangle },
  returned: { label: 'Returned', className: 'bg-rose-50 text-rose-700 border-rose-200', icon: AlertTriangle },
  rejected: { label: 'Rejected', className: 'bg-rose-50 text-rose-700 border-rose-200', icon: AlertTriangle },
  exchange_pending: { label: 'Exchange Pending', className: 'bg-orange-50 text-orange-800 border-orange-200', icon: Clock },
  requested: { label: 'Waiting', className: 'bg-violet-50 text-violet-700 border-violet-200', icon: Clock },
};

const VendorImportsSection = ({ vendorId }) => {
  const [sourceType, setSourceType] = useState('all');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      adminVendorService
        .getImports(vendorId, {
          sourceType,
          status,
          search: search.trim() || undefined,
          limit: 50,
        })
        .then((res) => {
          if (active) setData(res);
        })
        .catch(() => {
          if (active) setData({ items: [], summary: null });
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [vendorId, sourceType, status, search]);

  const summary = data?.summary;
  const items = data?.items ?? [];

  return (
    <>
      {/* Summary Strip */}
      {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-5 py-3.5 bg-stone-50/70 border-b border-stone-100 text-xs">
            <div>
              <p className="text-[10.5px] text-stone-500">Total Received Value</p>
              <p className="text-base font-bold text-stone-900 tabular-nums">{formatINR(summary.totalImportValue)}</p>
            </div>
            <div>
              <p className="text-[10.5px] text-stone-500">Parts Received</p>
              <p className="text-base font-bold text-emerald-700 tabular-nums">{summary.receivedPartsCount}</p>
            </div>
            <div>
              <p className="text-[10.5px] text-stone-500">Not Received / Waiting</p>
              <p className="text-base font-bold tabular-nums">
                <span className={summary.notReceivedPartsCount > 0 ? 'text-rose-700' : 'text-stone-700'}>
                  {summary.notReceivedPartsCount}
                </span>
                <span className="text-stone-400 font-normal"> / </span>
                <span className={summary.waitingPartsCount > 0 ? 'text-violet-700' : 'text-stone-700'}>
                  {summary.waitingPartsCount}
                </span>
              </p>
            </div>
            <div>
              <p className="text-[10.5px] text-stone-500">Linked Jobs / Units</p>
              <p className="text-base font-bold text-stone-900 tabular-nums">
                {summary.repairJobsCount} <span className="text-[11px] font-normal text-stone-500">REP</span>
                {' · '}
                {summary.refurbishedUnitsCount} <span className="text-[11px] font-normal text-stone-500">RFB</span>
              </p>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="px-5 py-3 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
          <div className="flex items-center gap-1">
            {[
              { id: 'all', label: 'All' },
              { id: 'repair', label: 'Repair Jobs' },
              { id: 'refurbished', label: 'Refurbished' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceType(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  sourceType === tab.id
                    ? 'bg-stone-900 border-stone-900 text-white'
                    : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search REP-009, RFB-005, WPO-001, part or customer..."
              className="w-full pl-8 pr-3 py-1.5 border border-stone-200 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-2.5 py-1.5 border border-stone-200 rounded-lg bg-white text-stone-700 cursor-pointer"
          >
            <option value="all">All statuses</option>
            <option value="received">Received</option>
            <option value="partial">Partial</option>
            <option value="requested">Waiting</option>
          </select>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
              <tr>
                <th className="py-2.5 px-4 font-medium w-6" />
                <th className="py-2.5 px-3 font-medium">Ref ID</th>
                <th className="py-2.5 px-3 font-medium">Device &amp; Customer</th>
                <th className="py-2.5 px-3 font-medium">Order Source</th>
                <th className="py-2.5 px-3 font-medium">Parts</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium text-right">Vendor Cost</th>
                <th className="py-2.5 px-4 font-medium text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {loading &&
                [0, 1].map((i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-5 py-3"><div className="h-4 bg-stone-100 rounded animate-pulse" /></td>
                  </tr>
                ))}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-stone-400">
                    No spare-part imports recorded for this vendor yet.
                  </td>
                </tr>
              )}
              {!loading &&
                items.map((rec) => {
                  const isOpen = expandedId === rec.id;
                  const sMeta = IMPORT_STATUS_META[rec.status] ?? IMPORT_STATUS_META.requested;
                  const linkTo =
                    rec.sourceType === 'repair'
                      ? `/admin/services/${rec.sourceId}`
                      : `/admin/refurbished/${rec.sourceId}`;
                  const recvCount = rec.parts.filter((p) => p.status === 'received').length;
                  const missingCount = rec.parts.filter((p) => p.status === 'not_received').length;
                  const waitCount = rec.parts.filter((p) => p.status === 'requested').length;

                  return (
                    <React.Fragment key={rec.id}>
                      <tr
                        onClick={() => setExpandedId((prev) => (prev === rec.id ? null : rec.id))}
                        className="hover:bg-stone-50/80 cursor-pointer transition-colors"
                      >
                        <td className="py-3 pl-4 pr-1 text-stone-400">
                          {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <Link
                            to={linkTo}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-100 hover:bg-brand-50 text-stone-800 hover:text-brand-700 font-mono text-[11px] font-bold"
                          >
                            {rec.sourceType === 'repair' ? (
                              <Wrench className="w-3 h-3 text-brand-600" />
                            ) : (
                              <Smartphone className="w-3 h-3 text-emerald-600" />
                            )}
                            {rec.refCode}
                          </Link>
                        </td>
                        <td className="py-3 px-3 min-w-[160px]">
                          <span className="font-medium text-stone-900 block truncate">{rec.deviceLabel}</span>
                          {rec.customerName && (
                            <span className="text-[10.5px] text-stone-500 block truncate">Customer: {rec.customerName}</span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {rec.batchCode ? (
                            <Link
                              to="/admin/parts-messages"
                              onClick={(e) => e.stopPropagation()}
                              className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-[10px] font-semibold hover:underline"
                            >
                              {rec.batchCode}
                            </Link>
                          ) : (
                            <span className="text-[10.5px] text-stone-500">Direct</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[11px] whitespace-nowrap">
                          <span className="font-semibold text-emerald-700">{recvCount} received</span>
                          {missingCount > 0 && (
                            <span className="text-rose-600 font-semibold"> · {missingCount} not received</span>
                          )}
                          {waitCount > 0 && (
                            <span className="text-violet-700 font-semibold"> · {waitCount} waiting</span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${sMeta.className}`}>
                            {sMeta.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-stone-900 tabular-nums whitespace-nowrap">
                          {rec.totalVendorAmount > 0 ? formatINR(rec.totalVendorAmount) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right text-stone-500 whitespace-nowrap">
                          {formatDate(rec.requestedAt)}
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-stone-50/70">
                          <td colSpan={8} className="px-6 py-3">
                            <div className="space-y-1.5">
                              {rec.parts.map((part) => {
                                const pMeta = PART_STATUS_META[part.status] ?? PART_STATUS_META.requested;
                                const PIcon = pMeta.icon;
                                return (
                                  <div
                                    key={part.partId}
                                    className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-lg border border-stone-200 px-3 py-2"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-semibold text-stone-900">{part.name}</span>
                                      <span className="text-stone-500 ml-2">Qty: {part.qty}</span>
                                      {part.status === 'received' && (
                                        <span className="block text-[10.5px] text-stone-500 tabular-nums">
                                          Vendor Cost: <strong className="text-stone-800">{formatINR(part.vendorCost)}/unit</strong> (Total {formatINR(part.vendorAmount)})
                                          {' · '}Customer/Refurb Price: <strong className="text-stone-800">{formatINR(part.customerPrice)}/unit</strong>
                                        </span>
                                      )}
                                      {part.status === 'not_received' && (
                                        <span className="block text-[10.5px] text-rose-600">
                                          Not supplied in this order — not added to vendor balance.
                                        </span>
                                      )}
                                    </div>
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${pMeta.className}`}>
                                      <PIcon className="w-3 h-3" /> {pMeta.label}
                                    </span>
                                  </div>
                                );
                              })}
                              {rec.note && (
                                <p className="text-[11px] text-stone-500 italic pt-1">Note: “{rec.note}”</p>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
            </tbody>
          </table>
        </div>
    </>
  );
};

const PAYMENTS_PAGE_SIZE = 10;

const VendorPaymentHistoryTable = ({ payments, totalPaid, currentBalance, onViewProof }) => {
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [proofOnly, setProofOnly] = useState(false);
  const [page, setPage] = useState(1);

  const proofCount = useMemo(() => payments.filter((p) => Boolean(p.proofPath)).length, [payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    return payments.filter((p) => {
      if (modeFilter !== 'all' && p.mode !== modeFilter) return false;
      if (proofOnly && !p.proofPath) return false;

      if (dateFilter !== 'all') {
        const ts = new Date(p.paidAt || 0).getTime();
        if (dateFilter === 'today' && ts < startOfToday) return false;
        if (dateFilter === '7d' && ts < startOfToday - 6 * 86_400_000) return false;
        if (dateFilter === '30d' && ts < startOfToday - 29 * 86_400_000) return false;
        if (dateFilter === 'month' && ts < startOfMonth) return false;
      }

      if (q) {
        const hay = [p.reference, p.note, p.modeLabel, p.recordedByName, p.statusAfterLabel]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payments, search, modeFilter, dateFilter, proofOnly]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAYMENTS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAYMENTS_PAGE_SIZE;
  const pageRows = filtered.slice(pageStart, pageStart + PAYMENTS_PAGE_SIZE);
  const filteredSum = useMemo(
    () => Math.round(filtered.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) * 100) / 100,
    [filtered]
  );

  const hasFilters = Boolean(search.trim()) || modeFilter !== 'all' || dateFilter !== 'all' || proofOnly;

  return (
    <>
      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-5 py-3.5 bg-stone-50/70 border-b border-stone-100 text-xs">
        <div>
          <p className="text-[10.5px] text-stone-500">Total Paid</p>
          <p className="text-base font-bold text-emerald-700 tabular-nums">{formatINR(totalPaid)}</p>
        </div>
        <div>
          <p className="text-[10.5px] text-stone-500">
            {currentBalance < 0 ? 'Vendor Credit' : 'Remaining Balance'}
          </p>
          <p className={`text-base font-bold tabular-nums ${currentBalance > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>
            {formatINR(Math.abs(currentBalance))}
          </p>
        </div>
        <div>
          <p className="text-[10.5px] text-stone-500">Total Payments</p>
          <p className="text-base font-bold text-stone-900 tabular-nums">{payments.length}</p>
        </div>
        <div>
          <p className="text-[10.5px] text-stone-500">With Proof Attached</p>
          <p className="text-base font-bold text-stone-900 tabular-nums">{proofCount}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="px-5 py-3 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search UTR/ref, note, mode, or admin..."
            className="w-full pl-8 pr-3 py-1.5 border border-stone-200 rounded-lg focus:outline-hidden focus:border-emerald-600"
          />
        </div>
        <select
          value={modeFilter}
          onChange={(e) => {
            setModeFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 border border-stone-200 rounded-lg bg-white text-stone-700 cursor-pointer"
        >
          <option value="all">All modes</option>
          {VENDOR_PAYMENT_MODE_OPTIONS.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
        <select
          value={dateFilter}
          onChange={(e) => {
            setDateFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 border border-stone-200 rounded-lg bg-white text-stone-700 cursor-pointer"
        >
          <option value="all">All dates</option>
          <option value="today">Today</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="month">This month</option>
        </select>
        <button
          type="button"
          onClick={() => {
            setProofOnly((v) => !v);
            setPage(1);
          }}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
            proofOnly
              ? 'bg-emerald-600 border-emerald-600 text-white'
              : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5" /> With Proof
        </button>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setModeFilter('all');
              setDateFilter('all');
              setProofOnly(false);
              setPage(1);
            }}
            className="px-2 py-1.5 text-[11px] font-medium text-stone-500 hover:text-stone-900 cursor-pointer whitespace-nowrap"
          >
            Clear
          </button>
        )}
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
            <tr>
              <th className="py-2.5 px-4 font-medium">Date</th>
              <th className="py-2.5 px-3 font-medium text-right">Amount Paid</th>
              <th className="py-2.5 px-3 font-medium">Mode</th>
              <th className="py-2.5 px-3 font-medium">Balance (Before → After)</th>
              <th className="py-2.5 px-3 font-medium">Status</th>
              <th className="py-2.5 px-3 font-medium">Ref / Note</th>
              <th className="py-2.5 px-3 font-medium">Recorded By</th>
              <th className="py-2.5 px-4 font-medium text-right">Proof</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-5 py-10 text-center text-stone-400">
                  {payments.length === 0
                    ? 'No payments recorded for this vendor yet.'
                    : 'No payments match your filters.'}
                </td>
              </tr>
            ) : (
              pageRows.map((pay) => {
                const pMeta = VENDOR_PAYMENT_STATUS_META[pay.statusAfter] ?? VENDOR_PAYMENT_STATUS_META.partially_paid;
                const proofUrl = pay.proofPath ? `${API_BASE_URL}${pay.proofPath}` : null;
                return (
                  <tr key={pay.id} className="hover:bg-stone-50/70 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap text-stone-700 font-medium">
                      {formatDate(pay.paidAt)}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                      − {formatINR(pay.amount)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md bg-stone-100 border border-stone-200 text-[10.5px] font-semibold text-stone-700">
                        {pay.modeLabel}
                      </span>
                    </td>
                    <td className="py-3 px-3 tabular-nums whitespace-nowrap text-stone-600">
                      {formatINR(pay.previousBalance)} →{' '}
                      <strong className={pay.newBalance > 0 ? 'text-amber-800' : 'text-emerald-700'}>
                        {formatINR(pay.newBalance)} left
                      </strong>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${pMeta.color}`}>
                        {pMeta.label}
                      </span>
                    </td>
                    <td className="py-3 px-3 max-w-[240px]">
                      {pay.reference || pay.note ? (
                        <div className="space-y-0.5">
                          {pay.reference && (
                            <p className="font-mono text-[10.5px] font-semibold text-stone-800 truncate">
                              Ref: {pay.reference}
                            </p>
                          )}
                          {pay.note && <p className="text-[11px] text-stone-500 truncate">{pay.note}</p>}
                        </div>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-stone-600 whitespace-nowrap">
                      {pay.recordedByName || '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {proofUrl ? (
                        <button
                          type="button"
                          onClick={() => onViewProof({
                            url: proofUrl,
                            status: pay.statusAfter,
                            statusLabel: pay.statusAfterLabel,
                            uploadedAt: pay.paidAt,
                          })}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-[10.5px] font-semibold cursor-pointer"
                        >
                          <ImageIcon className="w-3 h-3" /> View
                        </button>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {filtered.length > 0 && (
        <div className="px-5 py-3 border-t border-stone-100 bg-stone-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-stone-600">
          <p className="tabular-nums">
            Showing <strong>{pageStart + 1}–{Math.min(pageStart + PAYMENTS_PAGE_SIZE, filtered.length)}</strong> of <strong>{filtered.length}</strong>
            {hasFilters && (
              <span className="ml-2 text-emerald-700 font-semibold">
                · Filtered Total: {formatINR(filteredSum)}
              </span>
            )}
          </p>
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-medium"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <span className="px-2 font-semibold text-stone-800 tabular-nums">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-medium"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
};
