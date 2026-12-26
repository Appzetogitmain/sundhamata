import React, { useEffect, useRef, useState } from 'react';
import { Grid3X3, Hash, X } from 'lucide-react';

const PATTERN_PREFIX = /^Pattern:\s*([1-9](?:-[1-9])*)$/i;
const PIN_PREFIX = /^PIN:\s*(.*)$/i;

// 3x3 dot positions in a 240x240 SVG coordinate space (row-major 1..9)
const GRID_SIZE = 240;
const DOTS = [
  { id: 1, x: 48, y: 48 },
  { id: 2, x: 120, y: 48 },
  { id: 3, x: 192, y: 48 },
  { id: 4, x: 48, y: 120 },
  { id: 5, x: 120, y: 120 },
  { id: 6, x: 192, y: 120 },
  { id: 7, x: 48, y: 192 },
  { id: 8, x: 120, y: 192 },
  { id: 9, x: 192, y: 192 },
];
const DOT_MAP = Object.fromEntries(DOTS.map((d) => [d.id, d]));

export const parsePasscodeNote = (raw) => {
  const str = String(raw ?? '').trim();
  if (!str) return { mode: 'pin', pin: '', pattern: [] };

  const patternMatch = PATTERN_PREFIX.exec(str);
  if (patternMatch) {
    const seq = patternMatch[1]
      .split('-')
      .map(Number)
      .filter((n) => n >= 1 && n <= 9);
    const unique = [...new Set(seq)];
    return { mode: 'pattern', pin: '', pattern: unique };
  }

  const pinMatch = PIN_PREFIX.exec(str);
  if (pinMatch) {
    return { mode: 'pin', pin: pinMatch[1].trim(), pattern: [] };
  }

  return { mode: 'pin', pin: str, pattern: [] };
};

export const formatPatternNote = (pattern = []) =>
  pattern.length > 0 ? `Pattern: ${pattern.join('-')}` : '';

export const formatPatternSequence = (pattern = []) => pattern.join('-');

