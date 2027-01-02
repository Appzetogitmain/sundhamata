import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ExternalLink,
  Image as ImageIcon,
  MessageCircle,
  Plus,
  Receipt,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  ADVANCE_PAYMENT_MODE_LABELS,
  DATA_BACKUP_LABELS,
  REPAIR_DEVICE_LABELS,
  REPAIR_STATUS_META,
  REPAIR_SUBMITTED_BY_LABELS,
  REPAIR_TYPE_LABELS,
  adminRepairService,
  formatDeviceIdentifier,
  getExtraRepairImages,
  repairImageUrl,
} from '../../../services/adminRepairService';
import { adminProductService } from '../../../services/adminProductService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';
import { PartStatusBadge } from './VendorPartsModals';
import {
  PatternLockModal,
  PatternMiniPreview,
  formatPatternSequence,
  parsePasscodeNote,
} from './UnlockField';

const InfoItem = ({ label, value, mono = false, className = '' }) => (
  <div className={`min-w-0 ${className}`}>
    <span className="text-[10.5px] font-medium text-stone-500 block">{label}</span>
    <span
      className={`text-[12px] font-medium break-words ${mono ? 'font-mono text-[11.5px]' : ''} ${
        value ? 'text-stone-900' : 'text-stone-400'
      }`}
    >
      {value || '—'}
    </span>
  </div>
);

/**
 * Opens a repair job card in FULL inside WhatsApp Order so admin can review every
 * detail recorded on the job and add/manage the required spare parts directly here.
 */
