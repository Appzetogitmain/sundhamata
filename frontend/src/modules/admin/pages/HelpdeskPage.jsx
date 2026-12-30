import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Headphones,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  adminTicketService,
  TICKET_CATEGORIES,
  TICKET_CHANNELS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from '../../../services/adminTicketService';
import { adminApi } from '../../../services/api/apiClient';
import { useToast } from '../context/ToastContext';

const STATUS_BADGE = {
  open: 'bg-sky-50 text-sky-700 border-sky-200',
  in_progress: 'bg-amber-50 text-amber-700 border-amber-200',
  waiting_customer: 'bg-purple-50 text-purple-700 border-purple-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  closed: 'bg-stone-100 text-stone-600 border-stone-200',
  reopened: 'bg-rose-50 text-rose-700 border-rose-200',
};

const PRIORITY_BADGE = {
  low: 'bg-stone-100 text-stone-600 border-stone-200',
  normal: 'bg-blue-50 text-blue-700 border-blue-200',
  high: 'bg-orange-50 text-orange-700 border-orange-200',
  urgent: 'bg-rose-50 text-rose-700 border-rose-200',
};

const labelOf = (list, value) => list.find((i) => i.value === value)?.label ?? value;

const formatRelative = (iso) => {
  if (!iso) return '—';
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
};

const formatSla = (ticket) => {
  if (['resolved', 'closed'].includes(ticket.status)) return 'Completed';
  if (!ticket.slaDueAt) return '—';
  const diffMs = new Date(ticket.slaDueAt).getTime() - Date.now();
  const absMin = Math.round(Math.abs(diffMs) / 60000);
  const text = absMin >= 60 ? `${Math.round(absMin / 60)}h` : `${absMin}m`;
  return diffMs < 0 ? `Overdue ${text}` : `Due in ${text}`;
};