export const PatternMiniPreview = ({ pattern = [], size = 34, className = '' }) => {
  if (!pattern || pattern.length === 0) return null;
  const activeSet = new Set(pattern);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${GRID_SIZE} ${GRID_SIZE}`}
      className={`shrink-0 ${className}`}
      aria-label={`Pattern ${pattern.join('-')}`}
    >
      {pattern.slice(0, -1).map((fromId, idx) => {
        const a = DOT_MAP[fromId];
        const b = DOT_MAP[pattern[idx + 1]];
        if (!a || !b) return null;
        return (
          <line
            key={`${fromId}-${b.id}`}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke="#1c1917"
            strokeWidth={14}
            strokeLinecap="round"
          />
        );
      })}
      {DOTS.map((d) => {
        const active = activeSet.has(d.id);
        return (
          <circle
            key={d.id}
            cx={d.x}
            cy={d.y}
            r={active ? 20 : 12}
            fill={active ? '#1c1917' : '#d6d3d1'}
          />
        );
      })}
    </svg>
  );
};

export const PatternLockModal = ({
  initialPattern = [],
  readOnly = false,
  onClose,
  onApply,
}) => {
  const [sequence, setSequence] = useState(() =>
    Array.isArray(initialPattern) ? [...initialPattern] : []
  );
  const [dragging, setDragging] = useState(false);
  const [pointerPos, setPointerPos] = useState(null);
  const svgRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const getSvgCoords = (clientX, clientY) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * GRID_SIZE,
      y: ((clientY - rect.top) / rect.height) * GRID_SIZE,
    };
  };

  const findHitDot = (pt) => {
    if (!pt) return null;
    const hitRadius = 28;
    for (const d of DOTS) {
      const dx = pt.x - d.x;
      const dy = pt.y - d.y;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        return d.id;
      }
    }
    return null;
  };

  const addDot = (dotId) => {
    if (!dotId) return;
    setSequence((prev) => (prev.includes(dotId) ? prev : [...prev, dotId]));
  };

  const handlePointerDown = (e) => {
    if (readOnly) return;
    e.preventDefault();
    svgRef.current?.setPointerCapture?.(e.pointerId);
    const pt = getSvgCoords(e.clientX, e.clientY);
    setDragging(true);
    setPointerPos(pt);
    const hit = findHitDot(pt);
    if (hit) addDot(hit);
  };

  const handlePointerMove = (e) => {
    if (readOnly || !dragging) return;
    const pt = getSvgCoords(e.clientX, e.clientY);
    setPointerPos(pt);
    const hit = findHitDot(pt);
    if (hit) addDot(hit);
  };

  const handlePointerUp = () => {
    setDragging(false);
    setPointerPos(null);
  };

  const orderMap = Object.fromEntries(sequence.map((id, i) => [id, i + 1]));
  const lastDot = sequence.length > 0 ? DOT_MAP[sequence[sequence.length - 1]] : null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-stone-900/45 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-stone-200 shadow-2xl w-full max-w-sm p-6 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close pattern modal"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="pr-8">
          <h3 className="text-base font-semibold text-stone-900">Unlock pattern</h3>
          <p className="text-xs text-stone-500 mt-1">
            {readOnly
              ? 'Recorded 3×3 unlock pattern in order.'
              : 'Drag across the dots in order. Clear to remove the pattern.'}
          </p>
        </div>

        <div className="mt-6 flex justify-center">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${GRID_SIZE} ${GRID_SIZE}`}
            className={`w-60 h-60 select-none touch-none ${readOnly ? '' : 'cursor-crosshair'}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            {/* Completed connecting lines */}
            {sequence.slice(0, -1).map((fromId, idx) => {
              const a = DOT_MAP[fromId];
              const b = DOT_MAP[sequence[idx + 1]];
              if (!a || !b) return null;
              return (
                <line
                  key={`${fromId}-${b.id}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#1c1917"
                  strokeWidth={5}
                  strokeLinecap="round"
                />
              );
            })}

            {/* Live drag line */}
            {!readOnly && dragging && lastDot && pointerPos && (
              <line
                x1={lastDot.x}
                y1={lastDot.y}
                x2={pointerPos.x}
                y2={pointerPos.y}
                stroke="#1c1917"
                strokeOpacity={0.35}
                strokeWidth={4}
                strokeLinecap="round"
                strokeDasharray="6 6"
              />
            )}

            {/* 3x3 Dots */}
            {DOTS.map((d) => {
              const order = orderMap[d.id];
              const selected = Boolean(order);
              return (
                <g key={d.id}>
                  {/* Larger invisible hit area */}
                  <circle cx={d.x} cy={d.y} r={28} fill="transparent" />
                  <circle
                    cx={d.x}
                    cy={d.y}
                    r={selected ? 21 : 9}
                    fill={selected ? '#1c1917' : '#d6d3d1'}
                  />
                  {selected && (
                    <text
                      x={d.x}
                      y={d.y + 1}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#ffffff"
                      fontSize="15"
                      fontWeight="700"
                    >
                      {order}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-4 flex items-center justify-center gap-3 text-xs min-h-[24px]">
          <span className="text-stone-500 font-medium tabular-nums tracking-wide">
            {sequence.length > 0 ? formatPatternSequence(sequence) : 'No pattern selected'}
          </span>
          {!readOnly && sequence.length > 0 && (
            <button
              type="button"
              onClick={() => setSequence([])}
              className="font-semibold text-stone-900 hover:text-brand-700 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          {readOnly ? (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 cursor-pointer"
            >
              Close
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onApply?.(sequence);
                onClose();
              }}
              className="px-5 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 cursor-pointer"
            >
              Use pattern
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const UnlockField = ({
  value = '',
  onChange,
  label = 'Unlock (PIN / Pattern)',
  compact = false,
}) => {
  const parsed = parsePasscodeNote(value);
  const [mode, setMode] = useState(parsed.mode);
  const [pinDraft, setPinDraft] = useState(parsed.pin);
  const [patternDraft, setPatternDraft] = useState(parsed.pattern);
  const [modalOpen, setModalOpen] = useState(false);

  // Sync if parent resets/loads a different value
  useEffect(() => {
    const next = parsePasscodeNote(value);
    if (!value) return;
    if (next.mode === 'pattern') {
      setMode('pattern');
      setPatternDraft(next.pattern);
    } else {
      setMode('pin');
      setPinDraft(next.pin);
    }
  }, [value]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    if (nextMode === 'pattern') {
      onChange(formatPatternNote(patternDraft));
    } else {
      onChange(pinDraft);
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label className="font-medium text-stone-700 truncate">{label}</label>
        <div className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => switchMode('pin')}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
              mode === 'pin'
                ? 'bg-white text-stone-900 shadow-2xs'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Hash className="w-2.5 h-2.5" />
            PIN
          </button>
          <button
            type="button"
            onClick={() => switchMode('pattern')}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
              mode === 'pattern'
                ? 'bg-white text-stone-900 shadow-2xs'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Grid3X3 className="w-2.5 h-2.5" />
            Pattern
          </button>
        </div>
      </div>

      {mode === 'pin' ? (
        <input
          value={pinDraft}
          maxLength={60}
          onChange={(e) => {
            const next = e.target.value;
            setPinDraft(next);
            onChange(next);
          }}
          placeholder="PIN / passcode (staff-only)"
          className={`w-full px-3 ${compact ? 'py-1.5' : 'py-2'} border border-stone-300 rounded-lg focus:outline-hidden focus:border-brand-600`}
        />
      ) : (
        <div
          className={`w-full px-2.5 ${compact ? 'py-1 min-h-[30px]' : 'py-1.5 min-h-[34px]'} border border-stone-300 rounded-lg bg-white flex items-center justify-between gap-2 hover:border-brand-500 transition-colors`}
        >
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
          >
            {patternDraft.length > 0 ? (
              <>
                <PatternMiniPreview pattern={patternDraft} size={22} />
                <span className="font-medium text-stone-900 tabular-nums truncate">
                  {formatPatternSequence(patternDraft)}
                </span>
              </>
            ) : (
              <>
                <Grid3X3 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <span className="text-stone-400 truncate">Draw pattern...</span>
              </>
            )}
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {patternDraft.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPatternDraft([]);
                  onChange('');
                }}
                title="Clear pattern"
                className="p-0.5 rounded text-stone-400 hover:text-rose-600 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="text-[10.5px] font-semibold text-brand-700 hover:underline cursor-pointer"
            >
              {patternDraft.length > 0 ? 'Edit' : 'Draw'}
            </button>
          </div>
        </div>
      )}

      {modalOpen && (
        <PatternLockModal
          initialPattern={patternDraft}
          onClose={() => setModalOpen(false)}
          onApply={(seq) => {
            setPatternDraft(seq);
            onChange(formatPatternNote(seq));
          }}
        />
      )}
    </div>
  );
};
