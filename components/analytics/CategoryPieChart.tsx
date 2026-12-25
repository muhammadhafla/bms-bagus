import React, { useMemo } from 'react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { CategoryPerformance } from '@/lib/api/analytics';
import { formatCurrency } from '@/lib/utils';
import { AnalyticsTooltip } from './AnalyticsTooltip';
import { AnalyticsResponsiveContainer } from './AnalyticsResponsiveContainer';

const COLORS = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#6366f1',
  '#64748b',
];

export function CategoryPieChart({
  data,
  isLoading,
}: {
  data: CategoryPerformance[];
  isLoading: boolean;
}) {
  const { chartData, totalRevenue } = useMemo(() => {
    if (!data || data.length === 0) return { chartData: [], totalRevenue: 0 };
    const sorted = data.toSorted((a, b) => Number(b.total_revenue) - Number(a.total_revenue));
    const sum = sorted.reduce((acc, item) => acc + Number(item.total_revenue || 0), 0);
    if (sorted.length <= 6) {
      return { chartData: sorted, totalRevenue: sum };
    }
    const top6 = sorted.slice(0, 6);
    const others = sorted.slice(6).reduce(
      (acc, item) => ({
        category_name: 'Lainnya',
        total_revenue: acc.total_revenue + Number(item.total_revenue || 0),
        total_items: acc.total_items + Number(item.total_items || 0),
        total_profit: (acc.total_profit || 0) + Number(item.total_profit || 0),
      }),
      { category_name: 'Lainnya', total_revenue: 0, total_items: 0, total_profit: 0 },
    );
    return { chartData: [...top6, others], totalRevenue: sum };
  }, [data]);

  if (isLoading) {
    return (
      <div className="flex h-72 animate-pulse items-center justify-center rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-sm text-neutral-500">Memuat kategori...</p>
      </div>
    );
  }

  if (!chartData || chartData.length === 0) {
    return (
      <div className="flex h-72 items-center justify-center rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-sm text-neutral-500">Belum ada data kategori</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-base font-bold text-neutral-900 dark:text-white">
          Kategori Terlaris
        </h3>
        <span className="text-xs font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
          Total: {formatCurrency(totalRevenue)}
        </span>
      </div>

      <div className="grid flex-1 grid-cols-1 items-center gap-4 sm:grid-cols-12">
        <div className="h-[190px] w-full min-w-0 sm:col-span-5">
          <AnalyticsResponsiveContainer minWidth={0} minHeight={180}>
            <PieChart>
              <Pie
                data={chartData}
                cx="50%"
                cy="50%"
                innerRadius={48}
                outerRadius={74}
                paddingAngle={3}
                dataKey="total_revenue"
                nameKey="category_name"
              >
                {chartData.map((entry, index) => (
                  <Cell key={entry.category_name || index} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <RechartsTooltip
                content={
                  <AnalyticsTooltip
                    labelFormatter={() => ''}
                    valueFormatter={(val, name) => {
                      const num = Number(val || 0);
                      const pct = totalRevenue > 0 ? ((num / totalRevenue) * 100).toFixed(1) : '0.0';
                      return [`${formatCurrency(num)} (${pct}%)`, name];
                    }}
                  />
                }
              />
            </PieChart>
          </AnalyticsResponsiveContainer>
        </div>

        <div className="space-y-2 sm:col-span-7">
          {chartData.map((entry, index) => {
            const rev = Number(entry.total_revenue || 0);
            const pct = totalRevenue > 0 ? (rev / totalRevenue) * 100 : 0;
            const color = COLORS[index % COLORS.length];
            return (
              <div key={entry.category_name || index} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate font-semibold text-neutral-800 dark:text-neutral-200">
                      {entry.category_name}
                    </span>
                    <span className="shrink-0 text-[10px] text-neutral-500 tabular-nums">
                      ({entry.total_items} pcs)
                    </span>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="font-bold text-neutral-900 dark:text-white">
                      {formatCurrency(rev)}
                    </span>
                    <span className="ml-1.5 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, pct)}%`, backgroundColor: color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
