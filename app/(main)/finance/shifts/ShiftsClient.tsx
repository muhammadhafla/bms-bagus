'use client';

import { useState, useMemo, useCallback } from 'react';
import { subDays } from 'date-fns';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';
import { toast } from 'sonner';
import {
  IconArrowDown,
  IconChevronLeft,
  IconHistory,
  IconRefresh,
  IconShieldOff,
  IconX,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Button,
  FilterButton,
  PageLoadingSpinner,
} from '@/components/ui';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { TransactionModal } from '@/components/dashboard/TransactionModal';
import { shiftsApi } from '@/lib/api';
import { gudangApi } from '@/lib/api/warehouse';
import { useAuthStore } from '@/lib/auth';
import { queryKeys } from '@/lib/queryKeys';
import { formatDateForInputWIB } from '@/lib/utils';
import { isValidUuid } from '@/lib/utils/shiftReport';
import type { ShiftSessionContract } from '@/types/domain/pos-contract';
import { ShiftSummaryCards } from './components/ShiftSummaryCards';
import {
  ShiftFilterPanel,
  type ShiftFilterState,
} from './components/ShiftFilterPanel';
import { ShiftDesktopTable } from './components/ShiftDesktopTable';
import { ShiftMobileList } from './components/ShiftMobileList';
import { ShiftDetailSlideOver } from './components/ShiftDetailSlideOver';

const PullToRefresh = dynamic(() => import('react-simple-pull-to-refresh'), {
  ssr: false,
});

const LIMIT = 20;

