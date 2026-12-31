import { useCallback, useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { adminVariantService } from '../../../services/adminVariantService';
import { useToast } from '../context/ToastContext';

const SOURCE_META = {
  default: { label: 'Default', className: 'bg-stone-100 text-stone-600 border-stone-200' },
  admin: { label: 'Custom', className: 'bg-brand-50 text-brand-700 border-brand-200' },
  auto: { label: 'Auto-saved', className: 'bg-amber-50 text-amber-700 border-amber-200' },
};

const inputClass =
  'px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs';

/**
 * Admin management panel for reusable RAM/ROM phone variant presets.
 * Rendered under Admin → Products → Variants (RAM/ROM).
 */
export const VariantsManager = () => {
  const { showSuccess, showError } = useToast();
  const [items, setItems] = useState(null);
  const [search, setSearch] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newOrder, setNewOrder] = useState('');
  const [adding, setAdding] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ label: '', sortOrder: '' });
  const [savingId, setSavingId] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async (q = search) => {
    try {
      const list = await adminVariantService.list({ search: q, includeInactive: true });
      setItems(list);
    } catch (err) {
      showError('Error', err.message || 'Could not load variants.');
    }
  }, [search, showError]);

  useEffect(() => {
    const delay = search.trim() ? 180 : 0;
    const timer = setTimeout(() => {
      load(search);
    }, delay);
    return () => clearTimeout(timer);
  }, [search, load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label) return;
    setAdding(true);
    try {
      const body = { label };
      if (newOrder !== '') body.sortOrder = Number(newOrder);
      const created = await adminVariantService.create(body);
      showSuccess('Variant added', `"${created.label}" will now be recommended on listings.`);
      setNewLabel('');
      setNewOrder('');
      await load();
    } catch (err) {
      showError('Could not add variant', err.message || 'Please check the variant label.');
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditForm({ label: item.label, sortOrder: String(item.sortOrder ?? 100) });
  };

  const handleSaveEdit = async (id) => {
    const label = editForm.label.trim();
    if (!label) return;
    setSavingId(id);
    try {
      const patch = { label };
      if (editForm.sortOrder !== '') patch.sortOrder = Number(editForm.sortOrder);
      const updated = await adminVariantService.update(id, patch);
      showSuccess('Variant updated', `Saved "${updated.label}".`);
      setEditingId(null);
      await load();
    } catch (err) {
      showError('Update failed', err.message || 'Could not update variant.');
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleActive = async (item) => {
    setSavingId(item.id);
    try {
      const updated = await adminVariantService.update(item.id, { isActive: !item.isActive });
      showSuccess(
        updated.isActive ? 'Variant enabled' : 'Variant hidden',
        updated.isActive
          ? `"${updated.label}" will appear in suggestions.`
          : `"${updated.label}" is hidden from suggestions.`
      );
      await load();
    } catch (err) {
      showError('Error', err.message || 'Could not change variant status.');
    } finally {
      setSavingId(null);
    }
  };

  const handleRestoreDefaults = async () => {
    setRestoring(true);
    try {
      const res = await adminVariantService.restoreDefaults();
      showSuccess(
        res.added > 0 ? 'Defaults restored' : 'Already up to date',
        res.added > 0 ? `Added ${res.added} missing default variant(s).` : 'All standard presets are already saved.'
      );
      setItems(res.items);
    } catch (err) {
      showError('Error', err.message || 'Could not restore defaults.');
    } finally {
      setRestoring(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await adminVariantService.remove(deleting.id);
      showSuccess('Variant removed', `"${deleting.label}" will no longer be suggested.`);
      setDeleting(null);
      await load();
    } catch (err) {
      showError('Error', err.message || 'Could not remove variant.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-stone-900">Saved RAM/ROM Variants</h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Options saved here are recommended in Refurbished Add Phone, Add Sale, Exchange, and Customer Inquiries.
            </p>
          </div>
          <button
            type="button"
            disabled={restoring}
            onClick={handleRestoreDefaults}
            className="py-1.5 px-3 rounded-lg border border-stone-300 text-stone-700 text-xs font-medium hover:bg-stone-50 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {restoring ? 'Restoring...' : 'Restore Defaults'}
          </button>
        </div>

        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2">
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            maxLength={60}
            required
            placeholder="e.g. 8GB/128GB, 6GB/64GB, 12GB/1TB"
            className={`${inputClass} flex-1`}
          />
          <input
            type="number"
            min="0"
            max="9999"
            value={newOrder}
            onChange={(e) => setNewOrder(e.target.value)}
            placeholder="Order (optional)"
            className={`${inputClass} sm:w-36 tabular-nums`}
          />
          <button
            type="submit"
            disabled={adding || !newLabel.trim()}
            className="py-2 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            {adding ? 'Adding...' : 'Add Variant'}
          </button>
        </form>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search saved variants..."
          className="w-full pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs"
        />
      </div>

      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
              <tr>
                <th className="py-2.5 px-5 font-medium">Variant</th>
                <th className="py-2.5 px-4 font-medium">Source</th>
                <th className="py-2.5 px-4 font-medium text-right">Order</th>
                <th className="py-2.5 px-4 font-medium text-right">Used</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {!items &&
                [0, 1, 2].map((i) => (
                  <tr key={i}>
                    <td colSpan={6} className="px-5 py-3">
                      <div className="h-4 bg-stone-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))}
              {items?.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-stone-400">
                    {search ? 'No saved variants match your search.' : 'No variants saved yet. Add one above or click Restore Defaults.'}
                  </td>
                </tr>
              )}
              {items?.map((item) => {
                const isEditing = editingId === item.id;
                const busy = savingId === item.id;
                const meta = SOURCE_META[item.source] ?? SOURCE_META.admin;
                return (
                  <tr key={item.id} className="hover:bg-stone-50/60">
                    <td className="py-2.5 px-5">
                      {isEditing ? (
                        <input
                          value={editForm.label}
                          maxLength={60}
                          autoFocus
                          onChange={(e) => setEditForm((f) => ({ ...f, label: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveEdit(item.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className={`${inputClass} w-44`}
                        />
                      ) : (
                        <span className={`font-medium ${item.isActive ? 'text-stone-900' : 'text-stone-400 line-through'}`}>
                          {item.label}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-medium ${meta.className}`}>
                        {meta.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-stone-600">
                      {isEditing ? (
                        <input
                          type="number"
                          min="0"
                          max="9999"
                          value={editForm.sortOrder}
                          onChange={(e) => setEditForm((f) => ({ ...f, sortOrder: e.target.value }))}
                          className={`${inputClass} w-20 text-right tabular-nums`}
                        />
                      ) : (
                        item.sortOrder
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-stone-600">{item.usageCount}×</td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggleActive(item)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-medium cursor-pointer disabled:opacity-50 ${
                          item.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-stone-100 text-stone-500 border-stone-200 hover:bg-stone-200'
                        }`}
                      >
                        {item.isActive ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        {item.isActive ? 'Active' : 'Hidden'}
                      </button>
                    </td>
                    <td className="py-2.5 px-5 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleSaveEdit(item.id)}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-md cursor-pointer disabled:opacity-50"
                            aria-label="Save variant"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1.5 text-stone-400 hover:bg-stone-100 rounded-md cursor-pointer"
                            aria-label="Cancel edit"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            className="p-1.5 text-stone-400 hover:text-brand-700 rounded-md hover:bg-stone-100 cursor-pointer"
                            aria-label={`Edit ${item.label}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(item)}
                            className="p-1.5 text-stone-400 hover:text-rose-600 rounded-md hover:bg-stone-100 cursor-pointer"
                            aria-label={`Remove ${item.label}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {deleting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs"
          onClick={() => setDeleting(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-xl border border-stone-200 shadow-xl p-5 space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-stone-900">Remove {deleting.label}?</h3>
            <p className="text-stone-500">
              It will no longer be recommended on future listings. Existing phones and past sales bills will keep their saved variant unchanged.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="py-2 px-3.5 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="py-2 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
