import { useId, useState, useMemo } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { reportApi, downloadAnalyticsCsv } from '@/lib/api/reports';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui';
import { toast } from 'sonner';
import { IconShoppingCart, IconDownload, IconExternalLink } from '@tabler/icons-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { ReportState } from '@/components/analytics/ReportState';
import { ReportPagination } from '@/components/analytics/ReportPagination';
import {
  AnalyticsTooltip,
  formatDateLabelWIB,
  formatShortDateTickWIB,
} from '@/components/analytics/AnalyticsTooltip';
import { AnalyticsResponsiveContainer } from '@/components/analytics/AnalyticsResponsiveContainer';

interface SalesReportTabProps {
  startDate: string;
  endDate: string;
  categoryId: string;
  gudangId?: string;
}

export function SalesReportTab({ startDate, endDate, categoryId, gudangId }: SalesReportTabProps) {
  const filterKey = `${startDate}|${endDate}|${categoryId}|${gudangId || ''}`;
  const [pagination, setPagination] = useState({ filterKey, page: 1 });
  const page = pagination.filterKey === filterKey ? pagination.page : 1;
  const setPage = (newPage: number) => setPagination({ filterKey, page: newPage });

  const [isExporting, setIsExporting] = useState(false);
  const ITEMS_PER_PAGE = 50;
  const uid = useId();
  const gradSalesId = `colorSales-${uid}`;
  const gradCashId = `colorCash-${uid}`;
  const gradQrisId = `colorQris-${uid}`;

  const [activeSeries, setActiveSeries] = useState<Record<string, boolean>>({
    total_cash: true,
    total_qris: true,
    total_sales: true,
  });

  const toggleSeries = (e: any) => {
    if (e.dataKey) {
      setActiveSeries((prev) => ({
        ...prev,
        [e.dataKey]: !prev[e.dataKey],
      }));
    }
  };

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.reports.sales([startDate, endDate, categoryId, gudangId || '', page]),
    queryFn: async () => {
      const res = await reportApi.getSalesReport(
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
    queryKey: queryKeys.reports.sales([startDate, endDate, categoryId, gudangId || '', 'chart-365']),
    queryFn: async () => {
      const res = await reportApi.getSalesReport(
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

  const salesSummary = useMemo(() => data?.data || [], [data?.data]);
  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE) || 1;
  const grandTotal = data?.grandTotal || { sales: 0, cash: 0, qris: 0 };
  const totalPayments = grandTotal.cash + grandTotal.qris;
  const cashPct = totalPayments > 0 ? (grandTotal.cash / totalPayments) * 100 : 0;
  const qrisPct = totalPayments > 0 ? (grandTotal.qris / totalPayments) * 100 : 0;

  const chartData = useMemo(() => {
    const source = totalCount > ITEMS_PER_PAGE && fullChartRes?.data ? fullChartRes.data : salesSummary;
    return source.toReversed();
  }, [totalCount, fullChartRes?.data, salesSummary]);

  const buildHistoryUrl = (date: string) => {
    const params = new URLSearchParams({
      type: 'penjualan',
      startDate: date,
      endDate: date,
    });
    if (gudangId) params.set('gudangId', gudangId);
    return `/transactions/history?${params.toString()}`;
  };

  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const { truncated } = await downloadAnalyticsCsv({
        type: 'sales',
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        categoryId: categoryId || undefined,
        gudangId: gudangId || undefined,
      });
      if (truncated) {
        toast.warning('Ekspor dibatasi maksimal 50.000 baris.');
      } else {
        toast.success('CSV Laporan Penjualan berhasil diunduh');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Terjadi kesalahan saat mengekspor');
    } finally {
      setIsExporting(false);
    }
  };

  const pageTotalSales = useMemo(
    () => salesSummary.reduce((sum, item) => sum + item.total_sales, 0),
    [salesSummary],
  );
  const pageTotalCash = useMemo(
    () => salesSummary.reduce((sum, item) => sum + (item.total_cash || 0), 0),
    [salesSummary],
  );
  const pageTotalQris = useMemo(
    () => salesSummary.reduce((sum, item) => sum + (item.total_qris || 0), 0),
    [salesSummary],
  );
  const pageTotalItems = useMemo(
    () => salesSummary.reduce((sum, item) => sum + (item.total_items || 0), 0),
    [salesSummary],
  );
  const pageTotalTx = useMemo(
    () => salesSummary.reduce((sum, item) => sum + item.transaction_count, 0),
    [salesSummary],
  );

  const exportButton = (
    <Button
      onClick={handleExportCSV}
      disabled={salesSummary.length === 0 || isExporting}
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
        error={error ? (error as Error).message : null}
        isEmpty={!isLoading && salesSummary.length === 0}
        emptyIcon={<IconShoppingCart className="h-16 w-16" />}
      >
        <div className="mb-6 rounded-xl border border-neutral-200 bg-white p-4 md:p-6 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center md:gap-4">
            <div>
              <p className="text-xs font-bold text-neutral-600 md:text-sm dark:text-neutral-400">
                Grand Total Penjualan
              </p>
              <p className="text-2xl font-extrabold tracking-tight text-neutral-900 tabular-nums md:text-4xl dark:text-white">
                {formatCurrency(grandTotal.sales)}
              </p>
            </div>

            <div className="hidden h-px w-full bg-neutral-200 sm:block md:mx-4 md:h-12 md:w-px dark:bg-neutral-800" />
            <div className="my-0.5 h-px w-full bg-neutral-200 sm:hidden dark:bg-neutral-800" />

            <div className="grid grid-cols-2 gap-3 md:flex md:gap-8">
              <div>
                <p className="text-xs font-bold text-neutral-500 md:text-sm dark:text-neutral-400">
                  Total Cash{' '}
                  <span className="ml-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                    {cashPct.toFixed(1)}%
                  </span>
                </p>
                <p className="text-base font-bold text-emerald-600 tabular-nums md:text-xl dark:text-emerald-400">
                  {formatCurrency(grandTotal.cash)}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-neutral-500 md:text-sm dark:text-neutral-400">
                  Total QRIS{' '}
                  <span className="ml-1 rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-bold text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
                    {qrisPct.toFixed(1)}%
                  </span>
                </p>
                <p className="text-base font-bold text-purple-600 tabular-nums md:text-xl dark:text-purple-400">
                  {formatCurrency(grandTotal.qris)}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="mb-6 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <h3 className="mb-4 text-lg font-bold text-neutral-800 dark:text-neutral-200">
            Tren Penjualan
          </h3>
          <div className="h-[250px] w-full min-w-0 md:h-[350px]">
            <AnalyticsResponsiveContainer minWidth={0} minHeight={200}>
              <AreaChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <defs>
                  <linearGradient id={gradSalesId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id={gradCashId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id={gradQrisId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: '12px', fill: '#6b7280' }}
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
                  tick={{ fontSize: '11px', fill: '#6b7280' }}
                  width={45}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  content={
                    <AnalyticsTooltip
                      labelFormatter={formatDateLabelWIB}
                      valueFormatter={(val, name) => [formatCurrency(Number(val || 0)), name]}
                    />
                  }
                />
                <Legend
                  wrapperStyle={{ paddingTop: '20px' }}
                  onClick={toggleSeries}
                  formatter={(value, entry) => {
                    const { dataKey } = entry as any;
                    const isActive = activeSeries[dataKey as string];
                    return (
                      <span
                        className={`cursor-pointer transition-colors ${isActive ? 'text-neutral-700 dark:text-neutral-300' : 'text-neutral-400 line-through dark:text-neutral-600'}`}
                      >
                        {value}
                      </span>
                    );
                  }}
                />
                <Area
                  hide={!activeSeries.total_cash}
                  type="monotone"
                  dataKey="total_cash"
                  name="Cash"
                  stroke="#10b981"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill={`url(#${gradCashId})`}
                />
                <Area
                  hide={!activeSeries.total_qris}
                  type="monotone"
                  dataKey="total_qris"
                  name="QRIS"
                  stroke="#8b5cf6"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill={`url(#${gradQrisId})`}
                />
                <Area
                  hide={!activeSeries.total_sales}
                  type="monotone"
                  dataKey="total_sales"
                  name="Penjualan"
                  stroke="#3b82f6"
                  strokeWidth={3}
                  fillOpacity={0}
                  fill="transparent"
                />
              </AreaChart>
            </AnalyticsResponsiveContainer>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full">
              <thead className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
                <tr>
                  <th className="px-4 py-3.5 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Tanggal
                  </th>
                  <th className="px-4 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Transaksi
                  </th>
                  <th className="px-4 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Total Item
                  </th>
                  <th className="px-4 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Cash
                  </th>
                  <th className="px-4 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    QRIS
                  </th>
                  <th className="px-4 py-3.5 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Total Penjualan
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {salesSummary.map((item) => (
                  <tr
                    key={item.date}
                    className="transition-colors hover:bg-neutral-50/70 dark:hover:bg-neutral-800/50"
                  >
                    <td className="px-4 py-3 text-sm font-medium tabular-nums">
                      <Link
                        href={buildHistoryUrl(item.date)}
                        className="text-brand-600 dark:text-brand-400 inline-flex items-center gap-1.5 hover:underline"
                        title="Lihat riwayat transaksi pada tanggal ini"
                      >
                        <span>{item.date}</span>
                        <IconExternalLink size={13} />
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-neutral-700 tabular-nums dark:text-neutral-300">
                      {item.transaction_count}
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-neutral-700 tabular-nums dark:text-neutral-300">
                      {item.total_items}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-medium text-emerald-600 tabular-nums dark:text-emerald-400">
                      {formatCurrency(item.total_cash)}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-medium text-purple-600 tabular-nums dark:text-purple-400">
                      {formatCurrency(item.total_qris)}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-bold text-neutral-900 tabular-nums dark:text-neutral-100">
                      {formatCurrency(item.total_sales)}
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
                    {pageTotalTx}
                  </td>
                  <td className="px-4 py-3.5 text-right text-sm text-neutral-900 tabular-nums dark:text-neutral-100">
                    {pageTotalItems}
                  </td>
                  <td className="px-4 py-3.5 text-right text-sm text-emerald-600 tabular-nums dark:text-emerald-400">
                    {formatCurrency(pageTotalCash)}
                  </td>
                  <td className="px-4 py-3.5 text-right text-sm text-purple-600 tabular-nums dark:text-purple-400">
                    {formatCurrency(pageTotalQris)}
                  </td>
                  <td className="px-4 py-3.5 text-right text-sm text-neutral-900 tabular-nums dark:text-neutral-100">
                    {formatCurrency(pageTotalSales)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="block divide-y divide-neutral-100 lg:hidden dark:divide-neutral-800">
            {salesSummary.map((item) => (
              <div key={item.date} className="flex items-center justify-between p-3 md:p-4">
                <div>
                  <Link
                    href={buildHistoryUrl(item.date)}
                    className="text-brand-600 dark:text-brand-400 inline-flex items-center gap-1 text-sm font-medium tabular-nums hover:underline md:text-base"
                  >
                    {item.date}
                    <IconExternalLink size={13} />
                  </Link>
                  <div className="text-xs text-neutral-500 tabular-nums md:text-sm">
                    {item.transaction_count} Trx • {item.total_items} item
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <span className="text-brand-600 dark:text-brand-400 text-sm font-bold md:text-base">
                    {formatCurrency(item.total_sales)}
                  </span>
                  <div className="mt-0.5 flex flex-col items-end text-[10px] text-neutral-500 md:text-xs">
                    <span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        C: {formatCurrency(item.total_cash)}
                      </span>{' '}
                      •{' '}
                      <span className="text-purple-600 dark:text-purple-400">
                        Q: {formatCurrency(item.total_qris)}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-neutral-200 bg-neutral-50 p-3 font-bold md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div>
                <div className="text-xs text-neutral-900 md:text-sm dark:text-neutral-100">
                  Total Halaman Ini
                </div>
                <div className="text-[10px] text-neutral-500 tabular-nums md:text-xs">
                  {pageTotalTx} Trx • {pageTotalItems} item
                </div>
              </div>
              <div className="text-right tabular-nums">
                <span className="text-brand-600 dark:text-brand-400 text-sm font-bold md:text-base">
                  {formatCurrency(pageTotalSales)}
                </span>
                <div className="mt-0.5 flex flex-col items-end text-[10px] md:text-xs">
                  <span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      C: {formatCurrency(pageTotalCash)}
                    </span>{' '}
                    •{' '}
                    <span className="text-purple-600 dark:text-purple-400">
                      Q: {formatCurrency(pageTotalQris)}
                    </span>
                  </span>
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
