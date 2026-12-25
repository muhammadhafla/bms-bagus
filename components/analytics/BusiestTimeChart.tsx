import React, { useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  AreaChart,
  Area,
} from 'recharts';
import { analyticsApi, HeatmapCell } from '@/lib/api';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { formatCurrency } from '@/lib/utils';
import { AnalyticsTooltip, formatDateLabelWIB, formatShortDateTickWIB } from './AnalyticsTooltip';
import { AnalyticsResponsiveContainer } from './AnalyticsResponsiveContainer';
import { HorizontalScrollArea } from '@/components/ui';

const HEATMAP_DAYS = [
  { dow: 1, label: 'Sen' },
  { dow: 2, label: 'Sel' },
  { dow: 3, label: 'Rab' },
  { dow: 4, label: 'Kam' },
  { dow: 5, label: 'Jum' },
  { dow: 6, label: 'Sab' },
  { dow: 7, label: 'Min' },
];

export function BusiestTimeChart({
  startDate,
  endDate,
  gudangId,
}: {
  startDate: string;
  endDate: string;
  gudangId?: string;
}) {
  const [groupBy, setGroupBy] = useState<'hour' | 'day' | 'date' | 'heatmap'>('hour');
  const [activeTab, setActiveTab] = useState<'revenue' | 'transaction'>('revenue');
  const [hoveredCell, setHoveredCell] = useState<{
    dayLabel: string;
    hour: number;
    tx: number;
    rev: number;
  } | null>(null);
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const uid = useId();
  const gradRevId = `colorRev-${uid}`;
  const gradTxId = `colorTx-${uid}`;

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.analytics.salesTrend(
      startDate,
      endDate,
      groupBy === 'heatmap' ? 'hour' : groupBy,
      gudangId,
    ),
    queryFn: async () =>
      unwrapApiResult(
        await analyticsApi.getSalesTrend(
          startDate || undefined,
          endDate || undefined,
          groupBy === 'heatmap' ? 'hour' : groupBy,
          gudangId || undefined,
        ),
      ),
    enabled: groupBy !== 'heatmap',
    staleTime: 1000 * 60 * 5,
  });

  const {
    data: heatmapData,
    isLoading: isLoadingHeatmap,
    error: heatmapError,
  } = useQuery({
    queryKey: queryKeys.analytics.heatmap(startDate, endDate, gudangId),
    queryFn: async () =>
      unwrapApiResult(
        await analyticsApi.getHeatmap(
          startDate || undefined,
          endDate || undefined,
          gudangId || undefined,
        ),
      ),
    enabled: groupBy === 'heatmap',
    staleTime: 1000 * 60 * 5,
  });

  const peakCallout = useMemo(() => {
    if (groupBy === 'heatmap') {
      const cells = heatmapData || [];
      if (cells.length === 0) return null;
      const peak = cells.reduce(
        (best, cur) => (cur.total_revenue > best.total_revenue ? cur : best),
        cells[0],
      );
      const dayName = HEATMAP_DAYS.find((d) => d.dow === peak.day_of_week)?.label || '';
      return `Slot tersibuk: ${dayName} pukul ${String(peak.hour).padStart(2, '0')}:00 (${formatCurrency(peak.total_revenue)}, ${peak.transaction_count} trx)`;
    }
    const rows = data || [];
    if (rows.length === 0) return null;
    const totalRev = rows.reduce((s, r) => s + Number(r.total_revenue || 0), 0);
    if (totalRev <= 0) return null;
    const peak = rows.reduce(
      (best, cur) => (cur.total_revenue > best.total_revenue ? cur : best),
      rows[0],
    );
    const sharePct = ((peak.total_revenue / totalRev) * 100).toFixed(1);
    const prefix =
      groupBy === 'hour' ? 'Jam puncak' : groupBy === 'day' ? 'Hari tersibuk' : 'Tanggal tertinggi';
    const labelStr = groupBy === 'date' ? formatDateLabelWIB(peak.label_waktu) : peak.label_waktu;
    return `${prefix}: ${labelStr} • ${formatCurrency(peak.total_revenue)} (${sharePct}% omzet, ${peak.transaction_count} trx)`;
  }, [groupBy, data, heatmapData]);

  const heatmapGrid = useMemo(() => {
    const map = new Map<string, HeatmapCell>();
    let maxRev = 0;
    for (const c of heatmapData || []) {
      map.set(`${c.day_of_week}-${c.hour}`, c);
      if (Number(c.total_revenue) > maxRev) maxRev = Number(c.total_revenue);
    }
    return { map, maxRev };
  }, [heatmapData]);

  const formatGroupLabel = (label: unknown) => {
    if (groupBy === 'hour') return `Pukul ${label}`;
    if (groupBy === 'day') return `Hari ${label}`;
    return formatDateLabelWIB(label);
  };

  const getTitle = () => {
    if (groupBy === 'heatmap') return 'Heatmap Intensitas Transaksi (Hari × Jam WIB)';
    const groupStr =
      groupBy === 'hour' ? 'per Jam' : groupBy === 'day' ? 'per Hari' : 'per Tanggal';
    return `Tren Transaksi & Pendapatan ${groupStr}`;
  };

  const renderRevenueChart = () => (
    <div className="relative min-h-[150px] w-full min-w-0 flex-1 border-b border-neutral-100 pb-2 dark:border-neutral-800/50">
      <p className="text-accent-teal-500 absolute top-0 left-4 z-10 rounded-full bg-white/50 px-2 text-xs font-bold shadow-sm backdrop-blur-sm dark:bg-neutral-800/50">
        Pendapatan
      </p>
      <AnalyticsResponsiveContainer minWidth={0} minHeight={150}>
        <AreaChart data={data} margin={{ top: 20, right: 10, left: 20, bottom: 0 }}>
          <defs>
            <linearGradient id={gradRevId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="currentColor"
            className="text-neutral-200 dark:text-neutral-800"
            opacity={0.5}
          />
          <XAxis dataKey="label_waktu" tick={false} tickLine={false} axisLine={false} height={10} />
          <YAxis
            tick={{ fontSize: '10px', fill: '#888' }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val) => {
              if (val >= 1000000) return `${(val / 1000000).toFixed(0)}jt`;
              if (val >= 1000) return `${(val / 1000).toFixed(0)}k`;
              return val.toString();
            }}
            width={45}
          />
          <RechartsTooltip
            content={
              <AnalyticsTooltip
                labelFormatter={formatGroupLabel}
                valueFormatter={(val, name) => [formatCurrency(Number(val || 0)), name]}
              />
            }
            cursor={{ stroke: '#9ca3af', strokeWidth: 1, strokeDasharray: '5 5' }}
            position={{ y: 0 }}
            wrapperStyle={{ pointerEvents: 'none' }}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="total_revenue"
            name="Pendapatan"
            stroke="#10b981"
            strokeWidth={3}
            fillOpacity={1}
            fill={`url(#${gradRevId})`}
          />
        </AreaChart>
      </AnalyticsResponsiveContainer>
    </div>
  );

  const renderTransactionChart = () => (
    <div className="relative min-h-[150px] w-full min-w-0 flex-1 pt-2">
      <p className="text-brand-500 absolute top-0 left-4 z-10 rounded-full bg-white/50 px-2 text-xs font-bold shadow-sm backdrop-blur-sm dark:bg-neutral-800/50">
        Transaksi
      </p>
      <AnalyticsResponsiveContainer minWidth={0} minHeight={150}>
        <AreaChart data={data} margin={{ top: 20, right: 10, left: 20, bottom: 20 }}>
          <defs>
            <linearGradient id={gradTxId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="currentColor"
            className="text-neutral-200 dark:text-neutral-800"
            opacity={0.5}
          />
          <XAxis
            dataKey="label_waktu"
            tick={{ fontSize: '10px', fill: '#888' }}
            tickLine={false}
            axisLine={false}
            dy={10}
            minTickGap={15}
            tickFormatter={(val) => (groupBy === 'date' ? formatShortDateTickWIB(val) : val)}
          />
          <YAxis
            tick={{ fontSize: '10px', fill: '#888' }}
            tickLine={false}
            axisLine={false}
            width={45}
          />
          <RechartsTooltip
            content={
              <AnalyticsTooltip
                labelFormatter={formatGroupLabel}
                valueFormatter={(val, name) => [String(val ?? 0), name]}
              />
            }
            cursor={{ stroke: '#9ca3af', strokeWidth: 1, strokeDasharray: '5 5' }}
            position={{ y: 0 }}
            wrapperStyle={{ pointerEvents: 'none' }}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="transaction_count"
            name="Transaksi"
            stroke="#3b82f6"
            strokeWidth={3}
            fillOpacity={1}
            fill={`url(#${gradTxId})`}
          />
        </AreaChart>
      </AnalyticsResponsiveContainer>
    </div>
  );

  const renderHeatmap = () => {
    const hours = Array.from({ length: 24 }, (_, i) => i);
    const getCellColor = (rev: number) => {
      if (rev <= 0 || heatmapGrid.maxRev <= 0) {
        return 'bg-neutral-100 dark:bg-neutral-800/70';
      }
      const ratio = rev / heatmapGrid.maxRev;
      if (ratio >= 0.75) return 'bg-emerald-600 dark:bg-emerald-500';
      if (ratio >= 0.5) return 'bg-emerald-500/80 dark:bg-emerald-600/80';
      if (ratio >= 0.25) return 'bg-emerald-400/65 dark:bg-emerald-700/70';
      return 'bg-emerald-200 dark:bg-emerald-900/60';
    };

    return (
      <div className="flex h-full flex-col justify-between gap-3">
        <HorizontalScrollArea className="pb-1">
          <div className="min-w-[680px]">
            <div className="mb-1.5 grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 text-center text-[10px] font-medium text-neutral-500 tabular-nums">
              <div />
              {hours.map((h) => (
                <div key={h}>{String(h).padStart(2, '0')}</div>
              ))}
            </div>
            <div className="space-y-1">
              {HEATMAP_DAYS.map((day) => (
                <div
                  key={day.dow}
                  className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] items-center gap-1"
                >
                  <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    {day.label}
                  </div>
                  {hours.map((h) => {
                    const cell = heatmapGrid.map.get(`${day.dow}-${h}`);
                    const tx = Number(cell?.transaction_count || 0);
                    const rev = Number(cell?.total_revenue || 0);
                    const label = `${day.label} ${String(h).padStart(2, '0')}:00 — ${formatCurrency(rev)} (${tx} transaksi)`;
                    return (
                      <button
                        key={h}
                        type="button"
                        aria-label={label}
                        title={label}
                        onMouseEnter={() =>
                          setHoveredCell({ dayLabel: day.label, hour: h, tx, rev })
                        }
                        onFocus={() => setHoveredCell({ dayLabel: day.label, hour: h, tx, rev })}
                        className={`h-7 w-full rounded transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${getCellColor(rev)}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </HorizontalScrollArea>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-xs dark:border-neutral-800">
          <div className="text-neutral-600 tabular-nums dark:text-neutral-300">
            {hoveredCell ? (
              <span>
                <strong>
                  {hoveredCell.dayLabel} {String(hoveredCell.hour).padStart(2, '0')}:00
                </strong>
                : {formatCurrency(hoveredCell.rev)} ({hoveredCell.tx} transaksi)
              </span>
            ) : (
              <span className="text-neutral-400">
                Arahkan kursor atau fokus ke sel untuk melihat detail jam operasional
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-neutral-500">
            <span>Sepi</span>
            <span className="h-3 w-3 rounded bg-neutral-100 dark:bg-neutral-800/70" />
            <span className="h-3 w-3 rounded bg-emerald-200 dark:bg-emerald-900/60" />
            <span className="h-3 w-3 rounded bg-emerald-400/65 dark:bg-emerald-700/70" />
            <span className="h-3 w-3 rounded bg-emerald-500/80 dark:bg-emerald-600/80" />
            <span className="h-3 w-3 rounded bg-emerald-600 dark:bg-emerald-500" />
            <span>Ramai</span>
          </div>
        </div>
      </div>
    );
  };

  const renderSynchronizedCharts = () => (
    <div className="absolute inset-0 flex min-w-0 flex-col pt-2">
      {isDesktop ? (
        <div className="flex h-full w-full min-w-0 flex-col gap-4">
          {renderRevenueChart()}
          {renderTransactionChart()}
        </div>
      ) : (
        <div className="flex h-full w-full min-w-0 flex-col">
          {activeTab === 'revenue' ? renderRevenueChart() : renderTransactionChart()}
        </div>
      )}
    </div>
  );

  const activeError = groupBy === 'heatmap' ? heatmapError : error;
  const activeLoading = groupBy === 'heatmap' ? isLoadingHeatmap : isLoading;
  const isEmpty =
    groupBy === 'heatmap'
      ? !heatmapData || heatmapData.length === 0
      : !data || data.length === 0;

  return (
    <div className="flex h-full min-h-[370px] flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white p-3 md:min-h-[450px] md:p-5 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-2 flex flex-col justify-between gap-3 md:flex-row md:items-center md:gap-4">
        <div>
          <h3 className="shrink-0 text-base leading-tight font-bold text-neutral-900 md:text-lg dark:text-white">
            {getTitle()}
          </h3>
          {peakCallout && (
            <p className="mt-1 text-xs font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
              {peakCallout}
            </p>
          )}
        </div>

        <div className="ml-auto flex items-center gap-2 md:ml-0 md:gap-3">
          <div className="flex rounded-xl bg-neutral-100/80 p-1 text-[10px] shadow-inner backdrop-blur md:text-sm dark:bg-neutral-800/80">
            {(
              [
                { id: 'hour', label: 'Jam' },
                { id: 'day', label: 'Hari' },
                { id: 'date', label: 'Tanggal' },
                { id: 'heatmap', label: 'Heatmap' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGroupBy(opt.id)}
                className={`rounded-lg px-2 py-1 transition-all md:px-3 md:py-1.5 ${
                  groupBy === opt.id
                    ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile Tabs (only for area charts) */}
      {groupBy !== 'heatmap' && (
        <div className="mb-2 flex w-full rounded-xl bg-neutral-100/80 p-1 text-xs shadow-inner backdrop-blur md:hidden dark:bg-neutral-800/80">
          <button
            type="button"
            onClick={() => setActiveTab('revenue')}
            className={`flex-1 rounded-lg py-1.5 transition-all ${activeTab === 'revenue' ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
          >
            Pendapatan
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('transaction')}
            className={`flex-1 rounded-lg py-1.5 transition-all ${activeTab === 'transaction' ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
          >
            Transaksi
          </button>
        </div>
      )}

      <div className="relative mt-1 w-full flex-1">
        {activeError ? (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl border border-red-200 bg-red-50/70 p-4 text-center text-sm font-medium text-red-600 dark:border-red-900/40 dark:bg-red-900/20 dark:text-red-400">
            {(activeError as Error).message || 'Gagal memuat tren penjualan'}
          </div>
        ) : activeLoading ? (
          <div className="absolute inset-0 z-10 flex animate-pulse items-center justify-center rounded-2xl bg-white/50 backdrop-blur-sm dark:bg-neutral-900/50">
            <div className="flex flex-col items-center gap-3">
              <div className="border-brand-500 h-8 w-8 animate-spin rounded-full border-4 border-t-transparent"></div>
              <p className="font-medium text-neutral-500">Memuat data...</p>
            </div>
          </div>
        ) : isEmpty ? (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/50 dark:border-neutral-700 dark:bg-neutral-800/50">
            <p className="font-medium text-neutral-500">Belum ada data transaksi</p>
          </div>
        ) : groupBy === 'heatmap' ? (
          renderHeatmap()
        ) : (
          renderSynchronizedCharts()
        )}
      </div>
    </div>
  );
}
