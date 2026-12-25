import { useId, useState, useMemo } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { analyticsApi } from '@/lib/api/analytics';
import { reportApi, downloadAnalyticsCsv } from '@/lib/api/reports';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui';
import { toast } from 'sonner';
import {
  IconTrendingUp,
  IconDownload,
  IconChevronDown,
  IconChevronUp,
  IconExternalLink,
  IconAlertTriangle,
  IconInfoCircle,
} from '@tabler/icons-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { ReportState } from '@/components/analytics/ReportState';
import { ReportPagination } from '@/components/analytics/ReportPagination';
import {
  AnalyticsTooltip,
  formatDateLabelWIB,
  formatShortDateTickWIB,
} from '@/components/analytics/AnalyticsTooltip';
import { AnalyticsResponsiveContainer } from '@/components/analytics/AnalyticsResponsiveContainer';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { AnalyticsThresholds } from '@/lib/analytics/thresholds';

interface ProfitReportTabProps {
  startDate: string;
  endDate: string;
  categoryId: string;
  gudangId?: string;
  thresholds?: AnalyticsThresholds;
}

export function ProfitReportTab({
  startDate,
  endDate,
  categoryId,
  gudangId,
  thresholds,
}: ProfitReportTabProps) {
  const filterKey = `${startDate}|${endDate}|${categoryId}|${gudangId || ''}`;
  const [pagination, setPagination] = useState({ filterKey, page: 1 });
  const page = pagination.filterKey === filterKey ? pagination.page : 1;
  const setPage = (newPage: number) => setPagination({ filterKey, page: newPage });

  const [activeTab, setActiveTab] = useState<'sales' | 'profit'>('sales');
  const [isExporting, setIsExporting] = useState(false);
  const [showOpBreakdown, setShowOpBreakdown] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const ITEMS_PER_PAGE = 50;
  const uid = useId();
  const gradSalesId = `colorProfitSales-${uid}`;
  const gradProfitId = `colorProfitNet-${uid}`;
  const lowMarginThreshold = thresholds?.lowMarginPct ?? 10;

  const { data: reconciliationData } = useQuery({
    queryKey: queryKeys.analytics.profitReconciliation(
      startDate,
      endDate,
      categoryId,
      gudangId,
    ),
    queryFn: async () =>
      unwrapApiResult(
        await analyticsApi.getProfitReconciliation(
          startDate || undefined,
          endDate || undefined,
          categoryId || undefined,
          gudangId || undefined,
        ),
      ),
    staleTime: 1000 * 60 * 5,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.reports.profit([startDate, endDate, categoryId, gudangId || '', page]),
    queryFn: async () => {
      const res = await reportApi.getProfitReport(
        startDate || undefined,
        endDate || undefined,
        categoryId || undefined,
        { page, limit: ITEMS_PER_PAGE },
        gudangId || undefined,
      );
      return unwrapApiResult({ data: res.error ? null : res, error: res.error });
    },
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5,
  });

  const totalCount = data?.total || 0;
  const { data: fullChartRes } = useQuery({
    queryKey: queryKeys.reports.profit([
      startDate,
      endDate,
      categoryId,
      gudangId || '',
      'chart-365',
    ]),
    queryFn: async () => {
      const res = await reportApi.getProfitReport(
        startDate || undefined,
        endDate || undefined,
        categoryId || undefined,
        { page: 1, limit: 365 },
        gudangId || undefined,
      );
      return unwrapApiResult({ data: res.error ? null : res, error: res.error });
    },
    enabled: totalCount > ITEMS_PER_PAGE,
    staleTime: 1000 * 60 * 5,
  });

  const profitSummary = useMemo(() => data?.data || [], [data?.data]);
  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE) || 1;
  const grandTotal = data?.grandTotal || { modal: 0, penjualan: 0, profit: 0 };
  const grandMargin =
    grandTotal.penjualan > 0 ? (grandTotal.profit / grandTotal.penjualan) * 100 : 0;

  const waterfall = reconciliationData?.waterfall;
  const opBreakdown = reconciliationData?.operational_breakdown || [];
  const categoryProfit = reconciliationData?.category_profit || [];
  const lowMarginItems = useMemo(
    () =>
      (reconciliationData?.low_margin_items || []).filter(
        (item) => item.has_zero_cost || item.margin_pct < lowMarginThreshold,
      ),
    [reconciliationData?.low_margin_items, lowMarginThreshold],
  );

  const chartData = useMemo(() => {
    const source =
      totalCount > ITEMS_PER_PAGE && fullChartRes?.data ? fullChartRes.data : profitSummary;
    return source.toReversed();
  }, [totalCount, fullChartRes?.data, profitSummary]);

  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const { truncated } = await downloadAnalyticsCsv({
        type: 'profit',
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        categoryId: categoryId || undefined,
        gudangId: gudangId || undefined,
      });
      if (truncated) {
        toast.warning('Ekspor dibatasi maksimal 50.000 baris.');
      } else {
        toast.success('CSV Laporan Profit berhasil diunduh');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Terjadi kesalahan saat mengekspor');
    } finally {
      setIsExporting(false);
    }
  };

  const pageTotalModal = useMemo(
    () => profitSummary.reduce((sum, item) => sum + item.total_modal, 0),
    [profitSummary],
  );
  const pageTotalPenjualan = useMemo(
    () => profitSummary.reduce((sum, item) => sum + item.total_penjualan, 0),
    [profitSummary],
  );
  const pageTotalProfit = useMemo(
    () => profitSummary.reduce((sum, item) => sum + item.total_profit, 0),
    [profitSummary],
  );
  const pageAvgMargin =
    pageTotalPenjualan > 0 ? (pageTotalProfit / pageTotalPenjualan) * 100 : 0;

  const exportButton = (
    <Button
      onClick={handleExportCSV}
      disabled={profitSummary.length === 0 || isExporting}
      variant="secondary"
      size="sm"
      className="h-9 w-auto shrink-0"
    >
      <IconDownload size={18} />
      <span>{isExporting ? 'Mengekspor...' : 'Export CSV'}</span>
    </Button>
  );

  const renderSalesChart = () => (
    <div className="relative min-h-[150px] w-full min-w-0 flex-1 border-b border-neutral-100 pb-2 dark:border-neutral-800/50">
      <p className="absolute top-0 left-4 z-10 rounded-full bg-white/50 px-2 text-xs font-bold text-blue-500 shadow-sm backdrop-blur-sm dark:bg-neutral-800/50">
        Total Penjualan
      </p>
      <AnalyticsResponsiveContainer minWidth={0} minHeight={150}>
        <AreaChart data={chartData} margin={{ top: 20, right: 20, left: 20, bottom: 0 }}>
          <defs>
            <linearGradient id={gradSalesId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" opacity={0.2} vertical={false} />
          <XAxis dataKey="date" tick={false} tickLine={false} axisLine={false} height={10} />
          <YAxis
            tickFormatter={(val) => {
              if (val >= 1000000) return `${(val / 1000000).toFixed(0)}jt`;
              if (val >= 1000) return `${(val / 1000).toFixed(0)}k`;
              return val.toString();
            }}
            tick={{ fontSize: '10px', fill: '#888' }}
            width={45}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            content={
              <AnalyticsTooltip
                labelFormatter={formatDateLabelWIB}
                valueFormatter={(val) => [formatCurrency(Number(val || 0)), 'Penjualan']}
              />
            }
            cursor={{ stroke: '#9ca3af', strokeWidth: 1, strokeDasharray: '5 5' }}
            position={{ y: 0 }}
            wrapperStyle={{ pointerEvents: 'none' }}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="total_penjualan"
            stroke="#3b82f6"
            strokeWidth={3}
            fillOpacity={1}
            fill={`url(#${gradSalesId})`}
          />
        </AreaChart>
      </AnalyticsResponsiveContainer>
    </div>
  );

  const renderProfitChart = () => (
    <div className="relative min-h-[150px] w-full min-w-0 flex-1 pt-2">
      <p className="absolute top-0 left-4 z-10 rounded-full bg-white/50 px-2 text-xs font-bold text-emerald-500 shadow-sm backdrop-blur-sm dark:bg-neutral-800/50">
        Total Profit Kotor
      </p>
      <AnalyticsResponsiveContainer minWidth={0} minHeight={150}>
        <AreaChart data={chartData} margin={{ top: 20, right: 20, left: 20, bottom: 20 }}>
          <defs>
            <linearGradient id={gradProfitId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" opacity={0.2} vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fontSize: '10px', fill: '#888' }}
            tickLine={false}
            axisLine={false}
            dy={10}
            minTickGap={20}
            tickFormatter={formatShortDateTickWIB}
          />
          <YAxis
            tickFormatter={(val) => {
              if (val >= 1000000) return `${(val / 1000000).toFixed(0)}jt`;
              if (val >= 1000) return `${(val / 1000).toFixed(0)}k`;
              return val.toString();
            }}
            tick={{ fontSize: '10px', fill: '#888' }}
            width={45}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            content={
              <AnalyticsTooltip
                labelFormatter={formatDateLabelWIB}
                valueFormatter={(val) => [formatCurrency(Number(val || 0)), 'Profit']}
              />
            }
            cursor={{ stroke: '#9ca3af', strokeWidth: 1, strokeDasharray: '5 5' }}
            position={{ y: 0 }}
            wrapperStyle={{ pointerEvents: 'none' }}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="total_profit"
            stroke="#10b981"
            strokeWidth={3}
            fillOpacity={1}
            fill={`url(#${gradProfitId})`}
          />
        </AreaChart>
      </AnalyticsResponsiveContainer>
    </div>
  );

  const maxCatProfit = Math.max(1, ...categoryProfit.map((c) => Math.abs(c.profit || 0)));

  return (
    <div className="space-y-4">
      <div className="mb-4 flex justify-end">{exportButton}</div>

      <ReportState
        loading={isLoading}
        error={error ? (error as Error).message : null}
        isEmpty={!isLoading && profitSummary.length === 0}
        emptyIcon={<IconTrendingUp className="h-16 w-16" />}
      >
        {/* Waterfall Reconciliation Card */}
        {waterfall && (
          <div className="mb-6 rounded-xl border border-neutral-200 bg-white p-4 md:p-5 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                  Rekonsiliasi Laba (Waterfall)
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Penjualan Kotor &minus; Retur &minus; HPP Bersih &minus; Biaya Operasional (tidak
                  termasuk slip gaji bulanan)
                </p>
              </div>
              <Link
                href="/finance/operasional"
                className="text-brand-600 dark:text-brand-400 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
              >
                Kelola Biaya Operasional <IconExternalLink size={13} />
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 lg:grid-cols-6">
              <div className="rounded-lg border border-neutral-100 bg-neutral-50/80 p-3 dark:border-neutral-800 dark:bg-neutral-800/40">
                <span className="text-[10px] font-semibold text-neutral-500 uppercase">
                  Penjualan Kotor
                </span>
                <p className="mt-1 text-sm font-bold text-neutral-900 tabular-nums md:text-base dark:text-white">
                  {formatCurrency(waterfall.gross_sales)}
                </p>
              </div>

              <div className="rounded-lg border border-rose-100 bg-rose-50/50 p-3 dark:border-rose-900/30 dark:bg-rose-950/20">
                <span className="text-[10px] font-semibold text-rose-700 uppercase dark:text-rose-300">
                  &minus; Retur
                </span>
                <p className="mt-1 text-sm font-bold text-rose-600 tabular-nums md:text-base dark:text-rose-400">
                  -{formatCurrency(waterfall.return_value)}
                </p>
              </div>

              <div className="rounded-lg border border-neutral-100 bg-neutral-50/80 p-3 dark:border-neutral-800 dark:bg-neutral-800/40">
                <span className="text-[10px] font-semibold text-neutral-500 uppercase">
                  = Net Sales
                </span>
                <p className="mt-1 text-sm font-bold text-neutral-900 tabular-nums md:text-base dark:text-white">
                  {formatCurrency(waterfall.net_sales)}
                </p>
              </div>

              <div className="rounded-lg border border-neutral-100 bg-neutral-50/80 p-3 dark:border-neutral-800 dark:bg-neutral-800/40">
                <span className="text-[10px] font-semibold text-neutral-500 uppercase">
                  &minus; HPP Bersih
                </span>
                <p className="mt-1 text-sm font-bold text-neutral-700 tabular-nums md:text-base dark:text-neutral-200">
                  -{formatCurrency(waterfall.net_cogs)}
                </p>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900/40 dark:bg-emerald-950/30">
                <span className="text-[10px] font-semibold text-emerald-700 uppercase dark:text-emerald-300">
                  = Laba Kotor ({waterfall.gross_margin_pct.toFixed(1)}%)
                </span>
                <p className="mt-1 text-sm font-extrabold text-emerald-700 tabular-nums md:text-base dark:text-emerald-400">
                  {formatCurrency(waterfall.gross_profit)}
                </p>
              </div>

              <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3 dark:border-teal-900/40 dark:bg-teal-950/30">
                <span className="text-[10px] font-semibold text-teal-800 uppercase dark:text-teal-300">
                  {waterfall.is_category_filtered
                    ? 'Est. Ops (Global)'
                    : `= Est. Laba Ops (${waterfall.net_operating_margin_pct.toFixed(1)}%)`}
                </span>
                <p
                  className={`mt-1 text-sm font-extrabold tabular-nums md:text-base ${
                    waterfall.net_operating_profit >= 0
                      ? 'text-teal-800 dark:text-teal-300'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatCurrency(waterfall.net_operating_profit)}
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2.5 text-xs dark:border-neutral-800">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-neutral-600 dark:text-neutral-300">
                  Biaya Operasional Periode:{' '}
                  <strong className="tabular-nums">
                    {formatCurrency(waterfall.operational_expense)}
                  </strong>
                </span>
                {gudangId && waterfall.central_operational_expense > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                    <IconInfoCircle size={13} />
                    Hanya biaya cabang ini (biaya pusat{' '}
                    {formatCurrency(waterfall.central_operational_expense)} tidak dialokasikan)
                  </span>
                )}
              </div>

              {opBreakdown.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowOpBreakdown((prev) => !prev)}
                  className="text-brand-600 dark:text-brand-400 inline-flex items-center gap-1 font-semibold hover:underline"
                >
                  <span>{showOpBreakdown ? 'Sembunyikan' : 'Rincian'} Biaya Operasional</span>
                  {showOpBreakdown ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
                </button>
              )}
            </div>

            {showOpBreakdown && opBreakdown.length > 0 && (
              <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-lg bg-neutral-50 p-3 text-xs md:grid-cols-4 dark:bg-neutral-800/40">
                {opBreakdown.map((op) => (
                  <div key={op.kategori} className="flex items-center justify-between gap-2">
                    <span className="truncate text-neutral-600 dark:text-neutral-300">
                      {op.kategori}
                    </span>
                    <span className="font-bold text-neutral-900 tabular-nums dark:text-white">
                      {formatCurrency(op.nominal)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Daily Sales & Profit Summary Card (backward-compatible) */}
        <div className="mb-6 rounded-xl border border-neutral-200 bg-white p-4 md:p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center md:gap-4">
            <div>
              <p className="text-xs font-bold text-neutral-600 md:text-sm dark:text-neutral-400">
                Total Profit Penjualan (Sebelum Retur &amp; Ops)
              </p>
              <p
                className={`text-2xl font-extrabold tracking-tight tabular-nums md:text-3xl ${grandTotal.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
              >
                {formatCurrency(grandTotal.profit)}
              </p>
            </div>

            <div className="hidden h-px w-full bg-neutral-200 sm:block md:mx-4 md:h-12 md:w-px dark:bg-neutral-800" />
            <div className="my-0.5 h-px w-full bg-neutral-200 sm:hidden dark:bg-neutral-800" />

            <div className="grid grid-cols-2 gap-3 md:flex md:gap-8">
              <div>
                <p className="text-xs font-bold text-neutral-500 md:text-sm dark:text-neutral-400">
                  Total Penjualan
                </p>
                <p className="text-base font-bold text-neutral-900 tabular-nums md:text-xl dark:text-white">
                  {formatCurrency(grandTotal.penjualan)}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-neutral-500 md:text-sm dark:text-neutral-400">
                  Margin Profit
                </p>
                <p
                  className={`text-base font-bold tabular-nums md:text-xl ${grandMargin >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                >
                  {grandMargin.toFixed(2)}%
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Trend Chart */}
        <div className="mb-6 overflow-hidden rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <h3 className="mb-4 text-lg font-bold text-neutral-800 dark:text-neutral-200">
            Tren Profit &amp; Penjualan
          </h3>

          <div className="mb-4 flex w-full rounded-xl bg-neutral-100/80 p-1 text-xs shadow-inner backdrop-blur md:hidden dark:bg-neutral-800/80">
            <button
              type="button"
              onClick={() => setActiveTab('sales')}
              className={`flex-1 rounded-lg py-1.5 transition-all ${activeTab === 'sales' ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
            >
              Penjualan
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profit')}
              className={`flex-1 rounded-lg py-1.5 transition-all ${activeTab === 'profit' ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white' : 'text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
            >
              Profit
            </button>
          </div>

          <div className="flex h-[350px] w-full min-w-0 flex-col pt-2 md:h-[450px]">
            {isDesktop ? (
              <div className="flex h-full w-full min-w-0 flex-col gap-4">
                {renderSalesChart()}
                {renderProfitChart()}
              </div>
            ) : (
              <div className="flex h-full w-full min-w-0 flex-col">
                {activeTab === 'sales' ? renderSalesChart() : renderProfitChart()}
              </div>
            )}
          </div>
        </div>

        {/* Category Profit + Low Margin Audit */}
        {(categoryProfit.length > 0 || lowMarginItems.length > 0) && (
          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {categoryProfit.length > 0 && (
              <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
                <h3 className="mb-3 text-base font-bold text-neutral-900 dark:text-white">
                  Profit per Kategori
                </h3>
                <div className="space-y-2.5">
                  {categoryProfit.slice(0, 8).map((cat) => {
                    const widthPct = (Math.abs(cat.profit) / maxCatProfit) * 100;
                    return (
                      <div key={cat.category_name} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-neutral-800 dark:text-neutral-200">
                            {cat.category_name}
                          </span>
                          <span className="shrink-0 tabular-nums">
                            <strong
                              className={
                                cat.profit >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }
                            >
                              {formatCurrency(cat.profit)}
                            </strong>
                            <span className="ml-1.5 text-neutral-500">
                              ({cat.margin_pct.toFixed(1)}%)
                            </span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                          <div
                            className={`h-full rounded-full ${cat.profit >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                            style={{ width: `${Math.min(100, widthPct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                  Audit Margin Rendah / Rugi (&lt; {lowMarginThreshold}%)
                </h3>
                <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-semibold text-neutral-600 tabular-nums dark:bg-neutral-800 dark:text-neutral-300">
                  {lowMarginItems.length} SKU
                </span>
              </div>
              {lowMarginItems.length === 0 ? (
                <div className="flex h-40 items-center justify-center text-sm text-neutral-500">
                  Tidak ada SKU dengan margin di bawah {lowMarginThreshold}% atau HPP Rp 0
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-neutral-50 text-[10px] text-neutral-500 uppercase dark:bg-neutral-800 dark:text-neutral-400">
                      <tr>
                        <th className="px-2.5 py-2">Produk</th>
                        <th className="px-2 py-2 text-right">Qty</th>
                        <th className="px-2 py-2 text-right">Profit</th>
                        <th className="px-2 py-2 text-right">Margin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      {lowMarginItems.map((item) => {
                        const searchKey = encodeURIComponent(item.barcode || item.nama_barang);
                        return (
                          <tr key={item.inventory_id}>
                            <td className="max-w-[180px] px-2.5 py-2">
                              <Link
                                href={`/inventory?search=${searchKey}`}
                                className="inline-flex max-w-full items-center gap-1 truncate font-medium text-neutral-900 hover:underline dark:text-white"
                              >
                                <span className="truncate">{item.nama_barang}</span>
                                <IconExternalLink size={11} className="shrink-0 text-neutral-400" />
                              </Link>
                              {item.has_zero_cost && (
                                <div className="mt-0.5 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                                  <IconAlertTriangle size={10} />
                                  HPP Belum Diisi
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums">{item.total_qty}</td>
                            <td
                              className={`px-2 py-2 text-right font-semibold tabular-nums ${
                                item.total_profit <= 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-neutral-700 dark:text-neutral-300'
                              }`}
                            >
                              {formatCurrency(item.total_profit)}
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums">
                              {item.has_zero_cost ? (
                                <span className="text-amber-700 dark:text-amber-300">N/A</span>
                              ) : (
                                <span
                                  className={`rounded px-1.5 py-0.5 font-bold ${
                                    item.margin_pct <= 0
                                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                                      : 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300'
                                  }`}
                                >
                                  {item.margin_pct.toFixed(1)}%
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Daily Table */}
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full">
              <thead className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
                <tr>
                  <th className="px-4 py-3.5 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Tanggal
                  </th>
                  <th className="px-4 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Total Modal (HPP)
                  </th>
                  <th className="px-4 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Total Penjualan
                  </th>
                  <th className="px-4 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Profit
                  </th>
                  <th className="px-4 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Margin %
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {profitSummary.map((item) => (
                  <tr
                    key={item.date}
                    className="transition-colors hover:bg-neutral-50/70 dark:hover:bg-neutral-800/50"
                  >
                    <td className="px-4 py-3 text-sm font-medium text-neutral-700 tabular-nums dark:text-neutral-300">
                      {item.date}
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-neutral-600 tabular-nums dark:text-neutral-400">
                      {formatCurrency(item.total_modal)}
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-neutral-600 tabular-nums dark:text-neutral-400">
                      {formatCurrency(item.total_penjualan)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right text-sm font-bold tabular-nums ${item.total_profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                    >
                      {formatCurrency(item.total_profit)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right text-sm font-bold tabular-nums ${item.margin_percentage >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                    >
                      {item.margin_percentage.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-neutral-200 bg-neutral-50 font-bold dark:border-neutral-800 dark:bg-neutral-900">
                <tr>
                  <td className="px-4 py-3.5 text-sm text-neutral-900 dark:text-neutral-100">
                    Total Halaman Ini
                  </td>
                  <td className="px-4 py-3.5 text-right text-sm text-neutral-900 tabular-nums dark:text-neutral-100">
                    {formatCurrency(pageTotalModal)}
                  </td>
                  <td className="px-4 py-3.5 text-right text-sm text-neutral-900 tabular-nums dark:text-neutral-100">
                    {formatCurrency(pageTotalPenjualan)}
                  </td>
                  <td
                    className={`px-4 py-3.5 text-right text-sm tabular-nums ${pageTotalProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                  >
                    {formatCurrency(pageTotalProfit)}
                  </td>
                  <td
                    className={`px-4 py-3.5 text-right text-sm tabular-nums ${pageAvgMargin >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                  >
                    {pageAvgMargin.toFixed(1)}%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="block divide-y divide-neutral-100 lg:hidden dark:divide-neutral-800">
            {profitSummary.map((item) => (
              <div key={item.date} className="flex flex-col gap-1.5 p-3 md:gap-2 md:p-4">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-medium text-neutral-900 tabular-nums md:text-base dark:text-neutral-100">
                    {item.date}
                  </div>
                  <div
                    className={`text-[10px] font-bold tabular-nums md:text-xs ${item.margin_percentage >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                  >
                    Margin: {item.margin_percentage.toFixed(1)}%
                  </div>
                </div>
                <div className="mt-0.5 grid grid-cols-2 gap-1.5 md:mt-1 md:gap-2">
                  <div>
                    <span className="text-[10px] text-neutral-500 md:text-xs">Penjualan</span>
                    <div className="text-xs font-medium tabular-nums md:text-sm">
                      {formatCurrency(item.total_penjualan)}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-neutral-500 md:text-xs">Profit</span>
                    <div
                      className={`text-sm font-bold tabular-nums ${item.total_profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                    >
                      {formatCurrency(item.total_profit)}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-neutral-500 md:text-xs">Modal (HPP)</span>
                    <div className="text-[10px] text-neutral-600 tabular-nums md:text-xs dark:text-neutral-400">
                      {formatCurrency(item.total_modal)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
            <div className="flex flex-col gap-1.5 border-t border-neutral-200 bg-neutral-50 p-3 font-bold md:gap-2 md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="mb-0.5 border-b border-neutral-200 pb-1.5 text-xs text-neutral-900 md:mb-1 md:pb-2 md:text-sm dark:border-neutral-700 dark:text-neutral-100">
                Total Halaman Ini
              </div>
              <div className="grid grid-cols-2 gap-1.5 md:gap-2">
                <div>
                  <span className="text-[10px] text-neutral-500 md:text-xs">Penjualan</span>
                  <div className="text-xs font-medium tabular-nums md:text-sm">
                    {formatCurrency(pageTotalPenjualan)}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-neutral-500 md:text-xs">Profit</span>
                  <div
                    className={`text-sm font-bold tabular-nums ${pageTotalProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                  >
                    {formatCurrency(pageTotalProfit)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <ReportPagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          actions={exportButton}
        />
      </ReportState>
    </div>
  );
}
