'use client';

import React, { useState, useMemo, Suspense, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { analyticsApi, kategoriApi } from '@/lib/api';
import { unwrapApiResult } from '@/lib/api/utils';
import { gudangApi } from '@/lib/api/warehouse';
import type { Gudang } from '@/types/warehouse';
import { subDays } from 'date-fns';
import {
  IconDashboard,
  IconPackage,
  IconShoppingCart,
  IconTrendingUp,
  IconChartBar,
  IconX,
  IconLock,
  IconRotateClockwise2,
  IconArrowDown,
  IconCalendar,
  IconBulb,
} from '@tabler/icons-react';
import {
  DateRangePicker,
  Tabs,
  SelectInput,
  SlideOver,
  Button,
  FilterButton,
  HorizontalScrollArea,
  PageLoadingSpinner,
} from '@/components/ui';
import { RoleGuard } from '@/components/role';
import { ReportState } from '@/components/analytics/ReportState';
import { AlertThresholdPopover } from '@/components/analytics/AlertThresholdPopover';
import { ActionableInsightsBanner } from '@/components/analytics/ActionableInsightsBanner';
import { ShareAnalyticsMenu } from '@/components/analytics/ShareAnalyticsMenu';
import { ExecutivePrintReport } from '@/components/analytics/ExecutivePrintReport';
import { formatDateForInputWIB } from '@/lib/utils';
import { queryKeys } from '@/lib/queryKeys';
import { useAnalyticsThresholds } from '@/lib/analytics/thresholds';
import type { InsightSubTab } from './tabs/BusinessInsightsTab';

const PullToRefresh = dynamic(() => import('react-simple-pull-to-refresh'), { ssr: false });

const BusiestTimeChart = dynamic(
  () => import('@/components/analytics/BusiestTimeChart').then((mod) => mod.BusiestTimeChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-72 animate-pulse rounded-3xl border border-white/40 bg-white/70 md:h-[420px] dark:border-white/10 dark:bg-neutral-900/60" />
    ),
  },
);

const CategoryPieChart = dynamic(
  () => import('@/components/analytics/CategoryPieChart').then((mod) => mod.CategoryPieChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-[280px] animate-pulse rounded-3xl border border-white/40 bg-white/70 md:h-[360px] dark:border-white/10 dark:bg-neutral-900/60" />
    ),
  },
);

const PaymentMethodChart = dynamic(
  () => import('@/components/analytics/PaymentMethodChart').then((mod) => mod.PaymentMethodChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-[280px] animate-pulse rounded-3xl border border-white/40 bg-white/70 md:h-[360px] dark:border-white/10 dark:bg-neutral-900/60" />
    ),
  },
);

const StockVelocityTable = dynamic(
  () => import('@/components/analytics/StockVelocityTable').then((mod) => mod.StockVelocityTable),
  {
    ssr: false,
    loading: () => (
      <div className="h-[300px] animate-pulse rounded-3xl border border-white/40 bg-white/70 dark:border-white/10 dark:bg-neutral-900/60" />
    ),
  },
);

const ProfitabilityAndAtvCards = dynamic(
  () =>
    import('@/components/analytics/ProfitabilityAndAtvCards').then(
      (mod) => mod.ProfitabilityAndAtvCards,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="grid animate-pulse grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className="h-28 rounded-xl border border-neutral-200 bg-white md:h-32 dark:border-neutral-800 dark:bg-neutral-900"
          />
        ))}
      </div>
    ),
  },
);

const BusinessInsightsTab = dynamic(
  () => import('./tabs/BusinessInsightsTab').then((mod) => mod.BusinessInsightsTab),
  {
    ssr: false,
    loading: () => (
      <div className="p-8 text-center text-neutral-500">Memuat insight bisnis...</div>
    ),
  },
);

const StockReportTab = dynamic(
  () => import('./tabs/StockReportTab').then((mod) => mod.StockReportTab),
  {
    ssr: false,
    loading: () => <div className="p-8 text-center text-neutral-500">Memuat laporan stock...</div>,
  },
);

const SalesReportTab = dynamic(
  () => import('./tabs/SalesReportTab').then((mod) => mod.SalesReportTab),
  {
    ssr: false,
    loading: () => (
      <div className="p-8 text-center text-neutral-500">Memuat laporan penjualan...</div>
    ),
  },
);

