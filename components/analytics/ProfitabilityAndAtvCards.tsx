import React from 'react';
import {
  Profitability,
  Atv,
  DashboardKpi,
} from '@/lib/api/analytics';
import { formatCurrency } from '@/lib/utils';
import {
  IconReceipt,
  IconTrendingUp,
  IconCash,
  IconWallet,
  IconRotateClockwise2,
  IconTrophy,
  IconArrowUpRight,
  IconArrowDownRight,
} from '@tabler/icons-react';
import { calculateDeltaPct, formatDeltaBadgeText } from '@/lib/analytics/summaryFormatter';
import type { AnalyticsThresholds } from '@/lib/analytics/thresholds';

function DeltaBadge({
  current,
  previous,
  invertSemantic = false,
}: {
  current?: number | null;
  previous?: number | null;
  invertSemantic?: boolean;
}) {
  const delta = calculateDeltaPct(current, previous);
  const label = formatDeltaBadgeText(delta);
  if (!label) return null;

  const isPositiveOutcome = invertSemantic
    ? delta.direction === 'down'
    : delta.direction === 'up';
  const isNegativeOutcome = invertSemantic
    ? delta.direction === 'up'
    : delta.direction === 'down';

  const colorClass = isPositiveOutcome
    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
    : isNegativeOutcome
      ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
      : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300';

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${colorClass}`}
      title="Perbandingan terhadap periode sebelumnya"
    >
      {delta.direction === 'up' && <IconArrowUpRight size={11} stroke={2.5} />}
      {delta.direction === 'down' && <IconArrowDownRight size={11} stroke={2.5} />}
      {label}
    </span>
  );
}

export function ProfitabilityAndAtvCards({
  topProfitItem,
  atvData,
  kpi,
  previousKpi,
  thresholds,
  onNavigateTab,
  isLoading,
}: {
  topProfitItem: Profitability | null;
  atvData: Atv | null;
  kpi?: DashboardKpi;
  previousKpi?: Partial<DashboardKpi> | null;
  thresholds?: AnalyticsThresholds;
  onNavigateTab?: (tab: string) => void;
  isLoading: boolean;
}) {
  if (isLoading) {
    return (
      <div className="grid animate-pulse grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className="h-28 rounded-xl border border-neutral-200 bg-white p-3.5 md:h-32 dark:border-neutral-800 dark:bg-neutral-900"
          />
        ))}
      </div>
    );
  }

  const netSales = kpi?.net_sales ?? 0;
  const grossSales = kpi?.gross_sales ?? 0;
  const grossProfit = kpi?.gross_profit ?? 0;
  const grossMarginPct = kpi?.gross_margin_pct ?? 0;
  const netOperatingProfit = kpi?.net_operating_profit ?? 0;
  const opExpense = kpi?.operational_expense ?? 0;
  const txCount = kpi?.transaction_count ?? 0;
  const atvVal = kpi?.avg_transaction_value ?? atvData?.avg_transaction_value ?? 0;
  const iptVal = kpi?.items_per_ticket ?? atvData?.items_per_ticket ?? 0;
  const returnVal = kpi?.return_value ?? 0;
  const returnRatePct = kpi?.return_rate_pct ?? 0;
  const isHighReturn = thresholds ? returnRatePct > thresholds.returnRateWarningPct : false;

  const clickableCardProps = (tab: string) =>
    onNavigateTab
      ? {
          role: 'button' as const,
          tabIndex: 0,
          onClick: () => onNavigateTab(tab),
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigateTab(tab);
            }
          },
        }
      : {};

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
      {/* 1. Omzet Bersih */}
      <div
        {...clickableCardProps('sales')}
        className={`flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 transition-colors dark:border-neutral-800 dark:bg-neutral-900 ${onNavigateTab ? 'cursor-pointer hover:border-brand-300 dark:hover:border-brand-700' : ''}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="bg-brand-50 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
              <IconCash size={18} stroke={1.75} />
            </div>
            <h3 className="text-xs font-semibold text-neutral-700 md:text-sm dark:text-neutral-200">
              Omzet Bersih
            </h3>
          </div>
          <DeltaBadge current={kpi?.net_sales} previous={previousKpi?.net_sales} />
        </div>
        <div className="mt-2.5">
          <div className="text-lg font-extrabold tracking-tight text-neutral-900 tabular-nums md:text-2xl dark:text-white">
            {formatCurrency(netSales)}
          </div>
          <p className="mt-0.5 truncate text-[10px] font-medium text-neutral-500 tabular-nums md:text-xs dark:text-neutral-400">
            Kotor: {formatCurrency(grossSales)}
            {kpi?.total_discount ? ` • Diskon: ${formatCurrency(kpi.total_discount)}` : ''}
          </p>
        </div>
      </div>

      {/* 2. Laba Kotor & Margin */}
      <div
        {...clickableCardProps('profit')}
        className={`flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 transition-colors dark:border-neutral-800 dark:bg-neutral-900 ${onNavigateTab ? 'cursor-pointer hover:border-emerald-300 dark:hover:border-emerald-700' : ''}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400">
              <IconTrendingUp size={18} stroke={1.75} />
            </div>
            <h3 className="text-xs font-semibold text-neutral-700 md:text-sm dark:text-neutral-200">
              Laba Kotor
            </h3>
          </div>
          <DeltaBadge current={kpi?.gross_profit} previous={previousKpi?.gross_profit} />
        </div>
        <div className="mt-2.5">
          <div
            className={`text-lg font-extrabold tracking-tight tabular-nums md:text-2xl ${grossProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
          >
            {formatCurrency(grossProfit)}
          </div>
          <p className="mt-0.5 text-[10px] font-medium text-neutral-500 tabular-nums md:text-xs dark:text-neutral-400">
            Margin Kotor:{' '}
            <span className="font-bold text-neutral-700 dark:text-neutral-200">
              {grossMarginPct.toFixed(1)}%
            </span>
          </p>
        </div>
      </div>

      {/* 3. Estimasi Laba Operasional */}
      <div
        {...clickableCardProps('profit')}
        className={`flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 transition-colors dark:border-neutral-800 dark:bg-neutral-900 ${onNavigateTab ? 'cursor-pointer hover:border-teal-300 dark:hover:border-teal-700' : ''}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="bg-accent-teal-50 text-accent-teal-600 dark:bg-accent-teal-900/30 dark:text-accent-teal-400 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
              <IconWallet size={18} stroke={1.75} />
            </div>
            <h3 className="text-xs font-semibold text-neutral-700 md:text-sm dark:text-neutral-200">
              Est. Laba Operasional
            </h3>
          </div>
          <DeltaBadge
            current={kpi?.net_operating_profit}
            previous={previousKpi?.net_operating_profit}
          />
        </div>
        <div className="mt-2.5">
          <div
            className={`text-lg font-extrabold tracking-tight tabular-nums md:text-2xl ${netOperatingProfit >= 0 ? 'text-neutral-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'}`}
          >
            {formatCurrency(netOperatingProfit)}
          </div>
          <p className="mt-0.5 truncate text-[10px] font-medium text-neutral-500 tabular-nums md:text-xs dark:text-neutral-400">
            Biaya Ops: {formatCurrency(opExpense)} (non-gaji)
          </p>
        </div>
      </div>

      {/* 4. Transaksi & ATV */}
      <div
        {...clickableCardProps('sales')}
        className={`flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 transition-colors dark:border-neutral-800 dark:bg-neutral-900 ${onNavigateTab ? 'cursor-pointer hover:border-blue-300 dark:hover:border-blue-700' : ''}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400">
              <IconReceipt size={18} stroke={1.75} />
            </div>
            <h3 className="text-xs font-semibold text-neutral-700 md:text-sm dark:text-neutral-200">
              Avg. Belanja (ATV)
            </h3>
          </div>
          <DeltaBadge
            current={kpi?.avg_transaction_value}
            previous={previousKpi?.avg_transaction_value}
          />
        </div>
        <div className="mt-2.5">
          <div className="text-lg font-extrabold tracking-tight text-neutral-900 tabular-nums md:text-2xl dark:text-white">
            {formatCurrency(atvVal)}
          </div>
          <p className="mt-0.5 text-[10px] font-medium text-neutral-500 tabular-nums md:text-xs dark:text-neutral-400">
            {txCount.toLocaleString('id-ID')} struk • {iptVal} item/struk
          </p>
        </div>
      </div>

      {/* 5. Retur Penjualan */}
      <div
        {...clickableCardProps('returns')}
        className={`flex flex-col justify-between rounded-xl border bg-white p-3.5 transition-colors dark:bg-neutral-900 ${
          isHighReturn
            ? 'border-rose-300 dark:border-rose-800'
            : 'border-neutral-200 dark:border-neutral-800'
        } ${onNavigateTab ? 'cursor-pointer hover:border-rose-300 dark:hover:border-rose-700' : ''}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400">
              <IconRotateClockwise2 size={18} stroke={1.75} />
            </div>
            <h3 className="text-xs font-semibold text-neutral-700 md:text-sm dark:text-neutral-200">
              Retur Penjualan
            </h3>
          </div>
          <DeltaBadge
            current={kpi?.return_value}
            previous={previousKpi?.return_value}
            invertSemantic
          />
        </div>
        <div className="mt-2.5">
          <div className="text-lg font-extrabold tracking-tight text-neutral-900 tabular-nums md:text-2xl dark:text-white">
            {formatCurrency(returnVal)}
          </div>
          <p
            className={`mt-0.5 text-[10px] font-medium tabular-nums md:text-xs ${
              isHighReturn
                ? 'font-bold text-rose-600 dark:text-rose-400'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            {kpi?.return_count || 0} retur • {returnRatePct.toFixed(2)}% dari omzet
          </p>
        </div>
      </div>

      {/* 6. Laba Tertinggi */}
      <div
        {...clickableCardProps('top_items')}
        className={`flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-3.5 transition-colors dark:border-neutral-800 dark:bg-neutral-900 ${onNavigateTab ? 'cursor-pointer hover:border-amber-300 dark:hover:border-amber-700' : ''}`}
      >
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400">
            <IconTrophy size={18} stroke={1.75} />
          </div>
          <h3 className="text-xs font-semibold text-neutral-700 md:text-sm dark:text-neutral-200">
            Laba Tertinggi
          </h3>
        </div>
        <div className="mt-2.5">
          {topProfitItem ? (
            <>
              <div
                className="truncate text-sm font-extrabold text-neutral-900 md:text-base dark:text-white"
                title={topProfitItem.nama_barang}
              >
                {topProfitItem.nama_barang}
              </div>
              <p className="mt-0.5 truncate text-[10px] font-medium text-neutral-500 tabular-nums md:text-xs dark:text-neutral-400">
                Laba: {formatCurrency(topProfitItem.total_profit)} • Margin:{' '}
                {topProfitItem.profit_margin}%
              </p>
            </>
          ) : (
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Belum ada data
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
