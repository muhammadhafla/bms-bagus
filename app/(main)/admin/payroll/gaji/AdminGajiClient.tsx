'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  mutasiApi,
  gajiApi,
  type PayrollBalanceFilter,
  type PayrollBalanceSort,
  type PayrollBalanceItem,
} from '@/lib/api/payroll';
import {
  Card,
  Button,
  ModernPagination,
  Modal,
  MonthPicker,
  PageLoadingSpinner,
} from '@/components/ui';
import { RoleGuard } from '@/components/role';
import { useAuthStore } from '@/lib/auth';
import { useRealtimeQuery } from '@/lib/hooks/useRealtimeQuery';
import { queryKeys } from '@/lib/queryKeys';
import { formatDateForInputWIB } from '@/lib/utils';
import {
  IconReport,
  IconWallet,
  IconReceipt,
  IconSearch,
  IconChevronRight,
  IconX,
  IconLock,
  IconAlertTriangle,
  IconClock,
  IconRefresh,
  IconArrowsSort,
} from '@tabler/icons-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { toast } from 'sonner';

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

const SORT_OPTIONS: Array<{ value: PayrollBalanceSort; label: string }> = [
  { value: 'nama_asc', label: 'Nama (A–Z)' },
  { value: 'nama_desc', label: 'Nama (Z–A)' },
  { value: 'saldo_desc', label: 'Dompet Terbesar' },
  { value: 'saldo_asc', label: 'Kasbon Terbesar' },
];

function isAllowedAvatarUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.supabase.co') &&
      parsed.pathname.startsWith('/storage/')
    );
  } catch {
    return false;
  }
}

