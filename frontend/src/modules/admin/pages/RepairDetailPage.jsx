import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  ImagePlus,
  MessageCircle,
  PackageCheck,
  Plus,
  Printer,
  Receipt,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  ADVANCE_PAYMENT_MODE_LABELS,
  DATA_BACKUP_LABELS,
  REPAIR_DEVICE_LABELS,
  REPAIR_FLOW,
  REPAIR_STATUS_META,
  REPAIR_SUBMITTED_BY_LABELS,
  REPAIR_TYPE_LABELS,
  adminRepairService,
  repairImageUrl,
} from '../../../services/adminRepairService';
import { IMAGE_ACCEPT, validateImageFile } from '../../../utils/billFile';
import { RepairSlipModal } from '../components/RepairSlipModal';
import { adminProductService } from '../../../services/adminProductService';
import { adminStaffService } from '../../../services/adminStaffService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';
import {
  PartStatusBadge,
  ReceiveVendorPartsModal,
  RequestVendorPartsModal,
} from '../components/VendorPartsModals';
import {
  PatternLockModal,
  PatternMiniPreview,
  UnlockField,
  formatPatternSequence,
  parsePasscodeNote,
} from '../components/UnlockField';
import { ProblemAutocomplete } from '../components/ProblemAutocomplete';
import { AccessoriesPicker } from '../components/AccessoriesPicker';

