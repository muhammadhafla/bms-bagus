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
  IconTruck,
  IconShoppingBag,
  IconRotateClockwise2,
  IconTrophy,
  IconExternalLink,
  IconInfoCircle,
} from '@tabler/icons-react';

interface SupplierAnalyticsSectionProps {
  startDate: string;
  endDate: string;
  gudangId?: string;
}

export function SupplierAnalyticsSection({
  startDate,
  endDate,
  gudangId,
}: SupplierAnalyticsSectionProps) {
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.analytics.suppliers(startDate, endDate, gudangId),
    queryFn: async () =>
      unwrapApiResult(
        await analyticsApi.getSuppliersAnalytics(
          startDate || undefined,
          endDate || undefined,
          gudangId || undefined,
        ),
      ),
    staleTime: 1000 * 60 * 5,
  });

  const s = data?.summary;
  const suppliers = data?.suppliers || [];

  return (
    <ReportState
      loading={isLoading}
      error={error ? (error as Error).message : null}
      isEmpty={!isLoading && suppliers.length === 0}
      emptyIcon={<IconTruck className="h-16 w-16" />}
      emptyTitle="Belum ada data performa supplier"
    >
      <div className="space-y-4">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <IconShoppingBag size={16} className="text-brand-600" />
              <span>Belanja Bersih Supplier</span>
            </div>
            <p className="mt-1.5 text-xl font-extrabold text-neutral-900 tabular-nums md:text-2xl dark:text-white">
              {formatCurrency(s?.total_net_purchase || 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
              {s?.active_suppliers || 0} supplier aktif &bull; Kotor:{' '}
              {formatCurrency(s?.total_gross_purchase || 0)}
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <IconRotateClockwise2 size={16} className="text-rose-500" />
              <span>Retur ke Supplier</span>
            </div>
            <p className="mt-1.5 text-xl font-extrabold text-rose-600 tabular-nums md:text-2xl dark:text-rose-400">
              {formatCurrency(s?.total_purchase_return || 0)}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-neutral-500">
              Tertinggi: {s?.highest_return_supplier || '-'}
            </p>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <IconTrophy size={16} className="text-emerald-600" />
              <span>Margin Penjualan Terbaik</span>
            </div>
            <p className="mt-1.5 truncate text-lg font-extrabold text-emerald-600 md:text-xl dark:text-emerald-400">
              {s?.best_margin_supplier || '-'}
            </p>
            <p className="mt-0.5 text-[11px] text-neutral-500">Berdasarkan SKU terjual</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="text-xs font-semibold text-neutral-500">Aksi Pengadaan</div>
            <Link
              href="/purchasing/supplier"
              className="text-brand-600 dark:text-brand-400 mt-2 inline-flex items-center gap-1.5 text-sm font-bold hover:underline"
            >
              Kelola Master Supplier <IconExternalLink size={15} />
            </Link>
            <p className="mt-1 text-[11px] text-neutral-500">
              Evaluasi supplier sebelum negosiasi PO baru
            </p>
          </div>
        </div>

        {/* Supplier Table */}
        <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                Matriks Performa Supplier
              </h3>
              <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400">
                <IconInfoCircle size={13} />
                Penjualan, retur pelanggan, &amp; dead stock dipetakan berdasarkan supplier
                pembelian terakhir tiap SKU.
              </p>
            </div>
          </div>

          <HorizontalScrollArea>
            <table className="w-full min-w-[960px] text-left text-xs md:text-sm">
              <thead className="bg-neutral-50 text-[10px] text-neutral-500 uppercase dark:bg-neutral-800/60 dark:text-neutral-400">
                <tr>
                  <th className="px-3 py-2.5">Supplier</th>
                  <th className="px-3 py-2.5 text-right">Nota PO</th>
                  <th className="px-3 py-2.5 text-right">Belanja Kotor</th>
                  <th className="px-3 py-2.5 text-right">Retur Supplier</th>
                  <th className="px-3 py-2.5 text-right">Belanja Bersih</th>
                  <th className="px-3 py-2.5 text-right">Omzet Jual</th>
                  <th className="px-3 py-2.5 text-right">Laba (Margin)</th>
                  <th className="px-3 py-2.5 text-right">Retur Pelanggan</th>
                  <th className="px-3 py-2.5 text-right">Dead Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 tabular-nums dark:divide-neutral-800">
                {suppliers.map((sup) => (
                  <tr
                    key={sup.supplier_id || 'unmapped'}
                    className={
                      sup.is_unmapped
                        ? 'bg-neutral-50/80 dark:bg-neutral-800/30'
                        : 'hover:bg-neutral-50/70 dark:hover:bg-neutral-800/40'
                    }
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-neutral-900 dark:text-white">
                        {sup.supplier_nama}
                      </div>
                      {sup.is_unmapped && (
                        <div className="text-[11px] text-neutral-500">
                          Stok awal / barang input manual tanpa PO
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">{sup.purchase_count}</td>
                    <td className="px-3 py-2.5 text-right">
                      {formatCurrency(sup.gross_purchase_total)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-rose-600 dark:text-rose-400">
                      {sup.purchase_return_total > 0 ? (
                        <div>
                          <div>{formatCurrency(sup.purchase_return_total)}</div>
                          <div className="text-[10px] text-neutral-500">
                            {sup.purchase_return_qty} pcs
                          </div>
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-neutral-900 dark:text-white">
                      {formatCurrency(sup.net_purchase_total)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {formatCurrency(sup.sales_revenue)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="font-bold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(sup.gross_profit)}
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {sup.margin_pct.toFixed(1)}%
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {sup.customer_return_value > 0 ? (
                        <div>
                          <div className="text-rose-600 dark:text-rose-400">
                            {formatCurrency(sup.customer_return_value)}
                          </div>
                          <div className="text-[10px] text-neutral-500">
                            {sup.customer_return_qty} pcs
                          </div>
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {sup.dead_stock_count > 0 ? (
                        <div>
                          <div className="font-semibold text-amber-700 dark:text-amber-300">
                            {formatCurrency(sup.dead_stock_capital)}
                          </div>
                          <div className="text-[10px] text-neutral-500">
                            {sup.dead_stock_count} SKU
                          </div>
                        </div>
                      ) : (
                        <span className="text-emerald-600">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </HorizontalScrollArea>
        </div>
      </div>
    </ReportState>
  );
}
