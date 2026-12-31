import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ChevronUp, ClipboardCheck, ImagePlus, IndianRupee, Plus, Receipt, Search, Smartphone, Trash2, UserPlus, X } from 'lucide-react';
import {
  adminRefurbishedService,
  GRADE_META,
  PAYOUT_MODE_LABELS,
  REFURBISHED_IMAGE_ACCEPT,
  REFURBISHED_IMAGE_MAX_BYTES,
  REFURBISHED_IMAGE_SLOTS,
  REFURBISHED_STATUS_META,
  SOURCE_LABELS,
} from '../../../services/adminRefurbishedService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';
import { AccessoriesPicker } from '../components/AccessoriesPicker';
import { VariantAutocomplete } from '../components/VariantAutocomplete';
import { BrandAutocomplete, ModelAutocomplete } from '../components/BrandModelAutocomplete';
import { customerService } from '../../../services/customerService';

const capitalizeFirst = (value = '') =>
  value.length > 0 ? value.charAt(0).toUpperCase() + value.slice(1) : value;

const toTenDigits = (raw = '') => String(raw).replace(/\D/g, '').slice(-10);

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'in_stock', label: 'In Stock' },
  { id: 'qc_pending', label: 'QC Pending' },
  { id: 'refurbishing', label: 'Refurbishing' },
  { id: 'sold', label: 'Sold' },
];

const EMPTY_FORM = {
  brand: '',
  model: '',
  variant: '',
  color: '',
  imei: '',
  grade: 'B',
  batteryHealth: '',
  warrantyMonths: '3',
  conditionNotes: '',
  accessories: '',
  sourceType: 'customer_buyback',
  payoutMode: '',
  sellerName: '',
  sellerMobile: '',
  buyInPrice: '',
  sellingPrice: '',
  status: 'qc_pending',
  notes: '',
};

