'use client';

import React, { useId, useMemo } from 'react';
import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from 'recharts';
import { AnalyticsResponsiveContainer } from '@/components/analytics/AnalyticsResponsiveContainer';
import { formatCurrency, formatDateWIB } from '@/lib/utils';
import type { PurchaseHistoryChartPoint } from '@/lib/api/inventory';

interface PurchaseHistoryTrendChartProps {
  points: PurchaseHistoryChartPoint[];
  minPrice: number | null;
}

function formatCompactRupiah(value: number): string {
  if (!Number.isFinite(value)) return '';
  if (Math.abs(value) >= 1_000_000) {
    const jt = value / 1_000_000;
    return `${jt % 1 === 0 ? jt.toFixed(0) : jt.toFixed(1).replace('.', ',')}jt`;
  }
  if (Math.abs(value) >= 1_000) {
    const rb = value / 1_000;
    return `${rb % 1 === 0 ? rb.toFixed(0) : rb.toFixed(1).replace('.', ',')}rb`;
  }
  return String(Math.round(value));
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PurchaseHistoryChartPoint }>;
}

function PriceTrendTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-xl border border-neutral-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur-xs dark:border-neutral-700 dark:bg-neutral-900/95">
      <p className="font-semibold text-neutral-900 tabular-nums dark:text-neutral-100">
        {formatDateWIB(point.tanggal, { day: '2-digit', month: 'short', year: 'numeric' })}
      </p>
      <p className="mt-0.5 text-sm font-bold text-brand-600 tabular-nums dark:text-brand-400">
        {formatCurrency(point.harga_final)}
      </p>
      <p className="mt-0.5 text-[11px] text-neutral-600 dark:text-neutral-300">
        {point.supplier_nama}
        {point.nomor_nota ? ` · #${point.nomor_nota}` : ''}
      </p>
      <p className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
        Qty: {point.qty}
      </p>
    </div>
  );
}

export function PurchaseHistoryTrendChart({ points, minPrice }: PurchaseHistoryTrendChartProps) {
  const gradientId = useId().replace(/:/g, '');

  const yDomain = useMemo<[number, number]>(() => {
    const values = points.map((p) => p.harga_final);
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (min === max) {
      const pad = Math.max(Math.round(min * 0.05), 100);
      return [Math.max(0, min - pad), max + pad];
    }
    const pad = Math.max(Math.round((max - min) * 0.18), 50);
    return [Math.max(0, min - pad), max + pad];
  }, [points]);

  if (points.length < 2) {
    return null;
  }

  return (
    <figure
      aria-label="Grafik tren harga beli"
      className="rounded-2xl border border-neutral-200/70 bg-white/60 px-3 py-2.5 dark:border-neutral-800/70 dark:bg-neutral-900/40"
    >
      <figcaption className="mb-1 flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-neutral-700 dark:text-neutral-300">
          Tren Harga Beli
        </span>
        <span className="flex items-center gap-2 text-neutral-500 tabular-nums dark:text-neutral-400">
          {minPrice !== null && (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Termurah
            </span>
          )}
          <span>{points.length} titik</span>
        </span>
      </figcaption>

      <div className="h-[112px] w-full sm:h-[120px]">
        <AnalyticsResponsiveContainer minWidth={0} minHeight={112}>
          <AreaChart data={points} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="rgba(148, 163, 184, 0.22)"
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10, fill: '#94a3b8' }}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis
              domain={yDomain}
              tickFormatter={formatCompactRupiah}
              tick={{ fontSize: 10, fill: '#94a3b8' }}
              tickLine={false}
              axisLine={false}
              width={48}
              tickCount={3}
            />
            <Tooltip
              content={<PriceTrendTooltip />}
              cursor={{ stroke: 'rgba(59, 130, 246, 0.35)', strokeWidth: 1 }}
            />
            <Area
              type="monotone"
              dataKey="harga_final"
              stroke="#3b82f6"
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              isAnimationActive={false}
              dot={(dotProps) => {
                const { cx, cy, payload, index } = dotProps as {
                  cx?: number;
                  cy?: number;
                  payload?: PurchaseHistoryChartPoint;
                  index?: number;
                };
                if (cx == null || cy == null) return <g key={`empty-${index}`} />;
                const isMin = minPrice !== null && payload?.harga_final === minPrice;
                return (
                  <circle
                    key={payload?.id || `dot-${index}`}
                    cx={cx}
                    cy={cy}
                    r={isMin ? 4 : 2.5}
                    fill={isMin ? '#10b981' : '#3b82f6'}
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                );
              }}
              activeDot={{ r: 5, fill: '#2563eb', stroke: '#ffffff', strokeWidth: 2 }}
            />
          </AreaChart>
        </AnalyticsResponsiveContainer>
      </div>
    </figure>
  );
}
