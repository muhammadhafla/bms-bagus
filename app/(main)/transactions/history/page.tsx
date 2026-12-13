'use client';

import { useState, Suspense, useMemo } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import {
  IconHistory,
  IconFilter,
  IconX,
  IconShoppingCart,
  IconPackage,
  IconArrowBackUp,
  IconArrowDown,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  DateRangePicker,
  Tabs,
  Button,
  FilterButton,
  SelectInput,
  Spinner,
} from '@/components/ui';
import { ResponsivePanel } from '@/components/ui/ResponsivePanel';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { gudangApi } from '@/lib/api/warehouse';
import { queryKeys } from '@/lib/queryKeys';
import dynamic from 'next/dynamic';

const PullToRefresh = dynamic(() => import('react-simple-pull-to-refresh'), { ssr: false });

const TabSkeleton = () => (
  <div className="h-72 w-full animate-pulse rounded-3xl border border-white/40 bg-white/70 p-6 dark:border-white/10 dark:bg-neutral-900/60">
    <div className="mb-4 h-6 w-48 rounded-lg bg-neutral-200 dark:bg-neutral-800" />
    <div className="space-y-3">
      <div className="h-12 w-full rounded-xl bg-neutral-100 dark:bg-neutral-800/50" />
      <div className="h-12 w-full rounded-xl bg-neutral-100 dark:bg-neutral-800/50" />
      <div className="h-12 w-full rounded-xl bg-neutral-100 dark:bg-neutral-800/50" />
    </div>
  </div>
);

