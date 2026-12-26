'use client';

import type { UncountedOpnameItem } from '@/lib/api/stockOpname';
import { formatCurrency, formatDateWIB } from '@/lib/utils';
import { Badge } from '@/components/ui';

export interface UncountedItemsViewProps {
  items: UncountedOpnameItem[];
  filteredTotal: number;
  canMutate: boolean;
  pageAllSelected: boolean;
  selectedItemsMap: Map<string, UncountedOpnameItem>;
  isUpdatedAfterPeriod: (stockUpdatedAt: string | null) => boolean;
  onToggleSelectItem: (item: UncountedOpnameItem) => void;
  onToggleSelectCurrentPage: () => void;
}

export function UncountedItemsView({
  items,
  filteredTotal,
  canMutate,
  pageAllSelected,
  selectedItemsMap,
  isUpdatedAfterPeriod,
  onToggleSelectItem,
  onToggleSelectCurrentPage,
}: UncountedItemsViewProps) {
  return (
    <>
      {/* Desktop Table */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200/80 bg-neutral-50/80 text-xs font-semibold text-neutral-500 uppercase dark:border-neutral-800 dark:bg-neutral-950/60 dark:text-neutral-400">
            <tr>
              {canMutate && (
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua di halaman ini"
                    checked={pageAllSelected}
                    onChange={onToggleSelectCurrentPage}
                    className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300"
                  />
                </th>
              )}
              <th className="px-4 py-3">Barang</th>
              <th className="px-4 py-3">Kategori</th>
              <th className="px-4 py-3">Rak</th>
              <th className="px-4 py-3 text-right">Stok Sistem</th>
              <th className="px-4 py-3 text-right">Estimasi Nilai</th>
              <th className="px-4 py-3">Update Stok</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {items.map((item) => {
              const isChecked = selectedItemsMap.has(item.inventory_id);
              const updatedAfter = isUpdatedAfterPeriod(item.stock_updated_at);
              return (
                <tr
                  key={item.inventory_id}
                  className={`transition-colors hover:bg-neutral-50/80 dark:hover:bg-neutral-800/40 ${
                    isChecked ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''
                  }`}
                >
                  {canMutate && (
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${item.nama_barang}`}
                        checked={isChecked}
                        onChange={() => onToggleSelectItem(item)}
                        className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300"
                      />
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-neutral-900 dark:text-white">
                        {item.nama_barang}
                      </span>
                      {item.is_discontinued && (
                        <Badge variant="default" size="sm">
                          Discontinued
                        </Badge>
                      )}
                      {updatedAfter && (
                        <Badge variant="warning" size="sm">
                          Aktivitas setelah periode
                        </Badge>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                      {item.kode_barcode}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-neutral-600 dark:text-neutral-300">
                    {item.kategori_nama || '-'}
                  </td>
                  <td className="px-4 py-3 text-neutral-600 dark:text-neutral-300">
                    {item.rak_lokasi || '-'}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">
                    <span
                      className={
                        item.stok_sistem < 0
                          ? 'text-danger-600 dark:text-danger-400'
                          : 'text-neutral-900 dark:text-white'
                      }
                    >
                      {item.stok_sistem.toLocaleString('id-ID')} {item.unit || 'pcs'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-neutral-800 dark:text-neutral-200">
                    {formatCurrency(item.estimasi_nilai)}
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-500 dark:text-neutral-400">
                    {item.stock_updated_at ? formatDateWIB(item.stock_updated_at) : '-'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="divide-y divide-neutral-100 lg:hidden dark:divide-neutral-800">
        {canMutate && (
          <div className="flex items-center justify-between bg-neutral-50/70 px-4 py-2.5 text-xs dark:bg-neutral-950/40">
            <label className="inline-flex items-center gap-2 font-medium text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={pageAllSelected}
                onChange={onToggleSelectCurrentPage}
                className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300"
              />
              <span>Pilih semua di halaman ini</span>
            </label>
            <span className="text-neutral-500">{filteredTotal} item</span>
          </div>
        )}

        {items.map((item) => {
          const isChecked = selectedItemsMap.has(item.inventory_id);
          const updatedAfter = isUpdatedAfterPeriod(item.stock_updated_at);
          return (
            <div
              key={item.inventory_id}
              className={`flex items-start gap-3 p-3.5 ${
                isChecked ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''
              }`}
            >
              {canMutate && (
                <input
                  type="checkbox"
                  aria-label={`Pilih ${item.nama_barang}`}
                  checked={isChecked}
                  onChange={() => onToggleSelectItem(item)}
                  className="text-brand-600 focus:ring-brand-500 mt-1 h-4 w-4 shrink-0 rounded border-neutral-300"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-semibold text-neutral-900 dark:text-white">
                    {item.nama_barang}
                  </span>
                  {item.is_discontinued && (
                    <Badge variant="default" size="sm">
                      Discontinued
                    </Badge>
                  )}
                  {updatedAfter && (
                    <Badge variant="warning" size="sm">
                      Aktivitas setelah periode
                    </Badge>
                  )}
                </div>
                <div className="mt-0.5 font-mono text-xs text-neutral-500">
                  {item.kode_barcode} • {item.kategori_nama || 'Tanpa Kategori'}
                  {item.rak_lokasi ? ` • Rak ${item.rak_lokasi}` : ''}
                </div>
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                    Stok:{' '}
                    <span className={item.stok_sistem < 0 ? 'text-danger-600' : ''}>
                      {item.stok_sistem} {item.unit || 'pcs'}
                    </span>
                  </span>
                  <span className="text-danger-600 dark:text-danger-400 font-semibold">
                    {formatCurrency(item.estimasi_nilai)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
