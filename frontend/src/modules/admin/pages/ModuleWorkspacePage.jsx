import React from 'react';
import { CheckCircle2, Clock, Sparkles } from 'lucide-react';

/**
 * Shared placeholder workspace for newly added admin panel sections
 * pending backend API integration.
 */
export const ModuleWorkspacePage = ({ module }) => {
  const Icon = module.icon;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-200/80 text-brand-600 flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-semibold text-stone-900 tracking-tight">
                {module.label}
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                <Clock className="w-3 h-3" />
                Coming Soon
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">{module.description}</p>
          </div>
        </div>

        <span className="text-[11px] font-medium text-stone-500 bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 self-start sm:self-auto">
          {module.group}
        </span>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {module.stats.map((stat) => (
          <div
            key={stat.label}
            className="bg-white rounded-xl border border-stone-200/80 shadow-2xs p-4 space-y-1"
          >
            <p className="text-[11px] font-medium text-stone-500">{stat.label}</p>
            <p className="text-xl font-semibold text-stone-900 tabular-nums">{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Planned Capabilities */}
      <div className="bg-white rounded-xl border border-stone-200/80 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-100 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-brand-600" />
          <h2 className="text-sm font-semibold text-stone-900">Planned Capabilities</h2>
        </div>

        <div className="p-5 grid sm:grid-cols-2 gap-3">
          {module.features.map((feature) => (
            <div
              key={feature}
              className="flex items-start gap-2.5 p-3 rounded-lg bg-stone-50/80 border border-stone-200/60"
            >
              <CheckCircle2 className="w-4 h-4 text-brand-600 shrink-0 mt-0.5" />
              <span className="text-xs text-stone-700 leading-relaxed">{feature}</span>
            </div>
          ))}
        </div>

        <div className="px-5 py-3.5 bg-stone-50/60 border-t border-stone-100 text-[11px] text-stone-500">
          This section has been added to the admin sidebar and routing. Backend APIs and interactive workflows can be connected here as the next step.
        </div>
      </div>
    </div>
  );
};
