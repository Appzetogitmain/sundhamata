import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Pencil, Plus, Printer, Receipt, Save, ShoppingBag, Trash2 } from 'lucide-react';
import {
  adminRefurbishedService,
  CHECKLIST_LABELS,
  GRADE_META,
  REFURBISHED_FLOW,
  REFURBISHED_STATUS_META,
  SOURCE_LABELS,
} from '../../../services/adminRefurbishedService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';
import { adminProductService } from '../../../services/adminProductService';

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
  const [notes, setNotes] = useState('');
  const [editingCosting, setEditingCosting] = useState(false);
  const [serviceProducts, setServiceProducts] = useState([]);
  const [openCostIdx, setOpenCostIdx] = useState(null);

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
    setSaving(true);
    try {
      const cleanedCosts = refurbCosts
        .filter((c) => c.label.trim())
        .map((c) => ({ label: c.label.trim(), amount: Number(c.amount) || 0, note: c.note || null }));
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
        },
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

  if (loading) return <div className="p-10 text-center text-xs text-stone-500">Loading unit...</div>;
  if (!unit) return <div className="p-10 text-center text-xs text-stone-500">Refurbished phone not found.</div>;

  const sMeta = REFURBISHED_STATUS_META[unit.status] ?? REFURBISHED_STATUS_META.qc_pending;
  const gMeta = GRADE_META[unit.grade] ?? GRADE_META.B;
  const refurbTotal = refurbCosts.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const totalCost = (Number(buyInPrice) || 0) + refurbTotal;
  const displaySell = unit.sale.isSold ? unit.sale.soldPrice : Number(sellingPrice) || 0;
  const profit = displaySell - totalCost;
  const isSold = unit.sale.isSold;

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
          {!isSold ? (
            <button
              type="button"
              onClick={() => navigate(`/admin/purchases/new?refurbishedId=${unit.id}`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Sell Phone (Generate Bill)
            </button>
          ) : (
            <Link
              to={`/admin/purchases/${unit.sale.purchaseId}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800"
            >
              <Receipt className="w-3.5 h-3.5" />
              View Invoice ({unit.sale.invoiceNumber})
            </Link>
          )}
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
          <span className="text-xs font-semibold text-stone-800">Inventory Status</span>
          <div className="flex flex-wrap gap-2">
            {REFURBISHED_FLOW.map((step) => {
              const active = unit.status === step;
              return (
                <button
                  key={step}
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(step)}
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                    active ? 'bg-brand-600 border-brand-600 text-white' : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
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
          {/* Inspection checklist */}
          <div className="bg-white rounded-xl border border-stone-200/80 p-5 space-y-4 shadow-2xs text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-stone-900">Quality Check & Grading</h2>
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
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-stone-900">Costing & Refurbishment Expenses</h2>
              {!isSold && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCosting(true);
                    setRefurbCosts((prev) => [...prev, { label: '', amount: 0 }]);
                  }}
                  className="inline-flex items-center gap-1 text-brand-700 font-semibold hover:underline cursor-pointer print:hidden"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Cost
                </button>
              )}
            </div>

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
                </div>
                {refurbCosts.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    {refurbCosts.map((c, idx) => {
                      const q = String(c.label || '').trim().toLowerCase();
                      const matches = serviceProducts
                        .filter((sp) => !q || sp.name.toLowerCase().includes(q) || (sp.brand || '').toLowerCase().includes(q))
                        .slice(0, 8);
                      return (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-8 relative">
                            <input
                              placeholder="Pick service product or type cost..."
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
                                                amount: sp.lastPrice != null ? sp.lastPrice : x.amount,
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
                          <input
                            type="number"
                            min="0"
                            value={c.amount}
                            onWheel={(e) => e.currentTarget.blur()}
                            onChange={(e) => setRefurbCosts((prev) => prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
                            className="col-span-3 px-2 py-1.5 border border-stone-300 rounded-lg text-right"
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
                      <div key={idx} className="flex items-center justify-between py-2">
                        <span className="text-stone-700 font-medium">{c.label || 'Expense'}</span>
                        <span className="font-semibold text-stone-900 tabular-nums">{formatINR(c.amount)}</span>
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
            <h2 className="text-sm font-semibold text-stone-900">Buy-in Source</h2>
            <p className="font-medium text-stone-800">{SOURCE_LABELS[unit.source?.type] ?? unit.source?.type}</p>
            {unit.source?.sellerName && <p className="text-stone-600">Seller: {unit.source.sellerName}</p>}
            {unit.source?.sellerMobile && <p className="text-stone-600 font-mono">{unit.source.sellerMobile}</p>}
            {unit.source?.buyDate && <p className="text-stone-500">Bought: {formatDate(unit.source.buyDate)}</p>}
            {unit.accessories?.length > 0 && <p className="text-stone-600 pt-1">Box/Acc: {unit.accessories.join(', ')}</p>}
          </div>
        </div>
      </div>
    </div>
  );
};
