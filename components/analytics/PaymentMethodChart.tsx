import React from 'react';
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  Legend,
} from 'recharts';
import { PaymentMethods } from '@/lib/api/analytics';
import { formatCurrency } from '@/lib/utils';
import { AnalyticsTooltip } from './AnalyticsTooltip';

export function PaymentMethodChart({
  data,
  isLoading,
}: {
  data: PaymentMethods | null;
  isLoading: boolean;
}) {
  if (isLoading) {
    return (
      <div className="flex h-64 animate-pulse items-center justify-center rounded-xl bg-white dark:bg-neutral-800">
        <p className="text-neutral-500">Loading...</p>
      </div>
    );
  }

  if (!data || (data.total_cash === 0 && data.total_qris === 0)) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-neutral-500">Belum ada data pembayaran</p>
      </div>
    );
  }

  const totalAll = Number(data.total_cash || 0) + Number(data.total_qris || 0);
  const chartData = [
    { name: 'Cash', value: Number(data.total_cash || 0), color: '#10b981' },
    { name: 'QRIS', value: Number(data.total_qris || 0), color: '#8b5cf6' },
  ].filter((item) => item.value > 0);

  return (
    <div className="flex h-full flex-col rounded-xl border border-neutral-200 bg-white p-3 md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <h3 className="mb-2 text-base font-semibold text-neutral-900 md:mb-4 dark:text-white">
        Distribusi Metode Pembayaran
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
              paddingAngle={5}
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
            <Legend verticalAlign="bottom" height={44} iconType="circle" />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
