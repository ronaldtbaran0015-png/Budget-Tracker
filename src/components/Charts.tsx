import { useState } from 'react';
import type { CurrencyCode } from '../types/finance';
import type { CategoryBreakdownItem, MonthlyFlowPoint } from '../utils/calculations';
import { formatCurrency } from '../utils/format';

export function CashFlowChart({
  data,
  currency,
}: {
  data: MonthlyFlowPoint[];
  currency: CurrencyCode;
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const maxVal = Math.max(
    100,
    ...data.flatMap((d) => [d.income, d.expenses])
  );

  const chartHeight = 200;
  const barGroupWidth = 52;
  const chartWidth = Math.max(320, data.length * 76 + 32);

  if (data.every((d) => d.income === 0 && d.expenses === 0)) {
    return (
      <div className="h-[220px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        Log income or expenses to see your cash flow trend.
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
            Income
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#0F274A] dark:bg-sky-400 inline-block" />
            Expenses
          </span>
        </div>
        {hoveredIndex !== null && data[hoveredIndex] && (
          <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200">
            {data[hoveredIndex].label}: +{formatCurrency(data[hoveredIndex].income, currency, true)} / -
            {formatCurrency(data[hoveredIndex].expenses, currency, true)}
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight + 34}`}
          className="w-full h-[220px] min-w-[320px]"
          role="img"
          aria-label="Monthly income and expenses bar chart"
        >
          {[0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = chartHeight - ratio * (chartHeight - 16);
            return (
              <g key={ratio}>
                <line
                  x1={8}
                  y1={y}
                  x2={chartWidth - 8}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeDasharray="3 4"
                  strokeWidth={1}
                />
              </g>
            );
          })}

          {data.map((point, idx) => {
            const groupX = 24 + idx * ((chartWidth - 48) / Math.max(1, data.length));
            const incHeight = (point.income / maxVal) * (chartHeight - 20);
            const expHeight = (point.expenses / maxVal) * (chartHeight - 20);
            const isHovered = hoveredIndex === idx;

            return (
              <g
                key={point.monthKey}
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
                className="cursor-pointer"
              >
                <rect
                  x={groupX - 4}
                  y={0}
                  width={barGroupWidth}
                  height={chartHeight + 28}
                  rx={8}
                  className={isHovered ? 'fill-slate-100/70 dark:fill-slate-800/40' : 'fill-transparent'}
                />
                <rect
                  x={groupX + 4}
                  y={chartHeight - incHeight}
                  width={16}
                  height={Math.max(2, incHeight)}
                  rx={4}
                  className="fill-emerald-500 transition-opacity duration-150"
                  opacity={hoveredIndex === null || isHovered ? 1 : 0.55}
                />
                <rect
                  x={groupX + 24}
                  y={chartHeight - expHeight}
                  width={16}
                  height={Math.max(2, expHeight)}
                  rx={4}
                  className="fill-[#0F274A] dark:fill-sky-400 transition-opacity duration-150"
                  opacity={hoveredIndex === null || isHovered ? 1 : 0.55}
                />
                <text
                  x={groupX + 22}
                  y={chartHeight + 20}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[11px] font-medium"
                >
                  {point.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function CategoryDonutChart({
  items,
  currency,
}: {
  items: CategoryBreakdownItem[];
  currency: CurrencyCode;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const total = items.reduce((sum, item) => sum + item.total, 0);

  if (items.length === 0 || total === 0) {
    return (
      <div className="h-[220px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No categorized expenses yet for this view.
      </div>
    );
  }

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  const activeItem = items.find((i) => i.categoryId === selectedId) ?? items[0];

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-44 h-44 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90" role="img" aria-label="Spending by category donut chart">
          <circle
            cx={80}
            cy={80}
            r={radius}
            fill="none"
            strokeWidth={18}
            className="stroke-slate-100 dark:stroke-slate-800"
          />
          {items.slice(0, 7).map((item) => {
            const sliceLength = (item.total / total) * circumference;
            const dashArray = `${Math.max(2, sliceLength - 2)} ${circumference}`;
            const dashOffset = -cumulative;
            cumulative += sliceLength;
            const isSelected = activeItem?.categoryId === item.categoryId;

            return (
              <circle
                key={item.categoryId}
                cx={80}
                cy={80}
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={isSelected ? 21 : 17}
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
                className="cursor-pointer transition-all duration-150"
                onMouseEnter={() => setSelectedId(item.categoryId)}
                onClick={() => setSelectedId(item.categoryId)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[96px]">
            {activeItem ? activeItem.name : 'Total'}
          </span>
          <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {activeItem ? formatCurrency(activeItem.total, currency, true) : formatCurrency(total, currency, true)}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {items.slice(0, 5).map((item) => (
          <button
            key={item.categoryId}
            type="button"
            onClick={() => setSelectedId(item.categoryId)}
            className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
              activeItem?.categoryId === item.categoryId
                ? 'bg-slate-100 dark:bg-slate-800/80'
                : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <span className="text-sm text-slate-700 dark:text-slate-200 truncate">
                {item.name}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                {item.sharePct.toFixed(1)}%
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {formatCurrency(item.total, currency)}
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
