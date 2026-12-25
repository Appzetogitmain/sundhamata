import React, { useState } from 'react';
import { formatINR } from '../../../../utils/formatters';

/**
 * Grouped vertical bar chart comparing Sales (orange) vs Purchase (sky blue),
 * matching the reference Business Overview dashboard.
 */
export const PurchaseVsSalesChart = ({ data = [], height = 220 }) => {
  const [hoveredIndex, setHoveredIndex] = useState(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-xs text-stone-400 font-medium">
        No comparison data available
      </div>
    );
  }

  const maxRaw = Math.max(...data.flatMap((d) => [d.sales, d.purchase]), 0);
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

  const width = 560;
  const paddingLeft = 58;
  const paddingRight = 16;
  const paddingTop = 16;
  const paddingBottom = 30;
  const plotWidth = width - paddingLeft - paddingRight;
  const plotHeight = height - paddingTop - paddingBottom;

  const groupWidth = plotWidth / data.length;
  const barWidth = Math.min(18, Math.max(10, groupWidth * 0.28));
  const barGap = 4;

  const hovered = hoveredIndex !== null ? data[hoveredIndex] : null;

  return (
    <div className="relative w-full select-none" style={{ height: `${height}px` }}>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible">
        {/* Horizontal Gridlines & Y-Axis Labels */}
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

        {/* Grouped Bars */}
        {data.map((d, i) => {
          const centerX = paddingLeft + groupWidth * i + groupWidth / 2;
          const salesH = Math.max(2, (d.sales / maxVal) * plotHeight);
          const purchaseH = Math.max(2, (d.purchase / maxVal) * plotHeight);
          const isHovered = hoveredIndex === i;

          return (
            <g
              key={d.label}
              onMouseEnter={() => setHoveredIndex(i)}
              onMouseLeave={() => setHoveredIndex(null)}
              className="cursor-pointer"
            >
              {/* Invisible hover column */}
              <rect
                x={paddingLeft + groupWidth * i}
                y={paddingTop}
                width={groupWidth}
                height={plotHeight + paddingBottom}
                fill={isHovered ? '#F5F5F4' : 'transparent'}
                rx="4"
                opacity={isHovered ? 0.6 : 0}
              />

              {/* Sales Bar (Orange) */}
              <rect
                x={centerX - barWidth - barGap / 2}
                y={paddingTop + plotHeight - salesH}
                width={barWidth}
                height={salesH}
                rx="3"
                fill={isHovered ? '#EA580C' : '#F97316'}
                className="transition-all duration-150"
              />

              {/* Purchase Bar (Sky Blue) */}
              <rect
                x={centerX + barGap / 2}
                y={paddingTop + plotHeight - purchaseH}
                width={barWidth}
                height={purchaseH}
                rx="3"
                fill={isHovered ? '#3B82F6' : '#60A5FA'}
                className="transition-all duration-150"
              />

              {/* X-Axis Label */}
              <text
                x={centerX}
                y={paddingTop + plotHeight + 18}
                textAnchor="middle"
                className="fill-stone-600 text-[10px] font-medium"
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Hover Tooltip */}
      {hovered && (
        <div
          className="pointer-events-none absolute top-1 z-10 rounded-lg bg-stone-900 text-white px-2.5 py-1.5 text-[10.5px] shadow-lg whitespace-nowrap"
          style={{
            left: `${Math.min(82, Math.max(18, ((hoveredIndex + 0.5) / data.length) * 100))}%`,
            transform: 'translateX(-50%)',
          }}
        >
          <p className="font-semibold mb-0.5 text-stone-200">{hovered.label}</p>
          <p className="flex items-center gap-1.5 tabular-nums">
            <span className="w-2 h-2 rounded-xs bg-orange-500 inline-block" />
            Sales: {formatINR(hovered.sales)}
          </p>
          <p className="flex items-center gap-1.5 tabular-nums">
            <span className="w-2 h-2 rounded-xs bg-sky-400 inline-block" />
            Purchase: {formatINR(hovered.purchase)}
          </p>
        </div>
      )}
    </div>
  );
};