const AddRefurbishedModal = ({ onClose, onCreated }) => {
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sellerResults, setSellerResults] = useState([]);
  const [sellerOpen, setSellerOpen] = useState(false);
  const [selectedSeller, setSelectedSeller] = useState(null);
  const [createNewSeller, setCreateNewSeller] = useState(false);
  const [creatingSeller, setCreatingSeller] = useState(false);
  const [mobileMatch, setMobileMatch] = useState(null);
  const [images, setImages] = useState({ front: null, back: null, extra: null });
  const [previews, setPreviews] = useState({ front: null, back: null, extra: null });
  const previewsRef = useRef(previews);
  previewsRef.current = previews;

  useEffect(() => () => {
    Object.values(previewsRef.current).forEach((url) => {
      if (url) URL.revokeObjectURL(url);
    });
  }, []);

  const handleImagePick = (slot, file) => {
    if (!file) return;
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      setError('Upload a JPG, PNG, WebP or GIF image.');
      return;
    }
    if (file.size > REFURBISHED_IMAGE_MAX_BYTES) {
      setError('Each image must be 5 MB or smaller.');
      return;
    }
    setError('');
    setPreviews((prev) => {
      if (prev[slot]) URL.revokeObjectURL(prev[slot]);
      return { ...prev, [slot]: URL.createObjectURL(file) };
    });
    setImages((prev) => ({ ...prev, [slot]: file }));
  };

  const handleImageRemove = (slot) => {
    setPreviews((prev) => {
      if (prev[slot]) URL.revokeObjectURL(prev[slot]);
      return { ...prev, [slot]: null };
    });
    setImages((prev) => ({ ...prev, [slot]: null }));
  };

  useEffect(() => {
    const digits = toTenDigits(form.sellerMobile);
    if (!createNewSeller || selectedSeller || digits.length !== 10) {
      setMobileMatch(null);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const results = await customerService.searchCustomers(digits);
        if (!active) return;
        const exact = (results ?? []).find((c) => toTenDigits(c.mobile || c.phone) === digits) || null;
        setMobileMatch(exact);
      } catch {
        if (active) setMobileMatch(null);
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form.sellerMobile, createNewSeller, selectedSeller]);

  useEffect(() => {
    const q = form.sellerName.trim();
    if (!sellerOpen || selectedSeller || q.length < 2) {
      setSellerResults([]);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const results = await customerService.searchCustomers(q);
        setSellerResults(results ?? []);
      } catch {
        setSellerResults([]);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [form.sellerName, sellerOpen, selectedSeller]);

  const handleCreateSellerNow = async () => {
    const name = capitalizeFirst(form.sellerName.trim());
    const digits = toTenDigits(form.sellerMobile);
    if (!name) {
      setError('Enter a seller name to create customer');
      return;
    }
    if (digits.length !== 10) {
      setError('Enter a valid 10-digit Seller Mobile to create customer');
      return;
    }
    if (mobileMatch) {
      setError(`This mobile number is already registered to ${mobileMatch.name}. Click "Use existing" to link them.`);
      return;
    }
    setError('');
    setCreatingSeller(true);
    try {
      const matches = await customerService.searchCustomers(digits);
      const exact = (matches ?? []).find((c) => toTenDigits(c.mobile || c.phone) === digits);
      if (exact) {
        setMobileMatch(exact);
        setError(`This mobile number is already registered to ${exact.name}. Click "Use existing" to link them.`);
        return;
      }
      const created = await customerService.createCustomer({
        name,
        mobile: `+91${digits}`,
        interest: 'Mobile',
      });
      setForm((f) => ({
        ...f,
        sellerName: created.name,
        sellerMobile: toTenDigits(created.mobile || created.phone),
      }));
      setSelectedSeller(created);
      setCreateNewSeller(false);
      setSellerOpen(false);
      showSuccess('Customer Added', `${created.name} saved to customers.`);
    } catch (err) {
      setError(err.message || 'Could not create customer');
    } finally {
      setCreatingSeller(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!images.front || !images.back) {
      const missing = [
        !images.front ? 'Front Side' : null,
        !images.back ? 'Back Side' : null,
      ].filter(Boolean);
      setError(`Please upload the required phone photo(s): ${missing.join(' and ')}.`);
      return;
    }
    setSaving(true);
    try {
      let finalSellerName = form.sellerName.trim();
      let finalSellerMobile = form.sellerMobile.trim();

      // If the admin clicked "Add customer" in Seller Name and hasn't pressed Create yet,
      // create the customer automatically before saving the refurbished unit.
      if (createNewSeller && !selectedSeller && finalSellerName) {
        const digits = toTenDigits(finalSellerMobile);
        if (digits.length !== 10) {
          throw new Error('Enter a valid 10-digit Seller Mobile to create the new customer');
        }
        const matches = await customerService.searchCustomers(digits);
        const exact = (matches ?? []).find((c) => toTenDigits(c.mobile || c.phone) === digits);
        if (exact) {
          setMobileMatch(exact);
          throw new Error(`Mobile number +91${digits} is already registered to ${exact.name}. Use a unique number or link the existing customer.`);
        }
        const createdCustomer = await customerService.createCustomer({
          name: capitalizeFirst(finalSellerName),
          mobile: `+91${digits}`,
          interest: 'Mobile',
        });
        finalSellerName = createdCustomer.name;
        finalSellerMobile = toTenDigits(createdCustomer.mobile || createdCustomer.phone);
      }

      const payload = {
        brand: form.brand.trim(),
        model: form.model.trim(),
        ...(form.variant.trim() ? { variant: form.variant.trim() } : {}),
        ...(form.color.trim() ? { color: form.color.trim() } : {}),
        imei: form.imei.replace(/[\s-]/g, ''),
        grade: form.grade,
        batteryHealth: form.batteryHealth !== '' ? Number(form.batteryHealth) : null,
        warrantyMonths: Number(form.warrantyMonths) || 0,
        ...(form.conditionNotes.trim() ? { conditionNotes: form.conditionNotes.trim() } : {}),
        accessories: form.accessories
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
        source: {
          type: form.sourceType,
          ...(form.sourceType === 'customer_buyback' && form.payoutMode ? { payoutMode: form.payoutMode } : {}),
          ...(finalSellerName ? { sellerName: finalSellerName } : {}),
          ...(finalSellerMobile ? { sellerMobile: finalSellerMobile } : {}),
        },
        pricing: {
          buyInPrice: Number(form.buyInPrice) || 0,
          sellingPrice: Number(form.sellingPrice) || 0,
        },
        status: form.status,
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      };
      const created = await adminRefurbishedService.create(payload);
      const toUpload = REFURBISHED_IMAGE_SLOTS.filter((slot) => Boolean(images[slot.key]));
      const results = await Promise.allSettled(
        toUpload.map((slot) => adminRefurbishedService.uploadImage(created.id, slot.key, images[slot.key]))
      );
      const failed = results
        .map((r, idx) => (r.status === 'rejected' ? toUpload[idx].label : null))
        .filter(Boolean);
      if (failed.length > 0) {
        showError('Photo Upload Issue', `${created.unitCode} was added, but could not upload: ${failed.join(', ')}. You can upload them on the details page.`);
      } else {
        showSuccess('Unit Added', `${created.unitCode} added to Refurbished Phones.`);
      }
      onCreated(created);
    } catch (err) {
      const msg = err.message || 'Could not add refurbished phone';
      setError(msg);
      showError('Error', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Add Refurbished Phone</h2>
            <p className="text-xs text-stone-500">Record a pre-owned device with unique IMEI, grade & buy-in price</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-4 overflow-y-auto text-xs">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Brand *</label>
              <BrandAutocomplete
                category="mobile"
                required
                maxLength={40}
                value={form.brand}
                onChange={(brand) => setForm((f) => ({ ...f, brand }))}
                placeholder="e.g. Motorola, Apple, Samsung"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Model *</label>
              <ModelAutocomplete
                category="mobile"
                brand={form.brand}
                required
                maxLength={80}
                value={form.model}
                onChange={(model) => setForm((f) => ({ ...f, model }))}
                placeholder="e.g. G45, iPhone 13"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Variant (RAM/ROM)</label>
              <VariantAutocomplete
                value={form.variant}
                onChange={(variant) => setForm((f) => ({ ...f, variant }))}
                placeholder="e.g. 8GB/128GB"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">IMEI (15 digits) *</label>
              <input required value={form.imei} onChange={(e) => setForm((f) => ({ ...f, imei: e.target.value }))} placeholder="356789012345678" className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono focus:outline-hidden focus:border-brand-600" />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Color</label>
              <input value={form.color} onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))} placeholder="e.g. Midnight" className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Condition Grade</label>
              <select value={form.grade} onChange={(e) => setForm((f) => ({ ...f, grade: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600">
                <option value="A">Grade A (Like New)</option>
                <option value="B">Grade B (Good)</option>
                <option value="C">Grade C (Fair)</option>
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Battery Health (%)</label>
              <input type="number" min="0" max="100" value={form.batteryHealth} onChange={(e) => setForm((f) => ({ ...f, batteryHealth: e.target.value }))} placeholder="e.g. 88" className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Store Warranty (Months)</label>
              <input type="number" min="0" max="60" value={form.warrantyMonths} onChange={(e) => setForm((f) => ({ ...f, warrantyMonths: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Initial Status</label>
              <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600">
                <option value="qc_pending">QC Pending</option>
                <option value="refurbishing">Refurbishing</option>
              </select>
              <p className="text-[10px] text-stone-400">Pass all 8 QC checks after adding to mark In Stock.</p>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Buy-in Source</label>
              <select value={form.sourceType} onChange={(e) => setForm((f) => ({ ...f, sourceType: e.target.value }))} className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600">
                {Object.entries(SOURCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700 flex items-center justify-between">
                <span>Seller Name</span>
                {selectedSeller && (
                  <span className="text-[10px] font-semibold text-emerald-700">Linked</span>
                )}
                {createNewSeller && !selectedSeller && (
                  <span className="text-[10px] font-semibold text-brand-700">New customer</span>
                )}
              </label>
              <div className="relative">
                <input
                  value={form.sellerName}
                  onFocus={() => setSellerOpen(true)}
                  onBlur={() => setTimeout(() => setSellerOpen(false), 150)}
                  onChange={(e) => {
                    const val = createNewSeller ? capitalizeFirst(e.target.value) : e.target.value;
                    setSelectedSeller(null);
                    setSellerOpen(true);
                    setForm((f) => ({ ...f, sellerName: val }));
                  }}
                  placeholder="Search customer / Dealer"
                  autoComplete="off"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                />
                {sellerOpen && !selectedSeller && form.sellerName.trim().length >= 2 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-stone-200 rounded-lg shadow-lg z-30 max-h-48 overflow-y-auto divide-y divide-stone-100">
                    {sellerResults.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setSelectedSeller(c);
                          setCreateNewSeller(false);
                          setSellerOpen(false);
                          setForm((f) => ({
                            ...f,
                            sellerName: c.name,
                            sellerMobile: toTenDigits(c.mobile || c.phone),
                          }));
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-stone-50 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="font-medium text-stone-900 truncate">{c.name}</span>
                        <span className="text-[10.5px] text-stone-500 shrink-0 tabular-nums">
                          {c.phone || c.mobile}
                        </span>
                      </button>
                    ))}
                    {!sellerResults.some(
                      (c) => (c.name || '').trim().toLowerCase() === form.sellerName.trim().toLowerCase()
                    ) && (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setCreateNewSeller(true);
                          setSellerOpen(false);
                          setForm((f) => ({ ...f, sellerName: capitalizeFirst(f.sellerName.trim()) }));
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-brand-50/70 flex items-center gap-2 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                        <span className="text-stone-900 font-medium truncate">
                          Add customer &ldquo;{capitalizeFirst(form.sellerName.trim())}&rdquo;
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700 flex items-center justify-between">
                <span>Seller Mobile{createNewSeller && !selectedSeller ? ' *' : ''}</span>
                {createNewSeller && !selectedSeller && (
                  <button
                    type="button"
                    disabled={creatingSeller}
                    onClick={handleCreateSellerNow}
                    className="text-[10.5px] font-semibold text-brand-700 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {creatingSeller ? 'Creating...' : 'Save Customer'}
                  </button>
                )}
              </label>
              <input
                value={form.sellerMobile}
                onChange={(e) => {
                  setMobileMatch(null);
                  setForm((f) => ({ ...f, sellerMobile: e.target.value }));
                }}
                placeholder="9876543210"
                className={`w-full px-3 py-2 border rounded-lg focus:outline-hidden ${
                  mobileMatch ? 'border-amber-400 focus:border-amber-500' : 'border-stone-300 focus:border-brand-600'
                }`}
              />
              {createNewSeller && !selectedSeller && mobileMatch && (
                <p className="text-[10.5px] text-amber-700 flex items-center justify-between gap-2">
                  <span>Registered to {mobileMatch.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSeller(mobileMatch);
                      setCreateNewSeller(false);
                      setMobileMatch(null);
                      setError('');
                      setForm((f) => ({
                        ...f,
                        sellerName: mobileMatch.name,
                        sellerMobile: toTenDigits(mobileMatch.mobile || mobileMatch.phone),
                      }));
                    }}
                    className="font-semibold text-brand-700 hover:underline shrink-0 cursor-pointer"
                  >
                    Use existing
                  </button>
                </p>
              )}
            </div>

            {form.sourceType === 'customer_buyback' && (
              <div className="sm:col-span-3 flex flex-wrap items-center gap-2">
                <label className="font-medium text-stone-600 text-[11px]">Buyback Payout Mode (optional):</label>
                <select
                  value={form.payoutMode}
                  onChange={(e) => setForm((f) => ({ ...f, payoutMode: e.target.value }))}
                  className="px-3 py-1.5 border border-stone-300 rounded-lg bg-white text-[11px] focus:outline-hidden focus:border-brand-600"
                >
                  <option value="">Not specified</option>
                  {Object.entries(PAYOUT_MODE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
            )}

            {form.sourceType === 'exchange' && (
              <div className="sm:col-span-3 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-[11px] text-indigo-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Taking an old phone against a new sale? Use <strong>Add Sale → Exchange Old Phone</strong> so the credit &amp; invoice link automatically.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('/admin/purchases/new');
                  }}
                  className="font-semibold text-indigo-700 hover:underline shrink-0 cursor-pointer"
                >
                  Open Add Sale →
                </button>
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-stone-100">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Buy-in Price (₹) *</label>
              <input required type="number" min="0" step="0.01" value={form.buyInPrice} onChange={(e) => setForm((f) => ({ ...f, buyInPrice: e.target.value }))} placeholder="0" className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Target Selling Price (₹)</label>
              <input type="number" min="0" step="0.01" value={form.sellingPrice} onChange={(e) => setForm((f) => ({ ...f, sellingPrice: e.target.value }))} placeholder="0" className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Condition Notes</label>
              <input value={form.conditionNotes} onChange={(e) => setForm((f) => ({ ...f, conditionNotes: e.target.value }))} placeholder="Minor scratch on frame..." className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600" />
            </div>
            <AccessoriesPicker
              label="Accessories"
              value={form.accessories}
              onChange={(val) => setForm((f) => ({ ...f, accessories: val }))}
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-stone-100">
            <div className="flex items-center justify-between gap-2">
              <div>
                <label className="font-medium text-stone-700">Phone Photos *</label>
                <p className="text-[11px] text-stone-500">Front & Back are mandatory. Third photo is optional (JPG, PNG, WebP, GIF · max 5 MB each).</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {REFURBISHED_IMAGE_SLOTS.map((slot) => {
                const preview = previews[slot.key];
                const inputId = `refurb-upload-${slot.key}`;
                return (
                  <div
                    key={slot.key}
                    className={`rounded-xl border border-dashed p-2.5 flex flex-col gap-2 transition-colors ${
                      preview
                        ? 'border-emerald-300 bg-emerald-50/30'
                        : slot.required
                        ? 'border-stone-300 bg-stone-50/60 hover:border-brand-500'
                        : 'border-stone-200 bg-stone-50/40 hover:border-stone-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-medium text-stone-800 truncate">
                        {slot.label}
                        {slot.required ? (
                          <span className="text-rose-600 ml-0.5">*</span>
                        ) : (
                          <span className="text-stone-400 font-normal ml-1">(Optional)</span>
                        )}
                      </span>
                      {preview && (
                        <button
                          type="button"
                          onClick={() => handleImageRemove(slot.key)}
                          className="p-1 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title={`Remove ${slot.label} photo`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <input
                      id={inputId}
                      type="file"
                      accept={REFURBISHED_IMAGE_ACCEPT}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        handleImagePick(slot.key, file);
                      }}
                    />

                    {preview ? (
                      <label htmlFor={inputId} className="relative group block h-28 rounded-lg overflow-hidden border border-stone-200 bg-white cursor-pointer">
                        <img src={preview} alt={slot.label} className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-stone-900/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <span className="px-2 py-1 rounded-md bg-white text-stone-900 text-[10.5px] font-semibold">Replace</span>
                        </div>
                      </label>
                    ) : (
                      <label
                        htmlFor={inputId}
                        className="h-28 rounded-lg border border-stone-200 bg-white flex flex-col items-center justify-center gap-1 text-center px-2 cursor-pointer hover:bg-stone-50"
                      >
                        <ImagePlus className="w-5 h-5 text-stone-400" />
                        <span className="text-[11px] font-medium text-stone-700">Click to upload</span>
                        <span className="text-[10px] text-stone-400 leading-tight">{slot.hint}</span>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 font-medium">
              {error}
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2 border-t border-stone-100">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-50 cursor-pointer">
              {saving ? 'Adding...' : 'Add Phone'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const RefurbishedPage = () => {
  const navigate = useNavigate();
  const { showError } = useToast();
  const [status, setStatus] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [sourceCounts, setSourceCounts] = useState({});
  const [summary, setSummary] = useState({ stockValue: 0, soldThisMonth: 0, profitThisMonth: 0, buybackTotal: 0, exchangeCreditTotal: 0 });
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [expandedId, setExpandedId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminRefurbishedService.list({
        status,
        source: sourceFilter,
        search: search.trim() || undefined,
        limit: 50,
      });
      setItems(data.items ?? []);
      setCounts(data.counts ?? {});
      setSourceCounts(data.sourceCounts ?? {});
      setSummary(data.summary ?? { stockValue: 0, soldThisMonth: 0, profitThisMonth: 0, buybackTotal: 0, exchangeCreditTotal: 0 });
    } catch (err) {
      showError('Error', err.message || 'Could not load refurbished phones');
    } finally {
      setLoading(false);
    }
  }, [status, sourceFilter, search, showError]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const kpis = [
    { label: 'In Stock Units', value: counts.in_stock ?? 0, icon: Smartphone, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    { label: 'QC Pending', value: counts.qc_pending ?? 0, icon: ClipboardCheck, tone: 'text-amber-700 bg-amber-50 border-amber-200' },
    { label: 'Sold This Month', value: summary.soldThisMonth ?? 0, icon: CheckCircle2, tone: 'text-sky-700 bg-sky-50 border-sky-200' },
    { label: 'Stock Value', value: formatINR(summary.stockValue ?? 0), icon: IndianRupee, tone: 'text-violet-700 bg-violet-50 border-violet-200' },
  ];

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">Refurbished Phones</h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Track IMEI-based pre-owned devices, quality check grades, refurb costs, profit, and sell directly via Sales.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 shadow-2xs cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Phone
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="bg-white rounded-xl border border-stone-200/80 p-4 flex items-center justify-between shadow-2xs">
              <div>
                <p className="text-[11px] font-medium text-stone-500">{kpi.label}</p>
                <p className="text-xl sm:text-2xl font-semibold text-stone-900 tabular-nums mt-0.5">{kpi.value}</p>
              </div>
              <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${kpi.tone}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* List */}
      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        <div className="p-3 border-b border-stone-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((tab) => {
              const active = status === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatus(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    active ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  {tab.label}
                  {counts[tab.id] !== undefined ? ` (${counts[tab.id]})` : ''}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              aria-label="Filter by source"
              className="px-2.5 py-1.5 text-xs border border-stone-300 rounded-lg bg-white text-stone-700 font-medium focus:outline-hidden focus:border-brand-600"
            >
              <option value="all">All Sources</option>
              {Object.entries(SOURCE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}{sourceCounts[k] != null ? ` (${sourceCounts[k]})` : ''}
                </option>
              ))}
            </select>
            <div className="relative flex-1 md:w-64">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search RFB-001, model, IMEI, bill..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-xs text-stone-500">Loading refurbished phones...</div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Smartphone className="w-7 h-7 text-stone-300 mx-auto" />
              <p className="text-sm font-medium text-stone-700">No refurbished phones found</p>
              <p className="text-xs text-stone-500">Add a pre-owned unit to begin QC, grading, and pricing.</p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-100 bg-stone-50/70 text-[10.5px] uppercase tracking-wider text-stone-500">
                  <th className="py-2.5 px-4 font-semibold">Unit #</th>
                  <th className="py-2.5 px-4 font-semibold">Device & IMEI</th>
                  <th className="py-2.5 px-4 font-semibold">Grade / Battery</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Total Cost / Price</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((u) => {
                  const sMeta = REFURBISHED_STATUS_META[u.status] ?? REFURBISHED_STATUS_META.qc_pending;
                  const gMeta = GRADE_META[u.grade] ?? GRADE_META.B;
                  const profit = u.sale.isSold ? u.pricing.actualProfit : u.pricing.expectedProfit;
                  const isExpanded = expandedId === u.id;
                  return (
                    <React.Fragment key={u.id}>
                      <tr
                        onClick={() => setExpandedId((cur) => (cur === u.id ? null : u.id))}
                        className={`cursor-pointer transition-colors ${isExpanded ? 'bg-stone-50' : 'hover:bg-stone-50/70'}`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <span className="text-stone-400">
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </span>
                            <div>
                              <Link
                                to={`/admin/refurbished/${u.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="font-semibold text-brand-700 hover:underline font-mono"
                              >
                                {u.unitCode}
                              </Link>
                              <p className="text-[10.5px] text-stone-400">{formatDate(u.createdAt)}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-medium text-stone-900">
                              {u.brand} {u.model} {u.variant ? <span className="text-stone-400 font-normal">· {u.variant}</span> : null}
                            </p>
                            {u.source?.type === 'exchange' ? (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9.5px] font-semibold">
                                Exchange
                              </span>
                            ) : u.source?.type === 'customer_buyback' ? (
                              <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 border border-stone-200 text-[9.5px] font-semibold">
                                Buyback
                              </span>
                            ) : null}
                          </div>
                          <p className="text-[10.5px] font-mono text-stone-500">
                            {u.imei}
                            {u.source?.exchangeInvoiceNumber && (
                              <span className="text-indigo-600"> · In: {u.source.exchangeInvoiceNumber}</span>
                            )}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${gMeta.color}`}>
                              Grade {u.grade}
                            </span>
                            {u.batteryHealth != null && (
                              <span className="text-[10.5px] font-medium text-stone-600">{u.batteryHealth}%</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${sMeta.color}`}>
                            {sMeta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          <p className="font-semibold text-stone-900">
                            {formatINR(u.sale.isSold ? u.sale.soldPrice : u.pricing.sellingPrice)}
                          </p>
                          <p className="text-[10.5px] text-stone-500">
                            Cost: {formatINR(u.pricing.totalCost)}
                            {profit != null && (
                              <span className={profit >= 0 ? ' text-emerald-700 font-semibold' : ' text-rose-600 font-semibold'}>
                                {' '}({profit >= 0 ? '+' : ''}{formatINR(profit)})
                              </span>
                            )}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {u.sale.isSold ? (
                            <Link
                              to={`/admin/purchases/${u.sale.purchaseId}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold hover:bg-emerald-100"
                            >
                              <Receipt className="w-3 h-3" />
                              {u.sale.invoiceNumber}
                            </Link>
                          ) : (
                            <Link
                              to={`/admin/refurbished/${u.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-[11px] font-semibold text-brand-700 hover:underline"
                            >
                              Manage →
                            </Link>
                          )}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-stone-50/70">
                          <td colSpan={6} className="px-4 py-3.5 border-t border-stone-100">
                            <div className="grid sm:grid-cols-2 gap-4 text-xs">
                              <div className="rounded-lg bg-white border border-stone-200/80 p-3 space-y-1.5">
                                <p className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-500">
                                  Cost Breakdown
                                </p>
                                <div className="flex justify-between">
                                  <span className="text-stone-600">Buy-in Price</span>
                                  <span className="font-medium text-stone-900 tabular-nums">{formatINR(u.pricing.buyInPrice)}</span>
                                </div>
                                {u.pricing.refurbCosts?.map((c, idx) => (
                                  <div key={idx} className="flex justify-between">
                                    <span className="text-stone-600">{c.label}</span>
                                    <span className="font-medium text-stone-900 tabular-nums">{formatINR(c.amount)}</span>
                                  </div>
                                ))}
                                <div className="flex justify-between pt-1.5 border-t border-stone-100 font-semibold text-stone-900">
                                  <span>Total Cost</span>
                                  <span className="tabular-nums">{formatINR(u.pricing.totalCost)}</span>
                                </div>
                              </div>

                              <div className="rounded-lg bg-white border border-stone-200/80 p-3 space-y-1.5">
                                <p className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-500">
                                  Pricing & Sale Summary
                                </p>
                                <div className="flex justify-between">
                                  <span className="text-stone-600">Decided / Target Selling Price</span>
                                  <span className="font-medium text-stone-900 tabular-nums">{formatINR(u.pricing.sellingPrice)}</span>
                                </div>
                                {u.sale.isSold ? (
                                  <>
                                    <div className="flex justify-between">
                                      <span className="text-stone-600">
                                        Sold Price {u.sale.soldAt ? `(${formatDate(u.sale.soldAt)})` : ''}
                                      </span>
                                      <span className="font-semibold text-stone-900 tabular-nums">{formatINR(u.sale.soldPrice)}</span>
                                    </div>
                                    <div className="flex justify-between pt-1.5 border-t border-stone-100 font-semibold">
                                      <span className="text-stone-900">Actual Profit</span>
                                      <span className={`tabular-nums ${profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                                        {profit >= 0 ? '+' : ''}{formatINR(profit)}
                                      </span>
                                    </div>
                                  </>
                                ) : (
                                  <div className="flex justify-between pt-1.5 border-t border-stone-100 font-semibold">
                                    <span className="text-stone-900">Expected Profit</span>
                                    <span className={`tabular-nums ${profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                                      {profit >= 0 ? '+' : ''}{formatINR(profit)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {showCreate && (
        <AddRefurbishedModal
          onClose={() => setShowCreate(false)}
          onCreated={(created) => {
            setShowCreate(false);
            navigate(`/admin/refurbished/${created.id}`);
          }}
        />
      )}
    </div>
  );
};
