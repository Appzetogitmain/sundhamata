import React, { useEffect, useRef, useState } from 'react';
import {
  Cable,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Gamepad2,
  HardDrive,
  Headphones,
  Layers,
  Package,
  Pen,
  Plug,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
} from 'lucide-react';

const PRESET_ACCESSORIES = [
  { id: 'SIM Tray', label: 'SIM Tray', icon: Smartphone },
  { id: 'SIM Card', label: 'SIM Card', icon: CreditCard },
  { id: 'Memory Card', label: 'Memory Card', icon: HardDrive },
  { id: 'Stylus', label: 'Stylus', icon: Pen },
  { id: 'Charger', label: 'Charger', icon: Plug },
  { id: 'Cable', label: 'Cable', icon: Cable },
  { id: 'Bag', label: 'Bag', icon: ShoppingBag },
  { id: 'Case / Cover', label: 'Case / Cover', icon: Layers },
  { id: 'Controller', label: 'Controller', icon: Gamepad2 },
  { id: 'Box', label: 'Box', icon: Package },
  { id: 'Earphones', label: 'Earphones', icon: Headphones },
  { id: 'Screen Protector', label: 'Screen Protector', icon: ShieldCheck },
];

const PRESET_MAP = new Map(
  PRESET_ACCESSORIES.map((item) => [item.label.toLowerCase(), item.label])
);

const splitAccessories = (raw) => {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  return String(raw ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
};

const partitionAccessories = (raw) => {
  const list = splitAccessories(raw);
  const selected = new Set();
  const others = [];
  for (const item of list) {
    const preset = PRESET_MAP.get(item.toLowerCase());
    if (preset) {
      selected.add(preset);
    } else {
      others.push(item);
    }
  }
  return { selected, otherText: others.join(', ') };
};

export const AccessoriesPicker = ({
  value = '',
  onChange,
  label = 'Accessories Received',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  const { selected, otherText } = partitionAccessories(value);
  const [otherDraft, setOtherDraft] = useState(otherText);

  useEffect(() => {
    setOtherDraft(otherText);
  }, [otherText]);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const emit = (nextSelected, nextOther) => {
    const presetItems = PRESET_ACCESSORIES.filter((p) => nextSelected.has(p.label)).map(
      (p) => p.label
    );
    const customItems = splitAccessories(nextOther).filter(
      (item) => !PRESET_MAP.has(item.toLowerCase())
    );
    onChange([...presetItems, ...customItems].join(', '));
  };

  const togglePreset = (presetLabel) => {
    const next = new Set(selected);
    if (next.has(presetLabel)) next.delete(presetLabel);
    else next.add(presetLabel);
    emit(next, otherDraft);
  };

  const summaryItems = splitAccessories(value);

  return (
    <div ref={containerRef} className="space-y-1 relative">
      <label className="font-medium text-stone-700">{label}</label>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full px-3 ${compact ? 'py-1.5 min-h-[30px]' : 'py-2 min-h-[34px]'} border rounded-lg bg-white flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
          open
            ? 'border-stone-800 ring-1 ring-stone-800/15'
            : 'border-stone-300 hover:border-brand-500'
        }`}
      >
        {summaryItems.length > 0 ? (
          <span className="truncate font-medium text-stone-900">
            {summaryItems.join(', ')}
          </span>
        ) : (
          <span className="truncate text-stone-400">
            e.g. SIM tray, charger, cover...
          </span>
        )}
        <span className="flex items-center gap-1.5 shrink-0">
          {summaryItems.length > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 text-[10px] font-semibold tabular-nums">
              {summaryItems.length}
            </span>
          )}
          {open ? (
            <ChevronUp className="w-4 h-4 text-stone-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-stone-400" />
          )}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-[min(92vw,340px)] bg-white border border-stone-200 rounded-2xl shadow-xl p-4 z-40 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-stone-900">Accessories Received</h3>
            <p className="text-[11px] text-stone-500 mt-0.5">
              What did the customer leave with the device?
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {PRESET_ACCESSORIES.map((item) => {
              const Icon = item.icon;
              const checked = selected.has(item.label);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => togglePreset(item.label)}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                    checked
                      ? 'border-stone-900 bg-stone-50 text-stone-900'
                      : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? 'bg-stone-900 border-stone-900 text-white'
                        : 'border-stone-300 bg-white'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <Icon className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                  <span className="text-[11.5px] font-medium truncate">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1 pt-1">
            <label className="text-[11.5px] font-medium text-stone-900">Other</label>
            <input
              type="text"
              value={otherDraft}
              onChange={(e) => {
                const next = e.target.value;
                setOtherDraft(next);
                emit(selected, next);
              }}
              placeholder="e.g. Tempered glass"
              className="w-full px-3 py-2 border border-stone-200 rounded-xl text-xs focus:outline-hidden focus:border-stone-800"
            />
          </div>
        </div>
      )}
    </div>
  );
};
