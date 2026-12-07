import React from 'react';
import { StockVelocity } from '@/lib/api/analytics';
import { HorizontalScrollArea } from '@/components/ui';

export function StockVelocityTable({
  fastMoving,
  slowMoving,
  isLoading,
}: {
  fastMoving: StockVelocity[];
  slowMoving: StockVelocity[];
  isLoading: boolean;
}) {
  if (isLoading) {
    return (
      <div className="flex h-64 animate-pulse items-center justify-center rounded-xl bg-white dark:bg-neutral-800">
        <p className="text-neutral-500">Loading...</p>
      </div>
    );
  }

  if ((!fastMoving || fastMoving.length === 0) && (!slowMoving || slowMoving.length === 0)) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-neutral-500">Belum ada data pergerakan stok</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Fast Moving */}
      <div className="flex flex-col rounded-xl border border-neutral-200 bg-white p-3 md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h3 className="mb-3 font-semibold text-neutral-900 md:mb-4 dark:text-white">
          Fast Moving Items (Cepat Habis)
        </h3>
        {fastMoving.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-sm text-neutral-500">
            Belum ada produk terjual pada periode ini
          </div>
        ) : (
          <HorizontalScrollArea>
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-neutral-50 text-[10px] text-neutral-500 uppercase md:text-xs dark:bg-neutral-700/50 dark:text-neutral-400">
                <tr>
                  <th className="rounded-l-lg px-3 py-2 md:px-4 md:py-3">Barang</th>
                  <th className="px-3 py-2 text-right md:px-4 md:py-3">Stok</th>
                  <th className="px-3 py-2 text-right md:px-4 md:py-3">Terjual</th>
                  <th className="rounded-r-lg px-3 py-2 text-right md:px-4 md:py-3">Velocity/Hari</th>
                </tr>
              </thead>
              <tbody>
                {fastMoving.map((item) => (
                  <tr
                    key={item.inventory_id}
                    className="border-b last:border-0 dark:border-neutral-700"
                  >
                    <td
                      className="max-w-[130px] truncate px-3 py-2 font-medium text-neutral-900 md:max-w-[170px] md:px-4 md:py-3 dark:text-white"
                      title={item.nama_barang}
                    >
                      {item.nama_barang}
                    </td>
                    <td className="px-3 py-2 text-right text-neutral-600 tabular-nums md:px-4 md:py-3 dark:text-neutral-300">
                      {item.current_stock}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums md:px-4 md:py-3">
                      {item.total_sold}
                    </td>
                    <td className="text-accent-teal-600 px-3 py-2 text-right font-semibold tabular-nums md:px-4 md:py-3">
                      {item.sales_velocity}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </HorizontalScrollArea>
        )}
      </div>

      {/* Slow Moving & Dead Stock */}
      <div className="flex flex-col rounded-xl border border-neutral-200 bg-white p-3 md:p-4 dark:border-neutral-800 dark:bg-neutral-900">
        <h3 className="mb-3 font-semibold text-neutral-900 md:mb-4 dark:text-white">
          Slow Moving &amp; Dead Stock
        </h3>
        {slowMoving.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-sm text-neutral-500">
            Tidak ada produk slow moving dengan stok tersedia
          </div>
        ) : (
          <HorizontalScrollArea>
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-neutral-50 text-[10px] text-neutral-500 uppercase md:text-xs dark:bg-neutral-700/50 dark:text-neutral-400">
                <tr>
                  <th className="rounded-l-lg px-3 py-2 md:px-4 md:py-3">Barang</th>
                  <th className="px-3 py-2 text-right md:px-4 md:py-3">Stok</th>
                  <th className="px-3 py-2 text-right md:px-4 md:py-3">Terjual</th>
                  <th className="rounded-r-lg px-3 py-2 text-right md:px-4 md:py-3">Velocity/Hari</th>
                </tr>
              </thead>
              <tbody>
                {slowMoving.map((item) => (
                  <tr
                    key={item.inventory_id}
                    className="border-b last:border-0 dark:border-neutral-700"
                  >
                    <td className="max-w-[140px] px-3 py-2 md:max-w-[180px] md:px-4 md:py-3">
                      <div
                        className="truncate font-medium text-neutral-900 dark:text-white"
                        title={item.nama_barang}
                      >
                        {item.nama_barang}
                      </div>
                      {item.total_sold === 0 && (
                        <span className="mt-0.5 inline-flex items-center rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-semibold text-rose-700 dark:bg-rose-900/40 dark:text-rose-400">
                          Dead Stock
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-neutral-700 tabular-nums md:px-4 md:py-3 dark:text-neutral-300">
                      {item.current_stock}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums md:px-4 md:py-3">
                      {item.total_sold}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-rose-500 tabular-nums md:px-4 md:py-3">
                      {item.sales_velocity}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </HorizontalScrollArea>
        )}
      </div>
    </div>
  );
}
