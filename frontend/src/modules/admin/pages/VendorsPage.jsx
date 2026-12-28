import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, IndianRupee, Plus, Search, Truck, Wallet, X } from 'lucide-react';
import {
  adminVendorService,
  VENDOR_CATEGORY_LABELS,
  VENDOR_CATEGORY_OPTIONS,
  VENDOR_PAYMENT_STATUS_META,
  VENDOR_PAYMENT_TERM_OPTIONS,
  VENDOR_STATUS_META,
} from '../../../services/adminVendorService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { useToast } from '../context/ToastContext';

const TABS = [
  { id: 'active', label: 'Active' },
  { id: 'inactive', label: 'Inactive' },
  { id: 'all', label: 'All' },
];

const EMPTY_FORM = {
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
  status: 'active',
  notes: '',
};

const AddVendorModal = ({ onClose, onCreated }) => {
  const { showSuccess, showError } = useToast();
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const toggleCategory = (key) => {
    setForm((f) => ({
      ...f,
      categories: f.categories.includes(key)
        ? f.categories.filter((c) => c !== key)
        : [...f.categories, key],
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        ...(form.contactPerson.trim() ? { contactPerson: form.contactPerson.trim() } : {}),
        mobile: form.mobile.trim(),
        ...(form.alternateMobile.trim() ? { alternateMobile: form.alternateMobile.trim() } : {}),
        ...(form.email.trim() ? { email: form.email.trim() } : {}),
        categories: form.categories,
        address: {
          ...(form.line1.trim() ? { line1: form.line1.trim() } : {}),
          ...(form.line2.trim() ? { line2: form.line2.trim() } : {}),
          ...(form.city.trim() ? { city: form.city.trim() } : {}),
          ...(form.state.trim() ? { state: form.state.trim() } : {}),
          ...(form.pincode.trim() ? { pincode: form.pincode.trim() } : {}),
        },
        paymentTerms: form.paymentTerms,
        status: form.status,
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      };
      const created = await adminVendorService.create(payload);
      showSuccess('Vendor Added', `${created.vendorCode} (${created.name}) saved.`);
      onCreated(created);
    } catch (err) {
      const msg = err.message || 'Could not add vendor';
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
            <h2 className="text-base font-semibold text-stone-900">Add Vendor</h2>
            <p className="text-xs text-stone-500">Store supplier contact details, address & payment terms</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Basic Info */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Vendor / Business Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Shree Balaji Distributors"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Contact Person</label>
              <input
                value={form.contactPerson}
                onChange={(e) => setForm((f) => ({ ...f, contactPerson: e.target.value }))}
                placeholder="e.g. Rajesh Jain"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Mobile (10 digits) *</label>
              <input
                required
                value={form.mobile}
                onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value }))}
                placeholder="9876543210"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono focus:outline-hidden focus:border-brand-600"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Alternate Mobile</label>
              <input
                value={form.alternateMobile}
                onChange={(e) => setForm((f) => ({ ...f, alternateMobile: e.target.value }))}
                placeholder="Optional"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono focus:outline-hidden focus:border-brand-600"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="vendor@example.com"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>

          {/* Categories */}
          <div className="space-y-1.5">
            <label className="font-medium text-stone-700">Supplied Categories</label>
            <div className="flex flex-wrap gap-1.5">
              {VENDOR_CATEGORY_OPTIONS.map((cat) => {
                const selected = form.categories.includes(cat.key);
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => toggleCategory(cat.key)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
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

          {/* Terms & Status */}
          <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-stone-100">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Payment Terms</label>
              <select
                value={form.paymentTerms}
                onChange={(e) => setForm((f) => ({ ...f, paymentTerms: e.target.value }))}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
              >
                {VENDOR_PAYMENT_TERM_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {/* Address */}
          <div className="space-y-2 pt-2 border-t border-stone-100">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">Address</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                value={form.line1}
                onChange={(e) => setForm((f) => ({ ...f, line1: e.target.value }))}
                placeholder="Address Line 1"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
              <input
                value={form.line2}
                onChange={(e) => setForm((f) => ({ ...f, line2: e.target.value }))}
                placeholder="Area / Landmark"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                placeholder="City"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
              <input
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                placeholder="State"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
              <input
                value={form.pincode}
                onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))}
                placeholder="Pincode"
                maxLength={6}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono focus:outline-hidden focus:border-brand-600"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-medium text-stone-700">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Dispatch notes, pricing remarks, return policy..."
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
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
              {saving ? 'Adding...' : 'Add Vendor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const VendorsPage = () => {
  const { showError } = useToast();
  const [status, setStatus] = useState('active');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [summary, setSummary] = useState({ activeVendors: 0, totalPayables: 0, withBalanceCount: 0 });
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminVendorService.list({
        status,
        category,
        search: search.trim() || undefined,
        limit: 50,
      });
      setItems(data.items ?? []);
      setCounts(data.counts ?? {});
      setSummary(data.summary ?? { activeVendors: 0, totalPayables: 0, withBalanceCount: 0 });
    } catch (err) {
      showError('Error', err.message || 'Could not load vendors');
    } finally {
      setLoading(false);
    }
  }, [status, category, search, showError]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const kpis = [
    { label: 'Active Vendors', value: summary.activeVendors ?? 0, icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    { label: 'Total Vendors', value: counts.all ?? 0, icon: Truck, tone: 'text-sky-700 bg-sky-50 border-sky-200' },
    { label: 'Total Payables', value: formatINR(summary.totalPayables ?? 0), icon: IndianRupee, tone: 'text-amber-700 bg-amber-50 border-amber-200' },
    { label: 'Vendors With Dues', value: summary.withBalanceCount ?? 0, icon: Wallet, tone: 'text-violet-700 bg-violet-50 border-violet-200' },
  ];

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">Vendors</h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Maintain supplier profiles, contact records, payment terms, and payable balances.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 shadow-2xs cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Vendor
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
          <div className="flex flex-wrap items-center gap-2">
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
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-2.5 py-1.5 text-[11px] font-medium border border-stone-300 rounded-lg bg-white text-stone-700 focus:outline-hidden focus:border-brand-600"
            >
              <option value="all">All Categories</option>
              {VENDOR_CATEGORY_OPTIONS.map((c) => (
                <option key={c.key} value={c.key}>{c.label}</option>
              ))}
            </select>
          </div>
          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search VND-001, name, mobile, city..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-xs text-stone-500">Loading vendors...</div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Building2 className="w-7 h-7 text-stone-300 mx-auto" />
              <p className="text-sm font-medium text-stone-700">No vendors found</p>
              <p className="text-xs text-stone-500">Add a supplier to store contact info, address, and dues.</p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-100 bg-stone-50/70 text-[10.5px] uppercase tracking-wider text-stone-500">
                  <th className="py-2.5 px-4 font-semibold">Vendor #</th>
                  <th className="py-2.5 px-4 font-semibold">Business & Contact</th>
                  <th className="py-2.5 px-4 font-semibold">Categories</th>
                  <th className="py-2.5 px-4 font-semibold">Payment Terms</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Payable</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((v) => {
                  const sMeta = VENDOR_STATUS_META[v.status] ?? VENDOR_STATUS_META.active;
                  return (
                    <tr key={v.id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <Link to={`/admin/vendors/${v.id}`} className="font-semibold text-brand-700 hover:underline font-mono">
                          {v.vendorCode}
                        </Link>
                        <p className="text-[10.5px] text-stone-400">{formatDate(v.createdAt)}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-stone-900">{v.name}</p>
                        <p className="text-[10.5px] text-stone-500">
                          {v.contactPerson ? `${v.contactPerson} · ` : ''}
                          <span className="font-mono">{v.mobile}</span>
                          {v.address?.city ? ` · ${v.address.city}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        {v.categories?.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {v.categories.slice(0, 3).map((key) => (
                              <span key={key} className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 text-[10px] font-medium">
                                {VENDOR_CATEGORY_LABELS[key] ?? key}
                              </span>
                            ))}
                            {v.categories.length > 3 && (
                              <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 text-[10px]">
                                +{v.categories.length - 3}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-stone-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-[11px] font-medium text-stone-700">{v.paymentTermsLabel}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${sMeta.color}`}>
                          {sMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <span className={`font-semibold block ${v.currentBalance > 0 ? 'text-amber-700' : 'text-stone-700'}`}>
                          {formatINR(v.currentBalance)}
                        </span>
                        {(() => {
                          const pMeta =
                            VENDOR_PAYMENT_STATUS_META[v.paymentStatus ?? 'pending'] ??
                            VENDOR_PAYMENT_STATUS_META.pending;
                          return (
                            <span className={`inline-flex mt-0.5 px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${pMeta.color}`}>
                              {pMeta.label}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link to={`/admin/vendors/${v.id}`} className="text-[11px] font-semibold text-brand-700 hover:underline">
                          Manage →
                        </Link>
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
        <AddVendorModal
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false);
            load();
          }}
        />
      )}
    </div>
  );
};
