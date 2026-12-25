import React, { useState } from 'react';
import { formatINR } from '../../../../utils/formatters';

/**
 * Smooth orange area/line chart with floating value callout pill on the active/latest point,
 * matching the reference Sales Analytics card.
 */
export const SalesAnalyticsChart = ({ data = [], height = 220 }) => {
  const [hoveredIndex, setHoveredIndex] = useState(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-xs text-stone-400 font-medium">
        No sales analytics available
      </div>
    );
  }

  const maxRaw = Math.max(...data.map((d) => d.value), 0);
  const step =
    maxRaw <= 0
      ? 1000
      : maxRaw <= 5000
        ? 1000
        : maxRaw <= 25000
          ? 5000
          : maxRaw <= 100000
            ? 20000
            : Math.ceil(maxRaw / 5 / 10000) * 10000;
  const maxVal = step * 5;
  const ticks = [0, 1, 2, 3, 4, 5].map((i) => i * step);

  const width = 620;
  const paddingLeft = 58;
  const paddingRight = 24;
  const paddingTop = 28;
  const paddingBottom = 30;
  const plotWidth = width - paddingLeft - paddingRight;
  const plotHeight = height - paddingTop - paddingBottom;

  const points = data.map((d, i) => {
    const x = paddingLeft + (i / (data.length - 1 || 1)) * plotWidth;
    const y = paddingTop + plotHeight - (d.value / maxVal) * plotHeight;
    return { x, y, ...d };
  });

  const linePath = points.reduce((acc, p, i, arr) => {
    if (i === 0) return `M ${p.x},${p.y}`;
    const prev = arr[i - 1];
    const cp1x = prev.x + (p.x - prev.x) / 2;
    const cp2x = prev.x + (p.x - prev.x) / 2;
    return `${acc} C ${cp1x},${prev.y} ${cp2x},${p.y} ${p.x},${p.y}`;
  }, '');

  const areaPath = `${linePath} L ${points[points.length - 1].x},${paddingTop + plotHeight} L ${points[0].x},${paddingTop + plotHeight} Z`;

  const activeIdx = hoveredIndex !== null ? hoveredIndex : points.length - 1;
  const activePoint = points[activeIdx];
  const calloutWidth = 78;
  const calloutX = Math.min(width - calloutWidth - 4, Math.max(paddingLeft, activePoint.x - calloutWidth / 2));
  const calloutY = Math.max(2, activePoint.y - 34);

  return (
    <div className="relative w-full select-none" style={{ height: `${height}px` }}>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible">
        <defs>
          <linearGradient id="salesAnalyticsFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F97316" stopOpacity="0.28" />
            <stop offset="70%" stopColor="#F97316" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#F97316" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Gridlines & Y-Axis Labels */}
        {ticks.map((tick) => {
          const y = paddingTop + plotHeight - (tick / maxVal) * plotHeight;
          return (
            <g key={tick}>
              <line
                x1={paddingLeft}
                y1={y}
                x2={width - paddingRight}
                y2={y}
                stroke={tick === 0 ? '#E7E5E4' : '#F5F5F4'}
                strokeWidth="1"
              />
              <text
                x={paddingLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-stone-500 text-[10px] font-medium tabular-nums"
              >
                {tick === 0 ? '₹0' : formatINR(tick)}
              </text>
            </g>
          );
        })}

        {/* Area & Smooth Line */}
        <path d={areaPath} fill="url(#salesAnalyticsFill)" />
        <path d={linePath} fill="none" stroke="#F97316" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

        {/* Data Points & X-Axis Labels */}
        {points.map((p, i) => {
          const isActive = i === activeIdx;
          return (
            <g
              key={p.label}
              onMouseEnter={() => setHoveredIndex(i)}
              onMouseLeave={() => setHoveredIndex(null)}
              className="cursor-pointer"
            >
              {/* Larger hit area */}
              <circle cx={p.x} cy={p.y} r="14" fill="transparent" />

              {isActive && (
                <circle cx={p.x} cy={p.y} r="8" fill="#F97316" opacity="0.2" />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isActive ? 5 : 4}
                fill="#FFFFFF"
                stroke="#F97316"
                strokeWidth="2.5"
              />
              <text
                x={p.x}
                y={paddingTop + plotHeight + 18}
                textAnchor="middle"
                className={`text-[10px] font-medium ${isActive ? 'fill-stone-900' : 'fill-stone-600'}`}
              >
                {p.label}
              </text>
            </g>
          );
        })}

        {/* Floating Orange Value Pill */}
        <g pointerEvents="none">
          <rect
            x={calloutX}
            y={calloutY}
            width={calloutWidth}
            height="24"
            rx="6"
            fill="#F97316"
          />
          <polygon
            points={`${activePoint.x - 4},${calloutY + 24} ${activePoint.x + 4},${calloutY + 24} ${activePoint.x},${calloutY + 29}`}
            fill="#F97316"
          />
          <text
            x={calloutX + calloutWidth / 2}
            y={calloutY + 16}
            textAnchor="middle"
            className="fill-white text-[11px] font-bold tabular-nums"
          >
            {formatINR(activePoint.value)}
          </text>
        </g>
      </svg>
    </div>
  );
};
