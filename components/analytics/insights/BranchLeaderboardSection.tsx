'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { analyticsApi } from '@/lib/api/analytics';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency } from '@/lib/utils';
import { Button, HorizontalScrollArea } from '@/components/ui';
import { ReportState } from '@/components/analytics/ReportState';
import { AnalyticsTooltip } from '@/components/analytics/AnalyticsTooltip';
import { AnalyticsResponsiveContainer } from '@/components/analytics/AnalyticsResponsiveContainer';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { IconBuildingStore, IconFocus2 } from '@tabler/icons-react';

interface BranchLeaderboardSectionProps {
  startDate: string;
  endDate: string;
  onFocusBranch: (gudangId: string) => void;
}

export function BranchLeaderboardSection({
  startDate,
  endDate,
  onFocusBranch,
}: BranchLeaderboardSectionProps) {
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.analytics.branches(startDate, endDate),
    queryFn: async () =>
      unwrapApiResult(
        await analyticsApi.getBranchesAnalytics(
          startDate || undefined,
          endDate || undefined,
        ),
      ),
    staleTime: 1000 * 60 * 5,
  });

  const branches = data?.branches || [];
  const centralOp = data?.central_operational_expense || 0;
  const totals = data?.totals;

  return (
    <ReportState
      loading={isLoading}
      error={error ? (error as Error).message : null}
      isEmpty={!isLoading && branches.length === 0}
      emptyIcon={<IconBuildingStore className="h-16 w-16" />}
      emptyTitle="Belum ada cabang aktif"
    >
      <div className="space-y-4">
        {/* Comparison Chart */}
        <div className="rounded-xl border border-neutral-200 bg-white p-4 md:p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                Perbandingan Omzet Bersih &amp; Laba Operasional Cabang
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Membandingkan seluruh gudang/toko aktif pada periode terpilih
              </p>
            </div>
            {totals && (
              <div className="text-right text-xs tabular-nums">
                <span className="text-neutral-500">Total Net Sales: </span>
                <strong className="text-neutral-900 dark:text-white">
                  {formatCurrency(totals.net_sales)}
                </strong>
              </div>
            )}
          </div>

          <div className="h-[260px] w-full min-w-0">
            <AnalyticsResponsiveContainer minWidth={0} minHeight={220}>
              <BarChart data={branches} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} vertical={false} />
                <XAxis
                  dataKey="nama_gudang"
                  tick={{ fontSize: '11px', fill: '#6b7280' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fontSize: '11px', fill: '#6b7280' }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tickFormatter={(val) => {
                    if (val >= 1000000) return `${(val / 1000000).toFixed(0)}jt`;
                    if (val >= 1000) return `${(val / 1000).toFixed(0)}k`;
                    return String(val);
                  }}
                />
                <Tooltip
                  content={
                    <AnalyticsTooltip
                      labelFormatter={(l) => String(l || '')}
                      valueFormatter={(val, name) => [formatCurrency(Number(val || 0)), name]}
                    />
                  }
                />
                <Legend />
                <Bar dataKey="net_sales" name="Omzet Bersih" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="net_operating_profit"
                  name="Est. Laba Ops"
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </AnalyticsResponsiveContainer>
          </div>
        </div>

        {/* Leaderboard Table */}
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <HorizontalScrollArea>
            <table className="w-full min-w-[920px] text-left text-xs md:text-sm">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-bold tracking-wider text-neutral-500 uppercase dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-400">
                <tr>
                  <th className="px-4 py-3">Cabang / Gudang</th>
                  <th className="px-3 py-3 text-right">Trx</th>
                  <th className="px-3 py-3 text-right">ATV</th>
                  <th className="px-3 py-3 text-right">Omzet Bersih</th>
                  <th className="px-3 py-3 text-right">Laba Kotor (Margin)</th>
                  <th className="px-3 py-3 text-right">Biaya Ops</th>
                  <th className="px-3 py-3 text-right">Est. Laba Ops</th>
                  <th className="px-3 py-3 text-right">Retur %</th>
                  <th className="px-3 py-3 text-right">Nilai Stok</th>
                  <th className="px-3 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 tabular-nums dark:divide-neutral-800">
                {branches.map((b) => (
                  <tr
                    key={b.gudang_id}
                    className="transition-colors hover:bg-neutral-50/70 dark:hover:bg-neutral-800/40"
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-neutral-900 dark:text-white">
                        {b.nama_gudang}
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {b.kode_gudang} &bull; {b.tipe_gudang}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right">{b.transaction_count.toLocaleString('id-ID')}</td>
                    <td className="px-3 py-3 text-right">{formatCurrency(b.atv)}</td>
                    <td className="px-3 py-3 text-right font-bold text-neutral-900 dark:text-white">
                      {formatCurrency(b.net_sales)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(b.gross_profit)}
                      </div>
                      <div className="text-[11px] text-neutral-500">{b.margin_pct.toFixed(1)}%</div>
                    </td>
                    <td className="px-3 py-3 text-right text-neutral-600 dark:text-neutral-300">
                      {formatCurrency(b.operational_expense)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-bold ${
                        b.net_operating_profit >= 0
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(b.net_operating_profit)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                          b.return_rate_pct > 3
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                            : 'text-neutral-600 dark:text-neutral-300'
                        }`}
                      >
                        {b.return_rate_pct.toFixed(2)}%
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right text-neutral-600 dark:text-neutral-300">
                      {formatCurrency(b.inventory_value)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => onFocusBranch(b.gudang_id)}
                        className="h-7 gap-1 px-2 text-xs"
                      >
                        <IconFocus2 size={13} />
                        <span>Fokus</span>
                      </Button>
                    </td>
                  </tr>
                ))}

                {centralOp > 0 && (
                  <tr className="bg-amber-50/40 dark:bg-amber-950/15">
                    <td className="px-4 py-3" colSpan={5}>
                      <div className="font-semibold text-amber-900 dark:text-amber-300">
                        Biaya Pusat / Non-Cabang (gudang_id kosong)
                      </div>
                      <div className="text-[11px] text-amber-700 dark:text-amber-400">
                        Pengeluaran operasional umum tidak terikat ke gudang tertentu
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-amber-800 dark:text-amber-300">
                      {formatCurrency(centralOp)}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-rose-600 dark:text-rose-400">
                      -{formatCurrency(centralOp)}
                    </td>
                    <td colSpan={3} />
                  </tr>
                )}
              </tbody>
              {totals && (
                <tfoot className="border-t border-neutral-200 bg-neutral-50 font-bold tabular-nums dark:border-neutral-800 dark:bg-neutral-900">
                  <tr>
                    <td className="px-4 py-3 text-neutral-900 dark:text-white">
                      Total Konsolidasi
                    </td>
                    <td className="px-3 py-3 text-right">
                      {totals.transaction_count.toLocaleString('id-ID')}
                    </td>
                    <td className="px-3 py-3 text-right">-</td>
                    <td className="px-3 py-3 text-right">{formatCurrency(totals.net_sales)}</td>
                    <td className="px-3 py-3 text-right text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(totals.gross_profit)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      {formatCurrency(totals.operational_expense)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right ${
                        totals.net_operating_profit >= 0
                          ? 'text-teal-700 dark:text-teal-300'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(totals.net_operating_profit)}
                    </td>
                    <td className="px-3 py-3 text-right">-</td>
                    <td className="px-3 py-3 text-right">
                      {formatCurrency(totals.inventory_value)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </HorizontalScrollArea>
        </div>
      </div>
    </ReportState>
  );
}