const ProfitReportTab = dynamic(
  () => import('./tabs/ProfitReportTab').then((mod) => mod.ProfitReportTab),
  {
    ssr: false,
    loading: () => <div className="p-8 text-center text-neutral-500">Memuat laporan profit...</div>,
  },
);

const TopItemsReportTab = dynamic(
  () => import('./tabs/TopItemsReportTab').then((mod) => mod.TopItemsReportTab),
  {
    ssr: false,
    loading: () => (
      <div className="p-8 text-center text-neutral-500">Memuat laporan top items...</div>
    ),
  },
);

const ValueReportTab = dynamic(
  () => import('./tabs/ValueReportTab').then((mod) => mod.ValueReportTab),
  {
    ssr: false,
    loading: () => <div className="p-8 text-center text-neutral-500">Memuat laporan nilai...</div>,
  },
);

const ReturnsReportTab = dynamic(
  () => import('./tabs/ReturnsReportTab').then((mod) => mod.ReturnsReportTab),
  {
    ssr: false,
    loading: () => <div className="p-8 text-center text-neutral-500">Memuat laporan retur...</div>,
  },
);

type ReportType =
  | 'overview'
  | 'insights'
  | 'stock'
  | 'sales'
  | 'profit'
  | 'top_items'
  | 'value'
  | 'returns';

const VALID_REPORT_TYPES: ReadonlySet<ReportType> = new Set([
  'overview',
  'insights',
  'stock',
  'sales',
  'profit',
  'top_items',
  'value',
  'returns',
]);

const VALID_INSIGHT_SUBS: ReadonlySet<InsightSubTab> = new Set([
  'branches',
  'members',
  'promos',
  'suppliers',
]);

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<PageLoadingSpinner message="Memuat analisis..." />}>
      <RoleGuard
        mode="page"
        roles={['admin', 'finance']}
        loadingFallback={<PageLoadingSpinner message="Memeriksa hak akses..." />}
        fallback={
          <div className="animate-fade-in-up flex min-h-[50vh] flex-col items-center justify-center p-12 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400">
              <IconLock className="h-8 w-8" />
            </div>
            <h2 className="mb-2 text-xl font-bold text-neutral-900 dark:text-white">
              Akses Ditolak
            </h2>
            <p className="max-w-md text-neutral-500 dark:text-neutral-400">
              Halaman analisis dan laporan ini hanya dapat diakses oleh Administrator atau Finance.
            </p>
          </div>
        }
      >
        <AnalyticsContent />
      </RoleGuard>
    </Suspense>
  );
}

function AnalyticsContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { thresholds, setThresholds, resetThresholds } = useAnalyticsThresholds();

  const [defaultStartDate] = useState<string>(() =>
    formatDateForInputWIB(subDays(new Date(), 30)),
  );
  const [defaultEndDate] = useState<string>(() => formatDateForInputWIB(new Date()));

  const rawType = searchParams.get('type') as ReportType | null;
  const activeTab: ReportType = rawType && VALID_REPORT_TYPES.has(rawType) ? rawType : 'overview';

  const rawSub = searchParams.get('sub') as InsightSubTab | null;
  const activeSubTab: InsightSubTab =
    rawSub && VALID_INSIGHT_SUBS.has(rawSub) ? rawSub : 'branches';

  const startDate = searchParams.has('start')
    ? searchParams.get('start') || ''
    : defaultStartDate;
  const endDate = searchParams.has('end') ? searchParams.get('end') || '' : defaultEndDate;
  const selectedGudangId = searchParams.get('gudang') || '';
  const categoryId = searchParams.get('cat') || '';

  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [ensureSummaryLoaded, setEnsureSummaryLoaded] = useState(false);

  const updateUrlParams = useCallback(
    (updates: Record<string, string | null | undefined>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(updates)) {
        if (val === null || val === undefined) {
          params.delete(key);
        } else {
          params.set(key, val);
        }
      }
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [searchParams, router, pathname],
  );

  const setActiveTab = useCallback((type: string) => updateUrlParams({ type }), [updateUrlParams]);
  const setInsightSubTab = useCallback(
    (sub: InsightSubTab) => updateUrlParams({ type: 'insights', sub }),
    [updateUrlParams],
  );
  const setDateRange = useCallback(
    (start: string, end: string) => updateUrlParams({ start, end }),
    [updateUrlParams],
  );
  const setSelectedGudangId = useCallback(
    (gudang: string) => updateUrlParams({ gudang: gudang || null }),
    [updateUrlParams],
  );
  const setCategoryId = useCallback(
    (cat: string) => updateUrlParams({ cat: cat || null }),
    [updateUrlParams],
  );

  const supportsCategoryFilter = ['sales', 'profit', 'top_items', 'value'].includes(activeTab);

  // Overview Dashboard Summary (also enabled when Share/Print is invoked)
  const {
    data: dashboardData,
    isLoading: isLoadingDashboard,
    error: dashboardError,
  } = useQuery({
    queryKey: queryKeys.analytics.summary(startDate, endDate, selectedGudangId),
    queryFn: async () =>
      unwrapApiResult(
        await analyticsApi.getDashboardSummary(
          startDate || undefined,
          endDate || undefined,
          selectedGudangId || undefined,
        ),
      ),
    enabled: activeTab === 'overview' || ensureSummaryLoaded,
    staleTime: 1000 * 60 * 5,
  });

  const { data: gudangRes } = useQuery({
    queryKey: queryKeys.warehouse.list,
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
    staleTime: 1000 * 60 * 10,
  });
  const gudangList: Gudang[] = useMemo(
    () => (Array.isArray(gudangRes?.data) ? gudangRes.data : []),
    [gudangRes],
  );

  const selectedGudangLabel = useMemo(() => {
    if (!selectedGudangId) return undefined;
    const g = gudangList.find((c) => c.id === selectedGudangId);
    return g ? `${g.nama} (${g.kode_gudang})` : undefined;
  }, [selectedGudangId, gudangList]);

  const { data: categoriesRes } = useQuery({
    queryKey: queryKeys.kategori.all,
    queryFn: async () => unwrapApiResult(await kategoriApi.getAll()),
    enabled: supportsCategoryFilter,
    staleTime: 1000 * 60 * 10,
  });
  const categoriesList = useMemo(
    () => (Array.isArray(categoriesRes) ? categoriesRes : []),
    [categoriesRes],
  );

  const tabItems = [
    { id: 'overview', label: 'Dasbor Visual', icon: <IconDashboard className="h-4 w-4" /> },
    { id: 'insights', label: 'Insight Bisnis', icon: <IconBulb className="h-4 w-4" /> },
    { id: 'stock', label: 'Mutasi Stock', icon: <IconPackage className="h-4 w-4" /> },
    { id: 'sales', label: 'Penjualan', icon: <IconShoppingCart className="h-4 w-4" /> },
    { id: 'profit', label: 'Profit', icon: <IconTrendingUp className="h-4 w-4" /> },
    { id: 'top_items', label: 'Top Items', icon: <IconChartBar className="h-4 w-4" /> },
    { id: 'value', label: 'Nilai Inventaris', icon: <IconPackage className="h-4 w-4" /> },
    { id: 'returns', label: 'Retur', icon: <IconRotateClockwise2 className="h-4 w-4" /> },
  ];

  const activeFilters = useMemo(() => {
    const badges: { id: string; label: string; onRemove: (() => void) | null }[] = [];
    if (selectedGudangId) {
      const g = gudangList.find((c: Gudang) => c.id === selectedGudangId);
      if (g) {
        badges.push({
          id: 'gudang',
          label: `Gudang: ${g.nama}`,
          onRemove: () => setSelectedGudangId(''),
        });
      }
    }
    if (supportsCategoryFilter && categoryId) {
      const cat = categoriesList.find((c) => c.id === categoryId);
      if (cat) {
        badges.push({
          id: 'category',
          label: `Kategori: ${cat.nama}`,
          onRemove: () => setCategoryId(''),
        });
      }
    }
    return badges;
  }, [
    selectedGudangId,
    gudangList,
    supportsCategoryFilter,
    categoryId,
    categoriesList,
    setSelectedGudangId,
    setCategoryId,
  ]);

  const handleRefresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.reports.all }),
    ]);
  };

  const scrollToVelocity = () => {
    document.getElementById('stock-velocity-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleFocusBranch = (gudangId: string) => {
    updateUrlParams({ type: 'overview', gudang: gudangId });
  };

  return (
    <>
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
        <div className="mx-auto flex h-full w-full max-w-7xl flex-col pb-8 print:hidden">
          {/* Header */}
          <div className="animate-fade-in-up mb-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
                Analisis &amp; Laporan
              </h1>
              <p className="mt-1 hidden text-sm font-medium text-neutral-500 md:block lg:text-base dark:text-neutral-400">
                Wawasan bisnis siap tindak lanjut: profit bersih, stok kritis, dan performa cabang.
              </p>
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              {activeTab === 'value' ? (
                <div className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs font-medium text-neutral-600 sm:flex-initial dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                  <IconCalendar className="h-4 w-4 text-neutral-400" />
                  <span>Snapshot Stok Saat Ini</span>
                </div>
              ) : (
                <DateRangePicker
                  startDate={startDate}
                  endDate={endDate}
                  onChange={setDateRange}
                  className="flex-1 sm:w-[290px] sm:flex-initial"
                />
              )}
              <AlertThresholdPopover
                thresholds={thresholds}
                onChange={setThresholds}
                onReset={resetThresholds}
              />
              <ShareAnalyticsMenu
                summary={dashboardData}
                startDate={startDate}
                endDate={endDate}
                gudangId={selectedGudangId}
                gudangLabel={selectedGudangLabel}
                thresholds={thresholds}
                onEnsureSummaryLoaded={() => setEnsureSummaryLoaded(true)}
              />
            </div>
          </div>

          {/* Tabs */}
          <div className="animate-fade-in-up mb-2 [animation-delay:50ms]">
            <Tabs items={tabItems} activeId={activeTab} onChange={setActiveTab} />
          </div>

          {/* Unified Global Filter Bar */}
          <div className="animate-fade-in-up mb-2 flex w-full items-center justify-between gap-2 [animation-delay:75ms] md:mb-4">
            <FilterButton
              onClick={() => setIsFilterOpen(true)}
              activeCount={activeFilters.length}
            />

            <HorizontalScrollArea className="flex min-w-0 flex-1 items-center gap-1.5 py-1 whitespace-nowrap md:gap-2">
              {activeFilters.length === 0 ? (
                <span className="text-xs text-neutral-500 italic md:text-sm dark:text-neutral-400">
                  Semua Gudang / Tanpa filter tambahan
                </span>
              ) : (
                <>
                  {activeFilters.map((badge) => (
                    <div
                      key={badge.id}
                      className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10px] font-medium text-neutral-700 md:gap-1.5 md:px-3 md:py-1 md:text-xs dark:bg-neutral-800 dark:text-neutral-300"
                    >
                      {badge.label}
                      {badge.onRemove && (
                        <button
                          type="button"
                          onClick={badge.onRemove}
                          aria-label={`Hapus filter ${badge.label}`}
                          className="text-neutral-400 transition-colors hover:text-neutral-600 dark:hover:text-neutral-200"
                        >
                          <IconX className="h-3 w-3 md:h-3.5 md:w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {(selectedGudangId || (supportsCategoryFilter && categoryId)) && (
                    <button
                      type="button"
                      onClick={() => updateUrlParams({ gudang: null, cat: null })}
                      className="text-brand-600 dark:text-brand-400 px-2 text-xs font-medium hover:underline"
                    >
                      Clear All
                    </button>
                  )}
                </>
              )}
            </HorizontalScrollArea>
          </div>

          {/* SlideOver for advanced filters */}
          <SlideOver
            isOpen={isFilterOpen}
            onClose={() => setIsFilterOpen(false)}
            title="Filter Tambahan"
          >
            <div className="space-y-6">
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                  Gudang / Cabang:
                </label>
                <SelectInput
                  value={selectedGudangId}
                  onChange={setSelectedGudangId}
                  options={[
                    { value: '', label: 'Semua Gudang / Toko' },
                    ...gudangList.map((g: Gudang) => ({
                      value: g.id,
                      label: `${g.nama} (${g.kode_gudang})`,
                    })),
                  ]}
                  placeholder="Semua Gudang / Toko"
                  className="w-full"
                />
              </div>

              {supportsCategoryFilter && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                    Kategori:
                  </label>
                  <SelectInput
                    value={categoryId}
                    onChange={setCategoryId}
                    options={[
                      { value: '', label: 'Semua Kategori' },
                      ...categoriesList.map((c) => ({ value: c.id, label: c.nama })),
                    ]}
                    placeholder="Semua Kategori"
                    className="w-full"
                  />
                </div>
              )}

              <div className="mt-6 flex gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                <Button
                  variant="subtle"
                  size="sm"
                  type="button"
                  className="flex-1 whitespace-nowrap"
                  onClick={() => updateUrlParams({ gudang: null, cat: null })}
                >
                  Reset Filter
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  type="button"
                  className="flex-1 whitespace-nowrap"
                  onClick={() => setIsFilterOpen(false)}
                >
                  Terapkan
                </Button>
              </div>
            </div>
          </SlideOver>

          {/* Content based on Tab */}
          <div className="animate-fade-in-up flex-1 [animation-delay:100ms]">
            {activeTab === 'overview' && (
              <ReportState
                loading={false}
                error={dashboardError ? (dashboardError as Error).message : null}
                isEmpty={false}
              >
                <div className="flex flex-col gap-4">
                  <ProfitabilityAndAtvCards
                    topProfitItem={dashboardData?.top_profit_item || null}
                    atvData={dashboardData?.atv || null}
                    kpi={dashboardData?.kpi}
                    previousKpi={dashboardData?.previous_kpi}
                    thresholds={thresholds}
                    onNavigateTab={setActiveTab}
                    isLoading={isLoadingDashboard}
                  />
                  <ActionableInsightsBanner
                    alerts={dashboardData?.alerts}
                    kpi={dashboardData?.kpi}
                    thresholds={thresholds}
                    isLoading={isLoadingDashboard}
                    onNavigateTab={setActiveTab}
                    onScrollToVelocity={scrollToVelocity}
                  />
                  <BusiestTimeChart
                    startDate={startDate}
                    endDate={endDate}
                    gudangId={selectedGudangId}
                  />
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <CategoryPieChart
                      data={dashboardData?.categories || []}
                      isLoading={isLoadingDashboard}
                    />
                    <PaymentMethodChart
                      data={dashboardData?.payments || null}
                      isLoading={isLoadingDashboard}
                    />
                  </div>
                  <StockVelocityTable
                    fastMoving={dashboardData?.fast_moving || []}
                    slowMoving={dashboardData?.slow_moving || []}
                    deadStockCapital={dashboardData?.alerts?.dead_stock_capital}
                    thresholds={thresholds}
                    isLoading={isLoadingDashboard}
                  />
                </div>
              </ReportState>
            )}

            {activeTab === 'insights' && (
              <BusinessInsightsTab
                subTab={activeSubTab}
                onChangeSubTab={setInsightSubTab}
                startDate={startDate}
                endDate={endDate}
                gudangId={selectedGudangId}
                onFocusBranch={handleFocusBranch}
              />
            )}

            {activeTab === 'stock' && (
              <StockReportTab
                startDate={startDate}
                endDate={endDate}
                gudangId={selectedGudangId}
              />
            )}
            {activeTab === 'sales' && (
              <SalesReportTab
                startDate={startDate}
                endDate={endDate}
                categoryId={categoryId}
                gudangId={selectedGudangId}
              />
            )}
            {activeTab === 'profit' && (
              <ProfitReportTab
                startDate={startDate}
                endDate={endDate}
                categoryId={categoryId}
                gudangId={selectedGudangId}
                thresholds={thresholds}
              />
            )}
            {activeTab === 'top_items' && (
              <TopItemsReportTab
                startDate={startDate}
                endDate={endDate}
                categoryId={categoryId}
                gudangId={selectedGudangId}
                thresholds={thresholds}
              />
            )}
            {activeTab === 'value' && (
              <ValueReportTab gudangId={selectedGudangId} categoryId={categoryId} />
            )}
            {activeTab === 'returns' && (
              <ReturnsReportTab
                startDate={startDate}
                endDate={endDate}
                gudangId={selectedGudangId}
                thresholds={thresholds}
              />
            )}
          </div>
        </div>
      </PullToRefresh>

      <ExecutivePrintReport
        summary={dashboardData}
        startDate={startDate}
        endDate={endDate}
        gudangLabel={selectedGudangLabel}
        thresholds={thresholds}
      />
    </>
  );
}
