import React, { useMemo } from 'react';
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  Legend,
} from 'recharts';
import { CategoryPerformance } from '@/lib/api/analytics';
import { formatCurrency } from '@/lib/utils';
import { AnalyticsTooltip } from './AnalyticsTooltip';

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
    const sorted = [...data].sort((a, b) => Number(b.total_revenue) - Number(a.total_revenue));
    const sum = sorted.reduce((acc, item) => acc + Number(item.total_revenue || 0), 0);
    if (sorted.length <= 7) {
      return { chartData: sorted, totalRevenue: sum };
    }
    const top7 = sorted.slice(0, 7);
    const others = sorted.slice(7).reduce(
      (acc, item) => ({
        category_name: 'Lainnya',
        total_revenue: acc.total_revenue + Number(item.total_revenue || 0),
        total_items: acc.total_items + Number(item.total_items || 0),
      }),
      { category_name: 'Lainnya', total_revenue: 0, total_items: 0 },
    );
    return { chartData: [...top7, others], totalRevenue: sum };
  }, [data]);

  if (isLoading) {
    return (
      <div className="flex h-64 animate-pulse items-center justify-center rounded-xl bg-white dark:bg-neutral-800">
        <p className="text-neutral-500">Loading...</p>
      </div>
    );
  }

  if (!chartData || chartData.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-neutral-500">Belum ada data kategori</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col rounded-xl border border-neutral-200 bg-white p-3 md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <h3 className="mb-2 text-base font-semibold text-neutral-900 md:mb-4 dark:text-white">
        Kategori Terlaris (Berdasarkan Pendapatan)
      </h3>
      <div className="h-[220px] w-full min-w-0 md:h-[260px]">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="45%"
              innerRadius={55}
              outerRadius={78}
              paddingAngle={4}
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
            <Legend verticalAlign="bottom" height={44} iconType="circle" />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
