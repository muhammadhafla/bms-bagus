import { IconChevronRight } from '@tabler/icons-react';
import {
  ModernPagination,
  INTERACTIVE_CARD_CLASSES,
  getInteractiveRowKeyDown,
  shouldIgnoreRowActivation,
} from '@/components/ui';
import { formatCurrency, formatDateTimeWIB } from '@/lib/utils';
import { formatShiftDuration, isAutoClosedShift } from '@/lib/utils/shiftReport';
import type { ShiftSessionContract } from '@/types/domain/pos-contract';
import {
  DifferenceDisplay,
  PlatformBadge,
  ShiftStatusBadges,
} from './shiftBadges';

function getShiftAccentBorder(shift: ShiftSessionContract): string {
  if (shift.status === 'OPEN' || isAutoClosedShift(shift)) {
    return 'border-l-amber-400 dark:border-l-amber-500';
  }
  if (shift.cash_difference == null) {
    return 'border-l-neutral-300 dark:border-l-neutral-700';
  }
  const diff = Number(shift.cash_difference);
  if (diff < 0) return 'border-l-rose-500 dark:border-l-rose-500';
  if (diff > 0) return 'border-l-blue-500 dark:border-l-blue-500';
  return 'border-l-emerald-500 dark:border-l-emerald-500';
}

interface ShiftMobileListProps {
  data: ShiftSessionContract[];
  isLoading: boolean;
  onRowClick: (shift: ShiftSessionContract) => void;
  page: number;
  setPage: (page: number) => void;
  total: number;
  limit: number;
}

export function ShiftMobileList({
  data,
  isLoading,
  onRowClick,
  page,
  setPage,
  total,
  limit,
}: ShiftMobileListProps) {
  return (
    <div className="flex flex-col gap-2.5 md:hidden">
      {isLoading ? (
        [...Array(4)].map((_, i) => (
          <div
            key={i}
            className="h-[138px] animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
          />
        ))
      ) : data.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 bg-white px-4 py-10 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
          Tidak ada data shift pada filter yang dipilih.
        </div>
      ) : (
        data.map((shift) => {
          const duration = formatShiftDuration(shift.start_time, shift.end_time);
          const endLabel = shift.end_time
            ? formatDateTimeWIB(shift.end_time, {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'Masih aktif';

          return (
            <div
              key={shift.id}
              tabIndex={0}
              role="button"
              onClick={(e) => {
                if (!shouldIgnoreRowActivation(e)) {
                  onRowClick(shift);
                }
              }}
              onKeyDown={getInteractiveRowKeyDown(() => onRowClick(shift))}
              className={`${INTERACTIVE_CARD_CLASSES} rounded-2xl border border-l-4 border-neutral-200 bg-white p-3.5 shadow-sm focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:border-neutral-800 dark:bg-neutral-900 ${getShiftAccentBorder(shift)}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-neutral-900 dark:text-white">
                    {shift.kasir_name || '-'}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-neutral-500 dark:text-neutral-400">
                    {shift.gudang_name || 'Tanpa outlet'}
                    {shift.device_name ? ` · ${shift.device_name}` : ''}
                  </p>
                </div>
                <div className="shrink-0">
                  <PlatformBadge platform={shift.platform} />
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <ShiftStatusBadges shift={shift} />
                <span className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                  {endLabel} · {duration}
                </span>
              </div>

              <div className="mt-2.5 flex items-end justify-between gap-3 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                    Disetor ke Owner
                  </p>
                  <p className="text-sm font-bold text-neutral-900 tabular-nums dark:text-white">
                    {shift.closing_cash != null
                      ? formatCurrency(shift.closing_cash)
                      : '-'}
                  </p>
                  {shift.expected_cash != null && (
                    <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                      Sistem: {formatCurrency(shift.expected_cash)}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5 text-right">
                  <div>
                    <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                      Selisih
                    </p>
                    <div className="text-sm">
                      <DifferenceDisplay shift={shift} />
                    </div>
                  </div>
                  <IconChevronRight
                    size={16}
                    className="shrink-0 text-neutral-400 dark:text-neutral-500"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </div>
          );
        })
      )}

      {total > limit && (
        <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <ModernPagination
            page={page}
            totalPages={Math.ceil(total / limit)}
            total={total}
            limit={limit}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
