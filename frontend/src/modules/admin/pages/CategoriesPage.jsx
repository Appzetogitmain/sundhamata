import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  Headphones,
  Laptop,
  Layers,
  LayoutGrid,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Smartphone,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { HEADER_CATEGORIES, adminCategoryService } from '../../../services/adminCategoryService';
import { useToast } from '../context/ToastContext';

const CATEGORY_ICONS = {
  mobile: Smartphone,
  laptop: Laptop,
  accessories: Headphones,
};

const CATEGORY_LABELS = {
  mobile: 'Mobile',
  laptop: 'Laptop',
  accessories: 'Accessories',
};

const CATEGORY_BADGES = {
  mobile: 'bg-brand-50 text-brand-700 border-brand-200',
  laptop: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  accessories: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const SOURCE_META = {
  default: { label: 'Default', className: 'bg-stone-100 text-stone-600 border-stone-200' },
  admin: { label: 'Custom', className: 'bg-brand-50 text-brand-700 border-brand-200' },
  auto: { label: 'Auto', className: 'bg-amber-50 text-amber-700 border-amber-200' },
};

const TABS = [
  { key: 'all', label: 'All Categories', icon: LayoutGrid },
  { key: 'header', label: 'Header Categories', icon: Layers },
  { key: 'brand', label: 'Brands', icon: Tag },
  { key: 'models', label: 'Models', icon: Smartphone },
];

const inputClass =
  'px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs';

/**
 * Category Architecture page with 3 subsections:
 * Header (Mobile / Laptop / Accessories) | Brand | Models
 */
export const CategoriesPage = () => {
  const { showSuccess, showError } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab = TABS.some((t) => t.key === rawTab) ? rawTab : 'all';
  const [tree, setTree] = useState(null);
  const [seeding, setSeeding] = useState(false);

  // All Categories (Hierarchy Explorer) state
  const [explorerCatKey, setExplorerCatKey] = useState(null);
  const [explorerBrandId, setExplorerBrandId] = useState(null);
  const [explorerHeaderSearch, setExplorerHeaderSearch] = useState('');
  const [explorerBrandSearch, setExplorerBrandSearch] = useState('');
  const [explorerModelSearch, setExplorerModelSearch] = useState('');

  // Brand subsection state
  const [brandCatFilter, setBrandCatFilter] = useState('all');
  const [brandSearch, setBrandSearch] = useState('');
  const [newBrandCat, setNewBrandCat] = useState('mobile');
  const [newBrandName, setNewBrandName] = useState('');
  const [addingBrand, setAddingBrand] = useState(false);
  const [editingBrandId, setEditingBrandId] = useState(null);
  const [editBrandName, setEditBrandName] = useState('');
  const [deletingBrand, setDeletingBrand] = useState(null);

  // Models subsection state
  const [modelCatFilter, setModelCatFilter] = useState('all');
  const [modelBrandFilter, setModelBrandFilter] = useState('all');
  const [modelSearch, setModelSearch] = useState('');
  const [newModelCat, setNewModelCat] = useState('mobile');
  const [newModelBrandId, setNewModelBrandId] = useState('');
  const [newModelName, setNewModelName] = useState('');
  const [newModelHsn, setNewModelHsn] = useState('');
  const [newModelWarranty, setNewModelWarranty] = useState('');
  const [addingModel, setAddingModel] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [editingModelId, setEditingModelId] = useState(null);
  const [editModelForm, setEditModelForm] = useState({ name: '', brandId: '', hsn: '', defaultWarrantyMonths: '' });
  const [deletingModel, setDeletingModel] = useState(null);

  const switchTab = (nextTab) => {
    setSearchParams(nextTab === 'all' ? {} : { tab: nextTab }, { replace: true });
  };

  const applyDefaultModelBrand = useCallback((categories, targetCat) => {
    const cat = categories.find((c) => c.key === targetCat) ?? categories[0];
    setNewModelBrandId((prev) => {
      if (prev && cat?.brands?.some((b) => b.id === prev)) return prev;
      return cat?.brands?.[0]?.id ?? '';
    });
  }, []);

  const loadTree = useCallback(async () => {
    try {
      const categories = await adminCategoryService.getTree({ includeInactive: true });
      setTree(categories);
      applyDefaultModelBrand(categories, newModelCat);
    } catch (err) {
      showError('Error', err.message || 'Could not load categories.');
    }
  }, [applyDefaultModelBrand, newModelCat, showError]);

  useEffect(() => {
    let active = true;
    adminCategoryService
      .getTree({ includeInactive: true })
      .then((categories) => {
        if (!active) return;
        setTree(categories);
        setNewModelBrandId((prev) => prev || categories[0]?.brands?.[0]?.id || '');
      })
      .catch((err) => {
        if (active) showError('Error', err.message || 'Could not load categories.');
      });
    return () => {
      active = false;
    };
  }, [showError]);

  const allBrands = useMemo(() => {
    if (!tree) return [];
    return tree.flatMap((c) =>
      c.brands.map((b) => ({
        ...b,
        categoryLabel: c.label,
      }))
    );
  }, [tree]);

  const allModels = useMemo(() => {
    if (!tree) return [];
    return tree.flatMap((c) =>
      c.brands.flatMap((b) =>
        b.models.map((m) => ({
          ...m,
          categoryLabel: c.label,
          brandName: b.name,
        }))
      )
    );
  }, [tree]);

  const filteredBrands = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    return allBrands.filter((b) => {
      if (brandCatFilter !== 'all' && b.category !== brandCatFilter) return false;
      if (q && !b.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allBrands, brandCatFilter, brandSearch]);

  const modelFilterBrands = useMemo(() => {
    if (modelCatFilter === 'all') return allBrands;
    return allBrands.filter((b) => b.category === modelCatFilter);
  }, [allBrands, modelCatFilter]);

  const addModelBrands = useMemo(
    () => allBrands.filter((b) => b.category === newModelCat),
    [allBrands, newModelCat]
  );

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return allModels.filter((m) => {
      if (modelCatFilter !== 'all' && m.category !== modelCatFilter) return false;
      if (modelBrandFilter !== 'all' && m.brandId !== modelBrandFilter) return false;
      if (q && !`${m.brandName} ${m.name}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allModels, modelCatFilter, modelBrandFilter, modelSearch]);

  const totalBrands = allBrands.length;
  const totalModels = allModels.length;
  const totalItems = (tree?.length ?? 0) + totalBrands + totalModels;

  // Filtered lists for Category Hierarchy Explorer ("All Categories")
  const explorerHeaders = useMemo(() => {
    const list = tree ?? [];
    const q = explorerHeaderSearch.trim().toLowerCase();
    return q ? list.filter((c) => c.label.toLowerCase().includes(q) || c.key.includes(q)) : list;
  }, [tree, explorerHeaderSearch]);

  const explorerActiveCat = useMemo(
    () => (tree ?? []).find((c) => c.key === explorerCatKey) ?? null,
    [tree, explorerCatKey]
  );

  const explorerBrands = useMemo(() => {
    const list = explorerActiveCat?.brands ?? [];
    const q = explorerBrandSearch.trim().toLowerCase();
    return q ? list.filter((b) => b.name.toLowerCase().includes(q)) : list;
  }, [explorerActiveCat, explorerBrandSearch]);

  const explorerActiveBrand = useMemo(
    () => explorerActiveCat?.brands?.find((b) => b.id === explorerBrandId) ?? null,
    [explorerActiveCat, explorerBrandId]
  );

  const explorerModels = useMemo(() => {
    const list = explorerActiveBrand?.models ?? [];
    const q = explorerModelSearch.trim().toLowerCase();
    return q ? list.filter((m) => m.name.toLowerCase().includes(q)) : list;
  }, [explorerActiveBrand, explorerModelSearch]);

  const jumpToBrands = (catKey) => {
    setBrandCatFilter(catKey);
    setNewBrandCat(catKey);
    switchTab('brand');
  };

  const jumpToModels = (catKey, brandId = 'all') => {
    setModelCatFilter(catKey);
    setModelBrandFilter(brandId);
    setNewModelCat(catKey);
    if (brandId !== 'all') {
      setNewModelBrandId(brandId);
    } else if (tree) {
      applyDefaultModelBrand(tree, catKey);
    }
    switchTab('models');
  };

  const handleSeedDefaults = async () => {
    setSeeding(true);
    try {
      const res = await adminCategoryService.seedDefaults();
      setTree(res.categories);
      applyDefaultModelBrand(res.categories, newModelCat);
      showSuccess(
        res.added > 0 ? 'Default brands restored' : 'Already up to date',
        res.added > 0 ? `Added ${res.added} missing default brand(s).` : 'All starter brands are already present.'
      );
    } catch (err) {
      showError('Error', err.message || 'Could not restore defaults.');
    } finally {
      setSeeding(false);
    }
  };

  // ---- Brand actions -------------------------------------------------------
  const handleAddBrand = async (e) => {
    e.preventDefault();
    const name = newBrandName.trim();
    if (!name) return;
    setAddingBrand(true);
    try {
      const created = await adminCategoryService.createBrand({ category: newBrandCat, name });
      setNewBrandName('');
      await loadTree();
      showSuccess('Brand added', `Added "${created.name}" under ${CATEGORY_LABELS[newBrandCat]}.`);
    } catch (err) {
      showError('Could not add brand', err.message || 'Please check the brand name.');
    } finally {
      setAddingBrand(false);
    }
  };

  const handleSaveBrand = async (id) => {
    const name = editBrandName.trim();
    if (!name) return;
    try {
      const updated = await adminCategoryService.updateBrand(id, { name });
      setEditingBrandId(null);
      await loadTree();
      showSuccess('Brand updated', `Renamed to "${updated.name}".`);
    } catch (err) {
      showError('Update failed', err.message || 'Could not update brand.');
    }
  };

  const handleToggleBrand = async (brand) => {
    try {
      await adminCategoryService.updateBrand(brand.id, { isActive: !brand.isActive });
      await loadTree();
      showSuccess(
        brand.isActive ? 'Brand hidden' : 'Brand active',
        brand.isActive ? `"${brand.name}" is hidden from dropdowns.` : `"${brand.name}" will appear in dropdowns.`
      );
    } catch (err) {
      showError('Error', err.message || 'Could not change brand status.');
    }
  };

  const confirmDeleteBrand = async (cascade = false) => {
    if (!deletingBrand) return;
    try {
      const res = await adminCategoryService.deleteBrand(deletingBrand.id, { cascade });
      showSuccess(
        'Brand removed',
        res.deletedModels > 0
          ? `Removed "${res.name}" and ${res.deletedModels} model(s).`
          : `Removed "${res.name}".`
      );
      setDeletingBrand(null);
      await loadTree();
    } catch (err) {
      showError('Could not remove brand', err.message || 'Please remove its models first.');
    }
  };

  // ---- Model actions -------------------------------------------------------
  const handleAddModel = async (e) => {
    e.preventDefault();
    const name = newModelName.trim();
    if (!newModelBrandId || !name) return;
    setAddingModel(true);
    try {
      const body = { brandId: newModelBrandId, name };
      if (newModelHsn.trim()) body.hsn = newModelHsn.trim();
      if (newModelWarranty !== '') body.defaultWarrantyMonths = Number(newModelWarranty);
      await adminCategoryService.createModel(body);
      setNewModelName('');
      setNewModelHsn('');
      setNewModelWarranty('');
      await loadTree();
      const brandLabel = allBrands.find((b) => b.id === newModelBrandId)?.name ?? '';
      showSuccess('Model added', `Added "${name}"${brandLabel ? ` under ${brandLabel}` : ''}.`);
    } catch (err) {
      showError('Could not add model', err.message || 'Please check the model name.');
    } finally {
      setAddingModel(false);
    }
  };

  const handleBulkAdd = async (e) => {
    e.preventDefault();
    if (!newModelBrandId) return;
    const names = bulkText
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!names.length) return;
    setAddingModel(true);
    try {
      const res = await adminCategoryService.createModel({ brandId: newModelBrandId, names });
      setBulkText('');
      setShowBulk(false);
      await loadTree();
      showSuccess(
        'Models added',
        `Added ${res.added} model(s)${res.skipped ? `, skipped ${res.skipped} duplicate(s)` : ''}.`
      );
    } catch (err) {
      showError('Bulk add failed', err.message || 'Could not add models.');
    } finally {
      setAddingModel(false);
    }
  };

  const startEditModel = (model) => {
    setEditingModelId(model.id);
    setEditModelForm({
      name: model.name,
      brandId: model.brandId,
      hsn: model.hsn ?? '',
      defaultWarrantyMonths: model.defaultWarrantyMonths ?? '',
    });
  };

  const handleSaveModel = async (id) => {
    const name = editModelForm.name.trim();
    if (!name) return;
    try {
      await adminCategoryService.updateModel(id, {
        name,
        brandId: editModelForm.brandId,
        hsn: editModelForm.hsn.trim() || null,
        defaultWarrantyMonths:
          editModelForm.defaultWarrantyMonths === '' ? null : Number(editModelForm.defaultWarrantyMonths),
      });
      setEditingModelId(null);
      await loadTree();
      showSuccess('Model updated', `Saved "${name}".`);
    } catch (err) {
      showError('Update failed', err.message || 'Could not update model.');
    }
  };

  const handleToggleModel = async (model) => {
    try {
      await adminCategoryService.updateModel(model.id, { isActive: !model.isActive });
      await loadTree();
      showSuccess(
        model.isActive ? 'Model hidden' : 'Model active',
        model.isActive ? `"${model.name}" is hidden from dropdowns.` : `"${model.name}" will appear in dropdowns.`
      );
    } catch (err) {
      showError('Error', err.message || 'Could not change model status.');
    }
  };

  const confirmDeleteModel = async () => {
    if (!deletingModel) return;
    try {
      await adminCategoryService.deleteModel(deletingModel.id);
      setDeletingModel(null);
      await loadTree();
      showSuccess('Model removed', `Removed "${deletingModel.name}".`);
    } catch (err) {
      showError('Error', err.message || 'Could not remove model.');
    }
  };

  const tabCounts = {
    all: totalItems,
    header: tree?.length ?? 3,
    brand: totalBrands,
    models: totalModels,
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">Categories</h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Manage <strong>Header</strong> (Mobile, Laptop, Accessories), <strong>Brand</strong> (e.g., Motorola), and{' '}
            <strong>Models</strong> (e.g., G45).
          </p>
        </div>
        <button
          type="button"
          disabled={seeding}
          onClick={handleSeedDefaults}
          className="py-2 px-3.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer self-start sm:self-auto shadow-2xs disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {seeding ? 'Restoring...' : 'Restore Default Brands'}
        </button>
      </div>

      {/* Subsections: Header | Brand | Models */}
      <div className="flex gap-1 border-b border-stone-200 overflow-x-auto">
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => switchTab(key)}
              className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                active
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${
                  active ? 'bg-brand-100 text-brand-700' : 'bg-stone-100 text-stone-500'
                }`}
              >
                {tabCounts[key]}
              </span>
            </button>
          );
        })}
      </div>

      {/* SUBSECTION 0: ALL CATEGORIES (Category Hierarchy Explorer) */}
      {tab === 'all' && (
        <div className="space-y-4">
          {/* Explorer Summary Header */}
          <div className="bg-white rounded-2xl border border-stone-200/80 shadow-2xs px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 border border-brand-100 flex items-center justify-center shrink-0 mt-0.5">
                <Layers className="w-4.5 h-4.5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-stone-900">Category Hierarchy Explorer</h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Visual overview of your catalog structure ({totalItems} items)
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200/70 text-xs text-stone-600 tabular-nums self-start sm:self-auto">
              <span>
                Headers: <strong className="text-stone-900">{tree?.length ?? 0}</strong>
              </span>
              <span className="text-stone-300">|</span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-brand-600" aria-hidden="true" />
                Brands: <strong className="text-stone-900">{totalBrands}</strong>
              </span>
              <span className="text-stone-300">|</span>
              <span>
                Models: <strong className="text-stone-900">{totalModels}</strong>
              </span>
            </div>
          </div>

          {/* 3-Column Visual Explorer */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Column 1: Header Categories */}
            <div
              className={`bg-white rounded-2xl border shadow-2xs overflow-hidden flex flex-col min-h-[460px] ${
                !explorerActiveCat ? 'border-stone-200/80 border-l-2 border-l-brand-600' : 'border-stone-200/80'
              }`}
            >
              <div className="px-4 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <LayoutGrid className="w-4 h-4 text-stone-500 shrink-0" />
                  <h3 className="text-xs font-semibold text-stone-900 truncate">Header Categories</h3>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-stone-100 text-[10.5px] font-semibold text-stone-600 tabular-nums">
                  {tree?.length ?? 0}
                </span>
              </div>

              <div className="p-3 border-b border-stone-100">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                  <input
                    value={explorerHeaderSearch}
                    onChange={(e) => setExplorerHeaderSearch(e.target.value)}
                    placeholder="Search category"
                    className="w-full pl-8 pr-3 py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {!tree &&
                  [0, 1, 2].map((i) => <div key={i} className="h-14 rounded-xl bg-stone-100 animate-pulse" />)}
                {tree && explorerHeaders.length === 0 && (
                  <p className="p-6 text-center text-xs text-stone-400">No header categories match.</p>
                )}
                {explorerHeaders.map((cat) => {
                  const Icon = CATEGORY_ICONS[cat.key] ?? Layers;
                  const selected = explorerCatKey === cat.key;
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => {
                        setExplorerCatKey(cat.key);
                        setExplorerBrandId(null);
                        setExplorerBrandSearch('');
                        setExplorerModelSearch('');
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-brand-50 text-brand-900 border border-brand-200'
                          : 'text-stone-700 border border-transparent hover:bg-stone-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                            selected ? 'bg-brand-600 text-white' : 'bg-stone-100 text-stone-500'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-xs font-semibold truncate">{cat.label}</span>
                          <span className="block text-[10px] text-stone-400 uppercase tracking-wide truncate mt-0.5">
                            {cat.brandCount} brands · {cat.modelCount} models
                          </span>
                        </div>
                      </div>
                      <ChevronRight
                        className={`w-4 h-4 shrink-0 ${selected ? 'text-brand-600' : 'text-stone-300'}`}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="px-4 py-2.5 border-t border-stone-100 bg-stone-50/50 flex justify-end">
                <button
                  type="button"
                  onClick={() => switchTab('header')}
                  className="text-[11px] font-medium text-brand-700 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  Manage Headers <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Column 2: Brands */}
            <div
              className={`bg-white rounded-2xl border shadow-2xs overflow-hidden flex flex-col min-h-[460px] ${
                explorerActiveCat && !explorerActiveBrand
                  ? 'border-stone-200/80 border-l-2 border-l-brand-600'
                  : 'border-stone-200/80'
              }`}
            >
              <div className="px-4 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FolderOpen className="w-4 h-4 text-stone-500 shrink-0" />
                  <h3 className="text-xs font-semibold text-stone-900 truncate">
                    Brands{explorerActiveCat ? ` · ${explorerActiveCat.label}` : ''}
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-stone-100 text-[10.5px] font-semibold text-stone-600 tabular-nums">
                  {explorerActiveCat?.brandCount ?? 0}
                </span>
              </div>

              {!explorerActiveCat ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-stone-400">
                  <ArrowRight className="w-6 h-6 text-stone-300 mb-2" />
                  <p className="text-xs font-medium text-stone-500">Select a Header Category</p>
                  <p className="text-[11px] mt-0.5">to view its brands</p>
                </div>
              ) : (
                <>
                  <div className="p-3 border-b border-stone-100">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                      <input
                        value={explorerBrandSearch}
                        onChange={(e) => setExplorerBrandSearch(e.target.value)}
                        placeholder={`Search ${explorerActiveCat.label} brands`}
                        className="w-full pl-8 pr-3 py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600"
                      />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2 space-y-1">
                    {explorerBrands.length === 0 && (
                      <p className="p-6 text-center text-xs text-stone-400">No brands found.</p>
                    )}
                    {explorerBrands.map((brand) => {
                      const selected = explorerBrandId === brand.id;
                      return (
                        <button
                          key={brand.id}
                          type="button"
                          onClick={() => {
                            setExplorerBrandId(brand.id);
                            setExplorerModelSearch('');
                          }}
                          className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                            selected
                              ? 'bg-brand-50 text-brand-900 border border-brand-200'
                              : 'text-stone-700 border border-transparent hover:bg-stone-50'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                selected ? 'bg-brand-600 text-white' : 'bg-stone-100 text-stone-500'
                              }`}
                            >
                              <Tag className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <span
                                className={`block text-xs font-semibold truncate ${
                                  !brand.isActive ? 'line-through text-stone-400' : ''
                                }`}
                              >
                                {brand.name}
                              </span>
                              <span className="block text-[10px] text-stone-400 uppercase tracking-wide mt-0.5 tabular-nums">
                                {brand.modelCount} {brand.modelCount === 1 ? 'model' : 'models'}
                                {!brand.isActive ? ' · Hidden' : ''}
                              </span>
                            </div>
                          </div>
                          <ChevronRight
                            className={`w-4 h-4 shrink-0 ${selected ? 'text-brand-600' : 'text-stone-300'}`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="px-4 py-2.5 border-t border-stone-100 bg-stone-50/50 flex justify-end">
                    <button
                      type="button"
                      onClick={() => jumpToBrands(explorerActiveCat.key)}
                      className="text-[11px] font-medium text-brand-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      Manage {explorerActiveCat.label} Brands <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Column 3: Models */}
            <div
              className={`bg-white rounded-2xl border shadow-2xs overflow-hidden flex flex-col min-h-[460px] ${
                explorerActiveBrand ? 'border-stone-200/80 border-l-2 border-l-brand-600' : 'border-stone-200/80'
              }`}
            >
              <div className="px-4 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Tag className="w-4 h-4 text-stone-500 shrink-0" />
                  <h3 className="text-xs font-semibold text-stone-900 truncate">
                    Models{explorerActiveBrand ? ` · ${explorerActiveBrand.name}` : ''}
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-stone-100 text-[10.5px] font-semibold text-stone-600 tabular-nums">
                  {explorerActiveBrand?.modelCount ?? 0}
                </span>
              </div>

              {!explorerActiveBrand ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-stone-400">
                  <ArrowRight className="w-6 h-6 text-stone-300 mb-2" />
                  <p className="text-xs font-medium text-stone-500">Select a Brand</p>
                  <p className="text-[11px] mt-0.5">to view its models</p>
                </div>
              ) : (
                <>
                  <div className="p-3 border-b border-stone-100">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                      <input
                        value={explorerModelSearch}
                        onChange={(e) => setExplorerModelSearch(e.target.value)}
                        placeholder={`Search ${explorerActiveBrand.name} models`}
                        className="w-full pl-8 pr-3 py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600"
                      />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2 space-y-1">
                    {explorerModels.length === 0 && (
                      <div className="p-6 text-center space-y-2">
                        <p className="text-xs text-stone-400">
                          {explorerModelSearch
                            ? 'No models match your search.'
                            : `No models added under ${explorerActiveBrand.name} yet.`}
                        </p>
                        {!explorerModelSearch && (
                          <button
                            type="button"
                            onClick={() => jumpToModels(explorerActiveCat.key, explorerActiveBrand.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-medium cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Add Model
                          </button>
                        )}
                      </div>
                    )}
                    {explorerModels.map((model) => (
                      <div
                        key={model.id}
                        className="px-3 py-2.5 rounded-xl border border-transparent hover:bg-stone-50 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span
                            className={`block text-xs font-medium truncate ${
                              model.isActive ? 'text-stone-900' : 'text-stone-400 line-through'
                            }`}
                          >
                            {model.name}
                          </span>
                          <span className="block text-[10px] text-stone-400 mt-0.5 truncate">
                            {[
                              model.hsn ? `HSN ${model.hsn}` : null,
                              model.defaultWarrantyMonths !== null ? `${model.defaultWarrantyMonths} mo warranty` : null,
                              model.usageCount > 0 ? `Used ${model.usageCount}×` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'No extra defaults'}
                          </span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded-md border text-[9.5px] font-medium shrink-0 ${
                            model.isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-stone-100 text-stone-500 border-stone-200'
                          }`}
                        >
                          {model.isActive ? 'Active' : 'Hidden'}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="px-4 py-2.5 border-t border-stone-100 bg-stone-50/50 flex justify-end">
                    <button
                      type="button"
                      onClick={() => jumpToModels(explorerActiveCat.key, explorerActiveBrand.id)}
                      className="text-[11px] font-medium text-brand-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      Manage {explorerActiveBrand.name} Models <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUBSECTION 1: HEADER */}
      {tab === 'header' && (
        <div className="grid sm:grid-cols-3 gap-4">
          {!tree &&
            [0, 1, 2].map((i) => <div key={i} className="h-44 bg-white border border-stone-200 rounded-xl animate-pulse" />)}
          {tree?.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.key] ?? Layers;
            const activeBrands = cat.brands.filter((b) => b.isActive).length;
            const activeModels = cat.brands.reduce(
              (sum, b) => sum + b.models.filter((m) => m.isActive).length,
              0
            );
            return (
              <div
                key={cat.key}
                className="bg-white rounded-xl border border-stone-200/80 shadow-2xs p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 border border-brand-100 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10.5px] font-medium text-emerald-700">
                      Active Header
                    </span>
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-stone-900">{cat.label}</h2>
                    <p className="text-xs text-stone-500 mt-0.5">{cat.description}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="rounded-lg bg-stone-50 border border-stone-100 px-3 py-2">
                      <span className="text-[10.5px] text-stone-500 block">Brands</span>
                      <span className="text-sm font-semibold text-stone-900 tabular-nums">
                        {cat.brandCount}
                        <span className="text-[10px] font-normal text-stone-400 ml-1">({activeBrands} active)</span>
                      </span>
                    </div>
                    <div className="rounded-lg bg-stone-50 border border-stone-100 px-3 py-2">
                      <span className="text-[10.5px] text-stone-500 block">Models</span>
                      <span className="text-sm font-semibold text-stone-900 tabular-nums">
                        {cat.modelCount}
                        <span className="text-[10px] font-normal text-stone-400 ml-1">({activeModels} active)</span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex gap-2 pt-2 border-t border-stone-100">
                  <button
                    type="button"
                    onClick={() => jumpToBrands(cat.key)}
                    className="flex-1 py-1.5 px-2.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-xs font-medium flex items-center justify-center gap-1 cursor-pointer"
                  >
                    Manage Brands
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpToModels(cat.key)}
                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium flex items-center justify-center gap-1 cursor-pointer"
                  >
                    Models
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SUBSECTION 2: BRAND */}
      {tab === 'brand' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddBrand}
            className="bg-white rounded-xl border border-stone-200/80 shadow-2xs p-4 flex flex-col sm:flex-row gap-2"
          >
            <select
              value={newBrandCat}
              onChange={(e) => setNewBrandCat(e.target.value)}
              className={`${inputClass} sm:w-44 cursor-pointer`}
              aria-label="Header category for new brand"
            >
              {HEADER_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              value={newBrandName}
              onChange={(e) => setNewBrandName(e.target.value)}
              maxLength={60}
              required
              placeholder="Brand name (e.g. Motorola, HP, boAt)"
              className={`${inputClass} flex-1`}
            />
            <button
              type="submit"
              disabled={addingBrand || !newBrandName.trim()}
              className="py-2 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingBrand ? 'Adding...' : 'Add Brand'}
            </button>
          </form>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                value={brandSearch}
                onChange={(e) => setBrandSearch(e.target.value)}
                placeholder="Search brands..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs"
              />
            </div>
            <select
              value={brandCatFilter}
              onChange={(e) => setBrandCatFilter(e.target.value)}
              className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer"
              aria-label="Filter brands by header category"
            >
              <option value="all">All Headers</option>
              {HEADER_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
                  <tr>
                    <th className="py-2.5 px-5 font-medium">Brand</th>
                    <th className="py-2.5 px-4 font-medium">Header</th>
                    <th className="py-2.5 px-4 font-medium">Models</th>
                    <th className="py-2.5 px-4 font-medium">Source</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {!tree &&
                    [0, 1, 2].map((i) => (
                      <tr key={i}>
                        <td colSpan={6} className="px-5 py-3">
                          <div className="h-4 bg-stone-100 rounded animate-pulse" />
                        </td>
                      </tr>
                    ))}
                  {tree && filteredBrands.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-stone-400">
                        {brandSearch ? 'No brands match your search.' : 'No brands found under this header.'}
                      </td>
                    </tr>
                  )}
                  {filteredBrands.map((brand) => {
                    const isEditing = editingBrandId === brand.id;
                    const meta = SOURCE_META[brand.source] ?? SOURCE_META.admin;
                    return (
                      <tr key={brand.id} className="hover:bg-stone-50/60">
                        <td className="py-2.5 px-5">
                          {isEditing ? (
                            <input
                              value={editBrandName}
                              maxLength={60}
                              autoFocus
                              onChange={(e) => setEditBrandName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveBrand(brand.id);
                                if (e.key === 'Escape') setEditingBrandId(null);
                              }}
                              className={`${inputClass} w-48 py-1`}
                            />
                          ) : (
                            <span className={`font-medium ${brand.isActive ? 'text-stone-900' : 'text-stone-400 line-through'}`}>
                              {brand.name}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-medium ${CATEGORY_BADGES[brand.category]}`}>
                            {CATEGORY_LABELS[brand.category]}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => jumpToModels(brand.category, brand.id)}
                            className="text-brand-700 hover:underline font-medium tabular-nums cursor-pointer"
                          >
                            {brand.modelCount} {brand.modelCount === 1 ? 'model' : 'models'} →
                          </button>
                        </td>
                        <td className="py-2.5 px-4">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-medium ${meta.className}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => handleToggleBrand(brand)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-medium cursor-pointer ${
                              brand.isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-stone-100 text-stone-500 border-stone-200 hover:bg-stone-200'
                            }`}
                          >
                            {brand.isActive ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                            {brand.isActive ? 'Active' : 'Hidden'}
                          </button>
                        </td>
                        <td className="py-2.5 px-5 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSaveBrand(brand.id)}
                                className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-md cursor-pointer"
                                aria-label="Save brand"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingBrandId(null)}
                                className="p-1.5 text-stone-400 hover:bg-stone-100 rounded-md cursor-pointer"
                                aria-label="Cancel"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingBrandId(brand.id);
                                  setEditBrandName(brand.name);
                                }}
                                className="p-1.5 text-stone-400 hover:text-brand-700 rounded-md hover:bg-stone-100 cursor-pointer"
                                aria-label={`Edit ${brand.name}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingBrand(brand)}
                                className="p-1.5 text-stone-400 hover:text-rose-600 rounded-md hover:bg-stone-100 cursor-pointer"
                                aria-label={`Remove ${brand.name}`}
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
        </div>
      )}

      {/* SUBSECTION 3: MODELS */}
      {tab === 'models' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-stone-800">Add Model</h2>
              <button
                type="button"
                onClick={() => setShowBulk((v) => !v)}
                className="text-xs font-medium text-brand-700 hover:underline cursor-pointer"
              >
                {showBulk ? 'Switch to Single Add' : 'Bulk Add Multiple Models'}
              </button>
            </div>

            {showBulk ? (
              <form onSubmit={handleBulkAdd} className="space-y-2.5">
                <div className="grid sm:grid-cols-2 gap-2">
                  <select
                    value={newModelCat}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setNewModelCat(nextCat);
                      if (tree) applyDefaultModelBrand(tree, nextCat);
                    }}
                    className={`${inputClass} cursor-pointer`}
                    aria-label="Header category for bulk models"
                  >
                    {HEADER_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newModelBrandId}
                    onChange={(e) => setNewModelBrandId(e.target.value)}
                    required
                    className={`${inputClass} cursor-pointer`}
                    aria-label="Brand for bulk models"
                  >
                    {addModelBrands.length === 0 && <option value="">No brands under this header</option>}
                    {addModelBrands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={3}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder="Paste models separated by commas or new lines, e.g. G45, G85, Edge 50 Fusion"
                  className={`${inputClass} w-full resize-none`}
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBulk(false)}
                    className="py-1.5 px-3 rounded-lg border border-stone-300 text-stone-700 text-xs font-medium hover:bg-stone-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={addingModel || !newModelBrandId || !bulkText.trim()}
                    className="py-1.5 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    {addingModel ? 'Adding...' : 'Add All Models'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleAddModel} className="grid sm:grid-cols-12 gap-2">
                <select
                  value={newModelCat}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    setNewModelCat(nextCat);
                    if (tree) applyDefaultModelBrand(tree, nextCat);
                  }}
                  className={`${inputClass} sm:col-span-2 cursor-pointer`}
                  aria-label="Header category for new model"
                >
                  {HEADER_CATEGORIES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <select
                  value={newModelBrandId}
                  onChange={(e) => setNewModelBrandId(e.target.value)}
                  required
                  className={`${inputClass} sm:col-span-2 cursor-pointer`}
                  aria-label="Brand for new model"
                >
                  {addModelBrands.length === 0 && <option value="">Add a brand first</option>}
                  {addModelBrands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <input
                  value={newModelName}
                  onChange={(e) => setNewModelName(e.target.value)}
                  maxLength={80}
                  required
                  placeholder="Model (e.g. G45)"
                  className={`${inputClass} sm:col-span-3`}
                />
                <input
                  value={newModelHsn}
                  onChange={(e) => setNewModelHsn(e.target.value.replace(/\D/g, ''))}
                  maxLength={8}
                  inputMode="numeric"
                  placeholder="HSN"
                  className={`${inputClass} sm:col-span-2 font-mono`}
                />
                <input
                  type="number"
                  min="0"
                  max="120"
                  value={newModelWarranty}
                  onChange={(e) => setNewModelWarranty(e.target.value)}
                  placeholder="Mo"
                  title="Default warranty in months"
                  className={`${inputClass} sm:col-span-1 tabular-nums`}
                />
                <button
                  type="submit"
                  disabled={addingModel || !newModelBrandId || !newModelName.trim()}
                  className="py-2 px-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 sm:col-span-2"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {addingModel ? 'Adding...' : 'Add Model'}
                </button>
              </form>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Search brand or model (e.g. Motorola, G45)..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-hidden focus:border-brand-600 shadow-2xs"
              />
            </div>
            <select
              value={modelCatFilter}
              onChange={(e) => {
                setModelCatFilter(e.target.value);
                setModelBrandFilter('all');
              }}
              className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer"
              aria-label="Filter models by header category"
            >
              <option value="all">All Headers</option>
              {HEADER_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={modelBrandFilter}
              onChange={(e) => setModelBrandFilter(e.target.value)}
              className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-xs text-stone-800 focus:outline-hidden focus:border-brand-600 shadow-2xs cursor-pointer sm:w-44"
              aria-label="Filter models by brand"
            >
              <option value="all">All Brands</option>
              {modelFilterBrands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({CATEGORY_LABELS[b.category]})
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50/80 text-stone-500 border-b border-stone-100">
                  <tr>
                    <th className="py-2.5 px-5 font-medium">Model</th>
                    <th className="py-2.5 px-4 font-medium">Brand</th>
                    <th className="py-2.5 px-4 font-medium">Header</th>
                    <th className="py-2.5 px-4 font-medium">HSN / Warranty</th>
                    <th className="py-2.5 px-4 font-medium text-right">Used</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {!tree &&
                    [0, 1, 2].map((i) => (
                      <tr key={i}>
                        <td colSpan={7} className="px-5 py-3">
                          <div className="h-4 bg-stone-100 rounded animate-pulse" />
                        </td>
                      </tr>
                    ))}
                  {tree && filteredModels.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-10 text-center text-stone-400">
                        {modelSearch ? 'No models match your search.' : 'No models added yet. Add one above.'}
                      </td>
                    </tr>
                  )}
                  {filteredModels.map((model) => {
                    const isEditing = editingModelId === model.id;
                    const meta = SOURCE_META[model.source] ?? SOURCE_META.admin;
                    return (
                      <tr key={model.id} className="hover:bg-stone-50/60">
                        <td className="py-2.5 px-5">
                          {isEditing ? (
                            <input
                              value={editModelForm.name}
                              maxLength={80}
                              autoFocus
                              onChange={(e) => setEditModelForm((f) => ({ ...f, name: e.target.value }))}
                              className={`${inputClass} w-40 py-1`}
                            />
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <span className={`font-medium ${model.isActive ? 'text-stone-900' : 'text-stone-400 line-through'}`}>
                                {model.name}
                              </span>
                              <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-medium ${meta.className}`}>
                                {meta.label}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-stone-700">
                          {isEditing ? (
                            <select
                              value={editModelForm.brandId}
                              onChange={(e) => setEditModelForm((f) => ({ ...f, brandId: e.target.value }))}
                              className={`${inputClass} py-1 cursor-pointer`}
                            >
                              {allBrands
                                .filter((b) => b.category === model.category)
                                .map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name}
                                  </option>
                                ))}
                            </select>
                          ) : (
                            model.brandName
                          )}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-medium ${CATEGORY_BADGES[model.category]}`}>
                            {CATEGORY_LABELS[model.category]}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-stone-500">
                          {isEditing ? (
                            <div className="flex gap-1">
                              <input
                                value={editModelForm.hsn}
                                maxLength={8}
                                inputMode="numeric"
                                onChange={(e) =>
                                  setEditModelForm((f) => ({ ...f, hsn: e.target.value.replace(/\D/g, '') }))
                                }
                                placeholder="HSN"
                                className={`${inputClass} w-20 py-1 font-mono`}
                              />
                              <input
                                type="number"
                                min="0"
                                max="120"
                                value={editModelForm.defaultWarrantyMonths}
                                onChange={(e) =>
                                  setEditModelForm((f) => ({ ...f, defaultWarrantyMonths: e.target.value }))
                                }
                                placeholder="Mo"
                                className={`${inputClass} w-16 py-1 tabular-nums`}
                              />
                            </div>
                          ) : (
                            [
                              model.hsn ? `HSN ${model.hsn}` : null,
                              model.defaultWarrantyMonths !== null ? `${model.defaultWarrantyMonths} mo` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-stone-600">{model.usageCount}×</td>
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => handleToggleModel(model)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-medium cursor-pointer ${
                              model.isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-stone-100 text-stone-500 border-stone-200 hover:bg-stone-200'
                            }`}
                          >
                            {model.isActive ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                            {model.isActive ? 'Active' : 'Hidden'}
                          </button>
                        </td>
                        <td className="py-2.5 px-5 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSaveModel(model.id)}
                                className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-md cursor-pointer"
                                aria-label="Save model"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingModelId(null)}
                                className="p-1.5 text-stone-400 hover:bg-stone-100 rounded-md cursor-pointer"
                                aria-label="Cancel"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditModel(model)}
                                className="p-1.5 text-stone-400 hover:text-brand-700 rounded-md hover:bg-stone-100 cursor-pointer"
                                aria-label={`Edit ${model.name}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingModel(model)}
                                className="p-1.5 text-stone-400 hover:text-rose-600 rounded-md hover:bg-stone-100 cursor-pointer"
                                aria-label={`Remove ${model.name}`}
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
        </div>
      )}

      {/* Delete Brand modal */}
      {deletingBrand && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs"
          onClick={() => setDeletingBrand(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-xl border border-stone-200 shadow-xl p-5 space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-stone-900">Remove {deletingBrand.name}?</h3>
            <p className="text-stone-500">
              {deletingBrand.modelCount > 0
                ? `${deletingBrand.name} currently has ${deletingBrand.modelCount} model(s). Deleting with cascade will remove all models under it. Existing bills and phones are not affected.`
                : 'It will no longer appear in Brand dropdowns. Existing bills and phones are not affected.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingBrand(null)}
                className="py-2 px-3.5 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => confirmDeleteBrand(deletingBrand.modelCount > 0)}
                className="py-2 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
              >
                {deletingBrand.modelCount > 0 ? `Delete + ${deletingBrand.modelCount} Models` : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Model modal */}
      {deletingModel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/50 backdrop-blur-xs"
          onClick={() => setDeletingModel(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-xl border border-stone-200 shadow-xl p-5 space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-stone-900">Remove {deletingModel.name}?</h3>
            <p className="text-stone-500">
              It will no longer appear in Model dropdowns. Existing phones and past sales bills are not affected.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingModel(null)}
                className="py-2 px-3.5 rounded-lg border border-stone-300 text-stone-700 font-medium hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteModel}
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