export const RepairDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showSuccess, showError } = useToast();

  const [job, setJob] = useState(null);
  const [technicians, setTechnicians] = useState([]);
  const [serviceProducts, setServiceProducts] = useState([]);
  const [openPartIdx, setOpenPartIdx] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminStaffService.listTechnicians().then(setTechnicians).catch(() => {});
    adminProductService
      .list({ category: 'service', limit: 100 })
      .then((res) => setServiceProducts(res.items ?? []))
      .catch(() => {});
  }, []);
  const [saving, setSaving] = useState(false);
  const [editingDetails, setEditingDetails] = useState(false);
  const [editingDevice, setEditingDevice] = useState(false);
  const [savingDevice, setSavingDevice] = useState(false);
  const [viewingPattern, setViewingPattern] = useState(false);
  const [showSlip, setShowSlip] = useState(false);
  const [deviceForm, setDeviceForm] = useState({
    queueNumber: '',
    branch: '',
    alternateMobile: '',
    contactEmail: '',
    submittedBy: 'customer',
    idReference: '',
    repairType: 'repair',
    dataBackup: '',
    type: 'mobile',
    brand: '',
    model: '',
    imei: '',
    serialNumber: '',
    color: '',
    purchaseDate: '',
    condition: '',
    accessories: '',
    passcodeNote: '',
    problem: '',
    details: '',
  });
  const [statusNote, setStatusNote] = useState('');

  // Editable sections
  const [diagnosis, setDiagnosis] = useState('');
  const [technician, setTechnician] = useState('');
  const [estimateAmount, setEstimateAmount] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [parts, setParts] = useState([]);
  const [labourCharge, setLabourCharge] = useState('0');
  const [advancePaid, setAdvancePaid] = useState('0');
  const [advancePaymentMode, setAdvancePaymentMode] = useState('');
  const [notes, setNotes] = useState('');
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [receivingRequest, setReceivingRequest] = useState(null);
  const [uploadingSlot, setUploadingSlot] = useState(null);
  const [viewingPhoto, setViewingPhoto] = useState(null);

  const handleUploadPhoto = async (slot, file) => {
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) {
      showError('Invalid image', problem);
      return;
    }
    setUploadingSlot(slot);
    try {
      const updated = await adminRepairService.uploadImage(id, slot, file);
      hydrate(updated);
      showSuccess('Photo Saved', `Device ${slot} photo updated.`);
    } catch (err) {
      showError('Upload Failed', err.message || 'Could not upload photo.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemovePhoto = async (slot) => {
    setUploadingSlot(slot);
    try {
      const updated = await adminRepairService.removeImage(id, slot);
      hydrate(updated);
      showSuccess('Removed', `Device ${slot} photo removed.`);
    } catch (err) {
      showError('Error', err.message || 'Could not remove photo.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const hydrate = useCallback((data) => {
    setJob(data);
    setDiagnosis(data.issue?.diagnosis ?? '');
    setTechnician(data.assignedTechnician ?? '');
    setEstimateAmount(data.estimate?.amount ?? '');
    setExpectedDate(data.estimate?.expectedDate ? String(data.estimate.expectedDate).slice(0, 10) : '');
    setParts(data.parts ?? []);
    setLabourCharge(String(data.totals?.labourCharge ?? 0));
    setAdvancePaid(String(data.totals?.advancePaid ?? 0));
    setAdvancePaymentMode(data.advancePaymentMode ?? '');
    setNotes(data.notes ?? '');
    const hasSavedDetails = Boolean(
      data.assignedTechnician ||
        data.estimate?.amount != null ||
        data.issue?.diagnosis ||
        (data.parts && data.parts.length > 0) ||
        (data.totals?.labourCharge ?? 0) > 0 ||
        (data.totals?.advancePaid ?? 0) > 0 ||
        data.advancePaymentMode ||
        data.notes
    );
    setEditingDetails(!hasSavedDetails);
    setDeviceForm({
      queueNumber: data.queueNumber ?? '',
      branch: data.branch ?? '',
      alternateMobile: data.alternateMobile ?? '',
      contactEmail: data.contactEmail ?? data.customer?.email ?? '',
      submittedBy: data.submittedBy ?? 'customer',
      idReference: data.idReference ?? '',
      repairType: data.repairType ?? 'repair',
      dataBackup: data.dataBackup ?? '',
      type: data.device?.type ?? 'mobile',
      brand: data.device?.brand ?? '',
      model: data.device?.model ?? '',
      imei: data.device?.imei ?? '',
      serialNumber: data.device?.serialNumber ?? '',
      color: data.device?.color ?? '',
      purchaseDate: data.device?.purchaseDate ? String(data.device.purchaseDate).slice(0, 10) : '',
      condition: data.device?.condition ?? '',
      accessories: (data.device?.accessories ?? []).join(', '),
      passcodeNote: data.device?.passcodeNote ?? '',
      problem: data.issue?.problem ?? '',
      details: data.issue?.details ?? '',
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminRepairService.get(id);
      hydrate(data);
    } catch (err) {
      showError('Not Found', err.message || 'Repair job not found');
    } finally {
      setLoading(false);
    }
  }, [id, hydrate, showError]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async ({ advance = false } = {}) => {
    setSaving(true);
    try {
      const cleanedParts = parts
        .filter((p) => p.name.trim())
        .map((p) => ({
          ...(p.id ? { id: p.id } : {}),
          name: p.name.trim(),
          qty: Number(p.qty) || 1,
          rate: p.source === 'vendor' && p.status !== 'received' ? 0 : Number(p.rate) || 0,
          vendorCost: p.source === 'vendor' ? Number(p.vendorCost) || 0 : 0,
          source: p.source ?? 'self',
          ...(p.status ? { status: p.status } : {}),
        }));
      let updated = await adminRepairService.update(id, {
        issue: { diagnosis: diagnosis.trim() || null },
        assignedTechnician: technician.trim() || null,
        estimate: {
          amount: estimateAmount !== '' ? Number(estimateAmount) : null,
          expectedDate: expectedDate || null,
        },
        parts: cleanedParts,
        labourCharge: Number(labourCharge) || 0,
        advancePaid: Number(advancePaid) || 0,
        advancePaymentMode: advancePaymentMode || null,
        notes: notes.trim() || null,
      });

      const idx = REPAIR_FLOW.indexOf(updated.status);
      const nextStep = advance && idx >= 0 && idx < REPAIR_FLOW.length - 1 ? REPAIR_FLOW[idx + 1] : null;
      if (nextStep) {
        updated = await adminRepairService.updateStatus(id, nextStep, statusNote.trim());
        setStatusNote('');
      }

      hydrate(updated);
      setEditingDetails(false);
      showSuccess(
        nextStep ? 'Saved & Moved' : 'Saved',
        nextStep
          ? `Details saved and moved to ${REPAIR_STATUS_META[nextStep]?.label ?? nextStep}.`
          : 'Diagnosis, estimate & parts saved.'
      );
    } catch (err) {
      showError('Error', err.message || 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDevice = async () => {
    if (!deviceForm.brand.trim() || !deviceForm.model.trim() || !deviceForm.problem.trim()) {
      showError('Missing Fields', 'Brand, Model, and Problem are required.');
      return;
    }
    setSavingDevice(true);
    try {
      const updated = await adminRepairService.update(id, {
        queueNumber: deviceForm.queueNumber.trim() || null,
        branch: deviceForm.branch.trim() || null,
        alternateMobile: deviceForm.alternateMobile.trim() || null,
        contactEmail: deviceForm.contactEmail.trim() || null,
        submittedBy: deviceForm.submittedBy || 'customer',
        idReference: deviceForm.idReference.trim() || null,
        repairType: deviceForm.repairType || 'repair',
        dataBackup: deviceForm.dataBackup || null,
        device: {
          type: deviceForm.type || 'mobile',
          brand: deviceForm.brand.trim(),
          model: deviceForm.model.trim(),
          imei: deviceForm.imei.trim() || null,
          serialNumber: deviceForm.serialNumber.trim() || null,
          color: deviceForm.color.trim() || null,
          purchaseDate: deviceForm.purchaseDate || null,
          condition: deviceForm.condition.trim() || null,
          passcodeNote: deviceForm.passcodeNote.trim() || null,
          accessories: deviceForm.accessories
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
        },
        issue: {
          problem: deviceForm.problem.trim(),
          details: deviceForm.details.trim() || null,
        },
      });
      hydrate(updated);
      setEditingDevice(false);
      showSuccess('Saved', 'Device & issue details updated.');
    } catch (err) {
      showError('Error', err.message || 'Could not update device details.');
    } finally {
      setSavingDevice(false);
    }
  };

  const handleStatusChange = async (nextStatus) => {
    if (job?.status === 'delivered' && nextStatus !== 'delivered') return;
    try {
      const updated = await adminRepairService.updateStatus(id, nextStatus, statusNote.trim());
      hydrate(updated);
      setStatusNote('');
      showSuccess('Status Updated', `Moved to ${REPAIR_STATUS_META[nextStatus]?.label ?? nextStatus}.`);
    } catch (err) {
      showError('Error', err.message || 'Could not update status');
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete job card ${job.jobCode}?`)) return;
    try {
      await adminRepairService.remove(id);
      showSuccess('Deleted', `Deleted ${job.jobCode}.`);
      navigate('/admin/services');
    } catch (err) {
      showError('Error', err.message || 'Could not delete job card');
    }
  };

  if (loading) return <div className="p-10 text-center text-xs text-stone-500">Loading job card...</div>;
  if (!job) return <div className="p-10 text-center text-xs text-stone-500">Repair job not found.</div>;

  const currentIdx = REPAIR_FLOW.indexOf(job.status);
  const isDelivered = job.status === 'delivered';
  const partsTotal = parts.reduce((sum, p) => sum + (Number(p.qty) || 0) * (Number(p.rate) || 0), 0);
  const grandTotal = partsTotal + (Number(labourCharge) || 0);
  const numericAdvance = Number(advancePaid) || 0;
  const balanceDue = Math.max(0, grandTotal - numericAdvance);
  const parsedEstimate = estimateAmount !== '' && estimateAmount != null ? Number(estimateAmount) : null;
  const estimatedBalance =
    grandTotal === 0 && parsedEstimate != null ? Math.max(0, parsedEstimate - numericAdvance) : null;
  const statusMeta = REPAIR_STATUS_META[job.status] ?? REPAIR_STATUS_META.received;
  const savedPendingVendorParts = (job.parts ?? []).filter(
    (p) => p.id && p.source === 'vendor' && p.status === 'pending'
  );
  const openPartRequests = (job.partRequests ?? []).filter((r) => r.status === 'requested');

  const handleRequestVendorParts = async (payload) => {
    const res = await adminRepairService.requestParts(id, payload);
    hydrate(res.repair);
    setEditingDetails(false);
    showSuccess('WhatsApp Ready', `Request prepared for ${res.request?.vendorName || 'vendor'}.`);
    return res;
  };

  const handleReceiveVendorParts = async (payload) => {
    const res = await adminRepairService.receiveParts(id, payload);
    hydrate(res.repair);
    setEditingDetails(false);
    const partsMsg = [
      `${res.receivedCount} part(s) received`,
      res.addedToVendorBalance > 0 ? `${formatINR(res.addedToVendorBalance)} added to vendor payable` : null,
      res.unreceivedCount > 0 ? `${res.unreceivedCount} unchecked returned to Pending` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    showSuccess('Parts Updated', partsMsg);
    return res;
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80 print:border-stone-400">
        <div className="flex items-start gap-3">
          <Link
            to="/admin/services"
            className="p-2 rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 print:hidden"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-stone-900">{job.jobCode}</h1>
              <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${statusMeta.color}`}>
                {statusMeta.label}
              </span>
              {job.billing.isBilled && (
                <Link
                  to={`/admin/purchases/${job.billing.purchaseId}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold"
                >
                  <Receipt className="w-3 h-3" />
                  Billed: {job.billing.invoiceNumber}
                </Link>
              )}
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              {job.customer?.name} · {job.customer?.mobile} · Received{' '}
              {new Date(job.createdAt).toLocaleString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: true,
              })}
              {job.queueNumber ? ` · Queue ${job.queueNumber}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => setShowSlip(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Slip
          </button>
          {!job.billing.isBilled ? (
            <button
              type="button"
              onClick={() => navigate(`/admin/purchases/new?repairJobId=${job.id}`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5" />
              Generate Bill in Sales
            </button>
          ) : (
            <Link
              to={`/admin/purchases/${job.billing.purchaseId}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
            >
              View Invoice
            </Link>
          )}
          {!job.billing.isBilled && (
            <button
              type="button"
              onClick={handleDelete}
              className="p-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
              title="Delete job card"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Status Stepper */}
      <div className="bg-white rounded-xl border border-stone-200/80 p-4 space-y-3 shadow-2xs print:hidden">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs font-semibold text-stone-800">Repair Workflow Status</p>
            {isDelivered && (
              <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 border border-stone-200 text-[10px] font-semibold">
                Finalized · Locked
              </span>
            )}
          </div>
          <input
            type="text"
            value={statusNote}
            onChange={(e) => setStatusNote(e.target.value)}
            placeholder={isDelivered ? 'Optional delivery note...' : 'Optional note when changing status...'}
            className="text-xs px-3 py-1.5 border border-stone-200 rounded-lg w-full sm:w-64 focus:outline-hidden focus:border-brand-600"
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
          {REPAIR_FLOW.map((step, idx) => {
            const done = currentIdx >= 0 && idx < currentIdx;
            const active = step === job.status;
            const locked = isDelivered && !active;
            return (
              <button
                key={step}
                type="button"
                disabled={locked}
                title={locked ? 'Delivered jobs cannot be moved back to an earlier status' : undefined}
                onClick={() => handleStatusChange(step)}
                className={`px-2.5 py-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-brand-600 border-brand-600 text-white cursor-default'
                    : locked
                    ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-700/80 cursor-not-allowed opacity-75'
                    : done
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100 cursor-pointer'
                    : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100 cursor-pointer'
                }`}
              >
                {done && <Check className="w-3 h-3" />}
                {REPAIR_STATUS_META[step].label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-5">
        {/* Left: Device + Diagnosis + Parts/Labour */}
        <div className="lg:col-span-2 space-y-5">
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-3 shadow-2xs text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-stone-900">Device & Reported Issue</h2>
              {!editingDevice ? (
                <button
                  type="button"
                  onClick={() => setEditingDevice(true)}
                  className="px-2.5 py-1 rounded-lg border border-stone-300 bg-white text-[11px] font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer print:hidden"
                >
                  Edit
                </button>
              ) : (
                <div className="flex items-center gap-1.5 print:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      hydrate(job);
                      setEditingDevice(false);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-stone-300 bg-white text-[11px] font-medium text-stone-600 hover:bg-stone-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingDevice}
                    onClick={handleSaveDevice}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-600 text-white text-[11px] font-semibold hover:bg-brand-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-3 h-3" />
                    {savingDevice ? 'Saving...' : 'Save'}
                  </button>
                </div>
              )}
            </div>

            {editingDevice ? (
              <div className="space-y-3">
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Queue No.</label>
                    <input
                      value={deviceForm.queueNumber}
                      maxLength={30}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, queueNumber: e.target.value }))}
                      placeholder="e.g. Q-12"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Branch / Outlet</label>
                    <input
                      value={deviceForm.branch}
                      maxLength={80}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, branch: e.target.value }))}
                      placeholder="Defaults to store name"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Repair Submitted By</label>
                    <select
                      value={deviceForm.submittedBy}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, submittedBy: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
                    >
                      {Object.entries(REPAIR_SUBMITTED_BY_LABELS).map(([val, lbl]) => (
                        <option key={val} value={val}>{lbl}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Alternate No.</label>
                    <input
                      type="tel"
                      value={deviceForm.alternateMobile}
                      maxLength={20}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, alternateMobile: e.target.value }))}
                      placeholder="Optional phone"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg tabular-nums focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Email (optional)</label>
                    <input
                      type="email"
                      value={deviceForm.contactEmail}
                      maxLength={254}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, contactEmail: e.target.value }))}
                      placeholder="name@example.com"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">ID / Reference</label>
                    <input
                      value={deviceForm.idReference}
                      maxLength={80}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, idReference: e.target.value }))}
                      placeholder="Optional ID / ref"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Device Type</label>
                    <select
                      value={deviceForm.type}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, type: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
                    >
                      {Object.entries(REPAIR_DEVICE_LABELS).map(([val, lbl]) => (
                        <option key={val} value={val}>{lbl}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Brand *</label>
                    <input
                      value={deviceForm.brand}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, brand: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Model *</label>
                    <input
                      value={deviceForm.model}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, model: e.target.value }))}
                      placeholder="e.g. Galaxy A54"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">IMEI (15 digits)</label>
                    <input
                      value={deviceForm.imei}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, imei: e.target.value }))}
                      placeholder="356789012345678"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Serial No.</label>
                    <input
                      value={deviceForm.serialNumber}
                      maxLength={30}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, serialNumber: e.target.value }))}
                      placeholder="e.g. SN12345XYZ"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg uppercase focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Color</label>
                    <input
                      value={deviceForm.color}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, color: e.target.value }))}
                      placeholder="e.g. Awesome Black"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Purchase Date</label>
                    <input
                      type="date"
                      value={deviceForm.purchaseDate}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, purchaseDate: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Repair Type</label>
                    <select
                      value={deviceForm.repairType}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, repairType: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
                    >
                      {Object.entries(REPAIR_TYPE_LABELS).map(([val, lbl]) => (
                        <option key={val} value={val}>{lbl}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Data Backup</label>
                    <select
                      value={deviceForm.dataBackup}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, dataBackup: e.target.value }))}
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
                    >
                      <option value="">Not specified</option>
                      {Object.entries(DATA_BACKUP_LABELS).map(([val, lbl]) => (
                        <option key={val} value={val}>{lbl}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Condition</label>
                    <input
                      value={deviceForm.condition}
                      onChange={(e) => setDeviceForm((f) => ({ ...f, condition: e.target.value }))}
                      placeholder="e.g. Minor scratches, cracked screen"
                      className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                    />
                  </div>
                  <UnlockField
                    label="Passcode / Pattern (staff-only)"
                    value={deviceForm.passcodeNote}
                    onChange={(val) => setDeviceForm((f) => ({ ...f, passcodeNote: val }))}
                    compact
                  />
                </div>
                <AccessoriesPicker
                  compact
                  value={deviceForm.accessories}
                  onChange={(val) => setDeviceForm((f) => ({ ...f, accessories: val }))}
                />
                <div className="space-y-1">
                  <label className="font-medium text-stone-700">Fault / Problem *</label>
                  <ProblemAutocomplete
                    required
                    compact
                    value={deviceForm.problem}
                    onChange={(val) => setDeviceForm((f) => ({ ...f, problem: val }))}
                    placeholder="Pick a saved problem or type a new one"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-stone-700">Problem Details</label>
                  <textarea
                    rows={2}
                    value={deviceForm.details}
                    onChange={(e) => setDeviceForm((f) => ({ ...f, details: e.target.value }))}
                    className="w-full px-3 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div><span className="text-stone-500">Queue No.:</span> <span className="font-medium text-stone-900">{job.queueNumber || '—'}</span></div>
                  <div><span className="text-stone-500">Branch / Outlet:</span> <span className="font-medium text-stone-900">{job.branch || '—'}</span></div>
                  <div><span className="text-stone-500">Submitted By:</span> <span className="font-medium text-stone-900">{REPAIR_SUBMITTED_BY_LABELS[job.submittedBy] ?? 'Customer'}</span></div>
                  <div><span className="text-stone-500">Alternate No.:</span> <span className="font-medium text-stone-900 tabular-nums">{job.alternateMobile || '—'}</span></div>
                  <div><span className="text-stone-500">Email:</span> <span className="font-medium text-stone-900 break-all">{job.contactEmail || job.customer?.email || '—'}</span></div>
                  <div><span className="text-stone-500">ID / Reference:</span> <span className="font-medium text-stone-900">{job.idReference || '—'}</span></div>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
                  <div><span className="text-stone-500">Type:</span> <span className="font-medium text-stone-900">{REPAIR_DEVICE_LABELS[job.device.type] ?? job.device.type}</span></div>
                  <div><span className="text-stone-500">Device:</span> <span className="font-medium text-stone-900">{job.device.brand}{job.device.model && job.device.model !== '—' ? ` ${job.device.model}` : ''}</span></div>
                  <div><span className="text-stone-500">Color:</span> <span className="font-medium text-stone-900">{job.device.color || '—'}</span></div>
                  <div><span className="text-stone-500">IMEI:</span> <span className="font-medium text-stone-900 font-mono text-[11px]">{job.device.imei || '—'}</span></div>
                  <div><span className="text-stone-500">Serial No.:</span> <span className="font-medium text-stone-900 font-mono text-[11px]">{job.device.serialNumber || '—'}</span></div>
                  <div><span className="text-stone-500">Purchase Date:</span> <span className="font-medium text-stone-900">{job.device.purchaseDate ? formatDate(job.device.purchaseDate) : '—'}</span></div>
                  <div><span className="text-stone-500">Repair Type:</span> <span className="font-medium text-stone-900">{REPAIR_TYPE_LABELS[job.repairType] ?? 'Repair'}</span></div>
                  <div><span className="text-stone-500">Data Backup:</span> <span className="font-medium text-stone-900">{job.dataBackup ? (DATA_BACKUP_LABELS[job.dataBackup] ?? job.dataBackup) : '—'}</span></div>
                  <div><span className="text-stone-500">Received By:</span> <span className="font-medium text-stone-900">{job.receivedBy || '—'}</span></div>
                  <div><span className="text-stone-500">Condition:</span> <span className="font-medium text-stone-900">{job.device.condition || '—'}</span></div>
                  <div className="sm:col-span-2"><span className="text-stone-500">Accessories:</span> <span className="font-medium text-stone-900">{job.device.accessories?.length ? job.device.accessories.join(', ') : 'None'}</span></div>
                  <div className="print:hidden flex items-center gap-2">
                    <span className="text-stone-500">Unlock:</span>
                    {(() => {
                      const parsed = parsePasscodeNote(job.device.passcodeNote);
                      if (parsed.mode === 'pattern' && parsed.pattern.length > 0) {
                        return (
                          <button
                            type="button"
                            onClick={() => setViewingPattern(true)}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-900 font-medium tabular-nums cursor-pointer"
                            title="Click to view full pattern"
                          >
                            <PatternMiniPreview pattern={parsed.pattern} size={22} />
                            <span>{formatPatternSequence(parsed.pattern)}</span>
                          </button>
                        );
                      }
                      return (
                        <span className="font-medium text-stone-900">
                          {parsed.pin || '—'}
                        </span>
                      );
                    })()}
                  </div>
                </div>
                <div className="pt-2 border-t border-stone-100">
                  <p className="text-stone-500">Fault / Problem Described by Customer:</p>
                  <p className="font-medium text-stone-900 mt-0.5">{job.issue.problem}</p>
                  {job.issue.details && <p className="text-stone-600 mt-1">{job.issue.details}</p>}
                </div>
              </>
            )}
          </div>

          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-4 shadow-2xs text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-stone-900">Diagnosis, Estimate & Parts</h2>
                {!editingDetails && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold">
                    <Check className="w-3 h-3" />
                    Saved
                  </span>
                )}
              </div>
              {!editingDetails ? (
                <button
                  type="button"
                  onClick={() => setEditingDetails(true)}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-[11px] font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer print:hidden"
                >
                  Edit
                </button>
              ) : (
                <div className="flex items-center gap-1.5 print:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      hydrate(job);
                      setEditingDetails(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-[11px] font-medium text-stone-600 hover:bg-stone-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSave({ advance: false })}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-600 text-brand-700 bg-white font-semibold hover:bg-brand-50 disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save'}
                  </button>
                  {currentIdx >= 0 && currentIdx < REPAIR_FLOW.length - 1 && (
                    <button
                      type="button"
                      onClick={() => handleSave({ advance: true })}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : `Save & Next (${REPAIR_STATUS_META[REPAIR_FLOW[currentIdx + 1]].label})`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {!editingDetails ? (
              <div className="space-y-3">
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-stone-500 block">Assigned Technician</span>
                    <span className="font-semibold text-stone-900">{job.assignedTechnician || '—'}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block">Estimate</span>
                    <span className="font-semibold text-stone-900 tabular-nums">
                      {job.estimate?.amount != null ? formatINR(job.estimate.amount) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-stone-500 block">Expected Delivery</span>
                    <span className="font-semibold text-stone-900">
                      {job.estimate?.expectedDate ? formatDate(job.estimate.expectedDate) : '—'}
                    </span>
                  </div>
                </div>

                {job.issue?.diagnosis && (
                  <div className="pt-2 border-t border-stone-100">
                    <span className="text-stone-500 block">Diagnosis Notes</span>
                    <p className="font-medium text-stone-800 mt-0.5 whitespace-pre-line">{job.issue.diagnosis}</p>
                  </div>
                )}

                <div className="pt-2 border-t border-stone-100 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-stone-800 block">Spare Parts Used</span>
                    <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                      {savedPendingVendorParts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowRequestModal(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 cursor-pointer"
                        >
                          <MessageCircle className="w-3 h-3" />
                          Send to Vendor ({savedPendingVendorParts.length})
                        </button>
                      )}
                    </div>
                  </div>
                  {openPartRequests.length > 0 && (
                    <div className="space-y-1.5 print:hidden">
                      {openPartRequests.map((req) => (
                        <div
                          key={req.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-violet-50 border border-violet-200"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-violet-900">
                              Waiting on {req.vendorName}
                              <span className="text-violet-600 font-normal"> · {req.parts.length} part(s)</span>
                            </p>
                            <p className="text-[10.5px] text-violet-700 truncate">
                              {req.parts.map((p) => `${p.name} (×${p.qty})`).join(', ')}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setReceivingRequest(req)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-semibold hover:bg-violet-700 cursor-pointer shrink-0"
                          >
                            <PackageCheck className="w-3 h-3" />
                            Receive Parts
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {job.parts?.length > 0 ? (
                    <div className="divide-y divide-stone-100 rounded-lg border border-stone-100 overflow-hidden">
                      {job.parts.map((p, idx) => (
                        <div key={p.id || idx} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-stone-50/50">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="font-medium text-stone-900">
                              {p.name} <span className="text-stone-400 font-normal">× {p.qty}</span>
                            </span>
                            <PartStatusBadge source={p.source} status={p.status} vendorName={p.vendorName} />
                          </div>
                          <div className="text-right tabular-nums">
                            {p.source === 'vendor' && (p.status === 'pending' || p.status === 'requested') ? (
                              <span className="text-[11px] text-stone-400 italic">Price on receipt</span>
                            ) : (
                              <>
                                <span className="font-semibold text-stone-900">{formatINR(p.amount)}</span>
                                {p.source === 'vendor' && p.vendorAmount > 0 && (
                                  <span className="block text-[10px] text-stone-500">
                                    Vendor Cost: {formatINR(p.vendorAmount)}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-stone-400 italic">No spare parts added.</p>
                  )}
                </div>

                <div className="grid sm:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
                  <div>
                    <span className="text-stone-500 block">Service Charge</span>
                    <span className="font-semibold text-stone-900 tabular-nums">{formatINR(job.totals?.labourCharge ?? 0)}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block">Advance Paid</span>
                    <span className="font-semibold text-emerald-700 tabular-nums">{formatINR(job.totals?.advancePaid ?? 0)}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block">Payment Mode</span>
                    <span className="font-semibold text-stone-900">
                      {job.advancePaymentMode ? (ADVANCE_PAYMENT_MODE_LABELS[job.advancePaymentMode] ?? job.advancePaymentMode) : '—'}
                    </span>
                  </div>
                </div>

                {job.notes && (
                  <div className="pt-2 border-t border-stone-100 print:hidden">
                    <span className="text-stone-500 block">Internal Notes</span>
                    <p className="font-medium text-stone-700 mt-0.5 whitespace-pre-line">{job.notes}</p>
                  </div>
                )}
              </div>
            ) : (
            <>

            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Assigned Technician</label>
                <input
                  list="detail-technicians-list"
                  value={technician}
                  onChange={(e) => setTechnician(e.target.value)}
                  placeholder="Pick or type name"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                />
                <datalist id="detail-technicians-list">
                  {technicians.map((t) => (
                    <option key={t.id} value={t.name}>{t.roleLabel}</option>
                  ))}
                </datalist>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Estimate (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={estimateAmount}
                  onChange={(e) => setEstimateAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Expected Delivery</label>
                <input
                  type="date"
                  value={expectedDate}
                  onChange={(e) => setExpectedDate(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-medium text-stone-700">Diagnosis Notes</label>
              <textarea
                rows={2}
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                placeholder="Technician findings..."
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>

            {/* Spare parts list */}
            <div className="space-y-2 pt-2 border-t border-stone-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="font-semibold text-stone-800">Spare Parts Used</label>
                  <p className="text-[10.5px] text-stone-500">
                    Choose <strong>Self</strong> (in-house stock) or <strong>Vendor</strong> (save first, then send on WhatsApp — no price needed).
                  </p>
                </div>
                <div className="flex items-center gap-2 print:hidden">
                  {savedPendingVendorParts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowRequestModal(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 cursor-pointer"
                    >
                      <MessageCircle className="w-3 h-3" />
                      Send to Vendor ({savedPendingVendorParts.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setParts((prev) => [...prev, { name: '', qty: 1, rate: 0, source: 'self', status: 'self' }])}
                    className="inline-flex items-center gap-1 text-brand-700 font-semibold hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Part
                  </button>
                </div>
              </div>
              {parts.length === 0 ? (
                <p className="text-stone-400 italic">No spare parts added yet.</p>
              ) : (
                <div className="space-y-2">
                  {parts.map((p, idx) => {
                    const q = String(p.name || '').trim().toLowerCase();
                    const matches = serviceProducts
                      .filter((sp) => !q || sp.name.toLowerCase().includes(q) || (sp.brand || '').toLowerCase().includes(q))
                      .slice(0, 8);
                    const isVendor = (p.source ?? 'self') === 'vendor';
                    const awaitingVendor = isVendor && p.status !== 'received';
                    return (
                      <div key={p.id || idx} className="space-y-1">
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-5 relative">
                            <input
                              placeholder="Pick service product or type part..."
                              value={p.name}
                              onFocus={() => setOpenPartIdx(idx)}
                              onBlur={() => setTimeout(() => setOpenPartIdx((cur) => (cur === idx ? null : cur)), 150)}
                              onChange={(e) => {
                                const val = e.target.value;
                                setOpenPartIdx(idx);
                                setParts((prev) => prev.map((x, i) => (i === idx ? { ...x, name: val } : x)));
                              }}
                              className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                            />
                            {openPartIdx === idx && matches.length > 0 && (
                              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-stone-200 rounded-lg shadow-lg z-30 max-h-48 overflow-y-auto print:hidden">
                                {matches.map((sp) => (
                                  <button
                                    key={sp.id}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      setParts((prev) =>
                                        prev.map((x, i) =>
                                          i === idx
                                            ? {
                                                ...x,
                                                name: sp.name,
                                                rate: awaitingVendor ? 0 : sp.lastPrice != null ? sp.lastPrice : x.rate,
                                              }
                                            : x
                                        )
                                      );
                                      setOpenPartIdx(null);
                                    }}
                                    className="w-full text-left px-3 py-2 hover:bg-stone-50 flex items-center justify-between gap-2 border-b border-stone-100 last:border-0 cursor-pointer"
                                  >
                                    <span className="truncate font-medium text-stone-900">
                                      {sp.name}
                                      {sp.brand ? <span className="text-stone-400 font-normal"> · {sp.brand}</span> : null}
                                    </span>
                                    {sp.lastPrice != null && (
                                      <span className="shrink-0 font-semibold text-emerald-700 tabular-nums">
                                        {formatINR(sp.lastPrice)}
                                      </span>
                                    )}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <select
                            value={isVendor ? 'vendor' : 'self'}
                            disabled={p.status === 'received' || p.status === 'requested'}
                            onChange={(e) => {
                              const nextSource = e.target.value;
                              setParts((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        source: nextSource,
                                        status: nextSource === 'vendor' ? 'pending' : 'self',
                                        rate: nextSource === 'vendor' ? 0 : x.rate,
                                      }
                                    : x
                                )
                              );
                            }}
                            className="col-span-2 px-1.5 py-1.5 border border-stone-300 rounded-lg bg-white text-[11px] font-medium disabled:opacity-60"
                          >
                            <option value="self">Self</option>
                            <option value="vendor">Vendor</option>
                          </select>
                          <input
                            type="number"
                            min="1"
                            placeholder="Qty"
                            value={p.qty}
                            onChange={(e) => setParts((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))}
                            className="col-span-1 px-1 py-1.5 border border-stone-300 rounded-lg text-center"
                          />
                          <input
                            type="number"
                            min="0"
                            disabled={awaitingVendor}
                            placeholder={awaitingVendor ? 'On receipt' : 'Price'}
                            value={awaitingVendor ? '' : p.rate}
                            onChange={(e) => setParts((prev) => prev.map((x, i) => (i === idx ? { ...x, rate: e.target.value } : x)))}
                            className="col-span-3 px-2 py-1.5 border border-stone-300 rounded-lg text-right disabled:bg-stone-100 disabled:text-stone-400"
                          />
                          <button
                            type="button"
                            onClick={() => setParts((prev) => prev.filter((_, i) => i !== idx))}
                            className="col-span-1 text-stone-400 hover:text-rose-600 flex justify-center cursor-pointer print:hidden"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {p.id && isVendor && (
                          <div className="pl-1 flex items-center gap-2">
                            <PartStatusBadge source={p.source} status={p.status} vendorName={p.vendorName} />
                            {p.status === 'received' && p.vendorAmount > 0 && (
                              <span className="text-[10px] text-stone-500">Vendor Cost: {formatINR(p.vendorAmount)}</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid sm:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Service Charge (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={labourCharge}
                  onChange={(e) => setLabourCharge(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Advance Paid (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={advancePaid}
                  onChange={(e) => setAdvancePaid(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Payment Mode</label>
                <select
                  value={advancePaymentMode}
                  onChange={(e) => setAdvancePaymentMode(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
                >
                  <option value="">Not specified</option>
                  {Object.entries(ADVANCE_PAYMENT_MODE_LABELS).map(([val, lbl]) => (
                    <option key={val} value={val}>{lbl}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1 print:hidden">
              <label className="font-medium text-stone-700">Internal Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg"
              />
            </div>
            </>
            )}
          </div>
        </div>

        {/* Right: Cost Summary + Timeline */}
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-2.5 shadow-2xs text-xs">
            <h2 className="text-sm font-semibold text-stone-900">Cost Summary</h2>
            <div className="flex justify-between"><span className="text-stone-500">Parts Total</span><span className="tabular-nums font-medium">{formatINR(partsTotal)}</span></div>
            <div className="flex justify-between"><span className="text-stone-500">Service Charge</span><span className="tabular-nums font-medium">{formatINR(Number(labourCharge) || 0)}</span></div>
            <div className="flex justify-between pt-2 border-t border-stone-100 text-sm font-semibold text-stone-900">
              <span>Total</span><span className="tabular-nums">{formatINR(grandTotal)}</span>
            </div>
            <div className="flex justify-between text-emerald-700"><span>Advance Paid</span><span className="tabular-nums">- {formatINR(numericAdvance)}</span></div>
            <div className="flex justify-between pt-2 border-t border-stone-100 font-semibold text-stone-900">
              <span>{estimatedBalance != null ? 'Est. Balance' : 'Balance Due'}</span>
              <span className="tabular-nums">{formatINR(estimatedBalance != null ? estimatedBalance : balanceDue)}</span>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-3 shadow-2xs text-xs print:hidden">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-stone-900">Device Photos</h2>
              <span className="text-[10.5px] text-stone-400">Front · Back · Optional</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'front', label: '1. Front' },
                { key: 'back', label: '2. Back' },
                { key: 'extra', label: '3. Extra' },
              ].map(({ key, label }) => {
                const url = repairImageUrl(job.images?.[key]);
                const busy = uploadingSlot === key;
                return (
                  <div key={key} className="space-y-1">
                    <div className="relative aspect-square rounded-lg border border-dashed border-stone-300 bg-stone-50 overflow-hidden flex items-center justify-center">
                      {url ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setViewingPhoto({ url, label })}
                            className="w-full h-full cursor-pointer"
                            title={`View ${label}`}
                          >
                            <img src={url} alt={`${job.jobCode} ${label}`} className="w-full h-full object-contain p-0.5 bg-white" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRemovePhoto(key)}
                            className="absolute top-1 right-1 w-4.5 h-4.5 rounded-full bg-stone-900/80 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                            aria-label={`Remove ${label} photo`}
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </>
                      ) : (
                        <label className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-stone-400 hover:text-brand-600 cursor-pointer text-center px-1">
                          <ImagePlus className="w-4 h-4" />
                          <span className="text-[9.5px] font-medium">{busy ? '...' : label}</span>
                          <input
                            type="file"
                            accept={IMAGE_ACCEPT}
                            capture="environment"
                            disabled={busy}
                            className="hidden"
                            onChange={(e) => {
                              handleUploadPhoto(key, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[9.5px] text-stone-500 font-medium">{label}</span>
                      {url && (
                        <label className="text-[9.5px] font-semibold text-brand-600 hover:underline cursor-pointer">
                          {busy ? '...' : 'Replace'}
                          <input
                            type="file"
                            accept={IMAGE_ACCEPT}
                            capture="environment"
                            disabled={busy}
                            className="hidden"
                            onChange={(e) => {
                              handleUploadPhoto(key, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-3 shadow-2xs text-xs print:hidden">
            <h2 className="text-sm font-semibold text-stone-900">Status History</h2>
            <div className="space-y-3">
              {[...(job.statusHistory ?? [])].reverse().map((h, i) => (
                <div key={i} className="border-l-2 border-brand-300 pl-3">
                  <p className="font-semibold text-stone-900">{h.label}</p>
                  {h.note && <p className="text-stone-600">{h.note}</p>}
                  <p className="text-[10.5px] text-stone-400">{new Date(h.at).toLocaleString('en-IN')}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {(showSlip || (Boolean(job) && searchParams.get('slip') === '1')) && (
        <RepairSlipModal
          isOpen
          job={job}
          onClose={() => {
            setShowSlip(false);
            if (searchParams.get('slip')) {
              const next = new URLSearchParams(searchParams);
              next.delete('slip');
              setSearchParams(next, { replace: true });
            }
          }}
        />
      )}

      {viewingPattern && (
        <PatternLockModal
          readOnly
          initialPattern={parsePasscodeNote(job.device.passcodeNote).pattern}
          onClose={() => setViewingPattern(false)}
        />
      )}

      {showRequestModal && (
        <RequestVendorPartsModal
          refCode={job.jobCode}
          deviceLabel={[job.device?.brand, job.device?.model].filter((x) => x && x !== '—').join(' ')}
          pendingParts={savedPendingVendorParts}
          onClose={() => setShowRequestModal(false)}
          onSubmit={handleRequestVendorParts}
        />
      )}

      {receivingRequest && (
        <ReceiveVendorPartsModal
          request={receivingRequest}
          customerPriceLabel="Customer Price (₹)"
          onClose={() => setReceivingRequest(null)}
          onSubmit={handleReceiveVendorParts}
        />
      )}

      {viewingPhoto && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Repair device photo"
          onClick={() => setViewingPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-stone-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-100 bg-stone-50 text-xs">
              <span className="font-semibold text-stone-900">{job.jobCode} · {viewingPhoto.label}</span>
              <button
                type="button"
                onClick={() => setViewingPhoto(null)}
                className="p-1.5 rounded-full bg-stone-200/70 hover:bg-stone-300 text-stone-700 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-stone-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={viewingPhoto.url}
                alt={viewingPhoto.label}
                className="max-w-full max-h-[68vh] object-contain rounded-lg border border-stone-200 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
