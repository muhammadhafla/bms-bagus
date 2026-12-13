'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { analyticsApi } from '@/lib/api/analytics';
import { unwrapApiResult } from '@/lib/api/utils';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency } from '@/lib/utils';
import { ReportState } from '@/components/analytics/ReportState';
import { HorizontalScrollArea } from '@/components/ui';
import {
  IconTag,
  IconDiscount,
  IconTrendingUp,
  IconExternalLink,
  IconInfoCircle,
} from '@tabler/icons-react';

interface PromoAnalyticsSectionProps {
  startDate: string;
  endDate: string;
  gudangId?: string;
}

export function PromoAnalyticsSection({
  startDate,
  endDate,
  gudangId,
}: PromoAnalyticsSectionProps) {
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.analytics.promos(startDate, endDate, gudangId),
    queryFn: async () =>
      unwrapApiResult(
        await analyticsApi.getPromosAnalytics(
          startDate || undefined,
          endDate || undefined,
          gudangId || undefined,
        ),
      ),
    staleTime: 1000 * 60 * 5,
  });

  const s = data?.summary;
  const campaigns = data?.campaigns || [];
  const topDiscounted = data?.top_discounted_items || [];

  return (
    <ReportState
      loading={isLoading}
      error={error ? (error as Error).message : null}
      isEmpty={
        !isLoading &&
        (s?.total_tx_count || 0) === 0 &&
        campaigns.length === 0
      }
      emptyIcon={<IconTag className="h-16 w-16" />}
      emptyTitle="Belum ada data promo & diskon"
    >
      <div className="space-y-4">
        {/* Exact Actual Discount KPIs */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <IconDiscount size={16} className="text-rose-500" />
              <span>Total Diskon Aktual</span>
            </div>
            <p className="mt-1.5 text-xl font-extrabold text-rose-600 tabular-nums md:text-2xl dark:text-rose-400">
              {formatCurrency(s?.total_all_discount || 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
              {s?.discounted_tx_count || 0} dari {s?.total_tx_count || 0} struk berdiskon
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="text-xs font-semibold text-neutral-500">Rasio Diskon vs Omzet</div>
            <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
              {(s?.discount_rate_pct || 0).toFixed(2)}%
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
              Dari harga normal {formatCurrency(s?.gross_before_discount || 0)}
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="text-xs font-semibold text-neutral-500">Diskon per Item (Promo/Manual)</div>
            <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
              {formatCurrency(s?.total_item_discount || 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-500">Potongan langsung pada harga item</p>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="text-xs font-semibold text-neutral-500">Diskon Nota &amp; Member</div>
            <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
              {formatCurrency((s?.total_nota_discount || 0) + (s?.total_member_discount || 0))}
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
              Nota: {formatCurrency(s?.total_nota_discount || 0)} &bull; Member:{' '}
              {formatCurrency(s?.total_member_discount || 0)}
            </p>
          </div>
        </div>

        {/* Campaigns Table (with transparent note) */}
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                Estimasi Efektivitas Kampanye Promo
              </h3>
              <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
                <IconInfoCircle size={13} />
                Dihitung dari produk di kampanye selama tanggal aktif promo vs periode sepadan
                sebelum promo (uplift volume).
              </p>
            </div>
            <Link
              href="/inventory/promo"
              className="text-brand-600 dark:text-brand-400 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
            >
              Kelola Promo <IconExternalLink size={13} />
            </Link>
          </div>

          {campaigns.length === 0 ? (
            <div className="flex h-32 items-center justify-center text-sm text-neutral-500">
              Tidak ada kampanye promo yang aktif pada rentang tanggal ini
            </div>
          ) : (
            <HorizontalScrollArea>
              <table className="w-full min-w-[820px] text-left text-xs md:text-sm">
                <thead className="bg-neutral-50 text-[10px] text-neutral-500 uppercase dark:bg-neutral-800/60 dark:text-neutral-400">
                  <tr>
                    <th className="px-3 py-2.5">Kampanye Promo</th>
                    <th className="px-3 py-2.5 text-center">Status</th>
                    <th className="px-3 py-2.5 text-right">Qty Terjual</th>
                    <th className="px-3 py-2.5 text-right">Uplift / Hari</th>
                    <th className="px-3 py-2.5 text-right">Omzet Promo</th>
                    <th className="px-3 py-2.5 text-right">Diskon</th>
                    <th className="px-3 py-2.5 text-right">Laba (Margin)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 tabular-nums dark:divide-neutral-800">
                  {campaigns.map((c) => (
                    <tr key={c.promosi_id}>
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/inventory/promo/${c.promosi_id}`}
                          className="inline-flex items-center gap-1 font-semibold text-neutral-900 hover:underline dark:text-white"
                        >
                          <span>{c.nama}</span>
                          <IconExternalLink size={12} className="text-neutral-400" />
                        </Link>
                        <div className="text-[11px] text-neutral-500">
                          {c.tanggal_mulai} s/d {c.tanggal_selesai} &bull; {c.item_count} SKU
                          {c.is_member_only ? ' • Member Only' : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            c.status === 'active'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">{c.sold_qty}</td>
                      <td className="px-3 py-2.5 text-right">
                        {c.uplift_pct !== null ? (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-xs font-bold ${
                              c.uplift_pct >= 0
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                            }`}
                            title={`Rata-rata ${c.avg_daily_qty_during}/hr vs ${c.avg_daily_qty_before}/hr sebelum promo`}
                          >
                            <IconTrendingUp size={12} />
                            {c.uplift_pct >= 0 ? '+' : ''}
                            {c.uplift_pct.toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-xs text-neutral-400">
                            {c.avg_daily_qty_during}/hr
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium">
                        {formatCurrency(c.net_revenue)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-rose-600 dark:text-rose-400">
                        {formatCurrency(c.discount_given)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(c.profit_after_discount)}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {c.margin_pct.toFixed(1)}%
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </HorizontalScrollArea>
          )}
        </div>

        {/* Top Discounted Items */}
        {topDiscounted.length > 0 && (
          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <h3 className="mb-3 text-base font-bold text-neutral-900 dark:text-white">
              Top Produk dengan Diskon Terbesar
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs md:text-sm">
                <thead className="bg-neutral-50 text-[10px] text-neutral-500 uppercase dark:bg-neutral-800/60 dark:text-neutral-400">
                  <tr>
                    <th className="px-3 py-2">Produk</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Total Diskon</th>
                    <th className="px-3 py-2 text-right">Omzet Bersih</th>
                    <th className="px-3 py-2 text-right">Laba Pasca Diskon (Margin)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 tabular-nums dark:divide-neutral-800">
                  {topDiscounted.map((item) => (
                    <tr key={item.inventory_id}>
                      <td className="px-3 py-2.5 font-medium text-neutral-900 dark:text-white">
                        {item.nama_barang}
                      </td>
                      <td className="px-3 py-2.5 text-right">{item.total_qty}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                        {formatCurrency(item.discount_given)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {formatCurrency(item.net_revenue)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span
                          className={`font-bold ${
                            item.profit_after_discount >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatCurrency(item.profit_after_discount)}
                        </span>{' '}
                        <span className="text-xs text-neutral-500">
                          ({item.margin_pct.toFixed(1)}%)
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </ReportState>
  );
}
