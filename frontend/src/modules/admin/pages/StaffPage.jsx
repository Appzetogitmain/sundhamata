import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Plus, Search, Shield, UserCheck, Users, Wrench, X } from 'lucide-react';
import { adminStaffService, ROLE_BADGE_META } from '../../../services/adminStaffService';
import { formatDate } from '../../../utils/formatters';
import { useAdminAuth } from '../context/AdminAuthContext';
import { useToast } from '../context/ToastContext';

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Administrator' },
  { value: 'manager', label: 'Store Manager' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'sales', label: 'Sales Staff' },
  { value: 'technician', label: 'Technician' },
];

const StaffModal = ({ editing, onClose, onSaved }) => {
  const { showSuccess, showError } = useToast();
  const [name, setName] = useState(editing?.name ?? '');
  const [email, setEmail] = useState(editing?.email ?? '');
  const [mobile, setMobile] = useState(editing?.mobile ?? '');
  const [role, setRole] = useState(editing?.role ?? 'sales');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (editing) {
        const patch = {
          name: name.trim(),
          email: email.trim(),
          mobile: mobile.trim() || null,
          role,
          ...(password ? { password } : {}),
        };
        await adminStaffService.update(editing.id, patch);
        showSuccess('Staff Updated', `${name.trim()} has been updated.`);
      } else {
        await adminStaffService.create({
          name: name.trim(),
          email: email.trim(),
          ...(mobile.trim() ? { mobile: mobile.trim() } : {}),
          password,
          role,
        });
        showSuccess('Staff Created', `${name.trim()} has been added.`);
      }
      onSaved();
    } catch (err) {
      const msg = err.message || 'Could not save staff account';
      setError(msg);
      showError('Error', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4">
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between">
          <h2 className="text-base font-semibold text-stone-900">
            {editing ? 'Edit Staff Member' : 'Add Staff Member'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 space-y-3.5 text-xs">
          <div className="space-y-1">
            <label className="font-medium text-stone-700">Full Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rajesh Patel"
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>
          <div className="space-y-1">
            <label className="font-medium text-stone-700">Email *</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@sundhamata.in"
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Mobile (optional)</label>
              <input
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="9876543210"
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
              />
            </div>
            <div className="space-y-1">
              <label className="font-medium text-stone-700">Role *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg bg-white focus:outline-hidden focus:border-brand-600"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <label className="font-medium text-stone-700">
              {editing ? 'New Password (leave blank to keep current)' : 'Password (min 8 characters) *'}
            </label>
            <input
              type="password"
              required={!editing}
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 font-medium">
              {error}
            </div>
          )}
          <div className="pt-2 flex justify-end gap-2 border-t border-stone-100">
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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Staff'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const StaffPage = () => {
  const { admin } = useAdminAuth();
  const { showSuccess, showError } = useToast();
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ total: 0, active: 0, technicians: 0 });
  const [roles, setRoles] = useState([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [staffRes, rolesRes] = await Promise.all([
        adminStaffService.list({ search: search.trim() || undefined, role: roleFilter }),
        adminStaffService.roles(),
      ]);
      setItems(staffRes.items ?? []);
      setCounts(staffRes.counts ?? { total: 0, active: 0, technicians: 0 });
      setRoles(rolesRes);
    } catch (err) {
      showError('Error', err.message || 'Could not load staff accounts');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, showError]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 200 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const toggleActive = async (member) => {
    try {
      await adminStaffService.update(member.id, { isActive: !member.isActive });
      showSuccess('Status Updated', `${member.name} ${member.isActive ? 'deactivated' : 'activated'}.`);
      load();
    } catch (err) {
      showError('Error', err.message || 'Could not update status');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">
            Staff & Permissions
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Create staff accounts, assign roles, and manage active technicians for Repairing & Service.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Staff
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-stone-200/80 p-4 flex items-center justify-between shadow-2xs">
          <div>
            <p className="text-[11px] font-medium text-stone-500">Total Staff</p>
            <p className="text-2xl font-semibold text-stone-900 tabular-nums mt-0.5">{counts.total}</p>
          </div>
          <div className="w-9 h-9 rounded-lg border bg-stone-50 border-stone-200 text-stone-700 flex items-center justify-center">
            <Users className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-stone-200/80 p-4 flex items-center justify-between shadow-2xs">
          <div>
            <p className="text-[11px] font-medium text-stone-500">Active Accounts</p>
            <p className="text-2xl font-semibold text-stone-900 tabular-nums mt-0.5">{counts.active}</p>
          </div>
          <div className="w-9 h-9 rounded-lg border bg-emerald-50 border-emerald-200 text-emerald-700 flex items-center justify-center">
            <UserCheck className="w-4 h-4" />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-stone-200/80 p-4 flex items-center justify-between shadow-2xs">
          <div>
            <p className="text-[11px] font-medium text-stone-500">Active Technicians</p>
            <p className="text-2xl font-semibold text-stone-900 tabular-nums mt-0.5">{counts.technicians}</p>
          </div>
          <div className="w-9 h-9 rounded-lg border bg-violet-50 border-violet-200 text-violet-700 flex items-center justify-center">
            <Wrench className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Staff list */}
      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        <div className="p-3 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[{ value: 'all', label: 'All' }, ...ROLE_OPTIONS].map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setRoleFilter(tab.value)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  roleFilter === tab.value ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, mobile..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-xs text-stone-500">Loading staff accounts...</div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center text-xs text-stone-500">No staff accounts found.</div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-100 bg-stone-50/70 text-[10.5px] uppercase tracking-wider text-stone-500">
                  <th className="py-2.5 px-4 font-semibold">Staff Member</th>
                  <th className="py-2.5 px-4 font-semibold">Contact</th>
                  <th className="py-2.5 px-4 font-semibold">Role</th>
                  <th className="py-2.5 px-4 font-semibold">Repair Jobs</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold">Last Login</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((m) => {
                  const isSelf = m.id === admin?.id;
                  return (
                    <tr key={m.id} className="hover:bg-stone-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-md bg-stone-100 border border-stone-200 text-stone-700 font-semibold text-[11px] flex items-center justify-center shrink-0">
                            {m.avatarInitials}
                          </div>
                          <div>
                            <p className="font-semibold text-stone-900">
                              {m.name} {isSelf && <span className="text-[10px] text-stone-400 font-normal">(You)</span>}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-stone-600">
                        <p>{m.email}</p>
                        {m.mobile && <p className="text-[10.5px] text-stone-400">{m.mobile}</p>}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${ROLE_BADGE_META[m.role] || 'bg-stone-100 text-stone-700 border-stone-200'}`}>
                          {m.roleLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {m.repairStats?.total > 0 ? (
                          <Link
                            to={`/admin/services?search=${encodeURIComponent(m.name)}`}
                            className="inline-flex flex-col hover:opacity-80"
                            title={`View ${m.name}'s repair jobs`}
                          >
                            <span className="inline-flex items-center gap-1 font-semibold text-violet-700">
                              <Wrench className="w-3 h-3" />
                              {m.repairStats.total} {m.repairStats.total === 1 ? 'job' : 'jobs'}
                            </span>
                            <span className="text-[10px] text-stone-500">
                              {m.repairStats.active} active · {m.repairStats.delivered} done
                            </span>
                          </Link>
                        ) : (
                          <span className="text-[11px] text-stone-400">0 jobs</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => toggleActive(m)}
                          className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                            m.isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {m.isActive ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-stone-500">
                        {m.lastLoginAt ? formatDate(m.lastLoginAt) : 'Never'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(m);
                            setModalOpen(true);
                          }}
                          className="p-1.5 rounded-md text-stone-500 hover:text-brand-700 hover:bg-stone-100 cursor-pointer"
                          title="Edit staff"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Role permissions matrix */}
      {roles.length > 0 && (
        <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-stone-100 flex items-center gap-2">
            <Shield className="w-4 h-4 text-brand-600" />
            <h2 className="text-sm font-semibold text-stone-900">Role Permissions Matrix</h2>
          </div>
          <div className="p-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {roles.map((r) => (
              <div key={r.role} className="rounded-lg border border-stone-200/80 bg-stone-50/50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${ROLE_BADGE_META[r.role] || ''}`}>
                    {r.label}
                  </span>
                  <span className="text-[10.5px] text-stone-400">{r.permissions.length} perms</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {r.permissions.map((perm) => (
                    <span key={perm} className="px-1.5 py-0.5 rounded bg-white border border-stone-200 text-[10px] font-mono text-stone-600">
                      {perm}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {modalOpen && (
        <StaffModal
          editing={editing}
          onClose={() => {
            setModalOpen(false);
            setEditing(null);
          }}
          onSaved={() => {
            setModalOpen(false);
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
};
