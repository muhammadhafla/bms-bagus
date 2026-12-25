'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  IconAlertTriangle,
  IconArrowDown,
  IconArrowUp,
  IconArrowsSort,
  IconChevronRight,
  IconRefresh,
  IconReport,
} from '@tabler/icons-react';
import {
  Button,
  Card,
  INTERACTIVE_ROW_CLASSES,
  ModernPagination,
  RowChevronHint,
  shouldIgnoreRowActivation,
} from '@/components/ui';
import type { PayrollBalanceItem, PayrollBalanceSort } from '@/lib/api/payroll';
import {
  EmployeeAvatar,
  PendingCountBadge,
  SaldoDisplay,
  StatusKaryawanBadge,
} from './payrollHelpers';

interface PayrollBalanceListProps {
  list: PayrollBalanceItem[];
  isLoading: boolean;
  isPlaceholderData: boolean;
  isError: boolean;
  error: unknown;
  page: number;
  totalPages: number;
  totalItems: number;
  limit: number;
  sort: PayrollBalanceSort;
  hasActiveFilterOrSearch: boolean;
  onSortChange: (nextSort: PayrollBalanceSort) => void;
  onPageChange: (nextPage: number) => void;
  onRetry: () => void;
  onResetFilters: () => void;
}

function getMobileAccentBorder(saldo: number): string {
  if (saldo < 0) return 'border-l-rose-500 dark:border-l-rose-500';
  if (saldo > 0) return 'border-l-emerald-500 dark:border-l-emerald-500';
  return 'border-l-neutral-300 dark:border-l-neutral-700';
}

