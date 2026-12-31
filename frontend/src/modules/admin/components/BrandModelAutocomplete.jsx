import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import {
  adminCategoryService,
  catalogKeyOf,
  cleanCatalogLabel,
  toHeaderCategory,
} from '../../../services/adminCategoryService';

const DEFAULT_INPUT_CLASS =
  'w-full px-3 py-2 bg-white border border-stone-300 rounded-lg text-stone-900 focus:outline-hidden focus:border-brand-600';

/**
 * Shared dropdown-only autocomplete for Brand or Model names backed by the
 * 3-level Category -> Brand -> Model tree. No chips shown below the input.
 */
const CatalogTextDropdown = ({
  value = '',
  onChange,
  options = [],
  placeholder = '',
  className = '',
  maxLength = 80,
  required = false,
  disabled = false,
  inputId,
  createLabel,
  onCreate,
  onOpen,
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setActiveIdx(-1);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const query = cleanCatalogLabel(value);
  const queryKey = catalogKeyOf(query);

  const filtered = useMemo(() => {
    if (!queryKey) return options;
    return options.filter((opt) => catalogKeyOf(opt.name).includes(queryKey));
  }, [options, queryKey]);

  const exactMatch = queryKey.length > 0 && options.some((o) => catalogKeyOf(o.name) === queryKey);
  const showCreate = Boolean(onCreate) && query.length > 0 && !exactMatch;
  const totalCount = filtered.length + (showCreate ? 1 : 0);

  const handleOpen = () => {
    if (disabled) return;
    setOpen(true);
    onOpen?.();
  };

  const pick = (name) => {
    onChange(name);
    setOpen(false);
    setActiveIdx(-1);
  };

  const handleCreate = async () => {
    if (!query || creating || !onCreate) return;
    setCreating(true);
    try {
      const createdName = await onCreate(query);
      pick(createdName || query);
    } catch {
      pick(query);
    } finally {
      setCreating(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setActiveIdx(-1);
      return;
    }
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      handleOpen();
      return;
    }
    if (!open || totalCount === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (prev + 1) % totalCount);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => (prev <= 0 ? totalCount - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIdx >= 0) {
      e.preventDefault();
      if (activeIdx < filtered.length) {
        pick(filtered[activeIdx].name);
      } else if (showCreate) {
        handleCreate();
      }
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        required={required}
        disabled={disabled}
        value={value}
        maxLength={maxLength}
        autoComplete="off"
        onFocus={handleOpen}
        onChange={(e) => {
          onChange(e.target.value);
          if (!open) handleOpen();
          setActiveIdx(-1);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={className ? `${className} pr-8` : `${DEFAULT_INPUT_CLASS} pr-8`}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : (handleOpen(), inputRef.current?.focus()))}
        aria-label={ariaLabel}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-stone-400 hover:text-stone-700 cursor-pointer disabled:opacity-40"
      >
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && totalCount > 0 && (
        <div className="absolute z-40 left-0 right-0 mt-1 max-h-52 overflow-y-auto bg-white border border-stone-200 rounded-lg shadow-lg py-1 text-xs">
          {filtered.map((opt, idx) => {
            const selected = catalogKeyOf(opt.name) === queryKey && queryKey.length > 0;
            const active = idx === activeIdx;
            return (
              <button
                key={opt.id || opt.name}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(opt.name)}
                className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                  active
                    ? 'bg-brand-50 text-brand-800'
                    : selected
                      ? 'bg-stone-50 text-brand-700 font-medium'
                      : 'text-stone-700 hover:bg-stone-50'
                }`}
              >
                <span className="truncate">{opt.name}</span>
                {selected && <Check className="w-3.5 h-3.5 text-brand-600 shrink-0" />}
              </button>
            );
          })}

          {showCreate && (
            <button
              type="button"
              disabled={creating}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleCreate}
              className={`w-full px-3 py-2 flex items-center gap-1.5 text-left border-t border-stone-100 text-brand-700 font-medium cursor-pointer transition-colors ${
                activeIdx === filtered.length ? 'bg-brand-50' : 'hover:bg-brand-50/70'
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{creating ? `Saving "${query}"...` : createLabel(query)}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const useCategoryTree = () => {
  const [tree, setTree] = useState([]);

  useEffect(() => {
    let active = true;
    adminCategoryService
      .getActiveTreeCached()
      .then((cats) => {
        if (active) setTree(cats);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const refresh = () => {
    adminCategoryService
      .getActiveTreeCached()
      .then(setTree)
      .catch(() => {});
  };

  return { tree, setTree, refresh };
};

export const BrandAutocomplete = ({
  category = 'mobile',
  value = '',
  onChange,
  placeholder = 'e.g. Motorola, Samsung',
  className = '',
  maxLength = 60,
  required = false,
  disabled = false,
  inputId,
}) => {
  const headerCat = toHeaderCategory(category);
  const { tree, refresh } = useCategoryTree();

  const brands = useMemo(() => {
    if (!headerCat) return [];
    return tree.find((c) => c.key === headerCat)?.brands ?? [];
  }, [tree, headerCat]);

  const handleCreate = headerCat
    ? async (name) => {
        const created = await adminCategoryService.createBrand({ category: headerCat, name });
        refresh();
        return created.name;
      }
    : undefined;

  return (
    <CatalogTextDropdown
      value={value}
      onChange={onChange}
      options={brands}
      placeholder={placeholder}
      className={className}
      maxLength={maxLength}
      required={required}
      disabled={disabled}
      inputId={inputId}
      ariaLabel="Toggle brand suggestions"
      createLabel={(q) => `Add "${q}" brand`}
      onCreate={handleCreate}
      onOpen={refresh}
    />
  );
};

export const ModelAutocomplete = ({
  category = 'mobile',
  brand = '',
  value = '',
  onChange,
  placeholder = 'e.g. G45, Galaxy S25',
  className = '',
  maxLength = 80,
  required = false,
  disabled = false,
  inputId,
}) => {
  const headerCat = toHeaderCategory(category);
  const { tree, refresh } = useCategoryTree();

  const matchedBrand = useMemo(() => {
    if (!headerCat || !brand) return null;
    const catObj = tree.find((c) => c.key === headerCat);
    const key = catalogKeyOf(brand);
    return catObj?.brands?.find((b) => catalogKeyOf(b.name) === key) ?? null;
  }, [tree, headerCat, brand]);

  const models = matchedBrand?.models ?? [];

  const handleCreate =
    headerCat && cleanCatalogLabel(brand)
      ? async (name) => {
          let targetBrand = matchedBrand;
          if (!targetBrand) {
            targetBrand = await adminCategoryService.createBrand({
              category: headerCat,
              name: cleanCatalogLabel(brand),
            });
          }
          const res = await adminCategoryService.createModel({ brandId: targetBrand.id, name });
          refresh();
          return res?.model?.name || name;
        }
      : undefined;

  return (
    <CatalogTextDropdown
      value={value}
      onChange={onChange}
      options={models}
      placeholder={placeholder}
      className={className}
      maxLength={maxLength}
      required={required}
      disabled={disabled}
      inputId={inputId}
      ariaLabel="Toggle model suggestions"
      createLabel={(q) =>
        cleanCatalogLabel(brand) ? `Add "${q}" under ${cleanCatalogLabel(brand)}` : `Add "${q}"`
      }
      onCreate={handleCreate}
      onOpen={refresh}
    />
  );
};
