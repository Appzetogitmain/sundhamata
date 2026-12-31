import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import {
  adminVariantService,
  cleanVariantLabel,
  variantKeyOf,
} from '../../../services/adminVariantService';

const DEFAULT_INPUT_CLASS =
  'w-full pr-8 pl-3 py-2 bg-white border border-stone-300 rounded-lg text-stone-900 focus:outline-hidden focus:border-brand-600';

/**
 * Reusable RAM/ROM variant input with saved preset suggestions, model-specific chips,
 * and inline "+ Add" creation so staff can save new variants for future listings.
 */
export const VariantAutocomplete = ({
  value = '',
  onChange,
  placeholder = 'e.g. 8GB/128GB',
  extraSuggestions = [],
  showChips = false,
  className = '',
  maxLength = 60,
  inputId,
  disabled = false,
  chipLimit = 6,
}) => {
  const [presets, setPresets] = useState([]);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    let active = true;
    adminVariantService
      .listActiveCached()
      .then((items) => {
        if (active) setPresets(items);
      })
      .catch(() => {
        // Leave input usable as a plain text field if fetching presets fails
      });
    return () => {
      active = false;
    };
  }, []);

  // Refresh from cache/API when opening the dropdown in case Variants tab changed them
  const handleOpen = () => {
    if (disabled) return;
    setOpen(true);
    adminVariantService
      .listActiveCached()
      .then((items) => setPresets(items))
      .catch(() => {});
  };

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

  const combinedOptions = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const raw of extraSuggestions ?? []) {
      const label = cleanVariantLabel(raw);
      const key = variantKeyOf(label);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({ label, key, isModel: true });
    }
    for (const item of presets) {
      const label = cleanVariantLabel(item.label);
      const key = variantKeyOf(label);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({ label, key, isModel: false, usageCount: item.usageCount ?? 0 });
    }
    return list;
  }, [extraSuggestions, presets]);

  const query = cleanVariantLabel(value);
  const queryKey = variantKeyOf(query);

  const filtered = useMemo(() => {
    if (!queryKey) return combinedOptions;
    // Match exact or substring ignoring spaces & case (e.g. "8 128" or "8/128" matches "8GB/128GB")
    const compactTokens = query.toLowerCase().split(/[/\s+]+/).filter(Boolean);
    return combinedOptions.filter((opt) => {
      if (opt.key.includes(queryKey)) return true;
      const lowerLabel = opt.label.toLowerCase();
      return compactTokens.length > 0 && compactTokens.every((t) => lowerLabel.includes(t));
    });
  }, [combinedOptions, query, queryKey]);

  const exactMatch = queryKey.length > 0 && combinedOptions.some((o) => o.key === queryKey);
  const showCreate = query.length > 0 && !exactMatch;
  const totalCount = filtered.length + (showCreate ? 1 : 0);
  const currentKey = variantKeyOf(value);

  const pickOption = (label) => {
    onChange(label);
    setOpen(false);
    setActiveIdx(-1);
  };

  const handleCreate = async () => {
    if (!query || creating) return;
    setCreating(true);
    try {
      const created = await adminVariantService.create({ label: query });
      setPresets((prev) => {
        const key = variantKeyOf(created.label);
        if (prev.some((p) => variantKeyOf(p.label) === key)) return prev;
        return [...prev, created];
      });
      pickOption(created.label);
    } catch {
      // Fallback: still keep what the user typed (auto-saved on submit)
      pickOption(query);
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
        pickOption(filtered[activeIdx].label);
      } else if (showCreate) {
        handleCreate();
      }
    }
  };

  const chips = useMemo(() => combinedOptions.slice(0, chipLimit), [combinedOptions, chipLimit]);

  return (
    <div ref={containerRef} className="space-y-1">
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          disabled={disabled}
          value={value}
          maxLength={maxLength}
          autoComplete="off"
          onFocus={handleOpen}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
            setActiveIdx(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={className ? `${className} pr-8` : DEFAULT_INPUT_CLASS}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={() => (open ? setOpen(false) : (handleOpen(), inputRef.current?.focus()))}
          aria-label="Toggle variant suggestions"
          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-stone-400 hover:text-stone-700 cursor-pointer disabled:opacity-40"
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>

        {open && totalCount > 0 && (
          <div className="absolute z-40 left-0 right-0 mt-1 max-h-52 overflow-y-auto bg-white border border-stone-200 rounded-lg shadow-lg py-1 text-xs">
            {filtered.map((opt, idx) => {
              const selected = opt.key === currentKey;
              const active = idx === activeIdx;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickOption(opt.label)}
                  className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                    active ? 'bg-brand-50 text-brand-800' : selected ? 'bg-stone-50 text-brand-700 font-medium' : 'text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {opt.isModel && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[9.5px] font-medium text-amber-700">
                        Model
                      </span>
                    )}
                    {selected && <Check className="w-3.5 h-3.5 text-brand-600" />}
                  </span>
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
                <span className="truncate">
                  {creating ? `Saving "${query}"...` : `Add "${query}" to saved variants`}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {showChips && chips.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {chips.map((chip) => {
            const active = chip.key === currentKey;
            return (
              <button
                key={chip.key}
                type="button"
                disabled={disabled}
                onClick={() => onChange(chip.label)}
                className={`px-1.5 py-0.5 rounded-md border text-[10.5px] cursor-pointer transition-colors disabled:opacity-50 ${
                  active
                    ? 'bg-brand-50 border-brand-300 text-brand-800 font-medium'
                    : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