export function ShiftsClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const { initialized, isAdmin, isFinance } = useAuthStore(
    useShallow((state) => ({
      initialized: state.initialized,
      isAdmin: state.isAdmin,
      isFinance: state.isFinance,
    })),
  );

  const isAllowed = initialized && (isAdmin() || isFinance());

  const [defaultFilters] = useState<ShiftFilterState>(() => {
    const today = new Date();
    const thirtyDaysAgo = subDays(today, 30);
    return {
      startDate: formatDateForInputWIB(thirtyDaysAgo),
      endDate: formatDateForInputWIB(today),
      gudangId: '',
      kasirId: '',
      status: 'all',
      closeReason: 'all',
      platform: 'all',
      discrepancy: 'all',
      sortBy: 'end_time',
      sortDir: 'desc',
    };
  });

  const [filters, setFilters] = useState<ShiftFilterState>(defaultFilters);
  const [tempFilters, setTempFilters] = useState<ShiftFilterState>(defaultFilters);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [prevFilters, setPrevFilters] = useState(filters);

  if (filters !== prevFilters) {
    setPrevFilters(filters);
    setPage(1);
  }

  // Deep link ?shiftId=<uuid> (tervalidasi UUID agar bebas error Postgres 22P02)
  const rawShiftIdParam = searchParams.get('shiftId');
  const selectedShiftId = isValidUuid(rawShiftIdParam) ? rawShiftIdParam : null;

  const [selectedTransactionId, setSelectedTransactionId] = useState<string | null>(
    null,
  );
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);

  const { data: gudangRes } = useQuery({
    queryKey: queryKeys.warehouse.list,
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
    enabled: isAllowed,
    staleTime: 5 * 60 * 1000,
  });
  const gudangList = useMemo(() => gudangRes?.data || [], [gudangRes?.data]);

  const { data: kasirRes } = useQuery({
    queryKey: queryKeys.shifts.kasirOptions,
    queryFn: () => shiftsApi.getKasirOptions(),
    enabled: isAllowed,
    staleTime: 5 * 60 * 1000,
  });
  const kasirList = useMemo(() => kasirRes?.data || [], [kasirRes?.data]);

  const filterParams = useMemo(
    () => ({
      startDate: filters.startDate,
      endDate: filters.endDate,
      gudangId: filters.gudangId || undefined,
      kasirId: filters.kasirId || undefined,
      status: filters.status,
      closeReason: filters.closeReason,
      platform: filters.platform,
      discrepancy: filters.discrepancy,
    }),
    [filters],
  );

  const {
    data: listRes,
    isLoading: isLoadingList,
    isFetching: isFetchingList,
    isError: isErrorList,
    refetch: refetchList,
  } = useQuery({
    queryKey: queryKeys.shifts.list({
      ...filterParams,
      page,
      limit: LIMIT,
      sortBy: filters.sortBy,
      sortDir: filters.sortDir,
    }),
    queryFn: () =>
      shiftsApi.getPaginated({
        ...filterParams,
        page,
        limit: LIMIT,
        sortBy: filters.sortBy,
        sortDir: filters.sortDir,
      }),
    enabled: isAllowed,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
  });

  const {
    data: summaryRes,
    isLoading: isLoadingSummary,
    isFetching: isFetchingSummary,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: queryKeys.shifts.summary(filterParams),
    queryFn: () => shiftsApi.getSummary(filterParams),
    enabled: isAllowed,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
  });

  const updateShiftIdInUrl = useCallback(
    (shiftId: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (shiftId) {
        params.set('shiftId', shiftId);
      } else {
        params.delete('shiftId');
      }
      const queryStr = params.toString();
      router.replace(queryStr ? `${pathname}?${queryStr}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams],
  );

  const handleRowClick = useCallback(
    (shift: ShiftSessionContract) => {
      updateShiftIdInUrl(shift.id);
    },
    [updateShiftIdInUrl],
  );

  const handleCloseDetail = useCallback(() => {
    updateShiftIdInUrl(null);
  }, [updateShiftIdInUrl]);

  const handleOpenTransaction = useCallback((penjualanId: string) => {
    setSelectedTransactionId(penjualanId);
    setIsTransactionModalOpen(true);
  }, []);

  const handleOpenFilter = useCallback(() => {
    setTempFilters(filters);
    setIsFilterOpen(true);
  }, [filters]);

  const handleApplyFilter = useCallback(() => {
    setFilters(tempFilters);
    setIsFilterOpen(false);
  }, [tempFilters]);

  const handleResetFilter = useCallback(() => {
    setTempFilters(defaultFilters);
    setFilters(defaultFilters);
    setIsFilterOpen(false);
  }, [defaultFilters]);

  const handleRefresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.shifts.all });
    toast.success('Data riwayat tutup kasir diperbarui');
  }, [queryClient]);

  const activeFilters = useMemo(() => {
    const badges: { id: string; label: string; onRemove?: () => void }[] = [];
    if (filters.startDate && filters.endDate) {
      badges.push({
        id: 'date',
        label: `${filters.startDate} s/d ${filters.endDate}`,
        onRemove: () =>
          setFilters((prev) => ({
            ...prev,
            startDate: defaultFilters.startDate,
            endDate: defaultFilters.endDate,
          })),
      });
    }
    if (filters.gudangId) {
      const g = gudangList.find((item) => item.id === filters.gudangId);
      badges.push({
        id: 'gudang',
        label: `Outlet: ${g?.nama || filters.gudangId}`,
        onRemove: () => setFilters((prev) => ({ ...prev, gudangId: '' })),
      });
    }
    if (filters.kasirId) {
      const k = kasirList.find((item) => item.id === filters.kasirId);
      badges.push({
        id: 'kasir',
        label: `Kasir: ${k?.nama || filters.kasirId}`,
        onRemove: () => setFilters((prev) => ({ ...prev, kasirId: '' })),
      });
    }
    if (filters.status !== 'all') {
      badges.push({
        id: 'status',
        label: `Status: ${filters.status}`,
        onRemove: () => setFilters((prev) => ({ ...prev, status: 'all' })),
      });
    }
    if (filters.closeReason !== 'all') {
      badges.push({
        id: 'closeReason',
        label: `Alasan: ${filters.closeReason}`,
        onRemove: () => setFilters((prev) => ({ ...prev, closeReason: 'all' })),
      });
    }
    if (filters.platform !== 'all') {
      badges.push({
        id: 'platform',
        label: `Platform: ${filters.platform}`,
        onRemove: () => setFilters((prev) => ({ ...prev, platform: 'all' })),
      });
    }
    if (filters.discrepancy !== 'all') {
      const map: Record<string, string> = {
        balanced: 'Pas (Rp 0)',
        short: 'Kurang',
        over: 'Lebih',
        any_diff: 'Ada Selisih',
      };
      badges.push({
        id: 'discrepancy',
        label: `Selisih: ${map[filters.discrepancy] || filters.discrepancy}`,
        onRemove: () => setFilters((prev) => ({ ...prev, discrepancy: 'all' })),
      });
    }
    return badges;
  }, [filters, defaultFilters, gudangList, kasirList]);

  if (!initialized) {
    return <PageLoadingSpinner message="Memverifikasi akses..." />;
  }

  if (!isAllowed) {
    return (
      <AmbientLayout>
        <div className="mx-auto max-w-md rounded-3xl border border-neutral-200 bg-white p-8 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
          <IconShieldOff className="mx-auto mb-3 h-10 w-10 text-rose-500" />
          <h1 className="text-lg font-bold text-neutral-900 dark:text-white">
            Akses Dibatasi
          </h1>
          <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
            Halaman Riwayat Tutup Kasir hanya tersedia untuk pengguna dengan peran Admin atau Finance.
          </p>
          <Button
            variant="primary"
            className="mt-5"
            onClick={() => router.push('/dashboard')}
          >
            Kembali ke Dashboard
          </Button>
        </div>
      </AmbientLayout>
    );
  }

  const listError =
    listRes?.error?.message ||
    (isErrorList ? 'Gagal memuat riwayat tutup kasir.' : null);
  const isRefreshing = isFetchingList || isFetchingSummary;

  const quickFilterOptions: {
    id: string;
    label: string;
    isActive: boolean;
    onClick: () => void;
  }[] = [
    {
      id: 'all',
      label: 'Semua',
      isActive:
        filters.status === 'all' &&
        filters.closeReason === 'all' &&
        filters.discrepancy === 'all',
      onClick: () =>
        setFilters((prev) => ({
          ...prev,
          status: 'all',
          closeReason: 'all',
          discrepancy: 'all',
        })),
    },
    {
      id: 'any_diff',
      label: 'Ada Selisih',
      isActive:
        filters.status === 'all' &&
        filters.closeReason === 'all' &&
        filters.discrepancy === 'any_diff',
      onClick: () =>
        setFilters((prev) => ({
          ...prev,
          status: 'all',
          closeReason: 'all',
          discrepancy: 'any_diff',
        })),
    },
    {
      id: 'short',
      label: 'Kurang',
      isActive:
        filters.status === 'all' &&
        filters.closeReason === 'all' &&
        filters.discrepancy === 'short',
      onClick: () =>
        setFilters((prev) => ({
          ...prev,
          status: 'all',
          closeReason: 'all',
          discrepancy: 'short',
        })),
    },
    {
      id: 'open',
      label: 'Aktif',
      isActive:
        filters.status === 'OPEN' &&
        filters.closeReason === 'all' &&
        filters.discrepancy === 'all',
      onClick: () =>
        setFilters((prev) => ({
          ...prev,
          status: 'OPEN',
          closeReason: 'all',
          discrepancy: 'all',
        })),
    },
    {
      id: 'auto_expired',
      label: 'Auto >24j',
      isActive:
        filters.status === 'all' &&
        filters.closeReason === 'AUTO_EXPIRED' &&
        filters.discrepancy === 'all',
      onClick: () =>
        setFilters((prev) => ({
          ...prev,
          status: 'all',
          closeReason: 'AUTO_EXPIRED',
          discrepancy: 'all',
        })),
    },
  ];

  return (
    <ErrorBoundary>
      <div className="print:hidden">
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
            <div className="mb-3 lg:mb-6">
              <div className="flex flex-row items-center justify-between gap-2 lg:gap-4">
                <div className="animate-fade-in-up flex min-w-0 items-center gap-2 lg:gap-4">
                  <Link
                    href="/profile"
                    aria-label="Kembali ke menu akun"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-700 transition-colors hover:bg-neutral-50 active:scale-[0.98] md:hidden dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <IconChevronLeft size={20} stroke={1.75} aria-hidden="true" />
                  </Link>
                  <IconHistory
                    className="text-brand-500 hidden h-6 w-6 shrink-0 md:block lg:h-8 lg:w-8"
                    stroke={1.5}
                  />
                  <div className="min-w-0">
                    <h1 className="truncate text-lg font-extrabold tracking-tight text-neutral-900 sm:text-xl lg:text-3xl dark:text-white">
                      Riwayat Tutup Kasir
                    </h1>
                    <p className="mt-0.5 hidden text-xs font-medium text-neutral-500 md:block lg:mt-1 lg:text-base dark:text-neutral-400">
                      Laporan Z-Report, selisih kas laci, dan rekonsiliasi shift lintas outlet.
                    </p>
                  </div>
                </div>
                <div className="animate-fade-in-up flex shrink-0 items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleRefresh}
                    disabled={isRefreshing}
                    aria-label="Muat ulang data"
                    title="Muat ulang data"
                    className="h-10 w-10 !min-h-0 rounded-xl !p-0 sm:w-auto sm:!px-3.5"
                    leftIcon={
                      <IconRefresh
                        size={17}
                        className={isRefreshing ? 'animate-spin' : ''}
                      />
                    }
                  >
                    <span className="hidden sm:inline">Refresh</span>
                  </Button>
                  <FilterButton
                    onClick={handleOpenFilter}
                    activeCount={activeFilters.length}
                    className="!mt-0 !mr-0"
                  />
                </div>
              </div>

              {activeFilters.length > 0 && (
                <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 whitespace-nowrap sm:mt-3 sm:flex-wrap sm:overflow-visible sm:whitespace-normal">
                  {activeFilters.map((badge) => (
                    <div
                      key={badge.id}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-neutral-200/60 bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700 shadow-sm dark:border-neutral-700/60 dark:bg-neutral-800 dark:text-neutral-300"
                    >
                      {badge.label}
                      {badge.onRemove && (
                        <button
                          type="button"
                          onClick={badge.onRemove}
                          aria-label={`Hapus filter ${badge.label}`}
                          className="text-neutral-400 transition-colors hover:text-neutral-600 dark:hover:text-neutral-200"
                        >
                          <IconX size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <ShiftSummaryCards
              summary={summaryRes?.data}
              isLoading={isLoadingSummary}
            />

            {/* Quick filter pills (mobile only, 1-tap) */}
            <div
              role="group"
              aria-label="Filter cepat riwayat shift"
              className="no-scrollbar mb-3 flex items-center gap-1.5 overflow-x-auto pb-0.5 whitespace-nowrap md:hidden"
            >
              {quickFilterOptions.map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={pill.isActive}
                  onClick={pill.onClick}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors active:scale-[0.97] ${
                    pill.isActive
                      ? 'border-brand-500 bg-brand-500 text-white shadow-sm'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {summaryRes?.error && (
              <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                Ringkasan KPI belum dapat dimuat: {summaryRes.error.message}
              </div>
            )}

            {listError ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-center dark:border-rose-900/50 dark:bg-rose-950/30">
                <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
                  {listError}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    refetchList();
                    refetchSummary();
                  }}
                  className="text-brand-600 dark:text-brand-400 mt-3 text-xs font-semibold hover:underline"
                >
                  Coba Lagi
                </button>
              </div>
            ) : (
              <>
                <ShiftDesktopTable
                  data={listRes?.data || []}
                  isLoading={isLoadingList}
                  onRowClick={handleRowClick}
                  page={page}
                  setPage={setPage}
                  total={listRes?.total || 0}
                  limit={LIMIT}
                />
                <ShiftMobileList
                  data={listRes?.data || []}
                  isLoading={isLoadingList}
                  onRowClick={handleRowClick}
                  page={page}
                  setPage={setPage}
                  total={listRes?.total || 0}
                  limit={LIMIT}
                />
              </>
            )}

            <ShiftFilterPanel
              isOpen={isFilterOpen}
              onClose={() => setIsFilterOpen(false)}
              gudangList={gudangList}
              kasirList={kasirList}
              tempFilters={tempFilters}
              setTempFilters={setTempFilters}
              onApply={handleApplyFilter}
              onReset={handleResetFilter}
            />
          </PullToRefresh>
        </AmbientLayout>
      </div>

      <ShiftDetailSlideOver
        shiftId={selectedShiftId}
        isOpen={!!selectedShiftId}
        onClose={handleCloseDetail}
        onOpenTransaction={handleOpenTransaction}
      />

      <TransactionModal
        isOpen={isTransactionModalOpen}
        onClose={() => setIsTransactionModalOpen(false)}
        transactionId={selectedTransactionId}
        transactionType="penjualan"
      />
    </ErrorBoundary>
  );
}