export function PayrollBalanceList({
  list,
  isLoading,
  isPlaceholderData,
  isError,
  error,
  page,
  totalPages,
  totalItems,
  limit,
  sort,
  hasActiveFilterOrSearch,
  onSortChange,
  onPageChange,
  onRetry,
  onResetFilters,
}: PayrollBalanceListProps) {
  const router = useRouter();

  const toggleNamaSort = () => {
    onSortChange(sort === 'nama_asc' ? 'nama_desc' : 'nama_asc');
  };

  const toggleSaldoSort = () => {
    onSortChange(sort === 'saldo_desc' ? 'saldo_asc' : 'saldo_desc');
  };

  const renderSortIcon = (mode: 'nama' | 'saldo') => {
    if (mode === 'nama') {
      if (sort === 'nama_asc') return <IconArrowUp className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />;
      if (sort === 'nama_desc') return <IconArrowDown className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />;
      return <IconArrowsSort className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />;
    }
    if (sort === 'saldo_desc') return <IconArrowDown className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />;
    if (sort === 'saldo_asc') return <IconArrowUp className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />;
    return <IconArrowsSort className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />;
  };

  if (isError) {
    return (
      <Card className="rounded-2xl border border-rose-200 bg-rose-50/70 p-8 text-center dark:border-rose-900/60 dark:bg-rose-950/30">
        <IconAlertTriangle className="mx-auto mb-3 h-10 w-10 text-rose-500" aria-hidden="true" />
        <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
          Gagal memuat data Penggajian &amp; Saldo
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-neutral-600 dark:text-neutral-400">
          {error instanceof Error
            ? error.message
            : 'Terjadi kesalahan saat mengambil data saldo karyawan.'}
        </p>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<IconRefresh size={16} />}
          onClick={onRetry}
          className="mt-4"
        >
          Coba Lagi
        </Button>
      </Card>
    );
  }

  if (!isLoading && list.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-neutral-200 bg-neutral-50 py-14 text-center text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/50">
        <IconReport className="mx-auto mb-3 h-12 w-12 text-neutral-300 dark:text-neutral-700" aria-hidden="true" />
        <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
          Tidak ada data karyawan ditemukan.
        </p>
        {hasActiveFilterOrSearch && (
          <Button variant="secondary" size="sm" onClick={onResetFilters} className="mt-4">
            Reset Filter
          </Button>
        )}
      </div>
    );
  }

  const transitionOpacity = isPlaceholderData ? 'opacity-70 transition-opacity' : '';

  return (
    <div className="flex flex-col gap-3">
      {/* Desktop Table */}
      <div
        className={`hidden flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm md:flex dark:border-neutral-800 dark:bg-neutral-900 ${transitionOpacity}`}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className="sticky top-0 z-10 border-b border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900">
              <tr>
                <th className="px-4 py-2.5 text-left text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                  <button
                    type="button"
                    onClick={toggleNamaSort}
                    className="inline-flex items-center gap-1 rounded focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none hover:text-neutral-900 dark:hover:text-white"
                  >
                    <span>Karyawan</span>
                    {renderSortIcon('nama')}
                  </button>
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                  Jabatan
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                  Status
                </th>
                <th className="px-4 py-2.5 text-left text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                  Pending
                </th>
                <th className="px-4 py-2.5 text-right text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                  <button
                    type="button"
                    onClick={toggleSaldoSort}
                    className="ml-auto inline-flex items-center gap-1 rounded focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none hover:text-neutral-900 dark:hover:text-white"
                  >
                    <span>Saldo</span>
                    {renderSortIcon('saldo')}
                  </button>
                </th>
                <th className="w-10 px-3 py-2.5" aria-label="Detail" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {isLoading
                ? [1, 2, 3, 4, 5, 6].map((i) => (
                    <tr key={i} className="h-14">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 animate-pulse rounded-full bg-neutral-100 dark:bg-neutral-800" />
                          <div className="h-3.5 w-32 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="h-3.5 w-20 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="h-5 w-16 animate-pulse rounded-full bg-neutral-100 dark:bg-neutral-800" />
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="h-5 w-14 animate-pulse rounded-full bg-neutral-100 dark:bg-neutral-800" />
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="ml-auto h-4 w-24 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                      </td>
                      <td className="px-3 py-2.5" />
                    </tr>
                  ))
                : list.map((item) => {
                    const href = `/admin/payroll/gaji/${item.id}`;
                    return (
                      <tr
                        key={item.id}
                        onClick={(e) => {
                          if (shouldIgnoreRowActivation(e)) return;
                          router.push(href);
                        }}
                        className={`group h-14 cursor-pointer ${INTERACTIVE_ROW_CLASSES}`}
                      >
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-3">
                            <EmployeeAvatar nama={item.nama} avatarUrl={item.avatar_url} size="sm" />
                            <Link
                              href={href}
                              className="truncate rounded text-sm font-bold text-neutral-900 transition-colors group-hover:text-brand-600 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-white dark:group-hover:text-brand-400"
                            >
                              {item.nama}
                            </Link>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-sm text-neutral-600 dark:text-neutral-300">
                          {item.jabatan || 'Staff'}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusKaryawanBadge status={item.status_karyawan} />
                        </td>
                        <td className="px-4 py-2.5">
                          {item.pending_count > 0 ? (
                            <PendingCountBadge count={item.pending_count} />
                          ) : (
                            <span className="text-xs text-neutral-400 dark:text-neutral-600">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <SaldoDisplay saldo={item.total_saldo} compact />
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <RowChevronHint />
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Card List */}
      <div className={`flex flex-col gap-2.5 md:hidden ${transitionOpacity}`}>
        {isLoading
          ? [1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="flex min-h-[78px] items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 animate-pulse rounded-full bg-neutral-100 dark:bg-neutral-800" />
                  <div className="space-y-2">
                    <div className="h-3.5 w-28 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                    <div className="h-3 w-16 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                  </div>
                </div>
                <div className="space-y-1.5 text-right">
                  <div className="ml-auto h-2.5 w-10 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                  <div className="h-4 w-20 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                </div>
              </div>
            ))
          : list.map((item) => (
              <Link
                key={item.id}
                href={`/admin/payroll/gaji/${item.id}`}
                className={`group flex min-h-[78px] items-center justify-between gap-3 rounded-2xl border border-l-4 border-neutral-200 bg-white p-3 shadow-xs transition-all hover:border-brand-300 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.99] dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-brand-700 ${getMobileAccentBorder(item.total_saldo)}`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <EmployeeAvatar nama={item.nama} avatarUrl={item.avatar_url} size="md" />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-neutral-900 transition-colors group-hover:text-brand-600 dark:text-white dark:group-hover:text-brand-400">
                      {item.nama}
                    </h3>
                    <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                      {item.jabatan || 'Staff'}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {item.status_karyawan !== 'aktif' && (
                        <StatusKaryawanBadge status={item.status_karyawan} />
                      )}
                      <PendingCountBadge count={item.pending_count} />
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 border-l border-neutral-100 pl-2.5 dark:border-neutral-800">
                  <SaldoDisplay saldo={item.total_saldo} />
                  <IconChevronRight
                    className="h-4 w-4 text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-500 dark:text-neutral-500"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            ))}
      </div>

      {totalPages > 1 && (
        <ModernPagination
          page={page}
          totalPages={totalPages}
          total={totalItems}
          limit={limit}
          onPageChange={onPageChange}
        />
      )}
    </div>
  );
}
