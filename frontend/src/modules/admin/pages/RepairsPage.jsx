import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardList,
  ImagePlus,
  MessageCircle,
  Plus,
  Receipt,
  ScanLine,
  Search,
  Smartphone,
  Wrench,
  X,
} from 'lucide-react';
import { adminPartsBatchService } from '../../../services/adminPartsBatchService';
import {
  ADVANCE_PAYMENT_MODE_LABELS,
  DATA_BACKUP_LABELS,
  MAX_REPAIR_EXTRA_IMAGES,
  REPAIR_STATUS_META,
  REPAIR_SUBMITTED_BY_LABELS,
  REPAIR_TYPE_LABELS,
  adminRepairService,
  parseDeviceIdentifier,
} from '../../../services/adminRepairService';
import { adminStaffService } from '../../../services/adminStaffService';
import { customerService } from '../../../services/customerService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { validateImageFile } from '../../../utils/billFile';
import { useToast } from '../context/ToastContext';
import { UnlockField } from '../components/UnlockField';
import { ProblemAutocomplete } from '../components/ProblemAutocomplete';
import { AccessoriesPicker } from '../components/AccessoriesPicker';
import { BrandAutocomplete, ModelAutocomplete } from '../components/BrandModelAutocomplete';
import { QrScannerModal } from '../components/QrScannerModal';
import { parseRepairSlipQrValue } from '../../../utils/repairQr';

const TABS = [
  { id: 'active', label: 'Active' },
  { id: 'received', label: 'Received' },
  { id: 'approved', label: 'Approved' },
  { id: 'repairing', label: 'Repairing' },
  { id: 'ready', label: 'Ready' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'all', label: 'All' },
];

const EMPTY_FORM = {
  customerId: '',
  customerName: '',
  customerMobile: '',
  queueNumber: '',
  branch: '',
  alternateMobile: '',
  contactEmail: '',
  submittedBy: 'customer',
  idReference: '',
  repairType: 'repair',
  dataBackup: '',
  deviceType: 'mobile',
  brand: '',
  model: '',
  identifier: '',
  color: '',
  condition: '',
  passcodeNote: '',
  accessories: '',
  problem: '',
  details: '',
  assignedTechnician: '',
  estimateAmount: '',
  expectedDate: '',
  advancePaid: '',
  advancePaymentMode: '',
  notes: '',
};

const REPAIR_PHOTO_SLOTS = [
  { key: 'front', label: '1. Front *', hint: 'Required', required: true },
  { key: 'back', label: '2. Back *', hint: 'Required', required: true },
];

