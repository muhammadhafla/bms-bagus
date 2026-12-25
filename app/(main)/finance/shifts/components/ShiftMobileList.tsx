import {
  ModernPagination,
  INTERACTIVE_CARD_CLASSES,
  getInteractiveRowKeyDown,
  shouldIgnoreRowActivation,
} from '@/components/ui';
import { formatCurrency, formatDateTimeWIB } from '@/lib/utils';
import { formatShiftDuration } from '@/lib/utils/shiftReport';
import type { ShiftSessionContract } from '@/types/domain/pos-contract';
import {
  DifferenceDisplay,
  PlatformBadge,
  ShiftStatusBadges,
} from './shiftBadges';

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
    <div className="flex flex-col gap-3 md:hidden">
      {isLoading ? (
        [...Array(4)].map((_, i) => (
          <div
            key={i}
            className="h-32 animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900"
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
              className={`${INTERACTIVE_CARD_CLASSES} rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900`}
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
                <PlatformBadge platform={shift.platform} />
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <ShiftStatusBadges shift={shift} />
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {endLabel} · {duration}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-neutral-100 pt-2.5 text-xs dark:border-neutral-800">
                <div>
                  <p className="text-neutral-500 dark:text-neutral-400">Sistem</p>
                  <p className="font-semibold text-neutral-800 tabular-nums dark:text-neutral-200">
                    {shift.expected_cash != null
                      ? formatCurrency(shift.expected_cash)
                      : '-'}
                  </p>
                </div>
                <div>
                  <p className="text-neutral-500 dark:text-neutral-400">Selisih</p>
                  <div className="truncate">
                    <DifferenceDisplay shift={shift} />
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-neutral-500 dark:text-neutral-400">Disetor</p>
                  <p className="font-bold text-neutral-900 tabular-nums dark:text-white">
                    {shift.closing_cash != null
                      ? formatCurrency(shift.closing_cash)
                      : '-'}
                  </p>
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
