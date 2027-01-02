'use client';

import { useState, useMemo } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { stockAdjustmentApi } from '@/lib/api/stockAdjustment';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { IconAlertCircle, IconArrowDown, IconLock } from '@tabler/icons-react';
import { AmbientLayout, DateRangePicker, ModernPagination, PageLoadingSpinner } from '@/components/ui';
import { RoleGuard } from '@/components/role';
import dynamic from 'next/dynamic';
import { formatDateWIB } from '@/lib/utils';

const PullToRefresh = dynamic(() => import('react-simple-pull-to-refresh'), { ssr: false });

const reasonLabels: Record<string, string> = {
  salah_input: 'Kesalahan Input',
  rusak: 'Barang Rusak',
  hilang: 'Barang Hilang',
  kadaluarsa: 'Kadaluarsa',
  salah_hitung: 'Kesalahan Hitung',
  lainnya: 'Lainnya',
};

export default function DifferenceReportPage() {
  return (
    <RoleGuard
      mode="page"
      roles={['admin', 'finance']}
      loadingFallback={
        <AmbientLayout>
          <PageLoadingSpinner message="Memeriksa hak akses..." />
        </AmbientLayout>
      }
      fallback={
        <div className="animate-fade-in-up flex min-h-[50vh] flex-col items-center justify-center p-12 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400">
            <IconLock className="h-8 w-8" />
          </div>
          <h2 className="mb-2 text-xl font-bold text-neutral-900 dark:text-white">Akses Ditolak</h2>
          <p className="max-w-md text-neutral-500 dark:text-neutral-400">
            Laporan selisih stok ini hanya dapat diakses oleh Administrator atau Finance.
          </p>
        </div>
      }
    >
      <DifferenceReportContent />
    </RoleGuard>
  );
}