const RiwayatPenjualanTab = dynamic(
  () => import('@/components/transactions/RiwayatPenjualanTab').then((m) => m.RiwayatPenjualanTab),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const RiwayatPembelianTab = dynamic(
  () => import('@/components/transactions/RiwayatPembelianTab').then((m) => m.RiwayatPembelianTab),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const RiwayatReturPenjualanTab = dynamic(
  () => import('@/components/transactions/RiwayatReturPenjualanTab').then((m) => m.RiwayatReturPenjualanTab),
  { ssr: false, loading: () => <TabSkeleton /> },
);
const RiwayatReturPembelianTab = dynamic(
  () => import('@/components/transactions/RiwayatReturPembelianTab').then((m) => m.RiwayatReturPembelianTab),
  { ssr: false, loading: () => <TabSkeleton /> },
);
import { useAuthStore, useIsAdmin } from '@/lib/auth';

type HistoryType = 'penjualan' | 'pembelian' | 'retur_penjualan' | 'retur_pembelian';

export default function TransactionsHistoryPage() {
  return (
    <Suspense
      fallback={<div className="p-8 text-center text-neutral-500">Memuat riwayat transaksi...</div>}
    >
      <TransactionsHistoryContent />
    </Suspense>
  );
}

function TransactionsHistoryContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const historyType = ((searchParams.get('type') || searchParams.get('tab') || 'penjualan') as HistoryType);
  const queryClient = useQueryClient();

  const setHistoryType = (type: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('type', type);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const updateFilters = (newFilters: { search?: string; startDate?: string; endDate?: string; sortBy?: string; sortDir?: string; gudangId?: string }) => {
    const params = new URLSearchParams(searchParams.toString());
    if (newFilters.search !== undefined) newFilters.search ? params.set('search', newFilters.search) : params.delete('search');
    if (newFilters.startDate !== undefined) newFilters.startDate ? params.set('startDate', newFilters.startDate) : params.delete('startDate');
    if (newFilters.endDate !== undefined) newFilters.endDate ? params.set('endDate', newFilters.endDate) : params.delete('endDate');
    if (newFilters.sortBy !== undefined) newFilters.sortBy ? params.set('sortBy', newFilters.sortBy) : params.delete('sortBy');
    if (newFilters.sortDir !== undefined) newFilters.sortDir ? params.set('sortDir', newFilters.sortDir) : params.delete('sortDir');
    if (newFilters.gudangId !== undefined) newFilters.gudangId ? params.set('gudangId', newFilters.gudangId) : params.delete('gudangId');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const { data: gudangRes } = useQuery({
    queryKey: ['warehouse-list'],
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
  });
  const gudangList = useMemo(() => gudangRes?.data || [], [gudangRes?.data]);

  const search = searchParams.get('search') || '';
  const startDate = searchParams.get('startDate') || '';
  const endDate = searchParams.get('endDate') || '';
  const sortBy = searchParams.get('sortBy') || 'created_at';
  const sortDir = (searchParams.get('sortDir') as 'asc' | 'desc') || 'desc';
  const gudangId = searchParams.get('gudangId') || '';

  // Temporary state for the filter SlideOver
  const [tempSearch, setTempSearch] = useState('');
  const [tempStartDate, setTempStartDate] = useState('');
  const [tempEndDate, setTempEndDate] = useState('');
  const [tempSortBy, setTempSortBy] = useState('created_at');
  const [tempSortDir, setTempSortDir] = useState<'asc' | 'desc'>('desc');
  const [tempGudangId, setTempGudangId] = useState('');

  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const initialized = useAuthStore((state) => state.initialized);
  const isAdminUser = useIsAdmin();
  const hasRole = useAuthStore((state) => state.hasRole);
  const hasAnyRole = useAuthStore((state) => state.hasAnyRole);
  const canViewHpp = isAdminUser || hasRole('finance');
  const canViewReturPembelian = canViewHpp || hasAnyRole(['kepala_cabang', 'kepala_gudang']);

  const tabItems = useMemo(() => [
    { id: 'penjualan', label: 'Penjualan', icon: <IconShoppingCart className="h-4 w-4" /> },
    {
      id: 'retur_penjualan',
      label: 'Retur Penjualan',
      icon: <IconArrowBackUp className="h-4 w-4" />,
    },
    ...(canViewHpp
      ? [{ id: 'pembelian', label: 'Pembelian', icon: <IconPackage className="h-4 w-4" /> }]
      : []),
    ...(canViewReturPembelian
      ? [
          {
            id: 'retur_pembelian',
            label: 'Retur Pembelian',
            icon: <IconArrowBackUp className="h-4 w-4" />,
          },
        ]
      : []),
  ], [canViewHpp, canViewReturPembelian]);

  const handleOpenFilter = () => {
    setTempSearch(search);
    setTempStartDate(startDate);
    setTempEndDate(endDate);
    setTempSortBy(sortBy);
    setTempSortDir(sortDir);
    setTempGudangId(gudangId);
    setIsFilterOpen(true);
  };

  const handleApplyFilter = () => {
    updateFilters({
      search: tempSearch,
      startDate: tempStartDate,
      endDate: tempEndDate,
      sortBy: tempSortBy,
      sortDir: tempSortDir,
      gudangId: tempGudangId,
    });
    setIsFilterOpen(false);
  };

  const handleResetFilter = () => {
    updateFilters({ search: '', startDate: '', endDate: '', sortBy: 'created_at', sortDir: 'desc', gudangId: '' });
    setIsFilterOpen(false);
  };

  const getActiveFilters = () => {
    const badges = [];
    if (search) {
      badges.push({ id: 'search', label: `Cari: ${search}`, onRemove: () => updateFilters({ search: '' }) });
    }
    if (startDate && endDate) {
      badges.push({
        id: 'date',
        label: `${startDate} - ${endDate}`,
        onRemove: () => updateFilters({ startDate: '', endDate: '' }),
      });
    }
    if (gudangId) {
      const selectedGudang = gudangList.find((g) => g.id === gudangId);
      badges.push({
        id: 'gudang',
        label: `Gudang: ${selectedGudang?.nama || 'Pilihan'}`,
        onRemove: () => updateFilters({ gudangId: '' }),
      });
    }
    return badges;
  };

  const activeFilters = getActiveFilters();

  return (
    <PullToRefresh
      onRefresh={async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.transactions.penjualanAll }),
          queryClient.invalidateQueries({ queryKey: queryKeys.transactions.pembelianAll }),
          queryClient.invalidateQueries({ queryKey: queryKeys.transactions.returPenjualanAll }),
          queryClient.invalidateQueries({ queryKey: queryKeys.transactions.returPembelianAll }),
          queryClient.invalidateQueries({ queryKey: queryKeys.transactions.transactionDetailAll }),
          queryClient.invalidateQueries({ queryKey: queryKeys.transactions.purchaseDetailAll }),
          queryClient.invalidateQueries({ queryKey: queryKeys.transactions.returnDetailAll }),
          queryClient.invalidateQueries({ queryKey: queryKeys.warehouseOps.transfersByPembelianAll }),
        ]);
      }}
      pullingContent={
        <div className="flex items-center justify-center py-4 text-neutral-400">
          <IconArrowDown className="h-5 w-5 animate-bounce" />
        </div>
      }
      refreshingContent={
        <div className="flex items-center justify-center py-4">
          <Spinner size="sm" />
        </div>
      }
    >
      <AmbientLayout>
        <div className="flex min-h-[calc(100vh-2rem)] flex-col lg:h-[calc(100vh-2rem)] lg:min-h-0">
          <div>
            <div className="animate-fade-in-up mb-3 lg:mb-5 flex flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3 lg:gap-4">
                <IconHistory
                  className="text-brand-500 h-6 w-6 shrink-0 lg:h-8 lg:w-8"
                  stroke={1.5}
                />
                <div>
                  <h1 className="text-xl leading-tight font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
                    Riwayat Transaksi
                  </h1>
                  <p className="mt-1 hidden md:block text-xs font-medium text-neutral-500 lg:mt-2 lg:text-base dark:text-neutral-400">
                    Rekapitulasi aktivitas penjualan dan pembelian
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                <FilterButton onClick={handleOpenFilter} activeCount={activeFilters.length} />
              </div>
            </div>

            <Tabs
              items={tabItems}
              activeId={historyType}
              onChange={setHistoryType}
              className="mb-0 sm:mb-3"
            />
          </div>

          <div className={`no-scrollbar flex w-full items-center gap-2 overflow-x-auto whitespace-nowrap ${activeFilters.length > 0 ? 'mb-2 py-2' : 'hidden sm:flex mb-2 py-2'}`}>
            {activeFilters.length === 0 && (
              <span className="text-sm text-neutral-500 italic dark:text-neutral-400">
                Menampilkan semua data
              </span>
            )}
            {activeFilters.map((badge) => (
              <div
                key={badge.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200/50 bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-700 shadow-sm dark:border-neutral-700/50 dark:bg-neutral-800 dark:text-neutral-300"
              >
                {badge.label}
                {badge.onRemove && (
                  <button
                    onClick={badge.onRemove}
                    className="text-neutral-400 transition-colors hover:text-neutral-600 dark:hover:text-neutral-200"
                  >
                    <IconX size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <ResponsivePanel
            isOpen={isFilterOpen}
            onClose={() => setIsFilterOpen(false)}
            title="Filter Riwayat"
          >
            <div className="space-y-6">
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Pencarian
                </label>
                <input
                  type="text"
                  value={tempSearch}
                  onChange={(e) => setTempSearch(e.target.value)}
                  placeholder={
                    historyType === 'penjualan'
                      ? 'Cari ID Transaksi...'
                      : 'Cari No. Nota atau Supplier...'
                  }
                  className="focus:ring-brand-500/20 focus:border-brand-500 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2 text-neutral-900 transition-all focus:ring-2 focus:outline-none focus:ring-inset dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
                />
              </div>

              <div>
                <DateRangePicker
                  startDate={tempStartDate}
                  endDate={tempEndDate}
                  onChange={(start, end) => {
                    setTempStartDate(start);
                    setTempEndDate(end);
                  }}
                  label="Periode Tanggal"
                  className="w-full"
                />
              </div>

              <div>
                <SelectInput
                  label="Pilih Gudang / Cabang"
                  value={tempGudangId}
                  onChange={setTempGudangId}
                  clearable={false}
                  options={[
                    { label: 'Semua Gudang / Toko', value: '' },
                    ...gudangList.map((g) => ({
                      label: `${g.nama} (${g.kode_gudang})`,
                      value: g.id,
                    })),
                  ]}
                />
              </div>

              <div>
                <SelectInput
                  label="Urutkan Berdasarkan"
                  value={`${tempSortBy}:${tempSortDir}`}
                  onChange={(val) => {
                    const [newSortBy, newSortDir] = val.split(':');
                    setTempSortBy(newSortBy);
                    setTempSortDir(newSortDir as 'asc' | 'desc');
                  }}
                  clearable={false}
                  options={[
                    { label: 'Tanggal & Waktu: Terbaru', value: 'created_at:desc' },
                    { label: 'Tanggal & Waktu: Terlama', value: 'created_at:asc' },
                    { label: 'Total Transaksi: Tertinggi', value: 'total:desc' },
                    { label: 'Total Transaksi: Terendah', value: 'total:asc' },
                  ]}
                />
              </div>

              <div className="mt-6 flex gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <Button variant="secondary" className="w-1/2" onClick={handleResetFilter}>
                  Reset
                </Button>
                <Button variant="primary" className="w-1/2" onClick={handleApplyFilter}>
                  Terapkan
                </Button>
              </div>
            </div>
          </ResponsivePanel>

          <div className="animate-fade-in-up flex min-h-0 flex-1 flex-col">
            {!initialized && (historyType === 'pembelian' || historyType === 'retur_pembelian') ? (
              <TabSkeleton />
            ) : !canViewHpp && historyType === 'pembelian' ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-red-200/60 bg-red-50/70 p-8 text-center dark:border-red-900/40 dark:bg-red-950/30">
                <p className="text-lg font-bold text-red-700 dark:text-red-300">
                  Akses Ditolak
                </p>
                <p className="mt-1 text-sm text-red-600 dark:text-red-400">
                  Riwayat pembelian &amp; HPP hanya dapat diakses oleh Administrator atau Finance.
                </p>
              </div>
            ) : !canViewReturPembelian && historyType === 'retur_pembelian' ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-red-200/60 bg-red-50/70 p-8 text-center dark:border-red-900/40 dark:bg-red-950/30">
                <p className="text-lg font-bold text-red-700 dark:text-red-300">
                  Akses Ditolak
                </p>
                <p className="mt-1 text-sm text-red-600 dark:text-red-400">
                  Anda tidak memiliki akses untuk melihat riwayat retur pembelian.
                </p>
              </div>
            ) : historyType === 'penjualan' ? (
              <RiwayatPenjualanTab
                search={search}
                startDate={startDate}
                endDate={endDate}
                sortBy={sortBy}
                sortDir={sortDir}
                gudangId={gudangId}
              />
            ) : historyType === 'pembelian' ? (
              <RiwayatPembelianTab
                search={search}
                startDate={startDate}
                endDate={endDate}
                sortBy={sortBy}
                sortDir={sortDir}
                gudangId={gudangId}
              />
            ) : historyType === 'retur_penjualan' ? (
              <RiwayatReturPenjualanTab
                search={search}
                startDate={startDate}
                endDate={endDate}
                sortBy={sortBy}
                sortDir={sortDir}
              />
            ) : historyType === 'retur_pembelian' ? (
              <RiwayatReturPembelianTab
                search={search}
                startDate={startDate}
                endDate={endDate}
                sortBy={sortBy}
                sortDir={sortDir}
                gudangId={gudangId}
              />
            ) : null}
          </div>
        </div>
      </AmbientLayout>
    </PullToRefresh>
  );
}
