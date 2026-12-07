import { useState, useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { reportApi, TopSellingItem, downloadAnalyticsCsv } from '@/lib/api/reports';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui';
import { toast } from 'sonner';
import { IconChartBar, IconDownload } from '@tabler/icons-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { ReportState } from '@/components/analytics/ReportState';
import { ReportPagination } from '@/components/analytics/ReportPagination';
import { AnalyticsTooltip } from '@/components/analytics/AnalyticsTooltip';

interface TopItemsReportTabProps {
  startDate: string;
  endDate: string;
  categoryId: string;
  gudangId?: string;
  topItemsSort: 'qty' | 'profit';
}

export function TopItemsReportTab({
  startDate,
  endDate,
  categoryId,
  gudangId,
  topItemsSort,
}: TopItemsReportTabProps) {
  const filterKey = `${startDate}|${endDate}|${categoryId}|${gudangId || ''}|${topItemsSort}`;
  const [pagination, setPagination] = useState({ filterKey, page: 1 });
  const page = pagination.filterKey === filterKey ? pagination.page : 1;
  const setPage = (newPage: number) => setPagination({ filterKey, page: newPage });

  const [isExporting, setIsExporting] = useState(false);
  const ITEMS_PER_PAGE = 50;

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.reports.topItems([
      startDate,
      endDate,
      categoryId,
      gudangId || '',
      topItemsSort,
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
          topItemsSort,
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
      topItemsSort,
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
          topItemsSort,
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
        sortBy: topItemsSort,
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
      <div className="mb-4 flex justify-end">{exportButton}</div>

      <ReportState
        loading={isLoading}
        error={apiError}
        isEmpty={!isLoading && pagedTopItems.length === 0}
        emptyIcon={<IconChartBar className="h-16 w-16" />}
      >
        <div className="mb-6 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <h3 className="mb-4 text-lg font-bold text-neutral-800 dark:text-neutral-200">
            Top 10 Produk ({topItemsSort === 'qty' ? 'Kuantitas' : 'Profit'})
          </h3>
          <div className="h-[300px] w-full min-w-0 md:h-[400px]">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={250}>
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
                    if (topItemsSort === 'qty') return String(val);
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
                {topItemsSort === 'qty' ? (
                  <Bar
                    dataKey="total_qty"
                    name="Qty Terjual"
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
            </ResponsiveContainer>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full">
              <thead className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
                <tr>
                  <th className="w-16 px-4 py-4 text-center text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Rank
                  </th>
                  <th className="px-4 py-4 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Produk
                  </th>
                  <th className="px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Qty Terjual
                  </th>
                  <th className="px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Total Penjualan
                  </th>
                  <th className="px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Total Profit
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {pagedTopItems.map((item: TopSellingItem, index: number) => {
                  const rank = (page - 1) * ITEMS_PER_PAGE + index + 1;
                  return (
                    <tr
                      key={`${item.inventory_id}-${rank}`}
                      className="transition-colors hover:bg-white/50 dark:hover:bg-neutral-800/50"
                    >
                      <td className="px-4 py-3.5 text-center">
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
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-neutral-900 dark:text-neutral-100">
                          {item.nama_barang}
                        </div>
                        {item.kategori && item.kategori !== '-' && (
                          <div className="mt-0.5 text-xs text-neutral-500">{item.kategori}</div>
                        )}
                      </td>
                      <td className="text-brand-600 dark:text-brand-400 px-4 py-3.5 text-right font-bold tabular-nums">
                        {item.total_qty}
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium text-neutral-700 tabular-nums dark:text-neutral-300">
                        {formatCurrency(item.total_sales)}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right font-bold tabular-nums ${item.total_profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                      >
                        {formatCurrency(item.total_profit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-neutral-200 bg-neutral-50 font-bold dark:border-neutral-800 dark:bg-neutral-900">
                <tr>
                  <td
                    colSpan={2}
                    className="px-4 py-4 text-sm text-neutral-900 dark:text-neutral-100"
                  >
                    Total Halaman Ini
                  </td>
                  <td className="text-brand-600 dark:text-brand-400 px-4 py-4 text-right tabular-nums">
                    {pageTotalQty}
                  </td>
                  <td className="px-4 py-4 text-right text-neutral-900 tabular-nums dark:text-neutral-100">
                    {formatCurrency(pageTotalSales)}
                  </td>
                  <td
                    className={`px-4 py-4 text-right tabular-nums ${pageTotalProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                  >
                    {formatCurrency(pageTotalProfit)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="block divide-y divide-neutral-100 lg:hidden dark:divide-neutral-800">
            {pagedTopItems.map((item: TopSellingItem, index: number) => {
              const rank = (page - 1) * ITEMS_PER_PAGE + index + 1;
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
                    <div className="truncate text-sm leading-tight font-medium text-neutral-900 md:text-base dark:text-neutral-100">
                      {item.nama_barang}
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-neutral-100 pt-2 md:mt-3 md:gap-2 md:pt-3 dark:border-neutral-800">
                      <div>
                        <div className="text-[8px] font-semibold text-neutral-500 uppercase md:text-[10px]">
                          Qty
                        </div>
                        <div className="text-brand-600 dark:text-brand-400 text-xs font-bold tabular-nums md:text-sm">
                          {item.total_qty}
                        </div>
                      </div>
                      <div>
                        <div className="text-[8px] font-semibold text-neutral-500 uppercase md:text-[10px]">
                          Penjualan
                        </div>
                        <div className="text-[10px] font-medium tabular-nums md:text-sm">
                          {formatCurrency(item.total_sales)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[8px] font-semibold text-neutral-500 uppercase md:text-[10px]">
                          Profit
                        </div>
                        <div
                          className={`text-[10px] font-bold tabular-nums md:text-sm ${item.total_profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                        >
                          {formatCurrency(item.total_profit)}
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
                  <span className="mb-0.5 block text-[8px] text-neutral-500 uppercase md:mb-1 md:text-[10px]">
                    Qty
                  </span>
                  <div className="text-brand-600 dark:text-brand-400 text-xs font-bold tabular-nums md:text-sm">
                    {pageTotalQty}
                  </div>
                </div>
                <div>
                  <span className="mb-0.5 block text-[8px] text-neutral-500 uppercase md:mb-1 md:text-[10px]">
                    Penjualan
                  </span>
                  <div className="text-[10px] font-medium tabular-nums md:text-sm">
                    {formatCurrency(pageTotalSales)}
                  </div>
                </div>
                <div className="text-right">
                  <span className="mb-0.5 block text-[8px] text-neutral-500 uppercase md:mb-1 md:text-[10px]">
                    Profit
                  </span>
                  <div
                    className={`text-[10px] font-bold tabular-nums md:text-sm ${pageTotalProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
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