function EmployeeAvatar({ nama, avatarUrl }: { nama: string; avatarUrl: string | null }) {
  const [imgError, setImgError] = useState(false);
  const initial = (nama || '?').trim().charAt(0).toUpperCase() || '?';
  const canRenderImage = !imgError && isAllowedAvatarUrl(avatarUrl);

  return (
    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-brand-100/50 bg-brand-50 text-sm font-bold text-brand-600 dark:border-brand-800/50 dark:bg-brand-900/30 dark:text-brand-400">
      {canRenderImage ? (
        <Image
          src={avatarUrl}
          alt={nama || 'Karyawan'}
          fill
          sizes="44px"
          className="object-cover"
          onError={() => setImgError(true)}
        />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </div>
  );
}

function FinanceAccessDenied() {
  return (
    <div className="animate-fade-in-up flex min-h-[50vh] flex-col items-center justify-center p-12 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400">
        <IconLock className="h-8 w-8" />
      </div>
      <h2 className="mb-2 text-xl font-bold text-neutral-900 dark:text-white">Akses Ditolak</h2>
      <p className="max-w-md text-neutral-500 dark:text-neutral-400">
        Halaman Dashboard Keuangan hanya dapat diakses oleh Administrator atau Keuangan (Finance).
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

  const currentPeriodeWib = useMemo(() => formatDateForInputWIB(new Date()).slice(0, 7), []);

  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [selectedPeriode, setSelectedPeriode] = useState(() => {
    const todayWib = formatDateForInputWIB(new Date());
    const [yearStr, monthStr, dayStr] = todayWib.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);
    if (day <= 10) {
      const prev = new Date(year, month - 2, 1);
      return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
    }
    return `${yearStr}-${monthStr}`;
  });

  const {
    data: balancesData,
    isLoading,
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
      return res;
    },
    onSuccess: async () => {
      toast.success(`Gaji dan EWA untuk periode ${selectedPeriode} berhasil diproses!`);
      setIsConfirmOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminBalances }),
        queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminSaldo }),
        queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasi }),
        queryClient.invalidateQueries({ queryKey: queryKeys.payroll.adminMutasiMonth }),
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

  const isOngoingOrFuturePeriode = selectedPeriode >= currentPeriodeWib;
  const hasActiveFilterOrSearch = Boolean(urlSearch) || filter !== 'default';

  const handleToggleKpiFilter = (target: 'dompet' | 'kasbon') => {
    updateParams({ filter: filter === target ? null : target });
  };

  const handleResetFilters = () => {
    setSearchInput('');
    updateParams({ search: null, filter: null, sort: null });
  };

  return (
    <PullToRefresh
      onRefresh={async () => {
        await refetch();
      }}
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-3 pt-1 pb-20 md:px-6 md:pt-4 md:pb-20">
        {/* Header */}
        <div className="mb-1 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-neutral-900 md:text-3xl dark:text-white">
              Dashboard Keuangan
            </h1>
            <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
              Pantau saldo hak gaji dan kasbon seluruh karyawan.
            </p>
          </div>
          <Button
            variant="primary"
            className="w-full shadow-sm shadow-brand-500/20 sm:w-auto"
            leftIcon={<IconReport size={18} />}
            onClick={() => setIsConfirmOpen(true)}
            disabled={prosesGajiMutation.isPending}
          >
            {prosesGajiMutation.isPending ? 'Memproses...' : 'Tutup Buku Gaji'}
          </Button>
        </div>

        {/* Interactive Global KPI Widgets */}
        <div className="mt-1 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleToggleKpiFilter('dompet')}
            aria-pressed={filter === 'dompet'}
            className={`group relative overflow-hidden rounded-2xl border bg-white p-3 text-left shadow-sm transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.99] md:p-4 dark:bg-neutral-900 ${
              filter === 'dompet'
                ? 'border-emerald-500 ring-2 ring-emerald-500/20 dark:border-emerald-500'
                : 'border-neutral-100 hover:border-emerald-200 dark:border-neutral-800 dark:hover:border-emerald-800'
            }`}
          >
            <div className="pointer-events-none absolute -right-4 -bottom-4 opacity-[0.04] dark:opacity-5">
              <IconWallet className="h-24 w-24" />
            </div>
            <div className="relative flex flex-col gap-1.5 md:gap-2.5">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600 md:p-2 dark:bg-emerald-900/30 dark:text-emerald-400">
                  <IconWallet className="h-4 w-4 md:h-5 md:w-5" />
                </div>
                <p className="text-[11px] font-bold tracking-wider text-neutral-600 uppercase dark:text-neutral-300">
                  Total Dompet
                </p>
              </div>
              {isLoading ? (
                <div className="h-7 w-32 animate-pulse rounded-lg bg-neutral-100 md:h-8 dark:bg-neutral-800" />
              ) : (
                <h3 className="text-base leading-tight font-black text-neutral-900 tabular-nums sm:text-xl md:text-2xl dark:text-white">
                  Rp {globalTotalDompet.toLocaleString('id-ID')}
                </h3>
              )}
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Total seluruh karyawan aktif &amp; ber-saldo
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleToggleKpiFilter('kasbon')}
            aria-pressed={filter === 'kasbon'}
            className={`group relative overflow-hidden rounded-2xl border bg-white p-3 text-left shadow-sm transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.99] md:p-4 dark:bg-neutral-900 ${
              filter === 'kasbon'
                ? 'border-rose-500 ring-2 ring-rose-500/20 dark:border-rose-500'
                : 'border-neutral-100 hover:border-rose-200 dark:border-neutral-800 dark:hover:border-rose-800'
            }`}
          >
            <div className="pointer-events-none absolute -right-4 -bottom-4 opacity-[0.04] dark:opacity-5">
              <IconReceipt className="h-24 w-24" />
            </div>
            <div className="relative flex flex-col gap-1.5 md:gap-2.5">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-rose-50 p-1.5 text-rose-600 md:p-2 dark:bg-rose-900/30 dark:text-rose-400">
                  <IconReceipt className="h-4 w-4 md:h-5 md:w-5" />
                </div>
                <p className="text-[11px] font-bold tracking-wider text-neutral-600 uppercase dark:text-neutral-300">
                  Total Kasbon
                </p>
              </div>
              {isLoading ? (
                <div className="h-7 w-32 animate-pulse rounded-lg bg-neutral-100 md:h-8 dark:bg-neutral-800" />
              ) : (
                <h3 className="text-base leading-tight font-black text-neutral-900 tabular-nums sm:text-xl md:text-2xl dark:text-white">
                  Rp {globalTotalKasbon.toLocaleString('id-ID')}
                </h3>
              )}
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Total seluruh karyawan aktif &amp; ber-saldo
              </p>
            </div>
          </button>
        </div>

        {/* Pending Approval Banner */}
        {!isLoading && globalPendingCount > 0 && filter !== 'pending' && (
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 sm:flex-row sm:items-center dark:border-amber-800/60 dark:bg-amber-950/30">
            <div className="flex items-center gap-2.5 text-sm text-amber-900 dark:text-amber-200">
              <IconClock className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Terdapat <strong className="font-bold">{globalPendingCount}</strong> pengajuan
                penarikan/kasbon yang menunggu persetujuan.
              </span>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => updateParams({ filter: 'pending' })}
              className="shrink-0 border-amber-300 bg-white text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-200 dark:hover:bg-amber-900/60"
            >
              Lihat Pengajuan Pending
            </Button>
          </div>
        )}

        {/* Search & Sort Controls */}
        <div className="mt-1 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <label htmlFor="dashboard-keuangan-search" className="sr-only">
              Cari nama karyawan
            </label>
            <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-neutral-400" />
            <input
              id="dashboard-keuangan-search"
              type="text"
              aria-label="Cari nama karyawan"
              placeholder="Cari nama karyawan..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-11 w-full rounded-xl border border-neutral-200 bg-neutral-50 pr-10 pl-11 text-sm transition-all outline-none placeholder:text-neutral-400 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:focus:bg-neutral-900"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => {
                  setSearchInput('');
                  if (urlSearch) updateParams({ search: null });
                }}
                className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
              >
                <IconX className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 sm:w-52">
            <label htmlFor="dashboard-keuangan-sort" className="sr-only">
              Urutkan daftar karyawan
            </label>
            <div className="relative w-full">
              <IconArrowsSort className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <select
                id="dashboard-keuangan-sort"
                aria-label="Urutkan daftar karyawan"
                value={sort}
                onChange={(e) =>
                  updateParams({
                    sort: e.target.value === 'nama_asc' ? null : e.target.value,
                  })
                }
                className="h-11 w-full cursor-pointer rounded-xl border border-neutral-200 bg-neutral-50 pr-3 pl-9 text-sm font-medium text-neutral-700 transition-all outline-none focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-200 dark:focus:bg-neutral-900"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Quick Filter Chips */}
        <div
          role="group"
          aria-label="Filter status saldo karyawan"
          className="no-scrollbar mb-1 flex items-center gap-2 overflow-x-auto pb-1"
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

        {/* Employee Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="flex h-[74px] items-center justify-between gap-3 rounded-2xl border border-neutral-100 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 animate-pulse rounded-full bg-neutral-100 dark:bg-neutral-800" />
                  <div className="space-y-2">
                    <div className="h-3.5 w-28 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                    <div className="h-2.5 w-16 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                  </div>
                </div>
                <div className="space-y-1.5 text-right">
                  <div className="ml-auto h-2.5 w-10 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                  <div className="h-4 w-20 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <Card className="rounded-2xl border border-rose-200 bg-rose-50/70 p-8 text-center dark:border-rose-900/60 dark:bg-rose-950/30">
            <IconAlertTriangle className="mx-auto mb-3 h-10 w-10 text-rose-500" />
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
              Gagal memuat data Dashboard Keuangan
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
              onClick={() => refetch()}
              className="mt-4"
            >
              Coba Lagi
            </Button>
          </Card>
        ) : list.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-200 bg-neutral-50 py-14 text-center text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/50">
            <IconReport className="mx-auto mb-3 h-12 w-12 text-neutral-300 dark:text-neutral-700" />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              Tidak ada data karyawan ditemukan.
            </p>
            {hasActiveFilterOrSearch && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleResetFilters}
                className="mt-4"
              >
                Reset Filter
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {list.map((item) => {
              const isDebt = item.total_saldo < 0;
              const isCredit = item.total_saldo > 0;

              return (
                <Link
                  key={item.id}
                  href={`/admin/payroll/gaji/${item.id}`}
                  className="group flex items-center justify-between gap-3 rounded-2xl border border-neutral-100 bg-white p-3 transition-all duration-200 hover:border-brand-300 hover:shadow-lg hover:shadow-brand-500/5 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.99] dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-brand-700"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <EmployeeAvatar nama={item.nama} avatarUrl={item.avatar_url} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate text-sm font-bold text-neutral-900 transition-colors group-hover:text-brand-600 dark:text-white dark:group-hover:text-brand-400">
                          {item.nama}
                        </h3>
                        {item.status_karyawan !== 'aktif' && (
                          <span className="shrink-0 rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                            Nonaktif
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                          {item.jabatan || 'Staff'}
                        </p>
                        {item.pending_count > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                            <IconClock className="h-3 w-3" />
                            {item.pending_count} pending
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 border-l border-neutral-100 pl-2.5 dark:border-neutral-800">
                    <div className="flex flex-col items-end">
                      <p className="mb-0.5 text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                        {isDebt ? 'Kasbon' : 'Dompet'}
                      </p>
                      <p
                        className={`text-sm font-black tabular-nums ${
                          isDebt
                            ? 'text-rose-600 dark:text-rose-400'
                            : isCredit
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {isDebt ? '-' : ''}Rp {Math.abs(item.total_saldo).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <IconChevronRight
                      className="h-4 w-4 text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-500 dark:text-neutral-500"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <ModernPagination
            page={page}
            totalPages={totalPages}
            total={totalItems}
            limit={LIMIT}
            onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
          />
        )}
      </div>

      <Modal
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        title="Tutup Buku Gaji"
        size="md"
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button
              variant="subtle"
              size="sm"
              type="button"
              onClick={() => setIsConfirmOpen(false)}
              disabled={prosesGajiMutation.isPending}
              className="whitespace-nowrap"
            >
              Batal
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="button"
              onClick={() => prosesGajiMutation.mutate(selectedPeriode)}
              disabled={prosesGajiMutation.isPending || !selectedPeriode}
              className="whitespace-nowrap"
            >
              {prosesGajiMutation.isPending ? 'Memproses...' : 'Ya, Proses Gaji'}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 py-2">
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Pilih periode bulan yang ingin diproses dan ditutup buku. Tindakan ini akan
            mengkalkulasi kehadiran, lembur, serta potongan libur, lalu memasukkan hak Gaji Bulanan
            ke saldo dompet karyawan.
          </p>
          {isOngoingOrFuturePeriode && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Periode <strong>{selectedPeriode}</strong> adalah bulan berjalan atau mendatang.
                Memproses tutup buku sebelum akhir bulan akan langsung mengkreditkan gaji bulanan
                karyawan (slip yang sudah berstatus dibayar tetap tidak akan ditimpa).
              </span>
            </div>
          )}
          <MonthPicker
            label="Pilih Periode Bulan"
            value={selectedPeriode}
            onChange={(val) => setSelectedPeriode(val)}
          />
        </div>
      </Modal>
    </PullToRefresh>
  );
}

export default function AdminGajiDashboard() {
  const initialized = useAuthStore((state) => state.initialized);

  if (!initialized) {
    return <PageLoadingSpinner message="Memeriksa hak akses..." />;
  }

  return (
    <RoleGuard
      roles={['admin', 'finance']}
      loadingFallback={<PageLoadingSpinner message="Memeriksa hak akses..." />}
      fallback={<FinanceAccessDenied />}
    >
      <AdminGajiContent />
    </RoleGuard>
  );
}