const CreateJobModal = ({ onClose, onCreated }) => {
  const { showSuccess, showError } = useToast();
  const [form, setForm] = useState(EMPTY_FORM);
  const [custQuery, setCustQuery] = useState('');
  const [custResults, setCustResults] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [photoFiles, setPhotoFiles] = useState({ front: null, back: null });
  const [photoPreviews, setPhotoPreviews] = useState({ front: '', back: '' });
  const [extraPhotos, setExtraPhotos] = useState([]); // [{ id, file, url }]
  const previewsRef = useRef(photoPreviews);
  const extraPhotosRef = useRef(extraPhotos);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    previewsRef.current = photoPreviews;
  }, [photoPreviews]);

  useEffect(() => {
    extraPhotosRef.current = extraPhotos;
  }, [extraPhotos]);

  useEffect(() => {
    return () => {
      Object.values(previewsRef.current).forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
      extraPhotosRef.current.forEach((item) => {
        if (item.url) URL.revokeObjectURL(item.url);
      });
    };
  }, []);

  const pickPhoto = (slot, file) => {
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) {
      showError('Invalid image', problem);
      return;
    }
    setPhotoPreviews((prev) => {
      if (prev[slot]) URL.revokeObjectURL(prev[slot]);
      return { ...prev, [slot]: URL.createObjectURL(file) };
    });
    setPhotoFiles((prev) => ({ ...prev, [slot]: file }));
  };

  const clearPhoto = (slot) => {
    setPhotoPreviews((prev) => {
      if (prev[slot]) URL.revokeObjectURL(prev[slot]);
      return { ...prev, [slot]: '' };
    });
    setPhotoFiles((prev) => ({ ...prev, [slot]: null }));
  };

  const addExtraPhotos = (fileList) => {
    const files = Array.from(fileList ?? []).filter(Boolean);
    if (!files.length) return;
    const remaining = MAX_REPAIR_EXTRA_IMAGES - extraPhotos.length;
    if (remaining <= 0) {
      showError('Limit reached', `You can add at most ${MAX_REPAIR_EXTRA_IMAGES} extra photos.`);
      return;
    }
    const nextItems = [];
    for (const file of files.slice(0, remaining)) {
      const problem = validateImageFile(file);
      if (problem) {
        showError('Invalid image', problem);
        continue;
      }
      nextItems.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        url: URL.createObjectURL(file),
      });
    }
    if (files.length > remaining) {
      showError('Limit reached', `Only ${remaining} more extra photo(s) could be added (max ${MAX_REPAIR_EXTRA_IMAGES}).`);
    }
    if (nextItems.length) {
      setExtraPhotos((prev) => [...prev, ...nextItems]);
    }
  };

  const removeExtraPhoto = (photoId) => {
    setExtraPhotos((prev) => {
      const target = prev.find((p) => p.id === photoId);
      if (target?.url) URL.revokeObjectURL(target.url);
      return prev.filter((p) => p.id !== photoId);
    });
  };

  useEffect(() => {
    adminStaffService.listTechnicians().then(setTechnicians).catch(() => {});
    adminRepairService
      .getNextQueueNumber()
      .then((qNo) => {
        if (qNo) setForm((f) => (f.queueNumber ? f : { ...f, queueNumber: qNo }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const q = custQuery.trim();
    if (q.length < 2 || form.customerId) {
      setCustResults([]);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(() => {
      customerService
        .searchCustomers(q)
        .then((list) => {
          if (active) setCustResults(list);
        })
        .catch(() => {});
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [custQuery, form.customerId]);

  const submit = async (e) => {
    e.preventDefault();
    let targetCustomerId = form.customerId;
    const trimmedName = form.customerName.trim();
    const cleanedMobile = form.customerMobile.replace(/\D/g, '').slice(0, 10);

    if (!targetCustomerId) {
      if (!trimmedName) {
        showError('Customer Name Required', 'Select an existing customer or enter a new customer name.');
        return;
      }
      if (!/^\d{10}$/.test(cleanedMobile)) {
        showError('Invalid Mobile Number', 'Please enter a valid 10-digit mobile number.');
        return;
      }
    }

    const parsedIdentifier = parseDeviceIdentifier(form.identifier);
    if (!parsedIdentifier.imei && !parsedIdentifier.serialNumber) {
      showError('IMEI / Serial No. Required', 'Please enter the device IMEI (15 digits) or Serial No.');
      return;
    }
    if (parsedIdentifier.serialNumber && parsedIdentifier.serialNumber.length > 30) {
      showError('Invalid IMEI / Serial No.', 'Serial number must be at most 30 characters.');
      return;
    }

    if (!photoFiles.front || !photoFiles.back) {
      showError('Device Photos Required', 'Please upload both 1. Front and 2. Back photos of the device (3rd photo is optional).');
      return;
    }

    setSaving(true);
    try {
      if (!targetCustomerId) {
        try {
          const createdCustomer = await customerService.createCustomer({
            name: trimmedName,
            mobile: cleanedMobile,
            interest: 'Service',
            ...(form.contactEmail.trim() ? { email: form.contactEmail.trim() } : {}),
          });
          targetCustomerId = createdCustomer.id;
        } catch (custErr) {
          const msg = custErr.message || 'Could not create customer';
          if (custErr.status === 409 || /already exists|duplicate/i.test(msg)) {
            showError(
              'Customer Already Exists',
              `A customer with ${cleanedMobile} already exists. Please search and select them above.`
            );
            setCustQuery(cleanedMobile);
            setSaving(false);
            return;
          }
          throw custErr;
        }
      }

      const payload = {
        customerId: targetCustomerId,
        // Omit queueNumber so the backend assigns a globally unique Q-XX atomically
        ...(form.branch.trim() ? { branch: form.branch.trim() } : {}),
        ...(form.alternateMobile.trim() ? { alternateMobile: form.alternateMobile.trim() } : {}),
        ...(form.contactEmail.trim() ? { contactEmail: form.contactEmail.trim() } : {}),
        submittedBy: form.submittedBy || 'customer',
        ...(form.idReference.trim() ? { idReference: form.idReference.trim() } : {}),
        repairType: form.repairType || 'repair',
        ...(form.dataBackup ? { dataBackup: form.dataBackup } : {}),
        ...(form.advancePaymentMode ? { advancePaymentMode: form.advancePaymentMode } : {}),
        device: {
          type: form.deviceType,
          brand: form.brand.trim(),
          model: form.model.trim(),
          ...(parsedIdentifier.imei ? { imei: parsedIdentifier.imei } : {}),
          ...(parsedIdentifier.serialNumber ? { serialNumber: parsedIdentifier.serialNumber } : {}),
          ...(form.color.trim() ? { color: form.color.trim() } : {}),
          ...(form.condition.trim() ? { condition: form.condition.trim() } : {}),
          ...(form.passcodeNote.trim() ? { passcodeNote: form.passcodeNote.trim() } : {}),
          accessories: form.accessories
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
        },
        issue: {
          problem: form.problem.trim(),
          ...(form.details.trim() ? { details: form.details.trim() } : {}),
        },
        ...(form.assignedTechnician.trim() ? { assignedTechnician: form.assignedTechnician.trim() } : {}),
        estimate: {
          amount: form.estimateAmount !== '' ? Number(form.estimateAmount) : null,
          expectedDate: form.expectedDate || null,
        },
        advancePaid: form.advancePaid !== '' ? Number(form.advancePaid) : 0,
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      };
      let created = await adminRepairService.create(payload);
      for (const { key, label } of REPAIR_PHOTO_SLOTS) {
        const file = photoFiles[key];
        if (!file) continue;
        try {
          created = await adminRepairService.uploadImage(created.id, key, file);
        } catch (uploadErr) {
          showError(
            'Photo Upload Failed',
            uploadErr.message || `Job card created, but ${label} photo failed to upload. You can re-upload it on the job detail page.`
          );
        }
      }
      for (let i = 0; i < extraPhotos.length; i += 1) {
        try {
          created = await adminRepairService.uploadExtraImage(created.id, extraPhotos[i].file);
        } catch (uploadErr) {
          showError(
            'Extra Photo Upload Failed',
            uploadErr.message || `Job card created, but extra photo #${i + 3} failed to upload. You can add it on the job detail page.`
          );
        }
      }
      showSuccess(
        'Job Card Created',
        `Job card ${created.jobCode}${created.queueNumber ? ` (${created.queueNumber})` : ''} created.`
      );
      onCreated(created);
    } catch (err) {
      showError('Error', err.message || 'Could not create job card');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-stone-900">New Repair Job Card</h2>
            <p className="text-xs text-stone-500">Receive a device for diagnosis and repair</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Intake / Slip Reference */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="font-medium text-stone-700" htmlFor="repair-queue-no">Queue No. *</label>
                <span className="px-1.5 py-0.5 rounded bg-brand-50 border border-brand-200 text-brand-700 text-[9.5px] font-bold uppercase tracking-wider">
                  Auto-generated
                </span>
              </div>
              <input
                id="repair-queue-no"
                required
                readOnly
                value={form.queueNumber}
                placeholder="Auto-generating..."
                className="w-full px-3 py-2 border border-stone-200 bg-stone-50 text-stone-900 font-mono font-semibold rounded-lg focus:outline-hidden cursor-default"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Branch / Outlet (optional)</label>
              <input
                value={form.branch}
                maxLength={80}
                onChange={(e) => setForm((f) => ({ ...f, branch: e.target.value }))}
                placeholder="Defaults to store name on slip"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>

          {/* Customer search + auto-fill / new customer fields */}
          <div className="space-y-3 p-3.5 rounded-xl border border-stone-200 bg-stone-50/60">
            <div className="space-y-1 relative">
              <div className="flex items-center justify-between gap-2">
                <label className="font-medium text-stone-700">Search Existing Customer</label>
                {form.customerId ? (
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                      Existing customer
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setForm((f) => ({
                          ...f,
                          customerId: '',
                          customerName: '',
                          customerMobile: '',
                          contactEmail: '',
                        }));
                        setCustQuery('');
                      }}
                      className="text-brand-700 hover:underline font-medium text-[11px] cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                ) : (form.customerName.trim() || form.customerMobile.trim()) ? (
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
                    New customer
                  </span>
                ) : null}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={custQuery}
                  disabled={Boolean(form.customerId)}
                  onChange={(e) => setCustQuery(e.target.value)}
                  placeholder={
                    form.customerId
                      ? 'Existing customer selected — click Change to pick another'
                      : 'Search by name or 10-digit mobile...'
                  }
                  className="w-full pl-8 pr-3 py-2 border border-stone-300 rounded-lg bg-white disabled:bg-stone-100 disabled:text-stone-500 focus:outline-hidden focus:border-brand-600"
                />
              </div>

              {!form.customerId && custResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-stone-200 rounded-lg shadow-lg z-20 max-h-48 overflow-y-auto">
                  {custResults.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setForm((f) => ({
                          ...f,
                          customerId: c.id,
                          customerName: c.name || '',
                          customerMobile: c.mobile || '',
                          contactEmail: c.email || '',
                        }));
                        setCustQuery('');
                        setCustResults([]);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-stone-50 flex items-center justify-between cursor-pointer border-b border-stone-100 last:border-0"
                    >
                      <span className="font-medium text-stone-900">{c.name}</span>
                      <span className="text-stone-500 tabular-nums">{c.mobile}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Customer Name *</label>
                <input
                  required
                  readOnly={Boolean(form.customerId)}
                  value={form.customerName}
                  onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                  placeholder="Enter customer full name"
                  className={`w-full px-3 py-2 border rounded-lg focus:outline-hidden ${
                    form.customerId
                      ? 'border-brand-200 bg-brand-50/40 text-stone-900 font-medium'
                      : 'border-stone-300 bg-white focus:border-brand-600'
                  }`}
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Mobile Number *</label>
                <input
                  required
                  type="tel"
                  inputMode="numeric"
                  readOnly={Boolean(form.customerId)}
                  maxLength={10}
                  value={form.customerMobile}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      customerMobile: e.target.value.replace(/\D/g, '').slice(0, 10),
                    }))
                  }
                  placeholder="10-digit mobile number"
                  className={`w-full px-3 py-2 border rounded-lg tabular-nums focus:outline-hidden ${
                    form.customerId
                      ? 'border-brand-200 bg-brand-50/40 text-stone-900 font-medium'
                      : 'border-stone-300 bg-white focus:border-brand-600'
                  }`}
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Alternate No.</label>
                <input
                  type="tel"
                  value={form.alternateMobile}
                  maxLength={20}
                  onChange={(e) => setForm((f) => ({ ...f, alternateMobile: e.target.value }))}
                  placeholder="Optional phone"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white tabular-nums focus:outline-hidden focus:border-brand-600"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Repair Submitted By</label>
                <select
                  value={form.submittedBy}
                  onChange={(e) => setForm((f) => ({ ...f, submittedBy: e.target.value }))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
                >
                  {Object.entries(REPAIR_SUBMITTED_BY_LABELS).map(([val, lbl]) => (
                    <option key={val} value={val}>{lbl}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Email (optional)</label>
                <input
                  type="email"
                  value={form.contactEmail}
                  maxLength={254}
                  onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))}
                  placeholder="name@example.com"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700">ID / Reference</label>
                <input
                  value={form.idReference}
                  maxLength={80}
                  onChange={(e) => setForm((f) => ({ ...f, idReference: e.target.value }))}
                  placeholder="Optional ID / ref"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
                />
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Device Type</label>
              <select
                value={form.deviceType}
                onChange={(e) => setForm((f) => ({ ...f, deviceType: e.target.value }))}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
              >
                <option value="mobile">Mobile</option>
                <option value="tablet">Tablet</option>
                <option value="computer">Computer / Laptop</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Brand *</label>
              <BrandAutocomplete
                category={form.deviceType}
                required
                maxLength={40}
                value={form.brand}
                onChange={(brand) => setForm((f) => ({ ...f, brand }))}
                placeholder="e.g. Motorola, Samsung"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Model *</label>
              <ModelAutocomplete
                category={form.deviceType}
                brand={form.brand}
                required
                maxLength={80}
                value={form.model}
                onChange={(model) => setForm((f) => ({ ...f, model }))}
                placeholder="e.g. G45, Galaxy S23"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">IMEI / Serial No. *</label>
              <input
                required
                maxLength={50}
                value={form.identifier}
                onChange={(e) => setForm((f) => ({ ...f, identifier: e.target.value }))}
                placeholder="e.g. 356789012345678 or SN12345XYZ"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Color</label>
              <input
                value={form.color}
                onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
                placeholder="e.g. Phantom Black"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Repair Type</label>
              <select
                value={form.repairType}
                onChange={(e) => setForm((f) => ({ ...f, repairType: e.target.value }))}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
              >
                {Object.entries(REPAIR_TYPE_LABELS).map(([val, lbl]) => (
                  <option key={val} value={val}>{lbl}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Data Backup</label>
              <select
                value={form.dataBackup}
                onChange={(e) => setForm((f) => ({ ...f, dataBackup: e.target.value }))}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
              >
                <option value="">Not specified</option>
                {Object.entries(DATA_BACKUP_LABELS).map(([val, lbl]) => (
                  <option key={val} value={val}>{lbl}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <UnlockField
              label="Unlock / Pattern Note"
              value={form.passcodeNote}
              onChange={(val) => setForm((f) => ({ ...f, passcodeNote: val }))}
            />
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Device Condition</label>
              <input
                value={form.condition}
                onChange={(e) => setForm((f) => ({ ...f, condition: e.target.value }))}
                placeholder="e.g. Scratches on back, cracked display"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>

          <AccessoriesPicker
            value={form.accessories}
            onChange={(val) => setForm((f) => ({ ...f, accessories: val }))}
          />

          {/* Device Photos (1 Front *, 2 Back *, + Add multiple extra photos) */}
          <div className="space-y-2 p-3.5 rounded-xl border border-stone-200 bg-stone-50/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-semibold text-stone-800">Device Photos (Intake Condition)</label>
              <span className="text-[10.5px] text-stone-500">
                1. Front &amp; 2. Back required · Add up to {MAX_REPAIR_EXTRA_IMAGES} more photos
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {REPAIR_PHOTO_SLOTS.map(({ key, label, hint, required }) => {
                const url = photoPreviews[key];
                return (
                  <div key={key} className="space-y-1">
                    <div
                      className={`relative aspect-square rounded-xl border-2 border-dashed bg-white overflow-hidden flex items-center justify-center transition-colors ${
                        url
                          ? 'border-emerald-300'
                          : required
                            ? 'border-stone-300 hover:border-brand-400'
                            : 'border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      {url ? (
                        <>
                          <img src={url} alt={label} className="w-full h-full object-contain p-1 bg-white" />
                          <button
                            type="button"
                            onClick={() => clearPhoto(key)}
                            className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-stone-900/80 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                            aria-label={`Remove ${label} photo`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </>
                      ) : (
                        <label className="w-full h-full flex flex-col items-center justify-center gap-1 text-stone-400 hover:text-brand-600 cursor-pointer px-1 text-center">
                          <ImagePlus className="w-4 h-4" />
                          <span className="text-[10.5px] font-semibold text-stone-700">{label}</span>
                          <span className="text-[9.5px] text-stone-400">{hint}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              pickPhoto(key, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[10px] font-medium text-stone-600">{label}</span>
                      {url && (
                        <label className="text-[10px] font-semibold text-brand-600 hover:underline cursor-pointer">
                          Replace
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              pickPhoto(key, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}

              {extraPhotos.map((item, idx) => (
                <div key={item.id} className="space-y-1">
                  <div className="relative aspect-square rounded-xl border-2 border-emerald-300 bg-white overflow-hidden flex items-center justify-center">
                    <img src={item.url} alt={`Extra ${idx + 3}`} className="w-full h-full object-contain p-1 bg-white" />
                    <button
                      type="button"
                      onClick={() => removeExtraPhoto(item.id)}
                      className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-stone-900/80 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                      aria-label={`Remove photo ${idx + 3}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-[10px] font-medium text-stone-600 block px-0.5">
                    {idx + 3}. Extra
                  </span>
                </div>
              ))}

              {extraPhotos.length < MAX_REPAIR_EXTRA_IMAGES && (
                <div className="space-y-1">
                  <label className="relative aspect-square rounded-xl border-2 border-dashed border-brand-300 bg-white hover:bg-brand-50/40 hover:border-brand-500 overflow-hidden flex flex-col items-center justify-center gap-1 text-brand-600 cursor-pointer px-1 text-center transition-colors">
                    <Plus className="w-5 h-5" />
                    <span className="text-[10.5px] font-semibold">Add Photo</span>
                    <span className="text-[9.5px] text-stone-400">
                      {extraPhotos.length === 0 ? 'Optional' : `${extraPhotos.length}/${MAX_REPAIR_EXTRA_IMAGES}`}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        addExtraPhotos(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <span className="text-[10px] font-medium text-stone-400 block px-0.5 text-center">
                    Camera / Gallery
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-stone-700">Fault / Problem Described by Customer *</label>
            <ProblemAutocomplete
              required
              value={form.problem}
              onChange={(val) => setForm((f) => ({ ...f, problem: val }))}
              placeholder="e.g. Display not turning on / Charging port loose"
            />
          </div>

          <div className="space-y-1">
            <label className="font-medium text-stone-700">Problem Details (optional)</label>
            <textarea
              rows={2}
              maxLength={1000}
              value={form.details}
              onChange={(e) => setForm((f) => ({ ...f, details: e.target.value }))}
              placeholder="Additional description reported by customer..."
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Technician</label>
              <input
                list="repair-technicians-list"
                value={form.assignedTechnician}
                onChange={(e) => setForm((f) => ({ ...f, assignedTechnician: e.target.value }))}
                placeholder="Pick or type name"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
              <datalist id="repair-technicians-list">
                {technicians.map((t) => (
                  <option key={t.id} value={t.name}>{t.roleLabel}</option>
                ))}
              </datalist>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Estimated Cost (₹)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.estimateAmount}
                onChange={(e) => setForm((f) => ({ ...f, estimateAmount: e.target.value }))}
                placeholder="0"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Advance Paid (₹)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.advancePaid}
                onChange={(e) => setForm((f) => ({ ...f, advancePaid: e.target.value }))}
                placeholder="0"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Payment Mode</label>
              <select
                value={form.advancePaymentMode}
                onChange={(e) => setForm((f) => ({ ...f, advancePaymentMode: e.target.value }))}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
              >
                <option value="">Not specified</option>
                {Object.entries(ADVANCE_PAYMENT_MODE_LABELS).map(([val, lbl]) => (
                  <option key={val} value={val}>{lbl}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Expected Delivery</label>
              <input
                type="date"
                value={form.expectedDate}
                onChange={(e) => setForm((f) => ({ ...f, expectedDate: e.target.value }))}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-stone-700">Internal Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Any extra intake instructions..."
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-stone-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Creating...' : 'Create Job Card'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const RepairsPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showError } = useToast();
  const [status, setStatus] = useState(() => (searchParams.get('search') ? 'all' : 'active'));
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [pendingPartsSummary, setPendingPartsSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showScanner, setShowScanner] = useState(false);

  const validateSlipQr = useCallback(
    (raw) =>
      parseRepairSlipQrValue(raw)
        ? null
        : 'Invalid QR code. Only Sundhamata repair slip QR codes are allowed.',
    []
  );

  const handleSlipScan = useCallback(
    (raw) => {
      const parsed = parseRepairSlipQrValue(raw);
      if (!parsed) return;
      setShowScanner(false);
      navigator.vibrate?.(60);
      navigate(`/admin/services/${parsed.id}?slip=1`);
    },
    [navigate]
  );

  const closeScanner = useCallback(() => setShowScanner(false), []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminRepairService.list({
        status,
        search: search.trim() || undefined,
        limit: 50,
      });
      setItems(data.items ?? []);
      setCounts(data.counts ?? {});
    } catch (err) {
      showError('Error', err.message || 'Could not load repair jobs');
    } finally {
      setLoading(false);
    }
  }, [status, search, showError]);

  useEffect(() => {
    adminPartsBatchService
      .getPending('all')
      .then((res) => setPendingPartsSummary(res?.counts ?? null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const kpis = [
    { label: 'Active Job Cards', value: counts.active ?? 0, icon: ClipboardList, tone: 'text-sky-700 bg-sky-50 border-sky-200' },
    { label: 'Approved', value: counts.approved ?? 0, icon: Smartphone, tone: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
    { label: 'Repairing', value: counts.repairing ?? 0, icon: Wrench, tone: 'text-amber-700 bg-amber-50 border-amber-200' },
    { label: 'Ready for Pickup', value: counts.ready ?? 0, icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  ];

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">
            Repairing & Service
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Track repair job cards, diagnostics, parts, and generate final bills directly through Sales.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowScanner(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-stone-800 text-xs font-semibold hover:bg-stone-50 shadow-2xs cursor-pointer"
          >
            <ScanLine className="w-4 h-4 text-brand-600" />
            Scan Slip QR
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 shadow-2xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Job Card
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="bg-white rounded-xl border border-stone-200/80 p-4 flex items-center justify-between shadow-2xs">
              <div>
                <p className="text-[11px] font-medium text-stone-500">{kpi.label}</p>
                <p className="text-2xl font-semibold text-stone-900 tabular-nums mt-0.5">{kpi.value}</p>
              </div>
              <div className={`w-9 h-9 rounded-lg border flex items-center justify-center ${kpi.tone}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {pendingPartsSummary?.totalParts > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-900">
            <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              <strong>{pendingPartsSummary.totalParts}</strong> pending vendor spare part{pendingPartsSummary.totalParts === 1 ? '' : 's'} across{' '}
              <strong>{pendingPartsSummary.totalJobs}</strong> job{pendingPartsSummary.totalJobs === 1 ? '' : 's'} ready to send in one combined WhatsApp message.
            </span>
          </div>
          <Link
            to="/admin/parts-messages"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Open WhatsApp Order →
          </Link>
        </div>
      )}

      {/* Filters */}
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
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    active ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  {tab.label}
                  {counts[tab.id] !== undefined ? ` (${counts[tab.id]})` : ''}
                </button>
              );
            })}
          </div>
          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search REP-001, queue, customer, IMEI, S/N..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-xs text-stone-500">Loading repair job cards...</div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Wrench className="w-7 h-7 text-stone-300 mx-auto" />
              <p className="text-sm font-medium text-stone-700">No repair job cards found</p>
              <p className="text-xs text-stone-500">Create a new job card or convert a service lead from Leads.</p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-100 bg-stone-50/70 text-[10.5px] uppercase tracking-wider text-stone-500">
                  <th className="py-2.5 px-4 font-semibold">Job #</th>
                  <th className="py-2.5 px-4 font-semibold">Customer</th>
                  <th className="py-2.5 px-4 font-semibold">Device & Issue</th>
                  <th className="py-2.5 px-4 font-semibold">Technician</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Amount / Due</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Billing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((job) => {
                  const meta = REPAIR_STATUS_META[job.status] ?? REPAIR_STATUS_META.received;
                  const amount = job.totals.totalAmount > 0 ? job.totals.totalAmount : job.estimate.amount ?? 0;
                  return (
                    <tr key={job.id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <Link to={`/admin/services/${job.id}`} className="font-semibold text-brand-700 hover:underline">
                          {job.jobCode}
                        </Link>
                        <p className="text-[10.5px] text-stone-400">{formatDate(job.createdAt)}</p>
                        {job.queueNumber && (
                          <p className="text-[10px] font-mono text-stone-500">Q: {job.queueNumber}</p>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-stone-900">{job.customer?.name ?? '—'}</p>
                        <p className="text-[10.5px] text-stone-500">{job.customer?.mobile ?? ''}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-stone-900">
                          {job.device.brand} {job.device.model}
                        </p>
                        <p className="text-[10.5px] text-stone-500 line-clamp-1">{job.issue.problem}</p>
                      </td>
                      <td className="py-3 px-4">
                        {job.assignedTechnician ? (
                          <button
                            type="button"
                            onClick={() => {
                              setStatus('all');
                              setSearch(job.assignedTechnician);
                            }}
                            title="Filter jobs by this technician"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 border border-violet-200 text-[10.5px] font-semibold hover:bg-violet-100 cursor-pointer"
                          >
                            <Wrench className="w-2.5 h-2.5" />
                            {job.assignedTechnician}
                          </button>
                        ) : (
                          <span className="text-[11px] text-stone-400">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${meta.color}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <p className="font-semibold text-stone-900">{formatINR(amount)}</p>
                        {job.totals.advancePaid > 0 && (
                          <p className="text-[10.5px] text-stone-500">Adv: {formatINR(job.totals.advancePaid)}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {job.billing.isBilled ? (
                          <Link
                            to={`/admin/purchases/${job.billing.purchaseId}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold hover:bg-emerald-100"
                          >
                            <Receipt className="w-3 h-3" />
                            {job.billing.invoiceNumber}
                          </Link>
                        ) : (
                          <Link
                            to={`/admin/services/${job.id}`}
                            className="text-[11px] font-semibold text-brand-700 hover:underline"
                          >
                            Manage →
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {showCreate && (
        <CreateJobModal
          onClose={() => setShowCreate(false)}
          onCreated={(created) => {
            setShowCreate(false);
            navigate(`/admin/services/${created.id}`);
          }}
        />
      )}

      <QrScannerModal
        isOpen={showScanner}
        onClose={closeScanner}
        onScan={handleSlipScan}
        validate={validateSlipQr}
        title="Scan Repair Slip QR"
        hint="Point the camera directly at the QR code printed on the repair slip."
        noCameraMessage="Camera access is unavailable or blocked. Allow camera access on this device to scan a repair slip QR code."
      />
    </div>
  );
};
