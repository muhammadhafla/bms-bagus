'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconBuildingWarehouse,
  IconChevronRight,
  IconCircleCheck,
  IconClipboardList,
  IconClockExclamation,
  IconFileText,
  IconGitCompare,
  IconMessageCheck,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSend,
  IconSortAscending,
  IconSortDescending,
  IconX,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Badge,
  Button,
  DateRangePicker,
  getButtonClassName,
  ModernPagination,
  MultiSelectInput,
  PageLoadingSpinner,
  SelectInput,
  TextInput,
  INTERACTIVE_LINK_ROW_CLASSES,
  INTERACTIVE_CARD_CLASSES,
  INTERACTIVE_TITLE_CLASSES,
  shouldIgnoreRowActivation,
} from '@/components/ui';
import { InquiryListSkeleton } from '@/components/purchasing/InquiryListSkeleton';
import { RoleGuard } from '@/components/role';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useAuthStore, useIsAdmin, useHasAnyRole } from '@/lib/auth';
import { useSuppliers } from '@/lib/hooks/useSuppliers';
import { inventoryApi } from '@/lib/api/inventory';
import { gudangApi } from '@/lib/api/warehouse';
import { supplierInquiryApi } from '@/lib/api/inquiry';
import { queryKeys } from '@/lib/queryKeys';
import { formatDateWIB } from '@/lib/utils';
import {
  getInquiryAgingMeta,
  getInquiryItemProgress,
  INQUIRY_OVERDUE_WARNING_DAYS,
  INQUIRY_STATUS_META,
} from '@/lib/utils/inquiry';
import type { InquiryStatus, SupplierInquiry } from '@/types/inquiry';

const PAGE_LIMIT = 15;

type StatusFilterValue = InquiryStatus | 'all' | 'partial_converted';

const VALID_STATUS_VALUES = new Set<StatusFilterValue>([
  'all',
  'draft',
  'sent',
  'quoted',
  'partial',
  'converted',
  'cancelled',
  'partial_converted',
]);

const STATUS_OPTIONS: { value: StatusFilterValue; label: string }[] = [
  { value: 'all', label: 'Semua Status' },
  { value: 'draft', label: 'Draft' },
  { value: 'sent', label: 'Terkirim' },
  { value: 'quoted', label: 'Dibalas' },
  { value: 'partial_converted', label: 'Sebagian & Selesai' },
  { value: 'partial', label: 'Sebagian' },
  { value: 'converted', label: 'Selesai' },
  { value: 'cancelled', label: 'Batal' },
];

const WORKFLOW_STEPS = [
  {
    step: '1',
    title: 'Susun daftar barang',
    desc: 'Tarik dari stok menipis atau pilih barang secara manual.',
  },
  {
    step: '2',
    title: 'Kirim ke supplier',
    desc: 'Bagikan permintaan harga via WhatsApp atau ekspor PDF.',
  },
  {
    step: '3',
    title: 'Bandingkan & beli',
    desc: 'Catat penawaran, pilih harga terbaik, lalu konversi ke pembelian.',
  },
];

function parseInitialStatus(raw: string | null): StatusFilterValue {
  if (raw && VALID_STATUS_VALUES.has(raw as StatusFilterValue)) {
    return raw as StatusFilterValue;
  }
  return 'all';
}

function parseInitialPage(raw: string | null): number {
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : 1;
}

function InquiryListContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const isAdmin = useIsAdmin();
  const isFinance = useHasAnyRole(['finance']);
  const userGudangId = useAuthStore((s) => s.profile?.default_gudang_id ?? null);
  const isAdminOrFinance = isAdmin || isFinance;

  const [page, setPage] = useState<number>(() => parseInitialPage(searchParams.get('page')));
  const [search, setSearch] = useState<string>(() => searchParams.get('q') || '');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>(() =>
    searchParams.get('overdue') === '1' ? 'sent' : parseInitialStatus(searchParams.get('status')),
  );
  const [supplierFilter, setSupplierFilter] = useState<string[]>(() => {
    const raw = searchParams.get('suppliers');
    return raw ? raw.split(',').filter(Boolean) : [];
  });
  const [gudangFilter, setGudangFilter] = useState<string>(
    () => searchParams.get('gudang') || 'all',
  );
  const [startDate, setStartDate] = useState<string>(() => searchParams.get('from') || '');
  const [endDate, setEndDate] = useState<string>(() => searchParams.get('to') || '');
  const [overdueOnly, setOverdueOnly] = useState<boolean>(
    () => searchParams.get('overdue') === '1',
  );
  const [sortBy, setSortBy] = useState<'newest' | 'oldest'>(() =>
    searchParams.get('sort') === 'oldest' ? 'oldest' : 'newest',
  );

  const debouncedSearch = useDebouncedValue(search, 250);
  const effectiveGudangId = isAdminOrFinance ? gudangFilter : userGudangId || 'all';

  // Sinkronisasi filter ke URL agar state tetap utuh saat kembali dari detail inquiry
  useEffect(() => {
    const next = new URLSearchParams();
    const trimmedSearch = debouncedSearch.trim();
    if (trimmedSearch) next.set('q', trimmedSearch);
    if (overdueOnly) {
      next.set('overdue', '1');
    } else if (statusFilter !== 'all') {
      next.set('status', statusFilter);
    }
    if (supplierFilter.length > 0) next.set('suppliers', supplierFilter.join(','));
    if (isAdminOrFinance && gudangFilter !== 'all') next.set('gudang', gudangFilter);
    if (startDate) next.set('from', startDate);
    if (endDate) next.set('to', endDate);
    if (sortBy === 'oldest') next.set('sort', 'oldest');
    if (page > 1) next.set('page', String(page));

    const nextStr = next.toString();
    const currStr = searchParams.toString();
    if (nextStr !== currStr) {
      router.replace(nextStr ? `${pathname}?${nextStr}` : pathname, { scroll: false });
    }
  }, [
    debouncedSearch,
    overdueOnly,
    statusFilter,
    supplierFilter,
    gudangFilter,
    isAdminOrFinance,
    startDate,
    endDate,
    sortBy,
    page,
    pathname,
    router,
    searchParams,
  ]);

  const { data: suppliers = [] } = useSuppliers();
  const { data: gudangRes } = useQuery({
    queryKey: queryKeys.warehouse.list,
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
    staleTime: 5 * 60 * 1000,
  });
  const gudangs = useMemo(
    () => (Array.isArray(gudangRes?.data) ? gudangRes.data : []),
    [gudangRes],
  );

  const { data: lowStockCount = 0 } = useQuery({
    queryKey: ['inventory', 'low-stock-count'],
    queryFn: () => inventoryApi.getLowStockCount(),
    staleTime: 60 * 1000,
  });

  const filters = useMemo(() => {
    const resolvedStatuses: InquiryStatus[] | undefined =
      !overdueOnly && statusFilter === 'partial_converted'
        ? ['partial', 'converted']
        : undefined;
    const resolvedStatus: InquiryStatus | 'all' =
      overdueOnly
        ? 'sent'
        : statusFilter === 'partial_converted'
          ? 'all'
          : statusFilter;

    return {
      page,
      limit: PAGE_LIMIT,
      status: resolvedStatus,
      statuses: resolvedStatuses,
      supplierIds: supplierFilter,
      gudangId: effectiveGudangId,
      search: debouncedSearch.trim() || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      overdueOnly,
      overdueDays: overdueOnly ? INQUIRY_OVERDUE_WARNING_DAYS : undefined,
      sortBy,
    };
  }, [
    page,
    statusFilter,
    supplierFilter,
    effectiveGudangId,
    debouncedSearch,
    startDate,
    endDate,
    overdueOnly,
    sortBy,
  ]);

  const {
    data: listResult,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: queryKeys.inquiry.list(filters),
    queryFn: async () => {
      const res = await supplierInquiryApi.list(filters);
      if (res.error) throw new Error(res.error.message || 'Gagal memuat daftar inquiry');
      return res.data || { items: [], total: 0 };
    },
  });

  const { data: counts, isLoading: isCountsLoading } = useQuery({
    queryKey: queryKeys.inquiry.counts(effectiveGudangId),
    queryFn: async () => {
      const res = await supplierInquiryApi.getStatusCounts(effectiveGudangId);
      return (
        res.data || {
          draft: 0,
          sent: 0,
          quoted: 0,
          partial: 0,
          converted: 0,
          cancelled: 0,
          overdue_sent: 0,
        }
      );
    },
  });

  const items: SupplierInquiry[] = listResult?.items || [];
  const total = listResult?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  const hasActiveFilters = useMemo(
    () =>
      search.trim().length > 0 ||
      statusFilter !== 'all' ||
      supplierFilter.length > 0 ||
      (isAdminOrFinance && gudangFilter !== 'all') ||
      Boolean(startDate) ||
      Boolean(endDate) ||
      overdueOnly,
    [
      search,
      statusFilter,
      supplierFilter,
      isAdminOrFinance,
      gudangFilter,
      startDate,
      endDate,
      overdueOnly,
    ],
  );

  const handleResetFilters = useCallback(() => {
    setSearch('');
    setStatusFilter('all');
    setSupplierFilter([]);
    if (isAdminOrFinance) setGudangFilter('all');
    setStartDate('');
    setEndDate('');
    setOverdueOnly(false);
    setSortBy('newest');
    setPage(1);
  }, [isAdminOrFinance]);

  const handleToggleKpi = useCallback((target: StatusFilterValue) => {
    setOverdueOnly(false);
    setStatusFilter((prev) => (prev === target && !overdueOnly ? 'all' : target));
    setPage(1);
  }, [overdueOnly]);

  const handleToggleOverdue = useCallback(() => {
    setOverdueOnly((prev) => {
      const next = !prev;
      setStatusFilter(next ? 'sent' : 'all');
      if (next) setSortBy('oldest');
      return next;
    });
    setPage(1);
  }, []);

  const supplierOptions = useMemo(
    () => [
      { value: '__UMUM__', label: 'Daftar Umum (Tanpa Supplier)' },
      ...suppliers.map((s) => ({ value: s.id, label: s.nama })),
    ],
    [suppliers],
  );

  const gudangOptions = useMemo(
    () => [
      { value: 'all', label: 'Semua Cabang' },
      ...gudangs.map((g) => ({ value: g.id, label: `${g.nama} (${g.kode_gudang})` })),
    ],
    [gudangs],
  );

  const partialCount = counts?.partial ?? 0;
  const convertedCount = counts?.converted ?? 0;
  const overdueSentCount = counts?.overdue_sent ?? 0;

  const kpis = [
    {
      label: 'Draft',
      sublabel: 'Belum dikirim',
      value: counts?.draft ?? 0,
      target: 'draft' as StatusFilterValue,
      icon: IconFileText,
      accent: 'text-neutral-800 dark:text-neutral-100',
      iconColor: 'text-neutral-500 dark:text-neutral-400',
      iconBg: 'bg-neutral-100 dark:bg-neutral-800',
      activeClass:
        'border-neutral-400 bg-neutral-100/80 ring-1 ring-neutral-300 dark:border-neutral-500 dark:bg-neutral-800/70 dark:ring-neutral-600',
    },
    {
      label: 'Terkirim',
      sublabel: 'Menunggu balasan',
      value: counts?.sent ?? 0,
      target: 'sent' as StatusFilterValue,
      icon: IconSend,
      accent: 'text-accent-indigo-700 dark:text-accent-indigo-300',
      iconColor: 'text-accent-indigo-600 dark:text-accent-indigo-400',
      iconBg: 'bg-accent-indigo-50 dark:bg-accent-indigo-950/60',
      activeClass:
        'border-accent-indigo-500 bg-accent-indigo-50/70 ring-1 ring-accent-indigo-200 dark:border-accent-indigo-400 dark:bg-accent-indigo-950/40 dark:ring-accent-indigo-800',
    },
    {
      label: 'Dibalas',
      sublabel: 'Siap dibandingkan',
      value: counts?.quoted ?? 0,
      target: 'quoted' as StatusFilterValue,
      icon: IconMessageCheck,
      accent: 'text-accent-amber-700 dark:text-accent-amber-300',
      iconColor: 'text-accent-amber-600 dark:text-accent-amber-400',
      iconBg: 'bg-accent-amber-50 dark:bg-accent-amber-950/60',
      activeClass:
        'border-accent-amber-500 bg-accent-amber-50/70 ring-1 ring-accent-amber-200 dark:border-accent-amber-400 dark:bg-accent-amber-950/40 dark:ring-accent-amber-800',
    },
    {
      label: 'Sebagian / Selesai',
      sublabel: `${partialCount} sebagian · ${convertedCount} selesai`,
      value: partialCount + convertedCount,
      target: 'partial_converted' as StatusFilterValue,
      icon: IconCircleCheck,
      accent: 'text-accent-teal-700 dark:text-accent-teal-300',
      iconColor: 'text-accent-teal-600 dark:text-accent-teal-400',
      iconBg: 'bg-accent-teal-50 dark:bg-accent-teal-950/60',
      activeClass:
        'border-accent-teal-500 bg-accent-teal-50/70 ring-1 ring-accent-teal-200 dark:border-accent-teal-400 dark:bg-accent-teal-950/40 dark:ring-accent-teal-800',
    },
  ];

  const renderItemProgress = (inq: SupplierInquiry) => {
    const progress = getInquiryItemProgress(inq.items);
    const totalCount = progress.total || inq.item_count || 0;
    const pills: { label: string; className: string }[] = [];

    if (progress.converted > 0) {
      pills.push({
        label: `${progress.converted} dibeli`,
        className:
          'bg-accent-teal-50 text-accent-teal-700 dark:bg-accent-teal-950/50 dark:text-accent-teal-300',
      });
    }
    if (progress.quoted > 0) {
      pills.push({
        label: `${progress.quoted}/${totalCount} dibalas`,
        className:
          'bg-accent-indigo-50 text-accent-indigo-700 dark:bg-accent-indigo-950/50 dark:text-accent-indigo-300',
      });
    }
    if (progress.unavailable > 0) {
      pills.push({
        label: `${progress.unavailable} kosong`,
        className:
          'bg-accent-rose-50 text-accent-rose-700 dark:bg-accent-rose-950/50 dark:text-accent-rose-300',
      });
    }

    return { totalCount, pills };
  };

  return (
    <AmbientLayout>
      <div className="w-full space-y-4">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold text-neutral-900 sm:text-2xl dark:text-white">
              <IconClipboardList
                size={26}
                stroke={1.75}
                className="text-brand-600 dark:text-brand-400"
                aria-hidden="true"
              />
              Inquiry Supplier
            </h1>
            <p className="mt-0.5 text-sm text-neutral-500 dark:text-neutral-400">
              Susun permintaan harga, bandingkan penawaran supplier, lalu konversi ke pembelian stok.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/inquiry/new?source=low-stock"
              className={getButtonClassName({ variant: 'secondary', size: 'sm' })}
            >
              <IconAlertTriangle size={16} stroke={1.75} aria-hidden="true" />
              <span>Dari Stok Menipis</span>
              {lowStockCount > 0 && (
                <span className="ml-0.5 inline-flex items-center justify-center rounded-full bg-accent-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-accent-amber-800 dark:bg-accent-amber-900/50 dark:text-accent-amber-300">
                  {lowStockCount}
                </span>
              )}
            </Link>
            <Link
              href="/inquiry/new"
              className={getButtonClassName({ variant: 'primary', size: 'sm' })}
            >
              <IconPlus size={16} stroke={2} aria-hidden="true" />
              <span>Buat Inquiry</span>
            </Link>
          </div>
        </div>

        {/* KPI Status Strip */}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            const isActive = !overdueOnly && statusFilter === kpi.target;
            return (
              <button
                key={kpi.label}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleToggleKpi(kpi.target)}
                className={`group focus-visible:ring-brand-500 flex min-h-[52px] cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all outline-none focus-visible:ring-2 active:scale-[0.99] ${
                  isActive
                    ? kpi.activeClass
                    : 'border-neutral-200 bg-white hover:border-neutral-300 hover:shadow-xs dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700'
                }`}
              >
                <span
                  className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:flex ${
                    isActive ? 'bg-white/75 dark:bg-neutral-900/60' : kpi.iconBg
                  }`}
                >
                  <Icon size={16} stroke={1.75} className={kpi.iconColor} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs leading-tight font-semibold text-neutral-700 dark:text-neutral-200">
                    {kpi.label}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] leading-tight text-neutral-500 dark:text-neutral-400">
                    {kpi.sublabel}
                  </div>
                </div>
                {isCountsLoading ? (
                  <div className="h-6 w-8 shrink-0 animate-pulse rounded-md bg-neutral-200 dark:bg-neutral-700" />
                ) : (
                  <span
                    className={`shrink-0 text-xl leading-none font-bold tabular-nums ${kpi.accent}`}
                  >
                    {kpi.value}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Filter Bar */}
        <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
            <div className="sm:col-span-2 lg:col-span-3">
              <TextInput
                inputVariant="toolbar"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                aria-label="Cari inquiry"
                placeholder="Cari no. inquiry, supplier, barang..."
                icon={<IconSearch size={16} stroke={1.75} aria-hidden="true" />}
                rightElement={
                  search ? (
                    <button
                      type="button"
                      aria-label="Hapus pencarian"
                      onClick={() => {
                        setSearch('');
                        setPage(1);
                      }}
                      className="mr-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                    >
                      <IconX size={14} aria-hidden="true" />
                    </button>
                  ) : undefined
                }
              />
            </div>

            <div className="lg:col-span-2">
              <SelectInput
                inputSize="sm"
                ariaLabel="Filter status"
                value={statusFilter}
                onChange={(val) => {
                  const nextStatus = parseInitialStatus(val || 'all');
                  setOverdueOnly(false);
                  setStatusFilter(nextStatus);
                  setPage(1);
                }}
                options={STATUS_OPTIONS}
                triggerClassName="h-[42px] min-h-[42px] py-0 px-3.5 text-sm"
              />
            </div>

            <div className="lg:col-span-3">
              <MultiSelectInput
                ariaLabel="Filter supplier"
                values={supplierFilter}
                onChange={(vals) => {
                  setSupplierFilter(vals);
                  setPage(1);
                }}
                options={supplierOptions}
                placeholder="Filter supplier..."
                triggerClassName="min-h-[42px] py-1.5 text-sm"
              />
            </div>

            <div className="lg:col-span-2">
              {isAdminOrFinance ? (
                <SelectInput
                  inputSize="sm"
                  ariaLabel="Filter cabang"
                  value={gudangFilter}
                  onChange={(val) => {
                    setGudangFilter(val || 'all');
                    setPage(1);
                  }}
                  options={gudangOptions}
                  triggerClassName="h-[42px] min-h-[42px] py-0 px-3.5 text-sm"
                />
              ) : (
                <div className="flex h-[42px] items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 text-sm text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                  <IconBuildingWarehouse size={16} stroke={1.75} aria-hidden="true" />
                  <span className="truncate">
                    {gudangs.find((g) => g.id === userGudangId)?.nama || 'Cabang Tugas Anda'}
                  </span>
                </div>
              )}
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <DateRangePicker
                startDate={startDate}
                endDate={endDate}
                placeholder="Semua Tanggal"
                onChange={(start, end) => {
                  setStartDate(start);
                  setEndDate(end);
                  setPage(1);
                }}
                className="w-full"
                triggerClassName="h-[42px] w-full sm:w-full rounded-xl border-neutral-200 bg-neutral-50 px-3.5 py-0 text-sm text-neutral-700 shadow-none hover:border-neutral-300 hover:bg-neutral-100/50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-neutral-700 dark:hover:bg-neutral-800/60"
              />
            </div>
          </div>

          {/* Quick-filter SLA + Sort + Reset */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={overdueOnly}
                onClick={handleToggleOverdue}
                className={`focus-visible:ring-brand-500 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                  overdueOnly
                    ? 'border-accent-amber-500 bg-accent-amber-100 text-accent-amber-900 dark:border-accent-amber-400 dark:bg-accent-amber-950/60 dark:text-accent-amber-200'
                    : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-accent-amber-300 hover:bg-accent-amber-50/60 dark:border-neutral-700 dark:bg-neutral-800/70 dark:text-neutral-300 dark:hover:border-accent-amber-700'
                }`}
              >
                <IconClockExclamation size={14} stroke={1.75} aria-hidden="true" />
                <span>Menunggu &gt; {INQUIRY_OVERDUE_WARNING_DAYS} hari</span>
                {overdueSentCount > 0 && (
                  <span className="rounded-full bg-accent-amber-600 px-1.5 py-0.2 text-[10px] font-bold text-white dark:bg-accent-amber-500 dark:text-neutral-950">
                    {overdueSentCount}
                  </span>
                )}
              </button>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="focus-visible:ring-brand-500 inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800 focus-visible:ring-2 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                >
                  <IconX size={13} aria-hidden="true" />
                  <span>Reset Filter</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setSortBy((prev) => (prev === 'newest' ? 'oldest' : 'newest'));
                setPage(1);
              }}
              className="focus-visible:ring-brand-500 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:outline-none dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
              aria-label={`Urutkan: ${sortBy === 'newest' ? 'Terbaru' : 'Terlama'}`}
            >
              {sortBy === 'newest' ? (
                <IconSortDescending size={15} stroke={1.75} aria-hidden="true" />
              ) : (
                <IconSortAscending size={15} stroke={1.75} aria-hidden="true" />
              )}
              <span>Urut: {sortBy === 'newest' ? 'Terbaru' : 'Terlama'}</span>
            </button>
          </div>
        </div>

        {/* Content States */}
        {isLoading ? (
          <InquiryListSkeleton />
        ) : isError ? (
          <div
            role="alert"
            className="flex flex-col items-center justify-center rounded-2xl border border-accent-rose-200 bg-accent-rose-50/50 px-6 py-12 text-center dark:border-accent-rose-900/60 dark:bg-accent-rose-950/20"
          >
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-accent-rose-100 text-accent-rose-600 dark:bg-accent-rose-900/50 dark:text-accent-rose-300">
              <IconAlertCircle size={24} stroke={1.75} aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
              Gagal memuat daftar inquiry
            </h2>
            <p className="mt-1 max-w-md text-sm text-neutral-600 dark:text-neutral-300">
              {error instanceof Error
                ? error.message
                : 'Terjadi kendala saat mengambil data. Silakan coba lagi.'}
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4"
              leftIcon={<IconRefresh size={16} aria-hidden="true" />}
              onClick={() => refetch()}
            >
              Coba Lagi
            </Button>
          </div>
        ) : items.length === 0 && hasActiveFilters ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/60 px-6 py-12 text-center dark:border-neutral-700 dark:bg-neutral-900/50">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-neutral-400 shadow-xs ring-1 ring-neutral-200 dark:bg-neutral-800 dark:text-neutral-500 dark:ring-neutral-700">
              <IconSearch size={22} stroke={1.75} aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
              Tidak ada inquiry yang sesuai filter
            </h2>
            <p className="mt-1 max-w-md text-sm text-neutral-500 dark:text-neutral-400">
              Coba ubah kata kunci pencarian, status, supplier, cabang, atau rentang tanggal.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4"
              leftIcon={<IconX size={15} aria-hidden="true" />}
              onClick={handleResetFilters}
            >
              Reset Filter
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/60 px-6 py-12 text-center dark:border-neutral-700 dark:bg-neutral-900/50">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-brand-600 shadow-xs ring-1 ring-neutral-200 dark:bg-neutral-800 dark:text-brand-400 dark:ring-neutral-700">
              <IconClipboardList size={24} stroke={1.75} aria-hidden="true" />
            </div>
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
              Belum ada daftar inquiry
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-neutral-500 dark:text-neutral-400">
              Mulai buat permintaan harga ke supplier atau tarik otomatis barang dengan stok menipis.
            </p>

            <div className="mx-auto mt-6 grid max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-900"
                >
                  <div className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                    {item.step}
                  </div>
                  <div className="mt-2 text-xs font-semibold text-neutral-900 dark:text-white">
                    {item.title}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                    {item.desc}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <Link
                href="/inquiry/new"
                className={getButtonClassName({ variant: 'primary', size: 'sm' })}
              >
                <IconPlus size={16} stroke={2} aria-hidden="true" />
                <span>Buat Inquiry</span>
              </Link>
              <Link
                href="/inquiry/new?source=low-stock"
                className={getButtonClassName({ variant: 'secondary', size: 'sm' })}
              >
                <IconAlertTriangle size={16} stroke={1.75} aria-hidden="true" />
                <span>Dari Stok Menipis</span>
                {lowStockCount > 0 && (
                  <span className="ml-0.5 inline-flex items-center justify-center rounded-full bg-accent-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-accent-amber-800 dark:bg-accent-amber-900/50 dark:text-accent-amber-300">
                    {lowStockCount}
                  </span>
                )}
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-hidden rounded-2xl border border-neutral-200 bg-white md:block dark:border-neutral-800 dark:bg-neutral-900">
              <table className="w-full border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold tracking-wide text-neutral-600 uppercase dark:border-neutral-800 dark:bg-neutral-800/60 dark:text-neutral-300">
                    <th className="px-4 py-3">No. Inquiry</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Cabang Tujuan</th>
                    <th className="px-4 py-3">Tanggal</th>
                    <th className="px-4 py-3 text-center">Item</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {items.map((inq) => {
                    const meta = INQUIRY_STATUS_META[inq.status];
                    const aging = getInquiryAgingMeta(inq);
                    const isGroup = (inq.group_size ?? 1) > 1;
                    const { totalCount, pills } = renderItemProgress(inq);
                    const detailHref = `/inquiry/${inq.id}`;

                    return (
                      <tr
                        key={inq.id}
                        onClick={(e) => {
                          if (shouldIgnoreRowActivation(e)) return;
                          router.push(detailHref);
                        }}
                        className={INTERACTIVE_LINK_ROW_CLASSES}
                      >
                        <td className="px-4 py-3">
                          <Link
                            href={detailHref}
                            className={`rounded font-mono text-xs font-bold text-neutral-900 focus-visible:outline-none dark:text-white ${INTERACTIVE_TITLE_CLASSES}`}
                          >
                            {inq.nomor_inquiry}
                          </Link>
                          {isGroup && (
                            <div className="mt-1">
                              <span className="inline-flex items-center gap-1 rounded bg-accent-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-accent-indigo-700 dark:bg-accent-indigo-950/50 dark:text-accent-indigo-300">
                                <IconGitCompare size={11} aria-hidden="true" /> Banding{' '}
                                {inq.group_size} supplier
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {inq.supplier ? (
                            <div>
                              <div className="font-medium text-neutral-900 dark:text-white">
                                {inq.supplier.nama}
                              </div>
                              {inq.supplier.kontak && (
                                <div className="text-xs text-neutral-500">{inq.supplier.kontak}</div>
                              )}
                            </div>
                          ) : (
                            <Badge variant="default" size="sm">
                              Daftar Umum
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-300">
                          {inq.gudang?.nama || '-'}
                        </td>
                        <td className="px-4 py-3 text-xs text-neutral-600 dark:text-neutral-300">
                          {formatDateWIB(inq.tanggal, {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="font-semibold text-neutral-900 tabular-nums dark:text-white">
                            {totalCount}
                          </div>
                          {pills.length > 0 && (
                            <div className="mt-1 flex flex-wrap justify-center gap-1">
                              {pills.map((pill) => (
                                <span
                                  key={pill.label}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${pill.className}`}
                                >
                                  {pill.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant={meta.variant} size="sm">
                              {meta.label}
                            </Badge>
                            {aging && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  aging.severity === 'critical'
                                    ? 'bg-accent-rose-100 text-accent-rose-700 dark:bg-accent-rose-950/60 dark:text-accent-rose-300'
                                    : 'bg-accent-amber-100 text-accent-amber-800 dark:bg-accent-amber-950/60 dark:text-accent-amber-300'
                                }`}
                              >
                                <IconClockExclamation size={11} stroke={2} aria-hidden="true" />
                                {aging.label}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={detailHref}
                            tabIndex={-1}
                            aria-hidden="true"
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-600 transition-colors hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-950/40"
                          >
                            {isGroup ? 'Bandingkan' : 'Buka'}{' '}
                            <IconChevronRight
                              size={15}
                              className="transition-transform duration-200 group-hover:translate-x-1 group-has-[a:focus-visible]:translate-x-1 motion-reduce:transition-none motion-reduce:transform-none"
                              aria-hidden="true"
                            />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="space-y-2.5 md:hidden">
              {items.map((inq) => {
                const meta = INQUIRY_STATUS_META[inq.status];
                const aging = getInquiryAgingMeta(inq);
                const isGroup = (inq.group_size ?? 1) > 1;
                const { totalCount, pills } = renderItemProgress(inq);
                return (
                  <Link
                    key={inq.id}
                    href={`/inquiry/${inq.id}`}
                    className={`block w-full rounded-2xl border border-neutral-200 bg-white p-4 text-left dark:border-neutral-800 dark:bg-neutral-900 ${INTERACTIVE_CARD_CLASSES}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className={`font-mono text-xs font-bold text-neutral-900 dark:text-white ${INTERACTIVE_TITLE_CLASSES}`}>
                          {inq.nomor_inquiry}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                          {inq.supplier?.nama || 'Daftar Umum'}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <Badge variant={meta.variant} size="sm">
                          {meta.label}
                        </Badge>
                        {aging && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              aging.severity === 'critical'
                                ? 'bg-accent-rose-100 text-accent-rose-700 dark:bg-accent-rose-950/60 dark:text-accent-rose-300'
                                : 'bg-accent-amber-100 text-accent-amber-800 dark:bg-accent-amber-950/60 dark:text-accent-amber-300'
                            }`}
                          >
                            <IconClockExclamation size={11} stroke={2} aria-hidden="true" />
                            {aging.label}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
                      <span>{totalCount} item</span>
                      <span>
                        {formatDateWIB(inq.tanggal, {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                      {inq.gudang?.nama && <span>{inq.gudang.nama}</span>}
                      {isGroup && (
                        <span className="inline-flex items-center gap-1 font-semibold text-accent-indigo-600 dark:text-accent-indigo-400">
                          <IconGitCompare size={12} aria-hidden="true" /> {inq.group_size} supplier
                        </span>
                      )}
                    </div>
                    {pills.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {pills.map((pill) => (
                          <span
                            key={pill.label}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${pill.className}`}
                          >
                            {pill.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </Link>
                );
              })}
            </div>

            {totalPages > 1 && (
              <ModernPagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                total={total}
                limit={PAGE_LIMIT}
              />
            )}
          </>
        )}
      </div>
    </AmbientLayout>
  );
}

export default function InquiryListPage() {
  return (
    <RoleGuard
      mode="page"
      roles={['kepala_gudang', 'kepala_cabang', 'finance']}
      description="Halaman Inquiry Supplier hanya dapat diakses oleh Administrator, Kepala Cabang, Kepala Gudang, atau Finance."
    >
      <Suspense fallback={<PageLoadingSpinner message="Memuat Inquiry Supplier..." />}>
        <InquiryListContent />
      </Suspense>
    </RoleGuard>
  );
}