export const WhatsAppJobOrderModal = ({ jobId, onClose, onSaved }) => {
  const { showSuccess, showError } = useToast();

  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [parts, setParts] = useState([]);
  const [serviceProducts, setServiceProducts] = useState([]);
  const [openPartIdx, setOpenPartIdx] = useState(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [viewingPattern, setViewingPattern] = useState(false);
  const [viewingPhoto, setViewingPhoto] = useState(null);

  useEffect(() => {
    let active = true;
    adminRepairService
      .get(jobId)
      .then((data) => {
        if (!active) return;
        setJob(data);
        setParts((data.parts ?? []).map((p) => ({ ...p })));
        setDirty(false);
        setLoadError('');
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err.message || 'Could not load repair job details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [jobId]);

  useEffect(() => {
    adminProductService
      .list({ category: 'service', limit: 100 })
      .then((res) => setServiceProducts(res.items ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !viewingPhoto && !viewingPattern) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, viewingPhoto, viewingPattern]);

  const updatePart = (idx, updater) => {
    setDirty(true);
    setParts((prev) => prev.map((x, i) => (i === idx ? updater(x) : x)));
  };

  const addPartRow = () => {
    setDirty(true);
    setParts((prev) => [
      ...prev,
      { name: '', qty: 1, rate: 0, vendorCost: 0, source: 'vendor', status: 'pending' },
    ]);
  };

  const removePartRow = (idx) => {
    setDirty(true);
    setParts((prev) => prev.filter((_, i) => i !== idx));
  };

  const isClosedJob = job?.status === 'delivered' || job?.status === 'cancelled';

  const handleSave = async ({ goToQueue = false } = {}) => {
    if (!job || isClosedJob) return;
    if (!dirty && goToQueue) {
      onSaved?.(job, { goToQueue: true });
      return;
    }

    const nonEmpty = parts.filter((p) => String(p.name || '').trim());
    for (const p of nonEmpty) {
      const qtyNum = Number(p.qty);
      if (!Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > 100) {
        showError('Invalid quantity', `Quantity for "${p.name.trim()}" must be between 1 and 100.`);
        return;
      }
      if (p.source === 'self' || p.status === 'received') {
        const rateNum = Number(p.rate);
        if (Number.isNaN(rateNum) || rateNum < 0) {
          showError('Invalid price', `Enter a valid price for "${p.name.trim()}".`);
          return;
        }
      }
    }

    if (nonEmpty.length > 30) {
      showError('Too many parts', 'A single job card can have at most 30 spare parts.');
      return;
    }

    setSaving(true);
    try {
      const cleanedParts = nonEmpty.map((p) => ({
        ...(p.id ? { id: p.id } : {}),
        name: String(p.name).trim(),
        qty: Number(p.qty) || 1,
        rate: p.source === 'vendor' && p.status !== 'received' ? 0 : Number(p.rate) || 0,
        vendorCost: p.source === 'vendor' ? Number(p.vendorCost) || 0 : 0,
        source: p.source ?? 'vendor',
        ...(p.status ? { status: p.status } : {}),
      }));

      const updated = await adminRepairService.update(job.id, { parts: cleanedParts });
      setJob(updated);
      setParts((updated.parts ?? []).map((p) => ({ ...p })));
      setDirty(false);

      const pendingCount = (updated.parts ?? []).filter(
        (p) => p.source === 'vendor' && p.status === 'pending'
      ).length;

      showSuccess(
        'Spare parts saved',
        pendingCount > 0
          ? `${updated.jobCode}: ${pendingCount} pending vendor part${pendingCount === 1 ? '' : 's'} ready in the Pending Queue.`
          : `${updated.jobCode}: spare parts updated.`
      );
      onSaved?.(updated, { goToQueue });
    } catch (err) {
      showError('Save failed', err.message || 'Could not save spare parts.');
    } finally {
      setSaving(false);
    }
  };

  const partsTotal = parts.reduce((sum, p) => {
    const qty = Number(p.qty) || 0;
    const rate = p.source === 'vendor' && p.status !== 'received' ? 0 : Number(p.rate) || 0;
    return sum + qty * rate;
  }, 0);
  const labourCharge = Number(job?.totals?.labourCharge ?? 0);
  const grandTotal = partsTotal + labourCharge;
  const advancePaid = Number(job?.totals?.advancePaid ?? 0);
  const balanceDue = Math.max(0, grandTotal - advancePaid);
  const estimatedBalance =
    grandTotal === 0 && job?.estimate?.amount != null
      ? Math.max(0, Number(job.estimate.amount) - advancePaid)
      : null;

  const pendingVendorCount = parts.filter(
    (p) => String(p.name || '').trim() && (p.source ?? 'vendor') === 'vendor' && (p.status ?? 'pending') === 'pending'
  ).length;
  const openRequests = (job?.partRequests ?? []).filter((r) => r.status === 'requested');
  const statusMeta = job ? REPAIR_STATUS_META[job.status] ?? REPAIR_STATUS_META.received : null;
  const parsedUnlock = job ? parsePasscodeNote(job.device?.passcodeNote) : { mode: 'pin', pin: '' };
  const extraPhotos = job ? getExtraRepairImages(job.images) : [];
  const photoItems = job
    ? [
        { id: 'front', label: '1. Front', url: repairImageUrl(job.images?.front) },
        { id: 'back', label: '2. Back', url: repairImageUrl(job.images?.back) },
        ...extraPhotos.map((img, idx) => ({
          id: img.key,
          label: `${idx + 3}. Extra`,
          url: repairImageUrl(img),
        })),
      ]
    : [];
  const hasAnyPhoto = photoItems.some((p) => Boolean(p.url));

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 backdrop-blur-[1px] p-2 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Job card details and spare parts"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-2xl border border-stone-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-stone-200/80 bg-stone-50/70 flex flex-wrap items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              {job ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base sm:text-lg font-semibold text-stone-900 font-mono">
                      {job.jobCode}
                    </h2>
                    {job.queueNumber && (
                      <span className="px-2 py-0.5 rounded-md bg-stone-100 border border-stone-200 text-stone-700 font-mono text-[10.5px] font-semibold">
                        {job.queueNumber}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${statusMeta.color}`}>
                      {statusMeta.label}
                    </span>
                    {job.billing?.isBilled && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold">
                        <Receipt className="w-3 h-3" />
                        Billed: {job.billing.invoiceNumber}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-500 mt-0.5">
                    <strong className="text-stone-800">{job.customer?.name || '—'}</strong>
                    {job.customer?.mobile ? ` · ${job.customer.mobile}` : ''}
                    {' · '}Received{' '}
                    {new Date(job.createdAt).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: true,
                    })}
                  </p>
                </>
              ) : (
                <h2 className="text-base font-semibold text-stone-900">Job Card Details</h2>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {job && (
                <Link
                  to={`/admin/services/${job.id}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-[11px] font-semibold text-stone-700"
                >
                  <ExternalLink className="w-3 h-3" />
                  Open Job Card
                </Link>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/70 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 text-xs bg-stone-50/40">
            {loading && (
              <div className="space-y-3">
                <div className="h-28 rounded-xl bg-white border border-stone-200 animate-pulse" />
                <div className="h-44 rounded-xl bg-white border border-stone-200 animate-pulse" />
                <div className="h-36 rounded-xl bg-white border border-stone-200 animate-pulse" />
              </div>
            )}

            {!loading && loadError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700 font-medium">
                {loadError}
              </div>
            )}

            {!loading && job && (
              <>
                {/* 1. Full Job Details */}
                <div className="grid lg:grid-cols-3 gap-4 items-start">
                  <div className="lg:col-span-2 space-y-4">
                    {/* Customer & Intake */}
                    <div className="bg-white rounded-xl border border-stone-200/80 p-4 space-y-3 shadow-2xs">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                        Customer &amp; Intake Information
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <InfoItem label="Customer Name" value={job.customer?.name} />
                        <InfoItem label="Mobile" value={job.customer?.mobile} mono />
                        <InfoItem label="Customer Code" value={job.customer?.customerCode} mono />
                        <InfoItem label="Alternate No." value={job.alternateMobile} mono />
                        <InfoItem label="Email" value={job.contactEmail || job.customer?.email} />
                        <InfoItem label="Queue No." value={job.queueNumber} mono />
                        <InfoItem label="Branch / Outlet" value={job.branch} />
                        <InfoItem
                          label="Submitted By"
                          value={REPAIR_SUBMITTED_BY_LABELS[job.submittedBy] ?? job.submittedBy}
                        />
                        <InfoItem label="ID / Reference" value={job.idReference} />
                        <InfoItem label="Received By" value={job.receivedBy} />
                      </div>
                    </div>

                    {/* Device Details */}
                    <div className="bg-white rounded-xl border border-stone-200/80 p-4 space-y-3 shadow-2xs">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                        Device Details
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <InfoItem
                          label="Device Type"
                          value={REPAIR_DEVICE_LABELS[job.device?.type] ?? job.device?.type}
                        />
                        <InfoItem
                          label="Brand & Model"
                          value={[job.device?.brand, job.device?.model !== '—' ? job.device?.model : '']
                            .filter(Boolean)
                            .join(' ')}
                        />
                        <InfoItem label="Color" value={job.device?.color} />
                        <InfoItem label="IMEI / Serial No." value={formatDeviceIdentifier(job.device)} mono />
                        <InfoItem
                          label="Repair Type"
                          value={REPAIR_TYPE_LABELS[job.repairType] ?? job.repairType}
                        />
                        <InfoItem
                          label="Data Backup"
                          value={job.dataBackup ? (DATA_BACKUP_LABELS[job.dataBackup] ?? job.dataBackup) : null}
                        />
                        <div className="min-w-0">
                          <span className="text-[10.5px] font-medium text-stone-500 block">Unlock / Passcode</span>
                          {parsedUnlock.mode === 'pattern' && parsedUnlock.pattern.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => setViewingPattern(true)}
                              className="mt-0.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-900 font-medium tabular-nums cursor-pointer"
                            >
                              <PatternMiniPreview pattern={parsedUnlock.pattern} size={22} />
                              <span>{formatPatternSequence(parsedUnlock.pattern)}</span>
                            </button>
                          ) : (
                            <span className={`text-[12px] font-medium ${parsedUnlock.pin ? 'text-stone-900' : 'text-stone-400'}`}>
                              {parsedUnlock.pin || '—'}
                            </span>
                          )}
                        </div>
                        <InfoItem
                          label="Physical Condition"
                          value={job.device?.condition}
                          className="col-span-2 sm:col-span-3"
                        />
                        <InfoItem
                          label="Accessories Received"
                          value={job.device?.accessories?.length ? job.device.accessories.join(', ') : 'None'}
                          className="col-span-2 sm:col-span-3"
                        />
                      </div>
                    </div>

                    {/* Issue, Diagnosis & Notes */}
                    <div className="bg-white rounded-xl border border-stone-200/80 p-4 space-y-3 shadow-2xs">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                        Problem, Diagnosis &amp; Notes
                      </h3>
                      <div className="space-y-2.5">
                        <div>
                          <span className="text-[10.5px] font-medium text-stone-500 block">
                            Fault / Problem Described by Customer
                          </span>
                          <p className="text-[13px] font-semibold text-stone-900 mt-0.5">
                            {job.issue?.problem || '—'}
                          </p>
                        </div>
                        {job.issue?.details && (
                          <div>
                            <span className="text-[10.5px] font-medium text-stone-500 block">Problem Details</span>
                            <p className="text-stone-700 mt-0.5 whitespace-pre-line">{job.issue.details}</p>
                          </div>
                        )}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
                          <InfoItem label="Assigned Technician" value={job.assignedTechnician} />
                          <InfoItem
                            label="Estimate Amount"
                            value={job.estimate?.amount != null ? formatINR(job.estimate.amount) : null}
                          />
                          <InfoItem
                            label="Expected Delivery"
                            value={job.estimate?.expectedDate ? formatDate(job.estimate.expectedDate) : null}
                          />
                        </div>
                        {job.issue?.diagnosis && (
                          <div className="pt-2 border-t border-stone-100">
                            <span className="text-[10.5px] font-medium text-stone-500 block">Diagnosis Notes</span>
                            <p className="text-stone-800 mt-0.5 whitespace-pre-line">{job.issue.diagnosis}</p>
                          </div>
                        )}
                        {job.notes && (
                          <div className="pt-2 border-t border-stone-100">
                            <span className="text-[10.5px] font-medium text-stone-500 block">Internal Notes</span>
                            <p className="text-stone-700 mt-0.5 whitespace-pre-line">{job.notes}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Rail: Cost Summary & Device Photos */}
                  <div className="space-y-4">
                    <div className="bg-white rounded-xl border border-stone-200/80 p-4 space-y-2 shadow-2xs">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                        Cost Summary
                      </h3>
                      <div className="flex justify-between">
                        <span className="text-stone-500">Parts Total</span>
                        <span className="tabular-nums font-medium text-stone-900">{formatINR(partsTotal)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-stone-500">Service Charge</span>
                        <span className="tabular-nums font-medium text-stone-900">{formatINR(labourCharge)}</span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-stone-100 font-semibold text-stone-900">
                        <span>Total</span>
                        <span className="tabular-nums">{formatINR(grandTotal)}</span>
                      </div>
                      <div className="flex justify-between text-emerald-700">
                        <span>
                          Advance Paid
                          {job.advancePaymentMode
                            ? ` (${ADVANCE_PAYMENT_MODE_LABELS[job.advancePaymentMode] ?? job.advancePaymentMode})`
                            : ''}
                        </span>
                        <span className="tabular-nums">- {formatINR(advancePaid)}</span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-stone-100 font-semibold text-stone-900">
                        <span>{estimatedBalance != null ? 'Est. Balance' : 'Balance Due'}</span>
                        <span className="tabular-nums">
                          {formatINR(estimatedBalance != null ? estimatedBalance : balanceDue)}
                        </span>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-stone-200/80 p-4 space-y-2.5 shadow-2xs">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                        Device Photos
                      </h3>
                      {hasAnyPhoto ? (
                        <div className="grid grid-cols-3 gap-2">
                          {photoItems.map(({ id: photoId, label, url }) => {
                            if (!url) {
                              return (
                                <div
                                  key={photoId}
                                  className="aspect-square rounded-lg border border-dashed border-stone-200 bg-stone-50 flex flex-col items-center justify-center text-stone-300 text-[9.5px]"
                                >
                                  <ImageIcon className="w-3.5 h-3.5 mb-0.5" />
                                  {label}
                                </div>
                              );
                            }
                            return (
                              <button
                                key={photoId}
                                type="button"
                                onClick={() => setViewingPhoto({ url, label })}
                                className="group space-y-1 text-left cursor-pointer"
                                title={`View ${label}`}
                              >
                                <div className="aspect-square rounded-lg border border-stone-200 bg-white overflow-hidden">
                                  <img
                                    src={url}
                                    alt={`${job.jobCode} ${label}`}
                                    className="w-full h-full object-contain p-0.5 group-hover:scale-105 transition-transform"
                                  />
                                </div>
                                <span className="text-[9.5px] font-medium text-stone-500 block text-center">
                                  {label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-stone-400 italic text-[11px]">No device photos uploaded.</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* 2. Spare Parts Editor */}
                <div className="bg-white rounded-xl border-2 border-emerald-200/80 p-4 sm:p-5 space-y-3.5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-2">
                        <MessageCircle className="w-4 h-4 text-emerald-600" />
                        Spare Parts Required for {job.jobCode}
                      </h3>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        {isClosedJob
                          ? `This job is ${statusMeta.label.toLowerCase()}. Parts are shown read-only.`
                          : 'Add spare parts as Vendor (queued for one combined WhatsApp order) or Self (in-house stock), then click Save Parts.'}
                      </p>
                    </div>
                    {!isClosedJob && (
                      <button
                        type="button"
                        onClick={addPartRow}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Spare Part
                      </button>
                    )}
                  </div>

                  {openRequests.length > 0 && (
                    <div className="space-y-1.5">
                      {openRequests.map((req) => (
                        <div
                          key={req.id}
                          className="px-3 py-2 rounded-lg bg-violet-50 border border-violet-200 text-violet-900"
                        >
                          <p className="font-semibold">
                            Already ordered from {req.vendorName}
                            <span className="font-normal text-violet-700"> · {req.parts.length} part(s) waiting on delivery</span>
                          </p>
                          <p className="text-[10.5px] text-violet-700">
                            {req.parts.map((p) => `${p.name} (×${p.qty})`).join(', ')}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {parts.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-6 text-center space-y-2">
                      <p className="text-stone-600 font-medium">No spare parts added to this job yet.</p>
                      {!isClosedJob && (
                        <button
                          type="button"
                          onClick={addPartRow}
                          className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add the first spare part
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="hidden sm:grid grid-cols-12 gap-2 px-1 text-[10.5px] font-semibold uppercase tracking-wide text-stone-400">
                        <span className="col-span-5">Spare Part Name</span>
                        <span className="col-span-2">Source</span>
                        <span className="col-span-1 text-center">Qty</span>
                        <span className="col-span-3 text-right">Price (₹)</span>
                        <span className="col-span-1 text-center">Del</span>
                      </div>
                      {parts.map((p, idx) => {
                        const q = String(p.name || '').trim().toLowerCase();
                        const matches = serviceProducts
                          .filter(
                            (sp) =>
                              !q ||
                              sp.name.toLowerCase().includes(q) ||
                              (sp.brand || '').toLowerCase().includes(q)
                          )
                          .slice(0, 8);
                        const isVendor = (p.source ?? 'vendor') === 'vendor';
                        const isLocked =
                          isClosedJob ||
                          p.status === 'requested' ||
                          p.status === 'received' ||
                          p.status === 'exchange_pending';
                        const awaitingVendor = isVendor && p.status !== 'received';
                        const canDelete =
                          !isClosedJob &&
                          p.status !== 'requested' &&
                          p.status !== 'received' &&
                          p.status !== 'exchange_pending';

                        return (
                          <div key={p.id || `new-${idx}`} className="space-y-1">
                            <div className="grid grid-cols-12 gap-2 items-center">
                              <div className="col-span-12 sm:col-span-5 relative">
                                <input
                                  maxLength={120}
                                  disabled={isLocked}
                                  placeholder="Pick service product or type part..."
                                  value={p.name}
                                  onFocus={() => !isLocked && setOpenPartIdx(idx)}
                                  onBlur={() =>
                                    setTimeout(() => setOpenPartIdx((cur) => (cur === idx ? null : cur)), 150)
                                  }
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setOpenPartIdx(idx);
                                    updatePart(idx, (x) => ({ ...x, name: val }));
                                  }}
                                  className="w-full px-2.5 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-emerald-600 disabled:bg-stone-100 disabled:text-stone-600"
                                />
                                {openPartIdx === idx && matches.length > 0 && !isLocked && (
                                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-stone-200 rounded-lg shadow-lg z-30 max-h-48 overflow-y-auto">
                                    {matches.map((sp) => (
                                      <button
                                        key={sp.id}
                                        type="button"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          updatePart(idx, (x) => ({
                                            ...x,
                                            name: sp.name,
                                            rate: awaitingVendor
                                              ? 0
                                              : sp.lastPrice != null
                                                ? sp.lastPrice
                                                : x.rate,
                                          }));
                                          setOpenPartIdx(null);
                                        }}
                                        className="w-full text-left px-3 py-2 hover:bg-stone-50 flex items-center justify-between gap-2 border-b border-stone-100 last:border-0 cursor-pointer"
                                      >
                                        <span className="truncate font-medium text-stone-900">
                                          {sp.name}
                                          {sp.brand ? (
                                            <span className="text-stone-400 font-normal"> · {sp.brand}</span>
                                          ) : null}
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
                                disabled={isLocked}
                                onChange={(e) => {
                                  const nextSource = e.target.value;
                                  updatePart(idx, (x) => ({
                                    ...x,
                                    source: nextSource,
                                    status: nextSource === 'vendor' ? 'pending' : 'self',
                                    rate: nextSource === 'vendor' ? 0 : x.rate,
                                  }));
                                }}
                                className="col-span-4 sm:col-span-2 px-1.5 py-2 border border-stone-300 rounded-lg bg-white text-[11px] font-medium disabled:bg-stone-100 disabled:text-stone-500"
                              >
                                <option value="vendor">Vendor</option>
                                <option value="self">Self</option>
                              </select>

                              <input
                                type="number"
                                min="1"
                                max="100"
                                disabled={isLocked}
                                placeholder="Qty"
                                value={p.qty}
                                onChange={(e) => updatePart(idx, (x) => ({ ...x, qty: e.target.value }))}
                                className="col-span-2 sm:col-span-1 px-1 py-2 border border-stone-300 rounded-lg text-center tabular-nums disabled:bg-stone-100 disabled:text-stone-500"
                              />

                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                disabled={isClosedJob || awaitingVendor || p.status === 'requested'}
                                placeholder={awaitingVendor ? 'On receipt' : 'Price'}
                                value={awaitingVendor ? '' : p.rate}
                                onWheel={(e) => e.currentTarget.blur()}
                                onChange={(e) => updatePart(idx, (x) => ({ ...x, rate: e.target.value }))}
                                className="col-span-4 sm:col-span-3 px-2 py-2 border border-stone-300 rounded-lg text-right tabular-nums disabled:bg-stone-100 disabled:text-stone-400"
                              />

                              <div className="col-span-2 sm:col-span-1 flex justify-center">
                                <button
                                  type="button"
                                  disabled={!canDelete}
                                  onClick={() => removePartRow(idx)}
                                  title={
                                    canDelete
                                      ? 'Remove part'
                                      : p.status === 'requested'
                                        ? 'Cancel the active WhatsApp batch to remove this part'
                                        : 'Cannot remove a received or closed part'
                                  }
                                  className="p-1.5 text-stone-400 hover:text-rose-600 rounded-md hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {(p.id || isVendor) && (
                              <div className="pl-1 flex flex-wrap items-center gap-2">
                                <PartStatusBadge
                                  source={p.source ?? 'vendor'}
                                  status={p.status ?? 'pending'}
                                  vendorName={p.vendorName}
                                />
                                {!p.id && isVendor && (
                                  <span className="text-[10px] text-amber-700 font-medium">
                                    Unsaved — click Save Parts to add to Pending Queue
                                  </span>
                                )}
                                {p.status === 'received' && p.vendorAmount > 0 && (
                                  <span className="text-[10px] text-stone-500 tabular-nums">
                                    Vendor Cost: {formatINR(p.vendorAmount)}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 py-3 border-t border-stone-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-stone-300 bg-white text-stone-700 font-medium hover:bg-stone-50 cursor-pointer"
              >
                Close
              </button>
              {dirty && !isClosedJob && (
                <span className="text-[11px] font-medium text-amber-700">Unsaved changes</span>
              )}
            </div>

            {!isClosedJob && job && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave({ goToQueue: false })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-emerald-600 text-emerald-700 bg-white hover:bg-emerald-50 font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Parts'}
                </button>
                {pendingVendorCount > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave({ goToQueue: true })}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Save &amp; Go to Queue
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {viewingPattern && job && (
        <PatternLockModal
          readOnly
          initialPattern={parsePasscodeNote(job.device?.passcodeNote).pattern}
          onClose={() => setViewingPattern(false)}
        />
      )}

      {viewingPhoto && job && (
        <div
          className="fixed inset-0 z-[60] bg-stone-900/80 backdrop-blur-xs flex items-center justify-center p-4"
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
              <span className="font-semibold text-stone-900">
                {job.jobCode} · {viewingPhoto.label}
              </span>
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
    </>
  );
};