export const HelpdeskPage = () => {
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();

  const [items, setItems] = useState([]);
  const [stats, setStats] = useState({
    openCount: 0,
    inProgressCount: 0,
    waitingCustomerCount: 0,
    resolvedThisWeek: 0,
    slaBreachedCount: 0,
    avgResolutionHours: null,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [slaOnly, setSlaOnly] = useState(false);

  // Create Ticket modal state
  const [showCreate, setShowCreate] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    customerId: '',
    channel: 'phone',
    category: 'order_delivery',
    priority: 'normal',
    subject: '',
    description: '',
    invoiceNumber: '',
    imei: '',
  });

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminTicketService.list({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
        priority: priorityFilter || undefined,
        slaBreached: slaOnly ? 'true' : undefined,
        limit: 50,
      });
      setItems(data.items ?? []);
      if (data.stats) setStats(data.stats);
    } catch (err) {
      showError('Error', err.message || 'Could not load tickets');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, categoryFilter, priorityFilter, slaOnly, showError]);

  useEffect(() => {
    const t = setTimeout(loadTickets, 200);
    return () => clearTimeout(t);
  }, [loadTickets]);

  const openCreateModal = async () => {
    setShowCreate(true);
    if (customers.length === 0) {
      try {
        const res = await adminApi.get('/admin/customers', { limit: 100 });
        setCustomers(res.items ?? []);
      } catch {
        // leave empty
      }
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.customerId) {
      showError('Missing customer', 'Please select a customer.');
      return;
    }
    setCreating(true);
    try {
      const ticket = await adminTicketService.create({
        customerId: form.customerId,
        channel: form.channel,
        category: form.category,
        priority: form.priority,
        subject: form.subject.trim(),
        description: form.description.trim(),
        invoiceNumber: form.invoiceNumber.trim() || undefined,
        imei: form.imei.trim() || undefined,
      });
      showSuccess('Ticket Created', `${ticket.ticketCode} logged successfully.`);
      setShowCreate(false);
      navigate(`/admin/helpdesk/${ticket.id}`);
    } catch (err) {
      showError('Error', err.message || 'Could not create ticket');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight flex items-center gap-2">
            <Headphones className="w-5 h-5 text-brand-600" />
            Helpdesk &amp; Complaints
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Track order, delivery, refund, defect, and warranty complaints for your store.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="py-2 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium text-xs inline-flex items-center gap-1.5 shadow-2xs cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Ticket</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs">
          <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wide">Open Tickets</p>
          <p className="text-2xl font-semibold text-stone-900 mt-1 tabular-nums">{stats.openCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs">
          <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wide">In Progress</p>
          <p className="text-2xl font-semibold text-amber-700 mt-1 tabular-nums">{stats.inProgressCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs">
          <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wide flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Resolved (7d)
          </p>
          <p className="text-2xl font-semibold text-emerald-700 mt-1 tabular-nums">{stats.resolvedThisWeek}</p>
        </div>
        <div className="bg-white rounded-xl border border-stone-200/80 p-4 shadow-2xs">
          <p className="text-[11px] font-medium text-stone-500 uppercase tracking-wide flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-stone-400" />
            Avg. Resolution
          </p>
          <p className="text-2xl font-semibold text-stone-900 mt-1 tabular-nums">
            {stats.avgResolutionHours !== null ? `${stats.avgResolutionHours}h` : '—'}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-stone-200/80 p-3.5 shadow-2xs flex flex-col lg:flex-row gap-2.5 lg:items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search TKT-001, customer, phone, invoice, IMEI..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:border-brand-600 focus:bg-white"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg cursor-pointer"
          >
            <option value="">All Statuses</option>
            {TICKET_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg cursor-pointer"
          >
            <option value="">All Categories</option>
            {TICKET_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg cursor-pointer"
          >
            <option value="">All Priorities</option>
            {TICKET_PRIORITIES.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSlaOnly((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1 font-medium cursor-pointer ${
              slaOnly
                ? 'bg-rose-50 border-rose-300 text-rose-700'
                : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            SLA Breached ({stats.slaBreachedCount})
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-stone-400">Loading tickets...</div>
        ) : items.length === 0 ? (
          <div className="py-14 text-center space-y-1">
            <Headphones className="w-8 h-8 text-stone-300 mx-auto" />
            <p className="text-sm font-medium text-stone-700">No tickets found</p>
            <p className="text-xs text-stone-400">Complaints submitted by customers or logged by staff will appear here.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 font-semibold uppercase tracking-wide text-[10.5px]">
                  <th className="py-2.5 px-4">Ticket</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">SLA</th>
                  <th className="py-2.5 px-4 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((t) => (
                  <tr key={t.id} className="hover:bg-stone-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <Link to={`/admin/helpdesk/${t.id}`} className="block group">
                        <span className="font-mono font-semibold text-brand-700 group-hover:underline">
                          {t.ticketCode}
                        </span>
                        <p className="text-stone-800 font-medium line-clamp-1 max-w-[260px]">{t.subject}</p>
                        {t.invoiceNumber && (
                          <span className="text-[11px] text-stone-400 font-mono">Inv: {t.invoiceNumber}</span>
                        )}
                      </Link>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-stone-800">{t.customer?.name || '—'}</p>
                      <p className="text-[11px] text-stone-400">{t.customer?.mobile || ''}</p>
                    </td>
                    <td className="py-3 px-4 text-stone-700">{t.categoryLabel}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full border text-[10.5px] font-semibold capitalize ${PRIORITY_BADGE[t.priority] || ''}`}>
                        {t.priority}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full border text-[10.5px] font-semibold whitespace-nowrap ${STATUS_BADGE[t.status] || ''}`}>
                        {labelOf(TICKET_STATUSES, t.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={t.slaBreached ? 'text-rose-600 font-semibold' : 'text-stone-500'}>
                        {formatSla(t)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right text-stone-400 whitespace-nowrap">
                      {formatRelative(t.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Ticket Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100">
              <h2 className="text-sm font-semibold text-stone-900">Log Customer Complaint</h2>
              <button onClick={() => setShowCreate(false)} className="text-stone-400 hover:text-stone-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3.5 text-xs">
              <div className="space-y-1">
                <label className="font-medium text-stone-700 block">Customer *</label>
                <select
                  required
                  value={form.customerId}
                  onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white"
                >
                  <option value="">Select customer...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.mobile})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-stone-700 block">Channel</label>
                  <select
                    value={form.channel}
                    onChange={(e) => setForm((f) => ({ ...f, channel: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-stone-300 rounded-lg bg-white"
                  >
                    {TICKET_CHANNELS.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-stone-700 block">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-stone-300 rounded-lg bg-white"
                  >
                    {TICKET_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-stone-700 block">Priority</label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-stone-300 rounded-lg bg-white"
                  >
                    {TICKET_PRIORITIES.map((p) => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700 block">Subject *</label>
                <input
                  required
                  maxLength={120}
                  value={form.subject}
                  onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                  placeholder="Short summary of the issue"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-stone-700 block">Description *</label>
                <textarea
                  required
                  rows={4}
                  maxLength={2000}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Details shared by the customer..."
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-stone-700 block">Invoice No (optional)</label>
                  <input
                    value={form.invoiceNumber}
                    onChange={(e) => setForm((f) => ({ ...f, invoiceNumber: e.target.value }))}
                    placeholder="e.g. SM-2026-001102"
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-stone-700 block">IMEI (optional)</label>
                  <input
                    value={form.imei}
                    onChange={(e) => setForm((f) => ({ ...f, imei: e.target.value }))}
                    placeholder="15-digit IMEI"
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  {creating ? 'Creating...' : 'Create Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
