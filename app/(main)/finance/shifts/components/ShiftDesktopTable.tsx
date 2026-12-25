import {
  ModernPagination,
  RowChevronHint,
  INTERACTIVE_ROW_CLASSES,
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

interface ShiftDesktopTableProps {
  data: ShiftSessionContract[];
  isLoading: boolean;
  onRowClick: (shift: ShiftSessionContract) => void;
  page: number;
  setPage: (page: number) => void;
  total: number;
  limit: number;
}

export function ShiftDesktopTable({
  data,
  isLoading,
  onRowClick,
  page,
  setPage,
  total,
  limit,
}: ShiftDesktopTableProps) {
  return (
    <div className="hidden min-h-[380px] flex-1 flex-col overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-sm md:flex dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex-1 overflow-x-auto">
        <table className="w-full min-w-[980px]">
          <thead className="sticky top-0 z-10 border-b border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Periode &amp; Durasi
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Kasir &amp; Outlet
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Status / Platform
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Modal Awal
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Saldo Sistem
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Uang Fisik
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Selisih
              </th>
              <th className="px-4 py-3 text-right text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Disetor
              </th>
              <th className="w-10 px-3 py-3" aria-label="Detail" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {isLoading ? (
              [...Array(6)].map((_, i) => (
                <tr key={i}>
                  <td colSpan={9} className="px-4 py-3.5">
                    <div className="h-5 w-full animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                  </td>
                </tr>
              ))
            ) : data.length === 0 ? (
              <tr>
                <td
                  colSpan={9}
                  className="px-5 py-12 text-center text-sm text-neutral-500 dark:text-neutral-400"
                >
                  Tidak ada data shift pada filter yang dipilih.
                </td>
              </tr>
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
                const startLabel = formatDateTimeWIB(shift.start_time, {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <tr
                    key={shift.id}
                    tabIndex={0}
                    role="button"
                    onClick={(e) => {
                      if (!shouldIgnoreRowActivation(e)) {
                        onRowClick(shift);
                      }
                    }}
                    onKeyDown={getInteractiveRowKeyDown(() => onRowClick(shift))}
                    className={INTERACTIVE_ROW_CLASSES}
                  >
                    <td className="px-4 py-3 align-top">
                      <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                        {endLabel}
                      </p>
                      <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        Mulai {startLabel} · {duration}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                        {shift.kasir_name || '-'}
                      </p>
                      <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        {shift.gudang_name || 'Tanpa outlet'}
                        {shift.device_name ? ` · ${shift.device_name}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-col items-start gap-1">
                        <ShiftStatusBadges shift={shift} />
                        <PlatformBadge platform={shift.platform} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right align-top text-sm text-neutral-700 tabular-nums dark:text-neutral-300">
                      {formatCurrency(shift.opening_cash || 0)}
                    </td>
                    <td className="px-4 py-3 text-right align-top text-sm text-neutral-700 tabular-nums dark:text-neutral-300">
                      {shift.expected_cash != null
                        ? formatCurrency(shift.expected_cash)
                        : '-'}
                    </td>
                    <td className="px-4 py-3 text-right align-top text-sm text-neutral-700 tabular-nums dark:text-neutral-300">
                      {shift.actual_cash != null
                        ? formatCurrency(shift.actual_cash)
                        : '-'}
                    </td>
                    <td className="px-4 py-3 text-right align-top text-sm">
                      <DifferenceDisplay shift={shift} />
                    </td>
                    <td className="px-4 py-3 text-right align-top text-sm font-bold text-neutral-900 tabular-nums dark:text-white">
                      {shift.closing_cash != null
                        ? formatCurrency(shift.closing_cash)
                        : '-'}
                    </td>
                    <td className="px-3 py-3 text-right align-middle">
                      <RowChevronHint />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {total > limit && (
        <ModernPagination
          page={page}
          totalPages={Math.ceil(total / limit)}
          total={total}
          limit={limit}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
