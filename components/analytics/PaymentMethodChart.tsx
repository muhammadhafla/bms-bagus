import React from 'react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { PaymentMethods } from '@/lib/api/analytics';
import { formatCurrency } from '@/lib/utils';
import { AnalyticsTooltip } from './AnalyticsTooltip';
import { AnalyticsResponsiveContainer } from './AnalyticsResponsiveContainer';

export function PaymentMethodChart({
  data,
  isLoading,
}: {
  data: PaymentMethods | null;
  isLoading: boolean;
}) {
  if (isLoading) {
    return (
      <div className="flex h-72 animate-pulse items-center justify-center rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-sm text-neutral-500">Memuat pembayaran...</p>
      </div>
    );
  }

  if (!data || (data.total_cash === 0 && data.total_qris === 0)) {
    return (
      <div className="flex h-72 items-center justify-center rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-sm text-neutral-500">Belum ada data pembayaran</p>
      </div>
    );
  }

  const totalCash = Number(data.total_cash || 0);
  const totalQris = Number(data.total_qris || 0);
  const totalAll = totalCash + totalQris;

  const items = [
    { name: 'Cash (Tunai)', value: totalCash, color: '#10b981' },
    { name: 'QRIS (Non-Tunai)', value: totalQris, color: '#8b5cf6' },
  ];
  const chartData = items.filter((item) => item.value > 0);

  return (
    <div className="flex h-full flex-col rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-base font-bold text-neutral-900 dark:text-white">
          Metode Pembayaran
        </h3>
        <span className="text-xs font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
          {Number(data.transaction_count || 0).toLocaleString('id-ID')} transaksi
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
                paddingAngle={4}
                dataKey="value"
              >
                {chartData.map((entry, index) => (
                  <Cell key={entry.name || index} fill={entry.color} />
                ))}
              </Pie>
              <RechartsTooltip
                content={
                  <AnalyticsTooltip
                    labelFormatter={() => ''}
                    valueFormatter={(val, name) => {
                      const num = Number(val || 0);
                      const pct = totalAll > 0 ? ((num / totalAll) * 100).toFixed(1) : '0.0';
                      return [`${formatCurrency(num)} (${pct}%)`, name];
                    }}
                  />
                }
              />
            </PieChart>
          </AnalyticsResponsiveContainer>
        </div>

        <div className="space-y-3 sm:col-span-7">
          {items.map((entry) => {
            const pct = totalAll > 0 ? (entry.value / totalAll) * 100 : 0;
            return (
              <div
                key={entry.name}
                className="rounded-xl border border-neutral-100 bg-neutral-50/70 p-3 dark:border-neutral-800 dark:bg-neutral-800/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span className="text-xs font-semibold text-neutral-800 md:text-sm dark:text-neutral-200">
                      {entry.name}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-neutral-600 tabular-nums dark:text-neutral-300">
                    {pct.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1.5 text-base font-extrabold text-neutral-900 tabular-nums md:text-lg dark:text-white">
                  {formatCurrency(entry.value)}
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, pct)}%`, backgroundColor: entry.color }}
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
