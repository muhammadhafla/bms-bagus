import { useId, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { analyticsApi, ReturnAnalytics } from '@/lib/api';
import { downloadAnalyticsCsv } from '@/lib/api/reports';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui';
import { toast } from 'sonner';
import {
  IconRotateClockwise2,
  IconPackage,
  IconAlertCircle,
  IconDownload,
  IconPercentage,
  IconReceiptRefund,
  IconExternalLink,
} from '@tabler/icons-react';
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { ReportState } from '@/components/analytics/ReportState';
import {
  AnalyticsTooltip,
  formatDateLabelWIB,
  formatShortDateTickWIB,
} from '@/components/analytics/AnalyticsTooltip';
import { AnalyticsResponsiveContainer } from '@/components/analytics/AnalyticsResponsiveContainer';
import type { AnalyticsThresholds } from '@/lib/analytics/thresholds';

interface ReturnsReportTabProps {
  startDate: string;
  endDate: string;
  gudangId?: string;
  thresholds?: AnalyticsThresholds;
}

export function ReturnsReportTab({
  startDate,
  endDate,
  gudangId,
  thresholds,
}: ReturnsReportTabProps) {
  const [isExporting, setIsExporting] = useState(false);
  const uid = useId();
  const gradRetId = `colorRet-${uid}`;
  const warnPct = thresholds?.returnRateWarningPct ?? 3;

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.analytics.returns(startDate, endDate, gudangId),
    queryFn: async () =>
      unwrapApiResult(
        await analyticsApi.getReturnAnalytics(
          startDate || undefined,
          endDate || undefined,
          gudangId || undefined,
        ),
      ),
    staleTime: 1000 * 60 * 5,
  });

  const returnData: ReturnAnalytics = data || {
    kpi: {
      total_revenue_returned: 0,
      return_cogs: 0,
      total_transactions: 0,
      gross_sales: 0,
      total_sales_transactions: 0,
      return_rate_revenue_pct: 0,
      return_rate_tx_pct: 0,
    },
    top_items: [],
    reasons: [],
    daily_trend: [],
  };

  const COLORS = ['#ef4444', '#f97316', '#f59e0b', '#84cc16', '#06b6d4', '#8b5cf6'];
  const isEmpty = !isLoading && returnData.kpi.total_transactions === 0;
  const returnRatePct = Number(returnData.kpi.return_rate_revenue_pct || 0);
  const isHighReturn = returnRatePct > warnPct;

  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const { truncated } = await downloadAnalyticsCsv({
        type: 'returns',
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        gudangId: gudangId || undefined,
      });
      if (truncated) {
        toast.warning('Ekspor dibatasi maksimal 50.000 baris.');
      } else {
        toast.success('CSV Laporan Retur berhasil diunduh');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Terjadi kesalahan saat mengekspor');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="mb-4 flex justify-end">
        <Button
          onClick={handleExportCSV}
          disabled={returnData.kpi.total_transactions === 0 || isExporting}
          variant="secondary"
          size="sm"
          className="h-9 w-auto shrink-0"
        >
          <IconDownload size={18} />
          <span>{isExporting ? 'Mengekspor...' : 'Export CSV'}</span>
        </Button>
      </div>

      <ReportState
        loading={isLoading}
        error={error ? (error as Error).message : null}
        isEmpty={isEmpty}
        emptyIcon={<IconRotateClockwise2 className="h-16 w-16" />}
        emptyTitle="Tidak ada data retur"
        emptyDescription="Tidak ada data retur penjualan pada periode ini."
      >
        <div className="animate-fade-in-up space-y-6">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                <IconRotateClockwise2 size={16} className="text-red-500" />
                <span>Total Nominal Retur</span>
              </div>
              <h3 className="mt-1.5 text-lg font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
                {formatCurrency(returnData.kpi.total_revenue_returned)}
              </h3>
              <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
                Dari omzet {formatCurrency(returnData.kpi.gross_sales || 0)}
              </p>
            </div>

            <div
              className={`rounded-xl border bg-white p-4 dark:bg-neutral-900 ${
                isHighReturn
                  ? 'border-rose-300 dark:border-rose-800'
                  : 'border-neutral-200 dark:border-neutral-800'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                <IconPercentage
                  size={16}
                  className={isHighReturn ? 'text-rose-500' : 'text-emerald-500'}
                />
                <span>Return Rate (% Omzet)</span>
              </div>
              <h3
                className={`mt-1.5 text-lg font-extrabold tabular-nums md:text-2xl ${
                  isHighReturn
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {returnRatePct.toFixed(2)}%
              </h3>
              <p className="mt-0.5 text-[11px] text-neutral-500">
                Ambang waspada: &gt; {warnPct}%
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                <IconAlertCircle size={16} className="text-orange-500" />
                <span>Transaksi Retur</span>
              </div>
              <h3 className="mt-1.5 text-lg font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
                {returnData.kpi.total_transactions}
              </h3>
              <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
                {Number(returnData.kpi.return_rate_tx_pct || 0).toFixed(2)}% dari{' '}
                {returnData.kpi.total_sales_transactions || 0} transaksi
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                <IconReceiptRefund size={16} className="text-neutral-500" />
                <span>HPP Barang Retur</span>
              </div>
              <h3 className="mt-1.5 text-lg font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
                {formatCurrency(returnData.kpi.return_cogs || 0)}
              </h3>
              <p className="mt-0.5 text-[11px] text-neutral-500">
                Nilai modal barang yang diretur
              </p>
            </div>
          </div>

          {/* Daily Trend Chart */}
          {returnData.daily_trend && returnData.daily_trend.length > 0 && (
            <div className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
              <h3 className="mb-4 text-base font-bold text-neutral-900 dark:text-white">
                Tren Nominal Retur Harian
              </h3>
              <div className="h-[220px] w-full min-w-0">
                <AnalyticsResponsiveContainer minWidth={0} minHeight={180}>
                  <AreaChart
                    data={returnData.daily_trend}
                    margin={{ top: 10, right: 20, left: 10, bottom: 5 }}
                  >
                    <defs>
                      <linearGradient id={gradRetId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: '11px', fill: '#6b7280' }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={formatShortDateTickWIB}
                    />
                    <YAxis
                      tick={{ fontSize: '11px', fill: '#6b7280' }}
                      tickLine={false}
                      axisLine={false}
                      width={45}
                      tickFormatter={(val) => {
                        if (val >= 1000000) return `${(val / 1000000).toFixed(0)}jt`;
                        if (val >= 1000) return `${(val / 1000).toFixed(0)}k`;
                        return String(val);
                      }}
                    />
                    <Tooltip
                      content={
                        <AnalyticsTooltip
                          labelFormatter={formatDateLabelWIB}
                          valueFormatter={(val, name) => [
                            name === 'return_count'
                              ? `${Number(val || 0)} retur`
                              : formatCurrency(Number(val || 0)),
                            name === 'return_count' ? 'Jumlah Retur' : 'Nilai Retur',
                          ]}
                        />
                      }
                    />
                    <Area
                      type="monotone"
                      dataKey="return_value"
                      name="Nilai Retur"
                      stroke="#ef4444"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill={`url(#${gradRetId})`}
                    />
                  </AreaChart>
                </AnalyticsResponsiveContainer>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Top Returned Items */}
            <div className="flex flex-col rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="mb-4 flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400">
                  <IconPackage className="h-4 w-4" />
                </div>
                <h3 className="font-semibold text-neutral-900 dark:text-white">
                  Barang Sering Diretur
                </h3>
              </div>

              <div className="flex-1 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-neutral-50 text-xs text-neutral-500 uppercase dark:bg-neutral-800/50 dark:text-neutral-400">
                    <tr>
                      <th className="rounded-l-lg px-3 py-2.5 font-medium">Nama Barang</th>
                      <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                      <th className="px-3 py-2.5 text-right font-medium">% Retur</th>
                      <th className="rounded-r-lg px-3 py-2.5 text-right font-medium">Nilai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {returnData.top_items.map((item, idx) => {
                      const searchKey = encodeURIComponent(item.barcode || item.nama_barang);
                      return (
                        <tr
                          key={item.inventory_id || idx}
                          className="transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                        >
                          <td className="px-3 py-2.5 font-medium text-neutral-900 dark:text-white">
                            <Link
                              href={`/inventory?search=${searchKey}`}
                              className="inline-flex items-center gap-1 hover:underline"
                            >
                              <span>{item.nama_barang}</span>
                              <IconExternalLink size={12} className="text-neutral-400" />
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-right text-neutral-600 tabular-nums dark:text-neutral-300">
                            {item.total_qty}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {item.return_rate_pct !== null && item.return_rate_pct !== undefined ? (
                              <span
                                className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                                  item.return_rate_pct > warnPct
                                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                                    : 'text-neutral-600 dark:text-neutral-300'
                                }`}
                              >
                                {item.return_rate_pct.toFixed(1)}%
                              </span>
                            ) : (
                              <span className="text-xs text-neutral-400">-</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-neutral-700 tabular-nums dark:text-neutral-200">
                            {formatCurrency(item.total_value)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Reasons Distribution */}
            <div className="flex flex-col rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="mb-4 flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400">
                  <IconAlertCircle className="h-4 w-4" />
                </div>
                <h3 className="font-semibold text-neutral-900 dark:text-white">Alasan Retur</h3>
              </div>

              <div className="h-64 w-full min-w-0">
                <AnalyticsResponsiveContainer minWidth={0} minHeight={200}>
                  <PieChart>
                    <Pie
                      data={returnData.reasons}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="count"
                      nameKey="reason"
                    >
                      {returnData.reasons.map((entry: any, index: number) => (
                        <Cell key={entry.reason || index} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={
                        <AnalyticsTooltip
                          labelFormatter={() => ''}
                          valueFormatter={(val, name) => [`${Number(val || 0)} transaksi`, name]}
                        />
                      }
                    />
                    <Legend verticalAlign="bottom" height={36} />
                  </PieChart>
                </AnalyticsResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      </ReportState>
    </div>
  );
}
