'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  IconArrowRight,
  IconArrowsSort,
  IconClock,
  IconLoader2,
  IconLock,
  IconRefresh,
  IconReport,
  IconRotateClockwise,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Button,
  PageLoadingSpinner,
  SelectInput,
  getButtonClassName,
} from '@/components/ui';
import type { SelectOption } from '@/components/ui/SelectInput';
import { RoleGuard } from '@/components/role';
import {
  gajiApi,
  mutasiApi,
  type PayrollBalanceFilter,
  type PayrollBalanceItem,
  type PayrollBalanceSort,
} from '@/lib/api/payroll';
import { useAuthStore } from '@/lib/auth';
import { useRealtimeQuery } from '@/lib/hooks/useRealtimeQuery';
import { queryKeys } from '@/lib/queryKeys';
import { formatDateForInputWIB } from '@/lib/utils';
import {
  formatPeriodeLabel,
  getDefaultTutupBukuPeriode,
  getPreviousPeriodeWib,
} from './_components/payrollHelpers';
import { PayrollSummaryCards } from './_components/PayrollSummaryCards';
import { PayrollBalanceList } from './_components/PayrollBalanceList';
import { TutupBukuModal } from './_components/TutupBukuModal';

const PullToRefresh = dynamic(() => import('react-simple-pull-to-refresh'), { ssr: false });

const LIMIT = 20;

const VALID_FILTERS: PayrollBalanceFilter[] = [
  'default',
  'dompet',
  'kasbon',
  'pending',
  'nonaktif',
  'all',
];

const VALID_SORTS: PayrollBalanceSort[] = [
  'nama_asc',
  'nama_desc',
  'saldo_desc',
  'saldo_asc',
];

const FILTER_OPTIONS: Array<{ value: PayrollBalanceFilter; label: string }> = [
  { value: 'default', label: 'Aktif & Ber-saldo' },
  { value: 'dompet', label: 'Ada Dompet' },
  { value: 'kasbon', label: 'Ada Kasbon' },
  { value: 'pending', label: 'Perlu Persetujuan' },
  { value: 'nonaktif', label: 'Nonaktif Ber-saldo' },
  { value: 'all', label: 'Semua' },
];

const SORT_OPTIONS: SelectOption[] = [
  { value: 'nama_asc', label: 'Nama (A–Z)' },
  { value: 'nama_desc', label: 'Nama (Z–A)' },
  { value: 'saldo_desc', label: 'Dompet Terbesar' },
  { value: 'saldo_asc', label: 'Kasbon Terbesar' },
];

function FinanceAccessDenied() {
  return (
    <div className="animate-fade-in-up flex min-h-[50vh] flex-col items-center justify-center p-12 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400">
        <IconLock className="h-8 w-8" aria-hidden="true" />
      </div>
      <h2 className="mb-2 text-xl font-bold text-neutral-900 dark:text-white">Akses Ditolak</h2>
      <p className="max-w-md text-neutral-500 dark:text-neutral-400">
        Halaman Penggajian &amp; Saldo hanya dapat diakses oleh Administrator atau Keuangan
        (Finance).
      </p>
    </div>
  );
}

function AdminGajiContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const rawPage = Number(searchParams.get('page')) || 1;
  const page = rawPage > 0 ? rawPage : 1;
  const urlSearch = searchParams.get('search') || '';
  const rawFilter = searchParams.get('filter') as PayrollBalanceFilter | null;
  const filter: PayrollBalanceFilter =
    rawFilter && VALID_FILTERS.includes(rawFilter) ? rawFilter : 'default';
  const rawSort = searchParams.get('sort') as PayrollBalanceSort | null;
  const sort: PayrollBalanceSort =
    rawSort && VALID_SORTS.includes(rawSort) ? rawSort : 'nama_asc';

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  if (urlSearch !== prevUrlSearch) {
    setPrevUrlSearch(urlSearch);
    setSearchInput(urlSearch);
  }

  const updateParams = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      Object.entries(updates).forEach(([key, val]) => {
        if (val === null || val === '') {
          params.delete(key);
        } else {
          params.set(key, val);
        }
      });
      if (!('page' in updates)) {
        params.set('page', '1');
      }
      const qs = params.toString();
      router.replace(`${pathname}${qs ? `?${qs}` : ''}`, { scroll: false });
    },
    [searchParams, router, pathname],
  );

  // Debounce search input -> sync to URL
  useEffect(() => {
    const timer = setTimeout(() => {
      const normalized = searchInput.trim();
      if (normalized !== urlSearch) {
        updateParams({ search: normalized || null });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, urlSearch, updateParams]);

  const todayWib = useMemo(() => formatDateForInputWIB(new Date()), []);
  const currentPeriodeWib = useMemo(() => todayWib.slice(0, 7), [todayWib]);
  const closedPeriode = useMemo(() => getPreviousPeriodeWib(todayWib), [todayWib]);
  const defaultPeriode = useMemo(() => getDefaultTutupBukuPeriode(todayWib), [todayWib]);

  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [selectedPeriode, setSelectedPeriode] = useState(defaultPeriode);

  const {
    data: balancesData,
    isLoading,
    isFetching,
    isPlaceholderData,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: [...queryKeys.payroll.adminBalances, { page, search: urlSearch, filter, sort }],
    queryFn: () =>
      mutasiApi.getAllBalances({
        page,
        limit: LIMIT,
        search: urlSearch,
        filter,
        sort,
      }),
    placeholderData: keepPreviousData,
  });

  const {
    data: slipStats,
    isLoading: isLoadingSlipStats,
    refetch: refetchSlipStats,
  } = useQuery({
    queryKey: queryKeys.payroll.adminSlipStats(closedPeriode),
    queryFn: () => gajiApi.getPeriodeSlipStats(closedPeriode),
    staleTime: 60_000,
  });

  useRealtimeQuery({
    table: 'payroll_mutasi',
    queryKeys: [
      queryKeys.payroll.adminBalances,
      queryKeys.payroll.adminSaldo,
      queryKeys.payroll.adminMutasi,
    ],
  });

  const prosesGajiMutation = useMutation({
    mutationFn: async (periode: string) => {
      const res = await gajiApi.prosesKalkulasi(periode);
      if (res.error) throw new Error(res.error.message);
      return { periode };
    },
    onSuccess: async ({ periode }) => {
      toast.success(`Gaji dan EWA untuk periode ${formatPeriodeLabel(periode)} berhasil diproses!`);
      setIsConfirmOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminBalances }),
        queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminSaldo }),
        queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasi }),
        queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasiMonth }),
        queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminSlipStats(closedPeriode) }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.payroll.adminTutupBukuPreview(periode),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.payroll.all }),
      ]);
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Gagal memproses gaji';
      toast.error(message);
    },
  });

  const list: PayrollBalanceItem[] = balancesData?.data || [];
  const totalItems = balancesData?.total || 0;
  const totalPages = Math.ceil(totalItems / LIMIT) || 1;
  const globalTotalDompet = balancesData?.globalTotalDompet ?? 0;
  const globalTotalKasbon = balancesData?.globalTotalKasbon ?? 0;
  const globalPendingCount = balancesData?.globalPendingCount ?? 0;

  const hasActiveFilterOrSearch = Boolean(urlSearch) || filter !== 'default';
  const hasAnyFilterSearchOrSort = hasActiveFilterOrSearch || sort !== 'nama_asc';
  const activeSortLabel = SORT_OPTIONS.find((opt) => opt.value === sort)?.label || 'Nama (A–Z)';

  const handleToggleKpiFilter = (target: 'dompet' | 'kasbon') => {
    if (filter === target) {
      updateParams({ filter: null, sort: null });
    } else {
      updateParams({
        filter: target,
        sort: target === 'dompet' ? 'saldo_desc' : 'saldo_asc',
      });
    }
  };

  const handleResetFilters = () => {
    setSearchInput('');
    updateParams({ search: null, filter: null, sort: null });
  };

  const handleRefreshAll = async () => {
    await Promise.all([refetch(), refetchSlipStats()]);
  };

  const handleOpenTutupBukuForPeriode = (periode: string) => {
    setSelectedPeriode(periode);
    setIsConfirmOpen(true);
  };

  return (
    <AmbientLayout>
      <PullToRefresh onRefresh={handleRefreshAll}>
        <div className="flex w-full flex-col gap-3 px-2 pt-1 pb-20 md:px-4 md:pt-4 lg:px-8">
          {/* Header */}
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-2xl font-black tracking-tight text-neutral-900 md:text-3xl dark:text-white">
                Penggajian &amp; Saldo
              </h1>
              <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                Kelola saldo dompet, kasbon, dan tutup buku gaji karyawan.
              </p>
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              <Button
                variant="secondary"
                type="button"
                aria-label="Muat ulang data"
                title="Muat ulang data"
                onClick={handleRefreshAll}
                disabled={isFetching && !isLoading}
                className="h-11 w-11 shrink-0 px-0 sm:w-auto sm:px-3.5"
              >
                <IconRefresh
                  size={18}
                  stroke={1.75}
                  className={isFetching && !isLoading ? 'animate-spin' : ''}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Refresh</span>
              </Button>

              <Button
                variant="primary"
                type="button"
                loading={prosesGajiMutation.isPending}
                className="h-11 flex-1 shadow-sm shadow-brand-500/20 sm:flex-none"
                leftIcon={<IconReport size={18} stroke={1.75} aria-hidden="true" />}
                onClick={() => handleOpenTutupBukuForPeriode(defaultPeriode)}
                disabled={prosesGajiMutation.isPending}
              >
                {prosesGajiMutation.isPending ? 'Memproses...' : 'Tutup Buku Gaji'}
              </Button>
            </div>
          </div>

          {/* Summary KPI Cards + Slip Status Strip */}
          <PayrollSummaryCards
            globalTotalDompet={globalTotalDompet}
            globalTotalKasbon={globalTotalKasbon}
            globalPendingCount={globalPendingCount}
            activeFilter={filter}
            isLoading={isLoading}
            slipStats={slipStats}
            isLoadingSlipStats={isLoadingSlipStats}
            closedPeriode={closedPeriode}
            onToggleKpiFilter={handleToggleKpiFilter}
            onOpenTutupBukuForPeriode={handleOpenTutupBukuForPeriode}
          />

          {/* Pending Approval Banner (Dual Action) */}
          {!isLoading && globalPendingCount > 0 && filter !== 'pending' && (
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/85 px-4 py-3 sm:flex-row sm:items-center dark:border-amber-800/60 dark:bg-amber-950/30">
              <div className="flex items-center gap-2.5 text-sm text-amber-900 dark:text-amber-200">
                <IconClock
                  className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                <span>
                  Terdapat <strong className="font-bold tabular-nums">{globalPendingCount}</strong>{' '}
                  pengajuan penarikan/kasbon yang menunggu persetujuan.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                <Button
                  size="sm"
                  variant="secondary"
                  type="button"
                  onClick={() => updateParams({ filter: 'pending' })}
                  className="border-amber-300 bg-white text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-200 dark:hover:bg-amber-900/60"
                >
                  Saring di sini
                </Button>
                <Link
                  href="/admin/payroll/kasbon?status=pending"
                  className={getButtonClassName({
                    variant: 'warning',
                    size: 'sm',
                    className:
                      'border-amber-400 bg-amber-100/90 text-amber-900 hover:bg-amber-200/80 dark:border-amber-600 dark:bg-amber-900/70 dark:text-amber-100',
                  })}
                >
                  <span>Approval Kasbon</span>
                  <IconArrowRight size={15} stroke={2} aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}

          {/* Search & Sort Controls */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <label htmlFor="penggajian-saldo-search" className="sr-only">
                Cari nama karyawan
              </label>
              <IconSearch
                className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-neutral-400"
                aria-hidden="true"
              />
              <input
                id="penggajian-saldo-search"
                type="text"
                aria-label="Cari nama karyawan"
                placeholder="Cari nama karyawan..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="h-11 w-full rounded-xl border border-neutral-200 bg-white pr-11 pl-11 text-sm transition-all outline-none placeholder:text-neutral-400 focus-visible:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => {
                    setSearchInput('');
                    if (urlSearch) updateParams({ search: null });
                  }}
                  className="absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                >
                  <IconX className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 sm:w-auto">
              <div className="min-w-0 flex-1 sm:w-52 sm:flex-none">
                <SelectInput
                  ariaLabel="Urutkan daftar karyawan"
                  value={sort}
                  options={SORT_OPTIONS}
                  searchable={false}
                  onChange={(val) =>
                    updateParams({
                      sort: !val || val === 'nama_asc' ? null : val,
                    })
                  }
                  triggerClassName="h-11 min-h-[44px] rounded-xl border border-neutral-200 bg-white text-sm font-medium dark:border-neutral-800 dark:bg-neutral-900"
                />
              </div>

              {hasAnyFilterSearchOrSort && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                  leftIcon={<IconRotateClockwise size={16} aria-hidden="true" />}
                  className="h-11 shrink-0 whitespace-nowrap text-neutral-600 dark:text-neutral-300"
                >
                  Reset
                </Button>
              )}
            </div>
          </div>

          {/* Quick Filter Chips */}
          <div
            role="group"
            aria-label="Filter status saldo karyawan"
            className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5"
          >
            {FILTER_OPTIONS.map((opt) => {
              const isActive = filter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() =>
                    updateParams({
                      filter: opt.value === 'default' ? null : opt.value,
                    })
                  }
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] ${
                    isActive
                      ? 'border-brand-600 bg-brand-600 text-white shadow-xs dark:border-brand-500 dark:bg-brand-500'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                  }`}
                >
                  <span>{opt.label}</span>
                  {opt.value === 'pending' && globalPendingCount > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold tabular-nums ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                      }`}
                    >
                      {globalPendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Result Count Status Bar (aria-live) */}
          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-neutral-500 dark:text-neutral-400"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {isLoading ? (
                <span>Memuat data karyawan...</span>
              ) : (
                <>
                  <span>
                    Menampilkan <strong className="font-semibold text-neutral-700 tabular-nums dark:text-neutral-200">{list.length}</strong> dari{' '}
                    <strong className="font-semibold text-neutral-700 tabular-nums dark:text-neutral-200">{totalItems}</strong> karyawan
                  </span>
                  <span aria-hidden="true">•</span>
                  <span className="inline-flex items-center gap-1">
                    <IconArrowsSort className="h-3.5 w-3.5" aria-hidden="true" />
                    {activeSortLabel}
                  </span>
                </>
              )}
            </div>
            {isFetching && !isLoading && (
              <span className="inline-flex items-center gap-1.5 font-medium text-brand-600 dark:text-brand-400">
                <IconLoader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Memperbarui...
              </span>
            )}
          </div>

          {/* Desktop Table + Mobile Card List */}
          <PayrollBalanceList
            list={list}
            isLoading={isLoading}
            isPlaceholderData={isPlaceholderData}
            isError={isError}
            error={error}
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            limit={LIMIT}
            sort={sort}
            hasActiveFilterOrSearch={hasAnyFilterSearchOrSort}
            onSortChange={(nextSort) =>
              updateParams({ sort: nextSort === 'nama_asc' ? null : nextSort })
            }
            onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
            onRetry={handleRefreshAll}
            onResetFilters={handleResetFilters}
          />
        </div>

        <TutupBukuModal
          isOpen={isConfirmOpen}
          onClose={() => setIsConfirmOpen(false)}
          selectedPeriode={selectedPeriode}
          defaultPeriode={defaultPeriode}
          currentPeriodeWib={currentPeriodeWib}
          onPeriodeChange={setSelectedPeriode}
          onConfirm={(periode) => prosesGajiMutation.mutate(periode)}
          isPending={prosesGajiMutation.isPending}
        />
      </PullToRefresh>
    </AmbientLayout>
  );
}

export default function AdminGajiDashboard() {
  const initialized = useAuthStore((state) => state.initialized);

  if (!initialized) {
    return <PageLoadingSpinner message="Memeriksa hak akses..." />;
  }

  return (
    <RoleGuard
      mode="page"
      roles={['admin', 'finance']}
      loadingFallback={<PageLoadingSpinner message="Memeriksa hak akses..." />}
      fallback={<FinanceAccessDenied />}
    >
      <AdminGajiContent />
    </RoleGuard>
  );
}
