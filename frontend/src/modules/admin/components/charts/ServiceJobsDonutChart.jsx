import React from 'react';

/**
 * Multi-segment donut chart with centered total and right-side legend,
 * matching the reference Service Jobs Status widget.
 */
export const ServiceJobsDonutChart = ({ segments = [], size = 128, strokeWidth = 18 }) => {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;

  return (
    <div className="flex items-center justify-between gap-3">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#F5F5F4"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments.map((seg) => {
              const frac = seg.value / total;
              const dashLength = Math.max(0, frac * circumference - 2);
              const currentOffset = offset;
              offset += frac * circumference;

              return (
                <circle
                  key={seg.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${dashLength} ${circumference}`}
                  strokeDashoffset={-currentOffset}
                  strokeLinecap="butt"
                />
              );
            })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-xl font-bold text-stone-900 leading-none tabular-nums">{total}</span>
          <span className="text-[10px] font-medium text-stone-500 mt-0.5">Total Jobs</span>
        </div>
      </div>

      <ul className="flex-1 min-w-0 space-y-2 text-[11.5px]">
        {segments.map((seg) => (
          <li key={seg.label} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-stone-600 truncate">
              <span
                className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                style={{ backgroundColor: seg.color }}
              />
              <span className="truncate">{seg.label}</span>
            </span>
            <span className="font-semibold text-stone-900 tabular-nums shrink-0">{seg.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
