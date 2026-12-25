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

  const diffDotColor =
    diff === 0
      ? 'bg-emerald-300'
      : diff > 0
        ? 'bg-sky-300'
        : 'bg-rose-300';

  const diffFormatted =
    diff === 0
      ? 'Rp 0 (Pas)'
      : diff > 0
        ? `+${formatCurrency(diff)}`
        : `-${formatCurrency(Math.abs(diff))}`;

  return (
    <div className="animate-fade-in-up mb-4 md:mb-5">
      {/* Mobile: 1 Hero Card terpadu bergaya CashFlowSummaryCards */}
      <div className="relative z-0 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 to-brand-700 p-4 text-white shadow-xl md:hidden">
        <div className="absolute -top-8 -right-4 h-32 w-32 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <div className="absolute -bottom-6 -left-6 h-24 w-24 rounded-full bg-black/10 blur-xl" aria-hidden="true" />

        <div className="relative z-10">
          <div className="mb-3.5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <p className="text-brand-100 text-[11px] font-semibold tracking-wider uppercase">
                Total Disetor ke Owner
              </p>
              <IconCash size={18} className="text-brand-100 shrink-0" aria-hidden="true" />
            </div>
            {isLoading ? (
              <div className="mt-1 h-8 w-44 animate-pulse rounded-lg bg-white/20" />
            ) : (
              <p className="text-2xl font-black tracking-tight tabular-nums">
                {formatCurrency(summary?.total_closing_cash ?? 0)}
              </p>
            )}
          </div>

          <div className="mb-3.5 h-px w-full bg-white/20" />

          <div className="grid grid-cols-2 items-start gap-3">
            <div className="min-w-0">
              <p className="text-brand-100 mb-1 text-[10px] font-bold tracking-wider uppercase">
                Total Penjualan
              </p>
              {isLoading ? (
                <div className="h-5 w-28 animate-pulse rounded bg-white/20" />
              ) : (
                <>
                  <p className="text-sm font-bold tabular-nums">
                    {formatCurrency(totalSales)}
                  </p>
                  <p className="text-brand-100 mt-0.5 text-[10px] leading-tight tabular-nums">
                    Tunai {formatCurrency(summary?.total_cash_sales ?? 0)}
                  </p>
                </>
              )}
            </div>

            <div className="min-w-0 border-l border-white/20 pl-3 text-right">
              <p className="text-brand-100 mb-1 text-[10px] font-bold tracking-wider uppercase">
                Selisih Manual
              </p>
              {isLoading ? (
                <div className="ml-auto h-5 w-24 animate-pulse rounded bg-white/20" />
              ) : (
                <>
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-black/15 px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${diffDotColor}`} aria-hidden="true" />
                    <span className="break-words">{diffFormatted}</span>
                  </span>
                  <p className="text-brand-100 mt-1 text-[10px] leading-tight tabular-nums">
                    {summary?.balanced_count ?? 0} pas · {summary?.short_count ?? 0} krg · {summary?.over_count ?? 0} lbh
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="mt-3 border-t border-white/15 pt-2.5">
            {isLoading ? (
              <div className="h-3.5 w-52 animate-pulse rounded bg-white/20" />
            ) : (
              <p className="text-brand-100 text-[11px] font-medium tabular-nums">
                {summary?.closed_shifts ?? 0} ditutup · {summary?.open_shifts ?? 0} aktif ·{' '}
                {summary?.auto_closed_shifts ?? 0} otomatis · {summary?.legacy_shifts ?? 0} data lama
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Desktop: 4 kartu KPI terpisah */}
      <div className="hidden gap-3 md:grid md:grid-cols-2 xl:grid-cols-4">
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
                otomatis · {summary?.legacy_shifts ?? 0} data lama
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
                Total uang yang disetor ke owner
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
                {summary?.over_count ?? 0} lebih (hanya shift manual)
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
