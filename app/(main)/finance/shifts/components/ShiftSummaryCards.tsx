import {
  IconCalendarStats,
  IconCash,
  IconScale,
  IconShoppingBag,
} from '@tabler/icons-react';
import { formatCurrency } from '@/lib/utils';
import type { ShiftHistorySummary } from '@/types/domain/pos-contract';

interface ShiftSummaryCardsProps {
  summary: ShiftHistorySummary | null | undefined;
  isLoading: boolean;
}

export function ShiftSummaryCards({ summary, isLoading }: ShiftSummaryCardsProps) {
  const totalSales =
    (summary?.total_cash_sales || 0) + (summary?.total_non_cash_sales || 0);
  const diff = summary?.total_cash_difference || 0;
  const diffTone =
    diff === 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : diff > 0
        ? 'text-blue-600 dark:text-blue-400'
        : 'text-rose-600 dark:text-rose-400';

  const diffFormatted =
    diff === 0
      ? 'Rp 0 (Pas)'
      : diff > 0
        ? `+${formatCurrency(diff)}`
        : `-${formatCurrency(Math.abs(diff))}`;

  return (
    <div className="animate-fade-in-up mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            Shift Ditutup
          </span>
          <IconCalendarStats
            size={18}
            className="text-neutral-400 dark:text-neutral-500"
            aria-hidden="true"
          />
        </div>
        {isLoading ? (
          <div className="h-7 w-20 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
        ) : (
          <>
            <p className="text-2xl font-extrabold text-neutral-900 tabular-nums dark:text-white">
              {summary?.closed_shifts ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
              {summary?.open_shifts ?? 0} aktif · {summary?.auto_closed_shifts ?? 0}{' '}
              auto-close · {summary?.legacy_shifts ?? 0} legacy
            </p>
          </>
        )}
      </div>

      <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            Total Disetor (Owner)
          </span>
          <IconCash
            size={18}
            className="text-emerald-500 dark:text-emerald-400"
            aria-hidden="true"
          />
        </div>
        {isLoading ? (
          <div className="h-7 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
        ) : (
          <>
            <p className="text-2xl font-extrabold text-neutral-900 tabular-nums dark:text-white">
              {formatCurrency(summary?.total_closing_cash ?? 0)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
              Dari kolom closing_cash (uang disetor)
            </p>
          </>
        )}
      </div>

      <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            Total Penjualan
          </span>
          <IconShoppingBag
            size={18}
            className="text-brand-500 dark:text-brand-400"
            aria-hidden="true"
          />
        </div>
        {isLoading ? (
          <div className="h-7 w-32 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
        ) : (
          <>
            <p className="text-2xl font-extrabold text-neutral-900 tabular-nums dark:text-white">
              {formatCurrency(totalSales)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
              Tunai {formatCurrency(summary?.total_cash_sales ?? 0)} · Non-tunai{' '}
              {formatCurrency(summary?.total_non_cash_sales ?? 0)}
            </p>
          </>
        )}
      </div>

      <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            Akumulasi Selisih Manual
          </span>
          <IconScale
            size={18}
            className="text-amber-500 dark:text-amber-400"
            aria-hidden="true"
          />
        </div>
        {isLoading ? (
          <div className="h-7 w-28 animate-pulse rounded bg-neutral-200 dark:bg-neutral-700" />
        ) : (
          <>
            <p className={`text-2xl font-extrabold tabular-nums ${diffTone}`}>
              {diffFormatted}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
              {summary?.balanced_count ?? 0} pas · {summary?.short_count ?? 0} kurang ·{' '}
              {summary?.over_count ?? 0} lebih (non auto/legacy)
            </p>
          </>
        )}
      </div>
    </div>
  );
}
