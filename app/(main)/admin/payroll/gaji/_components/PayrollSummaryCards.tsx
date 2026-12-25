'use client';

import {
  IconCheck,
  IconFileSpreadsheet,
  IconReceipt,
  IconScale,
  IconWallet,
  IconX,
} from '@tabler/icons-react';
import { Button } from '@/components/ui';
import type { PayrollBalanceFilter, PeriodeSlipStats } from '@/lib/api/payroll';
import { formatCurrency } from '@/lib/utils';
import { formatPeriodeLabel } from './payrollHelpers';

interface PayrollSummaryCardsProps {
  globalTotalDompet: number;
  globalTotalKasbon: number;
  globalPendingCount: number;
  activeFilter: PayrollBalanceFilter;
  isLoading: boolean;
  slipStats: PeriodeSlipStats | undefined;
  isLoadingSlipStats: boolean;
  closedPeriode: string;
  onToggleKpiFilter: (target: 'dompet' | 'kasbon') => void;
  onOpenTutupBukuForPeriode: (periode: string) => void;
}

function formatNetAmount(value: number): string {
  if (value < 0) return `-${formatCurrency(Math.abs(value))}`;
  return formatCurrency(value);
}

export function PayrollSummaryCards({
  globalTotalDompet,
  globalTotalKasbon,
  globalPendingCount,
  activeFilter,
  isLoading,
  slipStats,
  isLoadingSlipStats,
  closedPeriode,
  onToggleKpiFilter,
  onOpenTutupBukuForPeriode,
}: PayrollSummaryCardsProps) {
  const netKewajiban = globalTotalDompet - globalTotalKasbon;
  const totalVolume = globalTotalDompet + globalTotalKasbon;
  const dompetPercent = totalVolume > 0 ? Math.round((globalTotalDompet / totalVolume) * 100) : 0;
  const closedPeriodeLabel = formatPeriodeLabel(closedPeriode);
  const closedMonthShort = closedPeriodeLabel.split(' ')[0] || closedPeriodeLabel;

  return (
    <div className="flex flex-col gap-2.5">
      {/* Mobile: 1 Hero Gradient Card terpadu (selaras /finance/shifts) */}
      <div className="relative z-0 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 to-brand-700 p-4 text-white shadow-xl md:hidden">
        <div
          className="pointer-events-none absolute -top-8 -right-4 h-32 w-32 rounded-full bg-white/10 blur-2xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-6 -left-6 h-24 w-24 rounded-full bg-black/10 blur-xl"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <div className="mb-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold tracking-wider text-brand-100 uppercase">
                Net Kewajiban Gaji
              </p>
              <IconScale size={18} stroke={1.75} className="shrink-0 text-brand-100" aria-hidden="true" />
            </div>
            {isLoading ? (
              <div className="mt-1 h-8 w-44 animate-pulse rounded-lg bg-white/20" />
            ) : (
              <p className="text-2xl font-black tracking-tight tabular-nums">
                {formatNetAmount(netKewajiban)}
              </p>
            )}
            <p className="mt-0.5 text-[11px] text-brand-100/90">
              Cakupan global (aktif &amp; nonaktif ber-saldo)
              {globalPendingCount > 0 ? ` · ${globalPendingCount} pending` : ''}
            </p>
          </div>

          {/* Bar proporsi Dompet vs Kasbon */}
          <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-white/20" aria-hidden="true">
            {totalVolume > 0 && (
              <div className="flex h-full w-full">
                <div
                  className="h-full bg-emerald-300 transition-all duration-300"
                  style={{ width: `${dompetPercent}%` }}
                />
                <div
                  className="h-full bg-rose-300 transition-all duration-300"
                  style={{ width: `${100 - dompetPercent}%` }}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onToggleKpiFilter('dompet')}
              aria-pressed={activeFilter === 'dompet'}
              className={`rounded-2xl border p-2.5 text-left transition-all focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none active:scale-[0.98] ${
                activeFilter === 'dompet'
                  ? 'border-emerald-200 bg-white/20 ring-1 ring-emerald-200/80'
                  : 'border-white/15 bg-black/10 hover:bg-black/20'
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold tracking-wider text-emerald-100 uppercase">
                  Total Dompet
                </span>
                {activeFilter === 'dompet' && (
                  <span className="rounded bg-emerald-300/30 px-1 py-0.5 text-[9px] font-bold text-white">
                    Aktif
                  </span>
                )}
              </div>
              {isLoading ? (
                <div className="h-5 w-24 animate-pulse rounded bg-white/20" />
              ) : (
                <p className="text-sm font-extrabold tabular-nums">
                  {formatCurrency(globalTotalDompet)}
                </p>
              )}
            </button>

            <button
              type="button"
              onClick={() => onToggleKpiFilter('kasbon')}
              aria-pressed={activeFilter === 'kasbon'}
              className={`rounded-2xl border p-2.5 text-left transition-all focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none active:scale-[0.98] ${
                activeFilter === 'kasbon'
                  ? 'border-rose-200 bg-white/20 ring-1 ring-rose-200/80'
                  : 'border-white/15 bg-black/10 hover:bg-black/20'
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold tracking-wider text-rose-100 uppercase">
                  Total Kasbon
                </span>
                {activeFilter === 'kasbon' && (
                  <span className="rounded bg-rose-300/30 px-1 py-0.5 text-[9px] font-bold text-white">
                    Aktif
                  </span>
                )}
              </div>
              {isLoading ? (
                <div className="h-5 w-24 animate-pulse rounded bg-white/20" />
              ) : (
                <p className="text-sm font-extrabold tabular-nums">
                  {formatCurrency(globalTotalKasbon)}
                </p>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Desktop: 3 KPI Cards */}
      <div className="hidden gap-3 md:grid md:grid-cols-3">
        {/* Net Kewajiban Gaji (summary card) */}
        <div className="relative overflow-hidden rounded-2xl border border-neutral-200/80 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
          <div className="pointer-events-none absolute -right-3 -bottom-3 opacity-[0.04] dark:opacity-[0.06]">
            <IconScale className="h-24 w-24" aria-hidden="true" />
          </div>
          <div className="relative flex h-full flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-brand-50 p-2 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400">
                  <IconScale className="h-5 w-5" stroke={1.75} aria-hidden="true" />
                </div>
                <p className="text-[11px] font-bold tracking-wider text-neutral-600 uppercase dark:text-neutral-300">
                  Net Kewajiban Gaji
                </p>
              </div>
              <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                Global
              </span>
            </div>

            {isLoading ? (
              <div className="h-8 w-40 animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-800" />
            ) : (
              <h2 className="text-2xl leading-tight font-black text-neutral-900 tabular-nums dark:text-white">
                {formatNetAmount(netKewajiban)}
              </h2>
            )}

            <div className="space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800" aria-hidden="true">
                {totalVolume > 0 && (
                  <div className="flex h-full w-full">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${dompetPercent}%` }}
                    />
                    <div
                      className="h-full bg-rose-500 transition-all duration-300"
                      style={{ width: `${100 - dompetPercent}%` }}
                    />
                  </div>
                )}
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Aktif &amp; nonaktif ber-saldo
                {totalVolume > 0 ? ` · ${dompetPercent}% dompet` : ''}
                {globalPendingCount > 0 ? ` · ${globalPendingCount} pending` : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Total Dompet (+) */}
        <button
          type="button"
          onClick={() => onToggleKpiFilter('dompet')}
          aria-pressed={activeFilter === 'dompet'}
          className={`group relative overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-sm transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.99] dark:bg-neutral-900 ${
            activeFilter === 'dompet'
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 dark:border-emerald-500'
              : 'border-neutral-200/80 hover:border-emerald-300 dark:border-neutral-800 dark:hover:border-emerald-700'
          }`}
        >
          <div className="pointer-events-none absolute -right-4 -bottom-4 opacity-[0.04] dark:opacity-[0.06]">
            <IconWallet className="h-24 w-24" aria-hidden="true" />
          </div>
          <div className="relative flex h-full flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400">
                  <IconWallet className="h-5 w-5" stroke={1.75} aria-hidden="true" />
                </div>
                <p className="text-[11px] font-bold tracking-wider text-neutral-600 uppercase dark:text-neutral-300">
                  Total Dompet (+)
                </p>
              </div>
              {activeFilter === 'dompet' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
                  <IconCheck className="h-3 w-3" stroke={2.5} aria-hidden="true" />
                  Filter aktif
                  <IconX className="h-3 w-3 opacity-70" aria-hidden="true" />
                </span>
              ) : (
                <span className="text-[10px] font-medium text-neutral-400 transition-colors group-hover:text-emerald-600 dark:text-neutral-500 dark:group-hover:text-emerald-400">
                  Klik filter
                </span>
              )}
            </div>

            {isLoading ? (
              <div className="h-8 w-36 animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-800" />
            ) : (
              <h2 className="text-2xl leading-tight font-black text-emerald-700 tabular-nums dark:text-emerald-400">
                {formatCurrency(globalTotalDompet)}
              </h2>
            )}

            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Saldo hak gaji global (aktif &amp; nonaktif)
            </p>
          </div>
        </button>

        {/* Total Kasbon (-) */}
        <button
          type="button"
          onClick={() => onToggleKpiFilter('kasbon')}
          aria-pressed={activeFilter === 'kasbon'}
          className={`group relative overflow-hidden rounded-2xl border bg-white p-4 text-left shadow-sm transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.99] dark:bg-neutral-900 ${
            activeFilter === 'kasbon'
              ? 'border-rose-500 ring-2 ring-rose-500/20 dark:border-rose-500'
              : 'border-neutral-200/80 hover:border-rose-300 dark:border-neutral-800 dark:hover:border-rose-700'
          }`}
        >
          <div className="pointer-events-none absolute -right-4 -bottom-4 opacity-[0.04] dark:opacity-[0.06]">
            <IconReceipt className="h-24 w-24" aria-hidden="true" />
          </div>
          <div className="relative flex h-full flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-rose-50 p-2 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400">
                  <IconReceipt className="h-5 w-5" stroke={1.75} aria-hidden="true" />
                </div>
                <p className="text-[11px] font-bold tracking-wider text-neutral-600 uppercase dark:text-neutral-300">
                  Total Kasbon (-)
                </p>
              </div>
              {activeFilter === 'kasbon' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">
                  <IconCheck className="h-3 w-3" stroke={2.5} aria-hidden="true" />
                  Filter aktif
                  <IconX className="h-3 w-3 opacity-70" aria-hidden="true" />
                </span>
              ) : (
                <span className="text-[10px] font-medium text-neutral-400 transition-colors group-hover:text-rose-600 dark:text-neutral-500 dark:group-hover:text-rose-400">
                  Klik filter
                </span>
              )}
            </div>

            {isLoading ? (
              <div className="h-8 w-36 animate-pulse rounded-lg bg-neutral-100 dark:bg-neutral-800" />
            ) : (
              <h2 className="text-2xl leading-tight font-black text-rose-700 tabular-nums dark:text-rose-400">
                {formatCurrency(globalTotalKasbon)}
              </h2>
            )}

            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Total saldo minus global (aktif &amp; nonaktif)
            </p>
          </div>
        </button>
      </div>

      {/* SlipPeriodeStrip: status tutup buku bulan kalender sebelumnya */}
      {isLoadingSlipStats ? (
        <div className="h-12 w-full animate-pulse rounded-2xl border border-neutral-200/70 bg-white dark:border-neutral-800 dark:bg-neutral-900" />
      ) : slipStats ? (
        <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-neutral-200/80 bg-white px-3.5 py-2.5 shadow-xs sm:flex-row sm:items-center dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
              <IconFileSpreadsheet className="h-4 w-4" stroke={1.75} aria-hidden="true" />
            </span>
            <span className="font-semibold text-neutral-900 dark:text-white">
              Slip {closedPeriodeLabel}:
            </span>
            {slipStats.totalSlips === 0 ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                Belum ditutup buku
              </span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums dark:bg-emerald-950/50 dark:text-emerald-300">
                  {slipStats.dibayarCount} Dibayar
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-700 tabular-nums dark:bg-neutral-800 dark:text-neutral-300">
                  {slipStats.draftCount} Draft
                </span>
                <span className="hidden text-neutral-400 sm:inline" aria-hidden="true">
                  •
                </span>
                <span className="font-semibold text-neutral-600 tabular-nums dark:text-neutral-400">
                  Total slip {formatCurrency(slipStats.totalGajiBersih)}
                </span>
              </>
            )}
          </div>

          <Button
            variant="secondary"
            size="sm"
            type="button"
            onClick={() => onOpenTutupBukuForPeriode(closedPeriode)}
            className="w-full shrink-0 sm:w-auto"
          >
            {slipStats.totalSlips === 0 ? `Tutup Buku ${closedMonthShort}` : 'Tinjau / Proses Ulang'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
