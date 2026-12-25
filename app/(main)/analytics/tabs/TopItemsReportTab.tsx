import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { reportApi, TopSellingItem, downloadAnalyticsCsv } from '@/lib/api/reports';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui';
import { toast } from 'sonner';
import {
  IconChartBar,
  IconDownload,
  IconSearch,
  IconAlertTriangle,
  IconExternalLink,
} from '@tabler/icons-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { ReportState } from '@/components/analytics/ReportState';
import { ReportPagination } from '@/components/analytics/ReportPagination';
import { AnalyticsTooltip } from '@/components/analytics/AnalyticsTooltip';
import { AnalyticsResponsiveContainer } from '@/components/analytics/AnalyticsResponsiveContainer';
import type { AnalyticsThresholds } from '@/lib/analytics/thresholds';

interface TopItemsReportTabProps {
  startDate: string;
  endDate: string;
  categoryId: string;
  gudangId?: string;
  thresholds?: AnalyticsThresholds;
}

export function TopItemsReportTab({
  startDate,
  endDate,
  categoryId,
  gudangId,
  thresholds,
}: TopItemsReportTabProps) {
  const [sortBy, setSortBy] = useState<'qty' | 'profit' | 'sales'>('qty');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [itemType, setItemType] = useState<'all' | 'regular' | 'complimentary'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const filterKey = `${startDate}|${endDate}|${categoryId}|${gudangId || ''}|${sortBy}|${stockFilter}|${itemType}|${debouncedSearch}`;
  const [pagination, setPagination] = useState({ filterKey, page: 1 });
  const page = pagination.filterKey === filterKey ? pagination.page : 1;
  const setPage = (newPage: number) => setPagination({ filterKey, page: newPage });

  const [isExporting, setIsExporting] = useState(false);
  const ITEMS_PER_PAGE = 50;
  const critDays = thresholds?.criticalStockDays ?? 7;

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.reports.topItems([
      startDate,
      endDate,
      categoryId,
      gudangId || '',
      sortBy,
      stockFilter,
      itemType,
      debouncedSearch,
      page,
    ]),
    queryFn: async () =>
      unwrapApiResult({
        data: await reportApi.getTopSellingItems(
          startDate || undefined,
          endDate || undefined,
          categoryId || undefined,
          { page, limit: ITEMS_PER_PAGE },
          gudangId || undefined,
          sortBy,
          { search: debouncedSearch || undefined, stockFilter, itemType },
        ),
        error: null,
      }),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5,
  });

  const apiError = data?.error ? data.error.message : error ? (error as Error).message : null;
  const pagedTopItems = useMemo(() => data?.data || [], [data?.data]);
  const totalPages = Math.ceil((data?.total || 0) / ITEMS_PER_PAGE) || 1;

  // Chart always displays top 10 (from page 1)
  const { data: top10Res } = useQuery({
    queryKey: queryKeys.reports.topItems([
      startDate,
      endDate,
      categoryId,
      gudangId || '',
      sortBy,
      stockFilter,
      itemType,
      debouncedSearch,
      'chart-top10',
    ]),
    queryFn: async () =>
      unwrapApiResult({
        data: await reportApi.getTopSellingItems(
          startDate || undefined,
          endDate || undefined,
          categoryId || undefined,
          { page: 1, limit: 10 },
          gudangId || undefined,
          sortBy,
          { search: debouncedSearch || undefined, stockFilter, itemType },
        ),
        error: null,
      }),
    enabled: page > 1,
    staleTime: 1000 * 60 * 5,
  });

  const chartData = useMemo(() => {
    if (page === 1) return pagedTopItems.slice(0, 10);
    return (top10Res?.data || []).slice(0, 10);
  }, [page, pagedTopItems, top10Res?.data]);

  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const { truncated } = await downloadAnalyticsCsv({
        type: 'top_items',
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        categoryId: categoryId || undefined,
        gudangId: gudangId || undefined,
        sortBy,
        search: debouncedSearch || undefined,
        stockFilter,
        itemType,
      });
      if (truncated) {
        toast.warning('Ekspor dibatasi maksimal 50.000 baris.');
      } else {
        toast.success('CSV Top Items berhasil diunduh');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Terjadi kesalahan saat mengekspor');
    } finally {
      setIsExporting(false);
    }
  };

  const pageTotalQty = useMemo(
    () =>
      pagedTopItems.reduce((sum: number, item: TopSellingItem) => sum + Number(item.total_qty), 0),
    [pagedTopItems],
  );
  const pageTotalSales = useMemo(
    () =>
      pagedTopItems.reduce(
        (sum: number, item: TopSellingItem) => sum + Number(item.total_sales),
        0,
      ),
    [pagedTopItems],
  );
  const pageTotalProfit = useMemo(
    () =>
      pagedTopItems.reduce(
        (sum: number, item: TopSellingItem) => sum + Number(item.total_profit),
        0,
      ),
    [pagedTopItems],
  );

  const exportButton = (
    <Button
      onClick={handleExportCSV}
      disabled={pagedTopItems.length === 0 || isExporting}
      variant="secondary"
      size="sm"
      className="h-9 w-auto shrink-0"
    >
      <IconDownload size={18} />
      <span>{isExporting ? 'Mengekspor...' : 'Export CSV'}</span>
    </Button>
  );

  return (
    <div className="space-y-4">
      {/* Toolbar: Sort, Search, Stock Filter & Export */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3.5 md:flex-row md:items-center md:justify-between dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-neutral-100 p-1 text-xs dark:bg-neutral-800">
            {(
              [
                { id: 'qty', label: 'Qty' },
                { id: 'profit', label: 'Profit' },
                { id: 'sales', label: 'Omzet' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortBy(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 font-medium transition-all ${
                  sortBy === opt.id
                    ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex rounded-xl bg-neutral-100 p-1 text-xs dark:bg-neutral-800">
            {(
              [
                { id: 'all', label: 'Semua Stok' },
                { id: 'low', label: 'Tipis' },
                { id: 'out', label: 'Habis' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStockFilter(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 font-medium transition-all ${
                  stockFilter === opt.id
                    ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex rounded-xl bg-neutral-100 p-1 text-xs dark:bg-neutral-800">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'regular', label: 'Reguler' },
                { id: 'complimentary', label: 'Pelengkap Gratis' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setItemType(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 font-medium transition-all ${
                  itemType === opt.id
                    ? 'bg-white font-semibold text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                    : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 md:w-64">
            <label htmlFor="top-items-search" className="sr-only">
              Cari produk atau barcode
            </label>
            <IconSearch
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
            />
            <input
              id="top-items-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari produk / barcode..."
              className="h-9 w-full rounded-lg border border-neutral-200 bg-neutral-50 pr-3 pl-9 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none md:text-sm dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
            />
          </div>
          {exportButton}
        </div>
      </div>

      <ReportState
        loading={isLoading}
        error={apiError}
        isEmpty={!isLoading && pagedTopItems.length === 0}
        emptyIcon={<IconChartBar className="h-16 w-16" />}
      >
        <div className="mb-6 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <h3 className="mb-4 text-lg font-bold text-neutral-800 dark:text-neutral-200">
            Top 10 Produk ({sortBy === 'qty' ? 'Kuantitas' : sortBy === 'profit' ? 'Profit' : 'Omzet'})
          </h3>
          <div className="h-[300px] w-full min-w-0 md:h-[400px]">
            <AnalyticsResponsiveContainer minWidth={0} minHeight={250}>
              <BarChart
                layout="vertical"
                data={chartData}
                margin={{ top: 5, right: 30, left: 10, bottom: 5 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  opacity={0.2}
                  horizontal={false}
                  vertical={true}
                />
                <XAxis
                  type="number"
                  tickFormatter={(val) => {
                    if (sortBy === 'qty') return String(val);
                    if (val >= 1000000) return `Rp${(val / 1000000).toFixed(1)}jt`;
                    if (val >= 1000) return `Rp${(val / 1000).toFixed(0)}k`;
                    return `Rp${val}`;
                  }}
                  tick={{ fontSize: '11px', fill: '#6b7280' }}
                />
                <YAxis
                  dataKey="nama_barang"
                  type="category"
                  tick={{ fontSize: '11px', fill: '#6b7280' }}
                  width={140}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  content={
                    <AnalyticsTooltip
                      labelFormatter={(label) => String(label || '')}
                      valueFormatter={(val, name, entry) => {
                        if (entry?.dataKey === 'total_qty') {
                          return [`${Number(val || 0)} pcs`, 'Qty Terjual'];
                        }
                        return [
                          formatCurrency(Number(val || 0)),
                          entry?.dataKey === 'total_sales' ? 'Total Penjualan' : 'Total Profit',
                        ];
                      }}
                    />
                  }
                  cursor={{ fill: 'rgba(156, 163, 175, 0.1)' }}
                  wrapperStyle={{ pointerEvents: 'none' }}
                  isAnimationActive={false}
                />
                <Legend wrapperStyle={{ paddingTop: '10px' }} />
                {sortBy === 'qty' ? (
                  <Bar
                    dataKey="total_qty"
                    name="Qty Terjual"
                    fill="#3b82f6"
                    radius={[0, 4, 4, 0]}
                    maxBarSize={25}
                  />
                ) : sortBy === 'sales' ? (
                  <Bar
                    dataKey="total_sales"
                    name="Total Penjualan"
                    fill="#3b82f6"
                    radius={[0, 4, 4, 0]}
                    maxBarSize={25}
                  />
                ) : (
                  <>
                    <Bar
                      dataKey="total_sales"
                      name="Total Penjualan"
                      fill="#3b82f6"
                      radius={[0, 4, 4, 0]}
                      maxBarSize={15}
                    />
                    <Bar
                      dataKey="total_profit"
                      name="Total Profit"
                      fill="#10b981"
                      radius={[0, 4, 4, 0]}
                      maxBarSize={15}
                    />
                  </>
                )}
              </BarChart>
            </AnalyticsResponsiveContainer>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full">
              <thead className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
                <tr>
                  <th className="w-14 px-3 py-3.5 text-center text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Rank
                  </th>
                  <th className="px-3 py-3.5 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Produk
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Stok
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Qty
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Penjualan
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Profit
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Margin
                  </th>
                  <th className="px-3 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Porsi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {pagedTopItems.map((item: TopSellingItem, index: number) => {
                  const rank = (page - 1) * ITEMS_PER_PAGE + index + 1;
                  const isCritical =
                    (item.current_stock ?? 0) <= 0 ||
                    (item.days_of_supply !== null &&
                      item.days_of_supply !== undefined &&
                      item.days_of_supply < critDays);
                  const searchKey = encodeURIComponent(item.barcode || item.nama_barang);
                  return (
                    <tr
                      key={`${item.inventory_id}-${rank}`}
                      className="transition-colors hover:bg-neutral-50/70 dark:hover:bg-neutral-800/50"
                    >
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                            rank === 1
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400'
                              : rank === 2
                                ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                : rank === 3
                                  ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-400'
                                  : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                          }`}
                        >
                          {rank}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/inventory?search=${searchKey}`}
                            className="font-medium text-neutral-900 hover:underline dark:text-neutral-100"
                          >
                            {item.nama_barang}
                          </Link>
                          <IconExternalLink size={12} className="text-neutral-400" />
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
                          {item.kategori && item.kategori !== '-' && <span>{item.kategori}</span>}
                          {item.has_zero_cost && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                              HPP Rp 0
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-bold ${
                            isCritical
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                              : 'text-neutral-700 dark:text-neutral-300'
                          }`}
                          title={
                            item.days_of_supply !== null && item.days_of_supply !== undefined
                              ? `Estimasi habis ~${item.days_of_supply} hari`
                              : undefined
                          }
                        >
                          {isCritical && <IconAlertTriangle size={12} />}
                          {item.current_stock ?? 0}
                        </span>
                      </td>
                      <td className="text-brand-600 dark:text-brand-400 px-3 py-3 text-right text-sm font-bold tabular-nums">
                        <div>{item.total_qty}</div>
                        {itemType === 'all' && (item.complimentary_qty ?? 0) > 0 && (
                          <div className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                            {item.regular_qty ?? 0} reg · {item.complimentary_qty} gratis
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right text-sm font-medium text-neutral-700 tabular-nums dark:text-neutral-300">
                        {formatCurrency(item.total_sales)}
                      </td>
                      <td
                        className={`px-3 py-3 text-right text-sm font-bold tabular-nums ${item.total_profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                      >
                        {formatCurrency(item.total_profit)}
                      </td>
                      <td className="px-3 py-3 text-right text-xs font-semibold text-neutral-700 tabular-nums dark:text-neutral-300">
                        {(item.margin_pct ?? 0).toFixed(1)}%
                      </td>
                      <td className="px-3 py-3 text-right text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                        {(item.revenue_share_pct ?? 0).toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-neutral-200 bg-neutral-50 font-bold dark:border-neutral-800 dark:bg-neutral-900">
                <tr>
                  <td
                    colSpan={3}
                    className="px-3 py-3.5 text-sm text-neutral-900 dark:text-neutral-100"
                  >
                    Total Halaman Ini
                  </td>
                  <td className="text-brand-600 dark:text-brand-400 px-3 py-3.5 text-right text-sm tabular-nums">
                    {pageTotalQty}
                  </td>
                  <td className="px-3 py-3.5 text-right text-sm text-neutral-900 tabular-nums dark:text-neutral-100">
                    {formatCurrency(pageTotalSales)}
                  </td>
                  <td
                    className={`px-3 py-3.5 text-right text-sm tabular-nums ${pageTotalProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                  >
                    {formatCurrency(pageTotalProfit)}
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="block divide-y divide-neutral-100 lg:hidden dark:divide-neutral-800">
            {pagedTopItems.map((item: TopSellingItem, index: number) => {
              const rank = (page - 1) * ITEMS_PER_PAGE + index + 1;
              const isCritical =
                (item.current_stock ?? 0) <= 0 ||
                (item.days_of_supply !== null &&
                  item.days_of_supply !== undefined &&
                  item.days_of_supply < critDays);
              return (
                <div key={`${item.inventory_id}-${rank}`} className="flex gap-2 p-3 md:gap-3 md:p-4">
                  <div className="pt-0.5">
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold tabular-nums md:h-6 md:w-6 md:text-xs ${
                        rank === 1
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400'
                          : rank === 2
                            ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            : rank === 3
                              ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-400'
                              : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                      }`}
                    >
                      {rank}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="truncate text-sm leading-tight font-medium text-neutral-900 md:text-base dark:text-neutral-100">
                        {item.nama_barang}
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                          isCritical
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                            : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'
                        }`}
                      >
                        Stok: {item.current_stock ?? 0}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1.5 border-t border-neutral-100 pt-2 dark:border-neutral-800">
                      <div>
                        <div className="text-[9px] font-semibold text-neutral-500 uppercase">
                          Qty
                        </div>
                        <div className="text-brand-600 dark:text-brand-400 text-xs font-bold tabular-nums">
                          {item.total_qty}
                        </div>
                        {itemType === 'all' && (item.complimentary_qty ?? 0) > 0 && (
                          <div className="text-[9px] font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
                            {item.regular_qty ?? 0} reg · {item.complimentary_qty} grt
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-[9px] font-semibold text-neutral-500 uppercase">
                          Penjualan
                        </div>
                        <div className="text-[11px] font-medium tabular-nums">
                          {formatCurrency(item.total_sales)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] font-semibold text-neutral-500 uppercase">
                          Profit
                        </div>
                        <div
                          className={`text-[11px] font-bold tabular-nums ${item.total_profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                        >
                          {formatCurrency(item.total_profit)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[9px] font-semibold text-neutral-500 uppercase">
                          Margin
                        </div>
                        <div className="text-[11px] font-semibold tabular-nums">
                          {(item.margin_pct ?? 0).toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="flex flex-col gap-1.5 border-t border-neutral-200 bg-neutral-50 p-3 font-bold md:gap-2 md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="mb-0.5 border-b border-neutral-200 pb-1.5 text-xs text-neutral-900 md:mb-1 md:pb-2 md:text-sm dark:border-neutral-700 dark:text-neutral-100">
                Total Halaman Ini
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-sm md:gap-2">
                <div>
                  <span className="mb-0.5 block text-[9px] text-neutral-500 uppercase">Qty</span>
                  <div className="text-brand-600 dark:text-brand-400 text-xs font-bold tabular-nums md:text-sm">
                    {pageTotalQty}
                  </div>
                </div>
                <div>
                  <span className="mb-0.5 block text-[9px] text-neutral-500 uppercase">
                    Penjualan
                  </span>
                  <div className="text-xs font-medium tabular-nums md:text-sm">
                    {formatCurrency(pageTotalSales)}
                  </div>
                </div>
                <div className="text-right">
                  <span className="mb-0.5 block text-[9px] text-neutral-500 uppercase">Profit</span>
                  <div
                    className={`text-xs font-bold tabular-nums md:text-sm ${pageTotalProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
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
