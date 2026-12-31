import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ImagePlus, MessageCircle, PackageCheck, Pencil, Plus, Printer, Receipt, Save, ShoppingBag, Trash2 } from 'lucide-react';
import {
  adminRefurbishedService,
  CHECKLIST_LABELS,
  getRefurbishedImageUrl,
  GRADE_META,
  PAYOUT_MODE_LABELS,
  REFURBISHED_FLOW,
  REFURBISHED_IMAGE_ACCEPT,
  REFURBISHED_IMAGE_MAX_BYTES,
  REFURBISHED_IMAGE_SLOTS,
  REFURBISHED_STATUS_META,
  SOURCE_LABELS,
} from '../../../services/adminRefurbishedService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';
import { adminProductService } from '../../../services/adminProductService';
import {
  PartStatusBadge,
  ReceiveVendorPartsModal,
  RequestVendorPartsModal,
} from '../components/VendorPartsModals';

export const RefurbishedDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();

  const [unit, setUnit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [grade, setGrade] = useState('B');
  const [batteryHealth, setBatteryHealth] = useState('');
  const [warrantyMonths, setWarrantyMonths] = useState('3');
  const [conditionNotes, setConditionNotes] = useState('');
  const [checklist, setChecklist] = useState({});
  const [buyInPrice, setBuyInPrice] = useState('0');
  const [refurbCosts, setRefurbCosts] = useState([]);
  const [sellingPrice, setSellingPrice] = useState('0');
  const [mrp, setMrp] = useState('');
  const [showInApp, setShowInApp] = useState(true);
  const [notes, setNotes] = useState('');
  const [editingCosting, setEditingCosting] = useState(false);
  const [serviceProducts, setServiceProducts] = useState([]);
  const [openCostIdx, setOpenCostIdx] = useState(null);
  const [uploadingSlot, setUploadingSlot] = useState(null);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [receivingRequest, setReceivingRequest] = useState(null);

  useEffect(() => {
    adminProductService
      .list({ category: 'service', limit: 100 })
      .then((res) => setServiceProducts(res.items ?? []))
      .catch(() => {});
  }, []);

  const hydrate = useCallback((u) => {
    setUnit(u);
    setGrade(u.grade ?? 'B');
    setBatteryHealth(u.batteryHealth ?? '');
    setWarrantyMonths(String(u.warrantyMonths ?? 3));
    setConditionNotes(u.conditionNotes ?? '');
    setChecklist(u.checklist ?? {});
    setBuyInPrice(String(u.pricing?.buyInPrice ?? 0));
    setRefurbCosts(u.pricing?.refurbCosts ?? []);
    setSellingPrice(String(u.pricing?.sellingPrice ?? 0));
    setMrp(u.pricing?.mrp != null ? String(u.pricing.mrp) : '');
    setShowInApp(u.showInApp !== false);
    setNotes(u.notes ?? '');
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminRefurbishedService.get(id);
      hydrate(data);
    } catch (err) {
      showError('Not Found', err.message || 'Refurbished phone not found');
    } finally {
      setLoading(false);
    }
  }, [id, hydrate, showError]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (nextStatus) => {
    if (nextStatus === 'in_stock' && CHECKLIST_LABELS.some((c) => checklist?.[c.key]?.status !== 'pass')) {
      showError('QC Incomplete', 'Mark all quality checks as Pass before moving this phone to In Stock.');
      return;
    }
    setSaving(true);
    try {
      const cleanedCosts = refurbCosts
        .filter((c) => c.label.trim())
        .map((c) => ({
          ...(c.id ? { id: c.id } : {}),
          label: c.label.trim(),
          qty: Number(c.qty) || 1,
          amount: c.source === 'vendor' && c.status !== 'received' ? 0 : Number(c.amount) || 0,
          vendorCost: c.source === 'vendor' ? Number(c.vendorCost) || 0 : 0,
          source: c.source ?? 'self',
          ...(c.status ? { status: c.status } : {}),
          note: c.note || null,
        }));
      const updated = await adminRefurbishedService.update(id, {
        grade,
        batteryHealth: batteryHealth !== '' ? Number(batteryHealth) : null,
        warrantyMonths: Number(warrantyMonths) || 0,
        conditionNotes: conditionNotes.trim() || null,
        checklist,
        pricing: {
          buyInPrice: Number(buyInPrice) || 0,
          refurbCosts: cleanedCosts,
          sellingPrice: Number(sellingPrice) || 0,
          mrp: mrp !== '' ? Number(mrp) : null,
        },
        showInApp,
        notes: notes.trim() || null,
        ...(nextStatus ? { status: nextStatus } : {}),
      });
      hydrate(updated);
      setEditingCosting(false);
      showSuccess('Saved', nextStatus ? `Moved to ${REFURBISHED_STATUS_META[nextStatus]?.label}.` : 'Refurbished unit updated.');
    } catch (err) {
      showError('Error', err.message || 'Could not save changes');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete ${unit.unitCode}?`)) return;
    try {
      await adminRefurbishedService.remove(id);
      showSuccess('Deleted', `${unit.unitCode} deleted.`);
      navigate('/admin/refurbished');
    } catch (err) {
      showError('Error', err.message || 'Could not delete unit');
    }
  };

  const handleUploadImage = async (slot, file) => {
    if (!file) return;
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      showError('Invalid File', 'Upload a JPG, PNG, WebP or GIF image.');
      return;
    }
    if (file.size > REFURBISHED_IMAGE_MAX_BYTES) {
      showError('File Too Large', 'Maximum image size is 5 MB.');
      return;
    }
    setUploadingSlot(slot);
    try {
      const updated = await adminRefurbishedService.uploadImage(id, slot, file);
      hydrate(updated);
      showSuccess('Photo Uploaded', 'Device photo updated.');
    } catch (err) {
      showError('Upload Failed', err.message || 'Could not upload photo');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveImage = async (slot) => {
    setUploadingSlot(slot);
    try {
      const updated = await adminRefurbishedService.removeImage(id, slot);
      hydrate(updated);
      showSuccess('Photo Removed', 'Device photo deleted.');
    } catch (err) {
      showError('Error', err.message || 'Could not remove photo');
    } finally {
      setUploadingSlot(null);
    }
  };

  if (loading) return <div className="p-10 text-center text-xs text-stone-500">Loading unit...</div>;
  if (!unit) return <div className="p-10 text-center text-xs text-stone-500">Refurbished phone not found.</div>;

  const sMeta = REFURBISHED_STATUS_META[unit.status] ?? REFURBISHED_STATUS_META.qc_pending;
  const passedCount = CHECKLIST_LABELS.filter((c) => checklist?.[c.key]?.status === 'pass').length;
  const totalChecks = CHECKLIST_LABELS.length;
  const allChecksPassed = passedCount === totalChecks;
  const gMeta = GRADE_META[unit.grade] ?? GRADE_META.B;
  const refurbTotal = refurbCosts.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const totalCost = (Number(buyInPrice) || 0) + refurbTotal;
  const displaySell = unit.sale.isSold ? unit.sale.soldPrice : Number(sellingPrice) || 0;
  const profit = displaySell - totalCost;
  const isSold = unit.sale.isSold;
  const savedPendingVendorCosts = (unit.pricing?.refurbCosts ?? []).filter(
    (c) => c.id && c.source === 'vendor' && c.status === 'pending'
  );
  const openPartRequests = (unit.partRequests ?? []).filter((r) => r.status === 'requested');

  const handleRequestVendorParts = async (payload) => {
    const res = await adminRefurbishedService.requestParts(id, payload);
    hydrate(res.unit);
    setEditingCosting(false);
    showSuccess('WhatsApp Ready', `Request prepared for ${res.request?.vendorName || 'vendor'}.`);
    return res;
  };

  const handleReceiveVendorParts = async (payload) => {
    const res = await adminRefurbishedService.receiveParts(id, payload);
    hydrate(res.unit);
    setEditingCosting(false);
    const msg = [
      `${res.receivedCount} part(s) received`,
      res.addedToVendorBalance > 0 ? `${formatINR(res.addedToVendorBalance)} added to vendor payable` : null,
      res.unreceivedCount > 0 ? `${res.unreceivedCount} unchecked returned to Pending` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    showSuccess('Parts Updated', msg);
    return res;
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div className="flex items-start gap-3">
          <Link to="/admin/refurbished" className="p-2 rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 print:hidden">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-stone-900 font-mono">{unit.unitCode}</h1>
              <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${sMeta.color}`}>{sMeta.label}</span>
              <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${gMeta.color}`}>Grade {unit.grade}</span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              {unit.brand} {unit.model} {unit.variant ? `· ${unit.variant}` : ''} · IMEI <span className="font-mono">{unit.imei}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Tag
          </button>
          {isSold ? (
            <Link
              to={`/admin/purchases/${unit.sale.purchaseId}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
            >
              <Receipt className="w-3.5 h-3.5" />
              View Invoice ({unit.sale.invoiceNumber})
            </Link>
          ) : unit.status === 'in_stock' ? (
            <button
              type="button"
              onClick={() => navigate(`/admin/purchases/new?refurbishedId=${unit.id}`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Sell Phone (Generate Bill)
            </button>
          ) : null}
          {!isSold && (
            <button
              type="button"
              onClick={handleDelete}
              className="p-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
              title="Delete unit"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Status selector (until sold) */}
      {!isSold && (
        <div className="bg-white rounded-xl border border-stone-200/80 p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-stone-800">Inventory Status</span>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10.5px] font-semibold tabular-nums ${
                allChecksPassed
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {passedCount}/{totalChecks} checks passed
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {REFURBISHED_FLOW.map((step) => {
              const active = unit.status === step;
              const locked = step === 'in_stock' && !allChecksPassed && !active;
              return (
                <button
                  key={step}
                  type="button"
                  disabled={saving || locked}
                  title={locked ? 'All quality checks must be marked Pass before moving to In Stock' : undefined}
                  onClick={() => handleSave(step)}
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-brand-600 border-brand-600 text-white cursor-default'
                      : locked
                      ? 'bg-stone-100 border-stone-200 text-stone-400 cursor-not-allowed opacity-75'
                      : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100 cursor-pointer'
                  }`}
                >
                  {active && <Check className="w-3 h-3" />}
                  {REFURBISHED_STATUS_META[step].label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          {/* Device Details */}
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-3 shadow-2xs text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
              <h2 className="text-sm font-semibold text-stone-900">Phone Details</h2>
              <span className="font-mono text-[11px] font-semibold text-stone-600 bg-stone-100 px-2 py-0.5 rounded-md">
                {unit.unitCode}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <span className="text-stone-500 block">Brand</span>
                <span className="font-semibold text-stone-900">{unit.brand || '—'}</span>
              </div>
              <div>
                <span className="text-stone-500 block">Model</span>
                <span className="font-semibold text-stone-900">{unit.model || '—'}</span>
              </div>
              <div>
                <span className="text-stone-500 block">Variant / Storage</span>
                <span className="font-medium text-stone-900">{unit.variant || '—'}</span>
              </div>
              <div>
                <span className="text-stone-500 block">Color</span>
                <span className="font-medium text-stone-900">{unit.color || '—'}</span>
              </div>
              <div>
                <span className="text-stone-500 block">IMEI</span>
                <span className="font-mono font-medium text-stone-900 break-all">{unit.imei || '—'}</span>
              </div>
              <div>
                <span className="text-stone-500 block">Serial No.</span>
                <span className="font-mono font-medium text-stone-900 break-all">{unit.serialNumber || '—'}</span>
              </div>
              <div>
                <span className="text-stone-500 block">Grade</span>
                <span className={`inline-flex mt-0.5 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${gMeta.color}`}>
                  Grade {unit.grade}
                </span>
              </div>
              <div>
                <span className="text-stone-500 block">Battery Health</span>
                <span className="font-medium text-stone-900 tabular-nums">
                  {unit.batteryHealth != null ? `${unit.batteryHealth}%` : '—'}
                </span>
              </div>
              <div>
                <span className="text-stone-500 block">Warranty</span>
                <span className="font-medium text-stone-900">
                  {unit.warrantyMonths > 0 ? `${unit.warrantyMonths} month${unit.warrantyMonths === 1 ? '' : 's'}` : 'None'}
                </span>
              </div>
            </div>
            {(unit.accessories?.length > 0 || unit.conditionNotes || unit.notes) && (
              <div className="pt-2 border-t border-stone-100 space-y-2">
                {unit.accessories?.length > 0 && (
                  <div>
                    <span className="text-stone-500 block">Accessories Received</span>
                    <span className="font-medium text-stone-900">{unit.accessories.join(', ')}</span>
                  </div>
                )}
                {unit.conditionNotes && (
                  <div>
                    <span className="text-stone-500 block">Condition Notes</span>
                    <p className="font-medium text-stone-800 whitespace-pre-line">{unit.conditionNotes}</p>
                  </div>
                )}
                {unit.notes && (
                  <div>
                    <span className="text-stone-500 block">Notes</span>
                    <p className="font-medium text-stone-800 whitespace-pre-line">{unit.notes}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Device Photos */}
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-3 shadow-2xs text-xs">
            <div>
              <h2 className="text-sm font-semibold text-stone-900">Device Photos</h2>
              <p className="text-[11px] text-stone-500">Front and Back side photos are required when adding a unit. The third photo is optional.</p>
              {unit.status === 'in_stock' && (!unit.images?.front || !unit.images?.back) && (
                <div className="mt-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-medium">
                  This unit is <strong>In Stock</strong> in the Customer App, but Front/Back photo is missing. Upload photos below so customers see the real phone image.
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {REFURBISHED_IMAGE_SLOTS.map((slot) => {
                const img = unit.images?.[slot.key];
                const url = getRefurbishedImageUrl(img);
                const busy = uploadingSlot === slot.key;
                const inputId = `detail-upload-${slot.key}`;
                return (
                  <div key={slot.key} className="rounded-xl border border-stone-200 bg-stone-50/50 p-2.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-medium text-stone-800 truncate">
                        {slot.label}
                        {slot.required ? (
                          <span className="text-rose-600 ml-0.5">*</span>
                        ) : (
                          <span className="text-stone-400 font-normal ml-1">(Optional)</span>
                        )}
                      </span>
                      {img && !isSold && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRemoveImage(slot.key)}
                          className="p-1 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-40 cursor-pointer print:hidden"
                          title={`Remove ${slot.label}`}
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
                      disabled={busy || isSold}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        handleUploadImage(slot.key, file);
                      }}
                    />
                    {url ? (
                      <div className="space-y-1.5">
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="block h-36 rounded-lg overflow-hidden border border-stone-200 bg-white"
                        >
                          <img src={url} alt={slot.label} className="w-full h-full object-cover" />
                        </a>
                        {!isSold && (
                          <label
                            htmlFor={inputId}
                            className="block text-center py-1 rounded-md border border-stone-200 bg-white text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer print:hidden"
                          >
                            {busy ? 'Uploading...' : 'Replace'}
                          </label>
                        )}
                      </div>
                    ) : (
                      <label
                        htmlFor={inputId}
                        className={`h-36 rounded-lg border border-dashed border-stone-300 bg-white flex flex-col items-center justify-center gap-1 text-center px-2 ${
                          isSold ? 'opacity-60 cursor-default' : 'cursor-pointer hover:bg-stone-50'
                        }`}
                      >
                        <ImagePlus className="w-5 h-5 text-stone-400" />
                        <span className="text-[11px] font-medium text-stone-600">
                          {busy ? 'Uploading...' : isSold ? 'No photo' : 'Upload photo'}
                        </span>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Inspection checklist */}
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-4 shadow-2xs text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-stone-900">Quality Check & Grading</h2>
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold tabular-nums ${
                    allChecksPassed
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}
                >
                  {passedCount}/{totalChecks} Pass
                </span>
              </div>
              {!isSold && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:opacity-50 cursor-pointer print:hidden"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              )}
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Grade</label>
                <select disabled={isSold} value={grade} onChange={(e) => setGrade(e.target.value)} className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white">
                  <option value="A">Grade A (Like New)</option>
                  <option value="B">Grade B (Good)</option>
                  <option value="C">Grade C (Fair)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Battery Health (%)</label>
                <input disabled={isSold} type="number" min="0" max="100" value={batteryHealth} onChange={(e) => setBatteryHealth(e.target.value)} className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700">Warranty (Months)</label>
                <input disabled={isSold} type="number" min="0" max="60" value={warrantyMonths} onChange={(e) => setWarrantyMonths(e.target.value)} className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5 pt-2 border-t border-stone-100">
              {CHECKLIST_LABELS.map(({ key, label }) => {
                const entry = checklist[key] ?? { status: 'pending', note: '' };
                return (
                  <div key={key} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-stone-50 border border-stone-200/70">
                    <span className="font-medium text-stone-800">{label}</span>
                    <div className="flex gap-1">
                      {['pass', 'fail', 'pending'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={isSold}
                          onClick={() => setChecklist((prev) => ({ ...prev, [key]: { ...entry, status: st } }))}
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold capitalize cursor-pointer disabled:cursor-not-allowed ${
                            entry.status === st
                              ? st === 'pass'
                                ? 'bg-emerald-600 text-white'
                                : st === 'fail'
                                ? 'bg-rose-600 text-white'
                                : 'bg-stone-600 text-white'
                              : 'bg-white border border-stone-200 text-stone-500'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1">
              <label className="font-medium text-stone-700">Condition Notes</label>
              <textarea disabled={isSold} rows={2} value={conditionNotes} onChange={(e) => setConditionNotes(e.target.value)} className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
            </div>
          </div>

          {/* Refurbishment costs */}
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-3 shadow-2xs text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-stone-900">Costing & Refurbishment Expenses</h2>
              {!isSold && (
                <div className="flex items-center gap-2 print:hidden">
                  {savedPendingVendorCosts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowRequestModal(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 cursor-pointer"
                    >
                      <MessageCircle className="w-3 h-3" />
                      Send to Vendor ({savedPendingVendorCosts.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCosting(true);
                      setRefurbCosts((prev) => [...prev, { label: '', qty: 1, amount: 0, source: 'self', status: 'self' }]);
                    }}
                    className="inline-flex items-center gap-1 text-brand-700 font-semibold hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Cost / Part
                  </button>
                </div>
              )}
            </div>

            {openPartRequests.length > 0 && !isSold && (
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

            {editingCosting && !isSold ? (
              <>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Buy-in Price (₹)</label>
                    <input type="number" min="0" value={buyInPrice} onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setBuyInPrice(e.target.value)} className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Target Selling Price (₹)</label>
                    <input type="number" min="0" value={sellingPrice} onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setSellingPrice(e.target.value)} className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-stone-700">Original MRP (₹, optional)</label>
                    <input type="number" min="0" value={mrp} onWheel={(e) => e.currentTarget.blur()} onChange={(e) => setMrp(e.target.value)} placeholder="Shows % OFF in app" className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
                  </div>
                  <label className="flex items-center gap-2 sm:col-span-2 pt-1 cursor-pointer text-stone-700">
                    <input type="checkbox" checked={showInApp} onChange={(e) => setShowInApp(e.target.checked)} className="w-4 h-4 accent-brand-600" />
                    <span className="font-medium">Show in Customer App storefront (when status is In Stock)</span>
                  </label>
                </div>
                {refurbCosts.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    {refurbCosts.map((c, idx) => {
                      const q = String(c.label || '').trim().toLowerCase();
                      const matches = serviceProducts
                        .filter((sp) => !q || sp.name.toLowerCase().includes(q) || (sp.brand || '').toLowerCase().includes(q))
                        .slice(0, 8);
                      const isVendor = (c.source ?? 'self') === 'vendor';
                      const awaitingVendor = isVendor && c.status !== 'received';
                      return (
                        <div key={c.id || idx} className="space-y-1">
                          <div className="grid grid-cols-12 gap-2 items-center">
                            <div className="col-span-5 relative">
                              <input
                                placeholder="Pick service product or type part..."
                                value={c.label}
                                onFocus={() => setOpenCostIdx(idx)}
                                onBlur={() => setTimeout(() => setOpenCostIdx((cur) => (cur === idx ? null : cur)), 150)}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setOpenCostIdx(idx);
                                  setRefurbCosts((prev) => prev.map((x, i) => (i === idx ? { ...x, label: val } : x)));
                                }}
                                className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
                              />
                              {openCostIdx === idx && matches.length > 0 && (
                                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-stone-200 rounded-lg shadow-lg z-30 max-h-48 overflow-y-auto print:hidden">
                                  {matches.map((sp) => (
                                    <button
                                      key={sp.id}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        setRefurbCosts((prev) =>
                                          prev.map((x, i) =>
                                            i === idx
                                              ? {
                                                  ...x,
                                                  label: sp.name,
                                                  amount: awaitingVendor ? 0 : sp.lastPrice != null ? sp.lastPrice : x.amount,
                                                }
                                              : x
                                          )
                                        );
                                        setOpenCostIdx(null);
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
                              disabled={c.status === 'received' || c.status === 'requested'}
                              onChange={(e) => {
                                const nextSource = e.target.value;
                                setRefurbCosts((prev) =>
                                  prev.map((x, i) =>
                                    i === idx
                                      ? {
                                          ...x,
                                          source: nextSource,
                                          status: nextSource === 'vendor' ? 'pending' : 'self',
                                          amount: nextSource === 'vendor' ? 0 : x.amount,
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
                              value={c.qty ?? 1}
                              onChange={(e) => setRefurbCosts((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))}
                              className="col-span-1 px-1 py-1.5 border border-stone-300 rounded-lg text-center"
                            />
                            <input
                              type="number"
                              min="0"
                              disabled={awaitingVendor}
                              placeholder={awaitingVendor ? 'On receipt' : 'Price'}
                              value={awaitingVendor ? '' : c.amount}
                              onWheel={(e) => e.currentTarget.blur()}
                              onChange={(e) => setRefurbCosts((prev) => prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
                              className="col-span-3 px-2 py-1.5 border border-stone-300 rounded-lg text-right disabled:bg-stone-100 disabled:text-stone-400"
                            />
                            <button
                              type="button"
                              onClick={() => setRefurbCosts((prev) => prev.filter((_, i) => i !== idx))}
                              className="col-span-1 text-stone-400 hover:text-rose-600 flex justify-center cursor-pointer print:hidden"
                              title="Remove cost"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {c.id && isVendor && (
                            <div className="pl-1 flex items-center gap-2">
                              <PartStatusBadge source={c.source} status={c.status} vendorName={c.vendorName} />
                              {c.status === 'received' && c.vendorAmount > 0 && (
                                <span className="text-[10px] text-stone-500">Vendor Cost: {formatINR(c.vendorAmount)}</span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="space-y-1 pt-2 border-t border-stone-100 print:hidden">
                  <label className="font-medium text-stone-700">Internal Notes</label>
                  <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 border border-stone-300 rounded-lg" />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-stone-100 print:hidden">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setBuyInPrice(String(unit.pricing?.buyInPrice ?? 0));
                      setSellingPrice(String(unit.pricing?.sellingPrice ?? 0));
                      setRefurbCosts(unit.pricing?.refurbCosts ?? []);
                      setNotes(unit.notes ?? '');
                      setEditingCosting(false);
                    }}
                    className="px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-stone-700 text-xs font-medium hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="rounded-lg bg-stone-50 border border-stone-100 px-3 py-2">
                    <div className="text-stone-500">Buy-in Price</div>
                    <div className="font-semibold text-stone-900 tabular-nums mt-0.5">{formatINR(buyInPrice)}</div>
                  </div>
                  <div className="rounded-lg bg-stone-50 border border-stone-100 px-3 py-2">
                    <div className="text-stone-500">Target Selling Price</div>
                    <div className="font-semibold text-stone-900 tabular-nums mt-0.5">{formatINR(sellingPrice)}</div>
                  </div>
                </div>
                {refurbCosts.length > 0 ? (
                  <div className="divide-y divide-stone-100 pt-2 border-t border-stone-100">
                    {refurbCosts.map((c, idx) => (
                      <div key={c.id || idx} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-stone-700 font-medium">
                            {c.label || 'Expense'}
                            {(c.qty ?? 1) > 1 ? <span className="text-stone-400 font-normal"> × {c.qty}</span> : null}
                          </span>
                          <PartStatusBadge source={c.source} status={c.status} vendorName={c.vendorName} />
                        </div>
                        <div className="text-right tabular-nums">
                          {c.source === 'vendor' && (c.status === 'pending' || c.status === 'requested') ? (
                            <span className="text-[11px] text-stone-400 italic">Price on receipt</span>
                          ) : (
                            <>
                              <span className="font-semibold text-stone-900">{formatINR(c.amount)}</span>
                              {c.source === 'vendor' && c.vendorAmount > 0 && (
                                <span className="block text-[10px] text-stone-500">
                                  Vendor Cost: {formatINR(c.vendorAmount)}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-stone-400 pt-2 border-t border-stone-100">No refurbishment expenses added yet.</p>
                )}
                {notes?.trim() && (
                  <div className="pt-2 border-t border-stone-100">
                    <div className="text-stone-500 mb-0.5">Internal Notes</div>
                    <p className="text-stone-700 whitespace-pre-wrap">{notes}</p>
                  </div>
                )}
                {!isSold && (
                  <div className="flex justify-end pt-2 border-t border-stone-100 print:hidden">
                    <button
                      type="button"
                      onClick={() => setEditingCosting(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-stone-700 text-xs font-semibold hover:bg-stone-50 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Right: Profit summary + Source */}
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-2.5 shadow-2xs text-xs">
            <h2 className="text-sm font-semibold text-stone-900">Margin Summary</h2>
            <div className="flex justify-between"><span className="text-stone-500">Buy-in Price</span><span className="tabular-nums font-medium">{formatINR(Number(buyInPrice) || 0)}</span></div>
            <div className="flex justify-between"><span className="text-stone-500">Refurb Expenses</span><span className="tabular-nums font-medium">{formatINR(refurbTotal)}</span></div>
            <div className="flex justify-between pt-2 border-t border-stone-100 font-semibold text-stone-900">
              <span>Total Cost</span><span className="tabular-nums">{formatINR(totalCost)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">{isSold ? 'Sold Price' : 'Selling Price'}</span>
              <span className="tabular-nums font-semibold text-stone-900">{formatINR(displaySell)}</span>
            </div>
            <div className={`flex justify-between pt-2 border-t border-stone-100 text-sm font-bold ${profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
              <span>{isSold ? 'Actual Profit' : 'Est. Profit'}</span>
              <span className="tabular-nums">{profit >= 0 ? '+' : ''}{formatINR(profit)}</span>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-2 shadow-2xs text-xs">
            <h2 className="text-sm font-semibold text-stone-900">
              {unit.source?.type === 'exchange' ? 'Exchange Intake Source' : 'Buy-in Source'}
            </h2>
            <p className="font-medium text-stone-800 flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${
                  unit.source?.type === 'exchange'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : 'bg-stone-100 text-stone-700 border-stone-200'
                }`}
              >
                {SOURCE_LABELS[unit.source?.type] ?? unit.source?.type}
              </span>
            </p>
            {unit.source?.exchangeInvoiceNumber && (
              <div className="pt-1">
                <span className="text-stone-500">Trade-in Bill: </span>
                {unit.source?.exchangePurchaseId ? (
                  <Link
                    to={`/admin/purchases/${unit.source.exchangePurchaseId}`}
                    className="font-mono font-semibold text-indigo-700 hover:underline"
                  >
                    {unit.source.exchangeInvoiceNumber}
                  </Link>
                ) : (
                  <span className="font-mono font-semibold text-stone-800">{unit.source.exchangeInvoiceNumber}</span>
                )}
              </div>
            )}
            {unit.source?.payoutMode && (
              <p className="text-stone-600">
                Payout Mode: <span className="font-medium text-stone-800">{PAYOUT_MODE_LABELS[unit.source.payoutMode] ?? unit.source.payoutMode}</span>
              </p>
            )}
            {unit.source?.sellerName && <p className="text-stone-600">Seller: {unit.source.sellerName}</p>}
            {unit.source?.sellerMobile && <p className="text-stone-600 font-mono">{unit.source.sellerMobile}</p>}
            {unit.source?.buyDate && <p className="text-stone-500">{unit.source?.type === 'exchange' ? 'Exchanged' : 'Bought'}: {formatDate(unit.source.buyDate)}</p>}
            {unit.source?.exchangeIdProofNote && <p className="text-stone-600">ID / Ref: {unit.source.exchangeIdProofNote}</p>}
            {unit.accessories?.length > 0 && <p className="text-stone-600 pt-1">Box/Acc: {unit.accessories.join(', ')}</p>}
          </div>
        </div>
      </div>

      {showRequestModal && (
        <RequestVendorPartsModal
          refCode={unit.unitCode}
          deviceLabel={[unit.brand, unit.model, unit.variant].filter(Boolean).join(' ')}
          pendingParts={savedPendingVendorCosts.map((c) => ({
            id: c.id,
            name: c.label,
            qty: c.qty ?? 1,
          }))}
          onClose={() => setShowRequestModal(false)}
          onSubmit={handleRequestVendorParts}
        />
      )}

      {receivingRequest && (
        <ReceiveVendorPartsModal
          request={receivingRequest}
          customerPriceLabel="Refurb / Customer Cost (₹)"
          onClose={() => setReceivingRequest(null)}
          onSubmit={handleReceiveVendorParts}
        />
      )}
    </div>
  );
};
