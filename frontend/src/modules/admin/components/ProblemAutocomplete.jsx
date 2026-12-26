import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Plus } from 'lucide-react';
import { adminRepairService } from '../../../services/adminRepairService';

export const ProblemAutocomplete = ({
  value = '',
  onChange,
  required = false,
  placeholder = 'Select or type a problem...',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [localCreated, setLocalCreated] = useState([]);
  const [activeIdx, setActiveIdx] = useState(-1);
  const inputRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    const q = value.trim();
    const timer = setTimeout(() => {
      adminRepairService
        .problemSuggestions(q, 15)
        .then((items) => {
          if (!active) return;
          const seen = new Set(items.map((i) => i.problem.toLowerCase()));
          const extra = localCreated
            .filter(
              (p) =>
                !seen.has(p.toLowerCase()) &&
                (!q || p.toLowerCase().includes(q.toLowerCase()))
            )
            .map((p) => ({ problem: p, count: 1 }));
          setSuggestions([...extra, ...items]);
          setActiveIdx(-1);
        })
        .catch(() => {
          if (!active) return;
          const fallback = localCreated
            .filter((p) => !q || p.toLowerCase().includes(q.toLowerCase()))
            .map((p) => ({ problem: p, count: 1 }));
          setSuggestions(fallback);
        });
    }, q ? 120 : 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [value, open, localCreated]);

  // Close when clicking outside
  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const trimmed = value.trim();
  const hasExactMatch =
    trimmed.length > 0 &&
    suggestions.some((s) => s.problem.toLowerCase() === trimmed.toLowerCase());
  const showCreate = trimmed.length >= 2 && !hasExactMatch;
  const totalOptions = suggestions.length + (showCreate ? 1 : 0);
  const showDropdown = open && totalOptions > 0;

  const selectItem = (problem) => {
    onChange(problem);
    setOpen(false);
    setActiveIdx(-1);
  };

  const createItem = () => {
    if (!trimmed) return;
    setLocalCreated((prev) =>
      prev.some((p) => p.toLowerCase() === trimmed.toLowerCase())
        ? prev
        : [trimmed, ...prev]
    );
    onChange(trimmed);
    setOpen(false);
    setActiveIdx(-1);
  };

  const handleKeyDown = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown') {
        setOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown' && totalOptions > 0) {
      e.preventDefault();
      setActiveIdx((prev) => (prev + 1) % totalOptions);
    } else if (e.key === 'ArrowUp' && totalOptions > 0) {
      e.preventDefault();
      setActiveIdx((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIdx >= 0) {
      e.preventDefault();
      if (activeIdx < suggestions.length) {
        selectItem(suggestions[activeIdx].problem);
      } else if (showCreate) {
        createItem();
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          required={required}
          value={value}
          maxLength={200}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`w-full pl-3 pr-9 ${compact ? 'py-1.5' : 'py-2'} border rounded-lg transition-colors focus:outline-hidden ${
            open
              ? 'border-stone-800 ring-1 ring-stone-800/15'
              : 'border-stone-300 focus:border-brand-600'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={open ? 'Close problem list' : 'Open problem list'}
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next) inputRef.current?.focus();
          }}
          className="absolute right-2.5 p-0.5 text-stone-400 hover:text-stone-700 cursor-pointer"
        >
          {open ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-stone-200 rounded-xl shadow-lg z-30 max-h-56 overflow-y-auto py-1">
          {suggestions.map((item, idx) => {
            const isSelected =
              trimmed.toLowerCase() === item.problem.toLowerCase();
            return (
              <button
                key={item.problem.toLowerCase()}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectItem(item.problem);
                }}
                className={`w-full text-left px-3.5 py-2 flex items-center justify-between gap-2 cursor-pointer text-xs transition-colors ${
                  idx === activeIdx
                    ? 'bg-stone-100 text-stone-900'
                    : 'hover:bg-stone-50 text-stone-800'
                }`}
              >
                <span className="truncate font-medium">{item.problem}</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {item.count > 1 && (
                    <span className="text-[10px] font-semibold text-stone-400 tabular-nums">
                      {item.count}×
                    </span>
                  )}
                  {isSelected && <Check className="w-3.5 h-3.5 text-stone-900" />}
                </span>
              </button>
            );
          })}

          {showCreate && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                createItem();
              }}
              className={`w-full text-left px-3.5 py-2.5 flex items-center gap-2 cursor-pointer text-xs font-medium text-stone-900 transition-colors ${
                suggestions.length > 0 ? 'border-t border-stone-100 mt-1 pt-2.5' : ''
              } ${
                activeIdx === suggestions.length
                  ? 'bg-stone-100'
                  : 'hover:bg-stone-50'
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-stone-700 shrink-0" />
              <span className="truncate">
                Create &ldquo;{trimmed}&rdquo;
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
