import React from 'react';
import Link from 'next/link';
import { StockVelocity } from '@/lib/api/analytics';
import { HorizontalScrollArea } from '@/components/ui';
import { formatCurrency } from '@/lib/utils';
import type { AnalyticsThresholds } from '@/lib/analytics/thresholds';
import {
  IconTruckDelivery,
  IconShoppingCartPlus,
  IconExternalLink,
  IconTag,
} from '@tabler/icons-react';

export function StockVelocityTable({
  fastMoving,
  slowMoving,
  deadStockCapital,
  thresholds,
  isLoading,
}: {
  fastMoving: StockVelocity[];
  slowMoving: StockVelocity[];
  deadStockCapital?: number;
  thresholds?: AnalyticsThresholds;
  isLoading: boolean;
}) {
  const critDays = thresholds?.criticalStockDays ?? 7;
  const warnDays = thresholds?.warningStockDays ?? 14;

  if (isLoading) {
    return (
      <div className="flex h-64 animate-pulse items-center justify-center rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-sm text-neutral-500">Memuat pergerakan stok...</p>
      </div>
    );
  }

  if ((!fastMoving || fastMoving.length === 0) && (!slowMoving || slowMoving.length === 0)) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-sm text-neutral-500">Belum ada data pergerakan stok</p>
      </div>
    );
  }

  const getDosBadge = (dos?: number | null) => {
    if (dos === null || dos === undefined || !Number.isFinite(dos)) {
      return <span className="text-xs text-neutral-400">-</span>;
    }
    const rounded = Math.round(dos);
    if (dos < critDays) {
      return (
        <span className="inline-flex items-center rounded-md bg-rose-100 px-1.5 py-0.5 text-[11px] font-bold text-rose-700 tabular-nums dark:bg-rose-900/40 dark:text-rose-300">
          {rounded <= 0 ? 'Habis' : `~${rounded} hr`}
        </span>
      );
    }
    if (dos < warnDays) {
      return (
        <span className="inline-flex items-center rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800 tabular-nums dark:bg-amber-900/40 dark:text-amber-300">
          ~{rounded} hr
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums dark:bg-emerald-900/40 dark:text-emerald-300">
        ~{rounded} hr
      </span>
    );
  };

  const visibleTiedCapital = slowMoving.reduce(
    (sum, item) => sum + Number(item.capital_tied ?? item.current_stock * (item.harga_beli || 0)),
    0,
  );
  const displayDeadCapital =
    deadStockCapital && deadStockCapital > 0 ? deadStockCapital : visibleTiedCapital;

  return (
    <div id="stock-velocity-section" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Fast Moving */}
      <div className="flex flex-col rounded-xl border border-neutral-200 bg-white p-3.5 md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-neutral-900 md:text-base dark:text-white">
              Fast Moving Items (Cepat Habis)
            </h3>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Estimasi habis dihitung dari stok saat ini ÷ kecepatan jual harian
            </p>
          </div>
        </div>
        {fastMoving.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-sm text-neutral-500">
            Belum ada produk terjual pada periode ini
          </div>
        ) : (
          <HorizontalScrollArea>
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-neutral-50 text-[10px] text-neutral-500 uppercase md:text-xs dark:bg-neutral-800/60 dark:text-neutral-400">
                <tr>
                  <th className="rounded-l-lg px-2.5 py-2">Barang</th>
                  <th className="px-2 py-2 text-right">Stok</th>
                  <th className="px-2 py-2 text-right">Terjual</th>
                  <th className="px-2 py-2 text-right">Vel/Hr</th>
                  <th className="px-2 py-2 text-right">Est. Habis</th>
                  <th className="rounded-r-lg px-2 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {fastMoving.map((item) => {
                  const dos =
                    item.days_of_supply ??
                    (item.sales_velocity > 0 ? item.current_stock / item.sales_velocity : null);
                  const searchKey = encodeURIComponent(item.barcode || item.nama_barang);
                  const transferUrl = item.barcode
                    ? `/warehouse/transfers/new?itemBarcode=${encodeURIComponent(item.barcode)}`
                    : '/warehouse/transfers/new';
                  return (
                    <tr
                      key={item.inventory_id}
                      className="border-b border-neutral-100 last:border-0 dark:border-neutral-800"
                    >
                      <td className="max-w-[150px] px-2.5 py-2">
                        <div
                          className="truncate font-medium text-neutral-900 dark:text-white"
                          title={item.nama_barang}
                        >
                          {item.nama_barang}
                        </div>
                        {item.barcode && (
                          <div className="truncate font-mono text-[10px] text-neutral-400">
                            {item.barcode}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right text-neutral-600 tabular-nums dark:text-neutral-300">
                        {item.current_stock}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{item.total_sold}</td>
                      <td className="text-accent-teal-600 dark:text-accent-teal-400 px-2 py-2 text-right font-semibold tabular-nums">
                        {item.sales_velocity}
                      </td>
                      <td className="px-2 py-2 text-right">{getDosBadge(dos)}</td>
                      <td className="px-2 py-2 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Link
                            href={`/purchasing?search=${searchKey}`}
                            aria-label={`Restock ${item.nama_barang}`}
                            title="Buat Pembelian / Restock"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                          >
                            <IconShoppingCartPlus size={14} />
                          </Link>
                          <Link
                            href={transferUrl}
                            aria-label={`Transfer stok ${item.nama_barang}`}
                            title="Transfer Antar Gudang"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                          >
                            <IconTruckDelivery size={14} />
                          </Link>
                          <Link
                            href={`/inventory?search=${searchKey}`}
                            aria-label={`Lihat detail ${item.nama_barang}`}
                            title="Lihat di Inventaris"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                          >
                            <IconExternalLink size={14} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </HorizontalScrollArea>
        )}
      </div>

      {/* Slow Moving & Dead Stock */}
      <div className="flex flex-col rounded-xl border border-neutral-200 bg-white p-3.5 md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-neutral-900 md:text-base dark:text-white">
              Slow Moving &amp; Dead Stock
            </h3>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Diurutkan berdasarkan modal tertahan terbesar
            </p>
          </div>
          {displayDeadCapital > 0 && (
            <span className="rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-800 tabular-nums dark:bg-amber-900/30 dark:text-amber-300">
              Modal Tertahan: {formatCurrency(displayDeadCapital)}
            </span>
          )}
        </div>
        {slowMoving.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-sm text-neutral-500">
            Tidak ada produk slow moving dengan stok tersedia
          </div>
        ) : (
          <HorizontalScrollArea>
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-neutral-50 text-[10px] text-neutral-500 uppercase md:text-xs dark:bg-neutral-800/60 dark:text-neutral-400">
                <tr>
                  <th className="rounded-l-lg px-2.5 py-2">Barang</th>
                  <th className="px-2 py-2 text-right">Stok</th>
                  <th className="px-2 py-2 text-right">Terjual</th>
                  <th className="px-2 py-2 text-right">Modal Tertahan</th>
                  <th className="rounded-r-lg px-2 py-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {slowMoving.map((item) => {
                  const tied = Number(
                    item.capital_tied ?? item.current_stock * (item.harga_beli || 0),
                  );
                  const hasZeroCost = (item.harga_beli ?? 0) <= 0 && item.current_stock > 0;
                  const searchKey = encodeURIComponent(item.barcode || item.nama_barang);
                  return (
                    <tr
                      key={item.inventory_id}
                      className="border-b border-neutral-100 last:border-0 dark:border-neutral-800"
                    >
                      <td className="max-w-[160px] px-2.5 py-2">
                        <div
                          className="truncate font-medium text-neutral-900 dark:text-white"
                          title={item.nama_barang}
                        >
                          {item.nama_barang}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {item.total_sold === 0 && (
                            <span className="inline-flex items-center rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-semibold text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
                              Dead Stock{item.period_days ? ` (${item.period_days} hr)` : ''}
                            </span>
                          )}
                          {hasZeroCost && (
                            <span className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                              HPP Rp 0
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right font-medium text-neutral-700 tabular-nums dark:text-neutral-300">
                        {item.current_stock}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{item.total_sold}</td>
                      <td className="px-2 py-2 text-right font-semibold text-neutral-800 tabular-nums dark:text-neutral-200">
                        {formatCurrency(tied)}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Link
                            href="/inventory/promo/new"
                            aria-label={`Buat promo untuk ${item.nama_barang}`}
                            title="Buat Promo Cuci Gudang"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                          >
                            <IconTag size={14} />
                          </Link>
                          <Link
                            href={`/inventory?search=${searchKey}`}
                            aria-label={`Lihat detail ${item.nama_barang}`}
                            title="Lihat di Inventaris"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-neutral-200 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
                          >
                            <IconExternalLink size={14} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </HorizontalScrollArea>
        )}
      </div>
    </div>
  );
}
