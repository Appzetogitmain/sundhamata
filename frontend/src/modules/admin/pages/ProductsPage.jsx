import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { adminProductService, catalogImageUrl } from '../../../services/adminProductService';
import { formatDate, formatINR } from '../../../utils/formatters';
import { VariantsManager } from '../components/VariantsManager';
import { useToast } from '../context/ToastContext';

const CATEGORY_LABELS = { phones: 'Mobile', laptop: 'Laptop', accessories: 'Accessories', service: 'Service & Repairs' };

const primaryThumb = (p) =>
  catalogImageUrl(p?.images?.front || p?.images?.back || p?.images?.infographic);

/**
 * Product catalog: every product sold is added automatically, so the counter can pick it
 * on Add Sale instead of typing the full name. Fix names, prices and details here.
 */
export const ProductsPage = () => {
  const { showSuccess, showError } = useToast();
  const [tab, setTab] = useState('products');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [assigned, setAssigned] = useState('all');
  const [published, setPublished] = useState('all');
  const [data, setData] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      adminProductService
        .list({ search, category, assigned, published, limit: 100 })
        .then((res) => active && setData(res))
        .catch((err) => active && showError('Error', err.message || 'Could not load products.'));
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, category, assigned, published, reloadKey, showError]);

  const confirmDelete = async () => {
    try {
      await adminProductService.remove(deleting.id);
      showSuccess('Product removed', `${deleting.name} will no longer be suggested.`);
      setDeleting(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      showError('Error', err.message || 'Could not remove the product.');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">Products</h1>
          <p className="text-xs text-stone-500 mt-0.5">
            {tab === 'variants'
              ? 'Manage RAM/ROM variant options recommended across listings, exchanges, and inquiries.'
              : 'Every product you sell is saved here automatically and suggested on Add Sale.'}
          </p>
        </div>
        {tab === 'products' && (
          <Link
            to="/admin/products/new"
            className="py-2 px-3.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium flex items-center gap-1.5 self-start sm:self-auto shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Product
          </Link>
        )}
      </div>

      <div className="flex gap-1 border-b border-stone-200">
        <button
          type="button"
          onClick={() => setTab('products')}
          className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'products'
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          Products
        </button>
        <button
          type="button"
          onClick={() => setTab('variants')}
          className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'variants'
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          }`}
        >
          Variants (RAM/ROM)
        </button>
      </div>

      {tab === 'variants' ? (
        <VariantsManager />
      ) : (
        <>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, brand or model..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer"
          aria-label="Category"
        >
          <option value="all">All categories</option>
          {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select
          value={assigned}
          onChange={(e) => setAssigned(e.target.value)}
          className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer"
          aria-label="Assignment status"
        >
          <option value="all">All link status</option>
          <option value="assigned">Assigned (Linked)</option>
          <option value="unassigned">Unassigned</option>
        </select>
        <select
          value={published}
          onChange={(e) => setPublished(e.target.value)}
          className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer"
          aria-label="Storefront visibility"
        >
          <option value="all">All app status</option>
          <option value="live">Live in App</option>
          <option value="hidden">Hidden</option>
        </select>
      </div>

      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
              <tr>
                <th className="py-2.5 px-5 font-medium">Product</th>
                <th className="py-2.5 px-4 font-medium">Category</th>
                <th className="py-2.5 px-4 font-medium">Variants / Colours</th>
                <th className="py-2.5 px-4 font-medium text-right">Last Price</th>
                <th className="py-2.5 px-4 font-medium text-right">Sold</th>
                <th className="py-2.5 px-5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {!data &&
                [0, 1, 2].map((i) => (
                  <tr key={i}>
                    <td colSpan={6} className="px-5 py-3">
                      <div className="h-4 bg-stone-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))}
              {data?.items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-stone-400">
                    <Package className="w-7 h-7 mx-auto mb-2 opacity-60" />
                    {search ? 'No products match your search.' : 'No products yet. They appear here as you add sales.'}
                  </td>
                </tr>
              )}
              {data?.items.map((p) => {
                const thumb = primaryThumb(p);
                return (
                <tr key={p.id} className="hover:bg-stone-50/60">
                  <td className="py-3 px-5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg border border-stone-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                        {thumb ? (
                          <img src={thumb} alt={p.name} className="w-full h-full object-contain p-0.5" />
                        ) : (
                          <Package className="w-4 h-4 text-stone-300" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-stone-900 truncate">{p.name}</span>
                          {p.showInApp && (
                            <span className="px-1.5 py-0.5 rounded bg-brand-50 border border-brand-200 text-[9.5px] font-semibold text-brand-700 shrink-0">
                              Live
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-stone-400">{[p.brand, p.model].filter(Boolean).join(' · ') || '—'}</span>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-stone-600 whitespace-nowrap">
                    <span className="block">{CATEGORY_LABELS[p.category]}</span>
                    {p.category !== 'service' && (
                      p.brandId && p.modelId ? (
                        <span className="inline-flex mt-0.5 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-medium text-emerald-700">
                          {[p.brand, p.model].filter(Boolean).join(' › ')}
                        </span>
                      ) : (
                        <span className="inline-flex mt-0.5 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-medium text-amber-700">
                          Unassigned
                        </span>
                      )
                    )}
                  </td>
                  <td className="py-3 px-4 text-stone-500 max-w-[240px]">
                    <span className="block truncate">{p.variants.join(', ') || '—'}</span>
                    <span className="block truncate text-stone-400">{p.colors.join(', ')}</span>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-stone-800">
                    <span className="block">{(p.sellingPrice || p.lastPrice) ? formatINR(p.sellingPrice || p.lastPrice) : '—'}</span>
                    {p.category !== 'service' && p.trackStock !== false && (
                      <span
                        className={`text-[10px] font-medium ${
                          p.stockStatus === 'out_of_stock'
                            ? 'text-rose-600'
                            : p.stockStatus === 'low_stock'
                              ? 'text-amber-700'
                              : 'text-emerald-600'
                        }`}
                      >
                        Qty: {p.totalStock ?? p.stockQty}
                        {p.stockStatus === 'low_stock' ? ' (Low)' : p.stockStatus === 'out_of_stock' ? ' (Out)' : ''}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right text-stone-600 whitespace-nowrap">
                    <span className="tabular-nums">{p.timesSold}×</span>
                    {p.lastSoldAt && <span className="block text-[11px] text-stone-400">{formatDate(p.lastSoldAt)}</span>}
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <Link
                      to={`/admin/products/${p.id}/edit`}
                      className="inline-flex p-1.5 text-stone-400 hover:text-brand-700 rounded-md hover:bg-stone-100"
                      aria-label={`Edit ${p.name}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      onClick={() => setDeleting(p)}
                      className="p-1.5 text-stone-400 hover:text-rose-600 rounded-md hover:bg-stone-100 cursor-pointer"
                      aria-label={`Remove ${p.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {data && data.pagination.total > data.items.length && (
          <p className="px-5 py-2.5 text-[11px] text-stone-400 border-t border-stone-100">
            Showing {data.items.length} of {data.pagination.total}. Search to find others.
          </p>
        )}
      </div>

      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs" onClick={() => setDeleting(null)}>
          <div className="w-full max-w-sm bg-white rounded-xl border border-stone-200 shadow-xl p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-semibold text-stone-900">Remove {deleting.name}?</h3>
            <p className="text-stone-500">
              It will no longer be suggested on Add Sale. Past purchases are not affected, and it is added again
              automatically if you sell it later.
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleting(null)} className="py-2 px-3.5 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer">
                Cancel
              </button>
              <button onClick={confirmDelete} className="py-2 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer">
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