function DifferenceReportContent() {
  const queryClient = useQueryClient();
  const [filterReason, setFilterReason] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const filterKey = `${filterReason}|${startDate}|${endDate}`;
  const [pagination, setPagination] = useState({ filterKey, page: 1 });
  const page = pagination.filterKey === filterKey ? pagination.page : 1;
  const setPage = (newPage: number) => setPagination({ filterKey, page: newPage });

  const LIMIT = 20;

  const {
    data: listData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: queryKeys.reports.difference([filterReason, startDate, endDate, page]),
    queryFn: async () => {
      const res = await stockAdjustmentApi.getPaginated({
        page,
        limit: LIMIT,
        reason: filterReason || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      return unwrapApiResult({ data: res.error ? null : res, error: res.error });
    },
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5,
  });

  const { data: summaryData } = useQuery({
    queryKey: queryKeys.reports.difference(['summary', startDate, endDate]),
    queryFn: async () =>
      unwrapApiResult(
        await stockAdjustmentApi.getReasonSummary({
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        }),
      ),
    staleTime: 1000 * 60 * 5,
  });

  const adjustments = useMemo(() => listData?.data || [], [listData?.data]);
  const totalPages = Math.ceil((listData?.total || 0) / LIMIT) || 1;
  const summary = summaryData || {};

  const handleRefresh = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.reports.all });
  };

  return (
    <AmbientLayout>
      <PullToRefresh
        onRefresh={handleRefresh}
        pullingContent={
          <div className="flex items-center justify-center py-4 text-neutral-400">
            <IconArrowDown className="h-5 w-5 animate-bounce" />
          </div>
        }
        refreshingContent={
          <div className="flex items-center justify-center py-4">
            <div className="border-brand-500 h-5 w-5 animate-spin rounded-full border-2 border-t-transparent" />
          </div>
        }
      >
        <div className="animate-fade-in-up mb-4 flex-shrink-0 lg:mb-6">
          <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-4">
              <IconAlertCircle
                className="text-brand-500 h-6 w-6 shrink-0 lg:h-8 lg:w-8"
                stroke={1.5}
              />
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
                  Laporan Selisih Stok
                </h1>
                <p className="mt-1 hidden text-sm font-medium text-neutral-500 md:block lg:mt-2 lg:text-base dark:text-neutral-400">
                  Rekapitulasi perbedaan stok fisik dan sistem
                </p>
              </div>
            </div>

            <div className="w-full sm:w-auto">
              <DateRangePicker
                startDate={startDate}
                endDate={endDate}
                onChange={(start, end) => {
                  setStartDate(start);
                  setEndDate(end);
                }}
                className="w-full sm:w-[320px]"
              />
            </div>
          </div>
        </div>

        <div
          className="animate-fade-in-up mb-4 flex gap-4 lg:mb-6"
          style={{ animationDelay: '50ms' }}
        >
          <div className="max-w-sm flex-1">
            <label
              htmlFor="filter-reason"
              className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300"
            >
              Filter Alasan
            </label>
            <select
              id="filter-reason"
              value={filterReason}
              onChange={(e) => setFilterReason(e.target.value)}
              className="focus:ring-brand-500 w-full rounded-xl border border-neutral-200 bg-white px-4 py-2.5 shadow-sm focus:ring-2 focus:outline-none focus:ring-inset dark:border-neutral-700 dark:bg-neutral-900"
            >
              <option value="">Semua Alasan</option>
              {Object.entries(reasonLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          className="animate-fade-in-up mb-4 grid grid-cols-2 gap-3 lg:mb-6 lg:grid-cols-3 lg:gap-4"
          style={{ animationDelay: '100ms' }}
        >
          {Object.entries(summary).map(([reason, stats]) => (
            <div
              key={reason}
              className="shadow-elevated rounded-2xl border border-white/40 bg-white/70 p-4 backdrop-blur-xl lg:p-5 dark:border-white/10 dark:bg-neutral-900/60"
            >
              <div className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
                {reasonLabels[reason] || reason}
              </div>
              <div
                className={`mt-1 text-2xl font-bold tabular-nums lg:text-3xl ${
                  stats.netQty > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : stats.netQty < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-neutral-900 dark:text-white'
                }`}
              >
                {stats.netQty > 0 ? `+${stats.netQty}` : stats.netQty}
              </div>
              <div className="mt-1 flex items-center gap-2 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                <span className="text-emerald-600 dark:text-emerald-400">+{stats.increaseQty}</span>
                <span>•</span>
                <span className="text-rose-600 dark:text-rose-400">-{stats.decreaseQty}</span>
                <span>({stats.count}x)</span>
              </div>
            </div>
          ))}
        </div>

        {error ? (
          <div
            className="animate-fade-in-up rounded-3xl border border-red-200 bg-red-50 py-16 text-center shadow-sm dark:border-red-900/50 dark:bg-red-900/20"
            style={{ animationDelay: '150ms' }}
          >
            <IconAlertCircle className="mx-auto mb-4 h-12 w-12 text-red-500" stroke={1.5} />
            <p className="mb-2 text-lg font-bold text-red-700 dark:text-red-400">
              Gagal Memuat Data
            </p>
            <p className="mb-6 text-red-600 dark:text-red-300">
              {(error as Error).message || 'Gagal memuat data selisih stok'}
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="rounded-xl bg-red-100 px-6 py-2.5 font-medium text-red-700 transition-colors hover:bg-red-200 dark:bg-red-800 dark:text-red-100 dark:hover:bg-red-700"
            >
              Coba Lagi
            </button>
          </div>
        ) : isLoading ? (
          <div className="shadow-elevated flex h-64 animate-pulse items-center justify-center rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60">
            <div className="flex flex-col items-center gap-3">
              <div className="border-t-brand-600 h-10 w-10 animate-spin rounded-full border-4 border-neutral-200 dark:border-neutral-700" />
              <p className="text-sm font-medium text-neutral-500">Memuat data selisih stok...</p>
            </div>
          </div>
        ) : adjustments.length === 0 ? (
          <div
            className="shadow-elevated animate-fade-in-up rounded-3xl border border-white/40 bg-white/70 py-16 text-center text-neutral-500 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60"
            style={{ animationDelay: '150ms' }}
          >
            <p className="text-lg font-medium">Tidak ada data selisih stok</p>
          </div>
        ) : (
          <div
            className="shadow-elevated animate-fade-in-up overflow-hidden rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60"
            style={{ animationDelay: '150ms' }}
          >
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[600px]">
                <thead>
                  <tr className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
                    <th className="px-4 py-3 text-left text-sm font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
                      Tanggal
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
                      Barang
                    </th>
                    <th className="px-4 py-3 text-right text-sm font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
                      Jumlah
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
                      Tipe
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
                      Alasan
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
                      Catatan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {adjustments.map((adj) => (
                    <tr
                      key={adj.id}
                      className="transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                    >
                      <td className="px-4 py-3 text-sm text-neutral-900 tabular-nums dark:text-neutral-100">
                        {formatDateWIB(adj.created_at)}
                      </td>
                      <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                        {adj.inventory?.nama_barang || adj.inventory_id}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-sm font-medium tabular-nums ${adj.adjustment_type === 'increase' ? 'text-success-600' : 'text-danger-600'}`}
                      >
                        {adj.adjustment_type === 'increase' ? '+' : '-'}
                        {Math.abs(adj.adjustment_qty)}
                      </td>
                      <td className="px-4 py-3 text-sm text-neutral-900 capitalize dark:text-neutral-100">
                        {adj.adjustment_type === 'increase' ? 'Tambah' : 'Kurang'}
                      </td>
                      <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                        {reasonLabels[adj.reason] || adj.reason}
                      </td>
                      <td className="px-4 py-3 text-sm text-neutral-500">{adj.note || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="block divide-y divide-neutral-200 lg:hidden dark:divide-neutral-800">
              {adjustments.map((adj) => (
                <div key={adj.id} className="flex flex-col gap-2 p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-medium text-neutral-900 dark:text-neutral-100">
                        {adj.inventory?.nama_barang || adj.inventory_id}
                      </div>
                      <div className="mt-0.5 text-xs text-neutral-500">
                        {formatDateWIB(adj.created_at)}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
                        adj.adjustment_type === 'increase'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-400'
                      }`}
                    >
                      {adj.adjustment_type === 'increase' ? 'Tambah' : 'Kurang'}
                    </span>
                  </div>

                  <div className="mt-2 flex items-end justify-between">
                    <div className="flex flex-col gap-1">
                      <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                        {reasonLabels[adj.reason] || adj.reason}
                      </span>
                      {adj.note && <span className="text-xs text-neutral-500">{adj.note}</span>}
                    </div>
                    <div
                      className={`font-mono text-lg font-bold tabular-nums ${adj.adjustment_type === 'increase' ? 'text-success-600' : 'text-danger-600'}`}
                    >
                      {adj.adjustment_type === 'increase' ? '+' : '-'}
                      {Math.abs(adj.adjustment_qty)}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <ModernPagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                className="rounded-none rounded-b-3xl border-x-0 border-b-0"
              />
            )}
          </div>
        )}
      </PullToRefresh>
    </AmbientLayout>
  );
}
