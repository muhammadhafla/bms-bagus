'use client';

import React from 'react';
import {
  IconMinus,
  IconPlus,
  IconTrash,
  IconBarcode,
  IconChevronDown,
  IconChevronUp,
  IconShoppingCart,
  IconRefresh,
  IconDeviceFloppy,
} from '@tabler/icons-react';
import { PriceInput } from '@/components/ui/PriceInput';
import { Button, Badge } from '@/components/ui';
import { SelectInput } from '@/components/ui/SelectInput';
import {
  AggregatedReturnItem,
  AlasanRetur,
  MetodeKompensasi,
  ALASAN_RETUR_OPTIONS,
  METODE_KOMPENSASI_OPTIONS,
  getReturnItemSubtotal,
  hasMixedAllocatedBatchPrices,
} from '@/lib/api/return';
import { formatCurrency } from '@/lib/utils';
import { Supplier } from '@/lib/api/supplier';

interface ReturnCartSectionProps {
  loadingItems: boolean;
  selectedSupplier: Supplier | null;
  activeCartItems: AggregatedReturnItem[];
  totalReturnQty: number;
  totalReturnAmount: number;
  expandedRows: Record<string, boolean>;
  onToggleExpand: (inventoryId: string) => void;
  onAlasanChange: (inventoryId: string, alasan: AlasanRetur) => void;
  onSetAllAlasan: (alasan: AlasanRetur) => void;
  onQtyChange: (inventoryId: string, qty: number) => void;
  onSetMaxQty: (inventoryId: string) => void;
  onRemoveItem: (inventoryId: string) => void;
  metodeKompensasi: MetodeKompensasi;
  onMetodeKompensasiChange: (metode: MetodeKompensasi) => void;
  refundReceived: boolean;
  onRefundReceivedChange: (received: boolean) => void;
  note: string;
  onNoteChange: (note: string) => void;
  submitting: boolean;
  onOpenResetConfirm: () => void;
  onPrepareSubmit: () => void;
}

export function ReturnCartSection({
  loadingItems,
  selectedSupplier,
  activeCartItems,
  totalReturnQty,
  totalReturnAmount,
  expandedRows,
  onToggleExpand,
  onAlasanChange,
  onSetAllAlasan,
  onQtyChange,
  onSetMaxQty,
  onRemoveItem,
  metodeKompensasi,
  onMetodeKompensasiChange,
  refundReceived,
  onRefundReceivedChange,
  note,
  onNoteChange,
  submitting,
  onOpenResetConfirm,
  onPrepareSubmit,
}: ReturnCartSectionProps) {
  return (
    <>
      <div className="shadow-elevated animate-fade-in-up flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60">
        <div className="flex-1 overflow-auto p-4 pb-36 lg:p-6 lg:pb-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-neutral-800 lg:text-lg dark:text-white">
                Keranjang Retur
              </h2>
              <Badge variant={activeCartItems.length > 0 ? 'info' : 'default'}>
                <span className="tabular-nums">
                  {activeCartItems.length} Produk ({totalReturnQty} Pcs)
                </span>
              </Badge>
            </div>

            {activeCartItems.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="bulk-alasan-select"
                    className="hidden text-xs font-medium text-neutral-500 sm:inline dark:text-neutral-400"
                  >
                    Set Semua Alasan:
                  </label>
                  <div className="w-40">
                    <SelectInput
                      id="bulk-alasan-select"
                      value=""
                      onChange={(val) => {
                        if (val) onSetAllAlasan(val as AlasanRetur);
                      }}
                      options={ALASAN_RETUR_OPTIONS}
                      placeholder="Set Semua Alasan..."
                      inputSize="sm"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenResetConfirm}
                  className="text-danger-600 hover:text-danger-700 focus-visible:ring-danger-500 dark:text-danger-400 flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold transition focus-visible:ring-2 focus-visible:outline-none active:scale-[0.98]"
                >
                  <IconTrash className="h-4 w-4" />
                  Kosongkan
                </button>
              </div>
            )}
          </div>

          {loadingItems ? (
            <div
              className="space-y-3 rounded-2xl border border-neutral-200/70 bg-white/40 p-4 dark:border-neutral-800/70 dark:bg-neutral-950/40"
              aria-busy="true"
              aria-label="Memuat stok dan riwayat pembelian"
            >
              {[0, 1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="flex items-center justify-between gap-4 border-b border-neutral-100 py-3 last:border-0 dark:border-neutral-800"
                >
                  <div className="flex-1 space-y-2">
                    <div className="skeleton-shimmer h-4 w-48 rounded" />
                    <div className="skeleton-shimmer h-3 w-32 rounded" />
                  </div>
                  <div className="skeleton-shimmer hidden h-4 w-20 rounded sm:block" />
                  <div className="skeleton-shimmer hidden h-8 w-36 rounded-lg md:block" />
                  <div className="skeleton-shimmer h-8 w-24 rounded-lg" />
                </div>
              ))}
            </div>
          ) : !selectedSupplier && activeCartItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-300 bg-white/50 py-14 text-center text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/30">
              <IconBarcode className="mx-auto mb-3 h-12 w-12 text-neutral-400 dark:text-neutral-600" />
              <p className="text-base font-bold text-neutral-800 dark:text-neutral-200">
                Belum Ada Barang di Keranjang
              </p>
              <p className="mt-1 px-4 text-xs text-neutral-500 lg:text-sm dark:text-neutral-400">
                Scan barcode barang di atas untuk auto-detect supplier, atau pilih supplier tujuan terlebih dahulu.
              </p>
            </div>
          ) : activeCartItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-300 bg-white/50 py-14 text-center text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/30">
              <IconShoppingCart className="mx-auto mb-3 h-12 w-12 text-neutral-400 dark:text-neutral-600" />
              <p className="text-base font-bold text-neutral-800 dark:text-neutral-200">
                Keranjang Kosong
              </p>
              <p className="mt-1 px-4 text-xs text-neutral-500 lg:text-sm dark:text-neutral-400">
                Klik kolom pencarian di atas untuk melihat katalog barang {selectedSupplier?.nama}, atau scan barcode langsung.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* DESKTOP TABLE */}
              <div className="hidden overflow-x-auto rounded-2xl border border-neutral-200/70 bg-white/40 lg:block dark:border-neutral-800/70 dark:bg-neutral-950/40">
                <table className="w-full text-left">
                  <thead className="border-b border-neutral-200 bg-neutral-50/80 text-xs font-bold tracking-wider text-neutral-500 uppercase dark:border-neutral-800 dark:bg-neutral-900/80 dark:text-neutral-400">
                    <tr>
                      <th className="px-4 py-3">Produk &amp; Barcode</th>
                      <th className="px-3 py-3 text-center">Stok Fisik / Sisa Beli</th>
                      <th className="px-3 py-3 text-right">Harga Satuan</th>
                      <th className="w-48 px-3 py-3">Alasan Retur</th>
                      <th className="w-40 px-3 py-3 text-center">Qty Retur</th>
                      <th className="px-4 py-3 text-right">Subtotal</th>
                      <th className="w-14 px-3 py-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
                    {activeCartItems.map((item) => {
                      const isExpanded = !!expandedRows[item.inventory_id];
                      const itemSubtotal = getReturnItemSubtotal(item.batches);
                      const isMixedPrices = hasMixedAllocatedBatchPrices(item.batches);
                      const allocatedNotaCount = item.batches.filter(
                        (b) => b.allocated_qty > 0,
                      ).length;

                      return (
                        <React.Fragment key={item.inventory_id}>
                          <tr className="group transition-colors hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40">
                            <td className="px-4 py-3">
                              <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                                {item.nama_barang}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                {item.barcode && (
                                  <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                                    {item.barcode}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() => onToggleExpand(item.inventory_id)}
                                  className="text-brand-600 hover:text-brand-700 focus-visible:ring-brand-500 dark:text-brand-400 inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] font-semibold whitespace-nowrap focus-visible:ring-2 focus-visible:outline-none"
                                >
                                  <span className="tabular-nums">
                                    {allocatedNotaCount} Nota Terkait
                                  </span>
                                  {isExpanded ? (
                                    <IconChevronUp className="h-3.5 w-3.5 shrink-0" />
                                  ) : (
                                    <IconChevronDown className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                </button>
                              </div>
                            </td>

                            <td className="px-3 py-3 text-center tabular-nums">
                              <div className="inline-flex flex-col items-center">
                                <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                                  {item.stok_fisik} pcs
                                </span>
                                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                  (Faktur: {item.total_qty_remaining})
                                </span>
                              </div>
                            </td>

                            <td className="px-3 py-3 text-right tabular-nums">
                              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                                {formatCurrency(item.harga_beli_satuan)}
                              </span>
                              {isMixedPrices && (
                                <span className="mt-0.5 block text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                  Multi-harga FIFO
                                </span>
                              )}
                            </td>

                            <td className="px-3 py-2.5">
                              <div className="w-44">
                                <SelectInput
                                  value={item.alasan}
                                  onChange={(val) =>
                                    onAlasanChange(item.inventory_id, val as AlasanRetur)
                                  }
                                  options={ALASAN_RETUR_OPTIONS}
                                  inputSize="sm"
                                  required
                                />
                              </div>
                            </td>

                            <td className="px-3 py-2.5">
                              <div className="flex flex-col items-center gap-1">
                                <div className="flex items-center gap-1.5">
                                  <div className="hover:border-brand-400 focus-within:border-brand-500 inline-flex h-8 items-center rounded-lg border border-neutral-200 bg-white p-0.5 shadow-sm transition-colors dark:border-neutral-700 dark:bg-neutral-900">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onQtyChange(item.inventory_id, item.return_qty - 1)
                                      }
                                      className="hover:text-brand-600 focus-visible:ring-brand-500 flex h-6 w-6 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-100 focus-visible:ring-2 focus-visible:outline-none active:scale-95 dark:hover:bg-neutral-800"
                                      aria-label={`Kurangi qty ${item.nama_barang}`}
                                    >
                                      <IconMinus className="h-3 w-3" stroke={2.5} />
                                    </button>
                                    <PriceInput
                                      value={item.return_qty}
                                      onChange={(val) => onQtyChange(item.inventory_id, val)}
                                      className="w-10 border-none bg-transparent p-0 text-center text-xs font-bold text-neutral-900 tabular-nums focus:ring-0 dark:text-neutral-100"
                                      min={0}
                                      max={item.max_retur_allowed}
                                      prefix=""
                                      aria-label={`Qty retur ${item.nama_barang}`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onQtyChange(item.inventory_id, item.return_qty + 1)
                                      }
                                      disabled={item.return_qty >= item.max_retur_allowed}
                                      className="hover:text-brand-600 focus-visible:ring-brand-500 flex h-6 w-6 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-100 focus-visible:ring-2 focus-visible:outline-none active:scale-95 disabled:opacity-25 dark:hover:bg-neutral-800"
                                      aria-label={`Tambah qty ${item.nama_barang}`}
                                    >
                                      <IconPlus className="h-3 w-3" stroke={2.5} />
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onSetMaxQty(item.inventory_id)}
                                    disabled={item.return_qty >= item.max_retur_allowed}
                                    title={`Set maksimal (${item.max_retur_allowed} pcs)`}
                                    className="border-brand-200 bg-brand-50/70 text-brand-700 hover:bg-brand-100 focus-visible:ring-brand-500 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-300 rounded-md border px-1.5 py-1 text-[10px] font-bold transition focus-visible:ring-2 focus-visible:outline-none active:scale-95 disabled:opacity-35"
                                  >
                                    Max
                                  </button>
                                </div>
                                <span className="text-[10px] text-neutral-400 tabular-nums">
                                  Maks: {item.max_retur_allowed} pcs
                                </span>
                              </div>
                            </td>

                            <td className="text-brand-600 dark:text-brand-400 px-4 py-3 text-right text-sm font-bold tabular-nums">
                              {formatCurrency(itemSubtotal)}
                            </td>

                            <td className="px-3 py-3 text-center">
                              <button
                                type="button"
                                onClick={() => onRemoveItem(item.inventory_id)}
                                className="hover:bg-danger-50 hover:text-danger-600 focus-visible:ring-danger-500 dark:hover:bg-danger-950/40 rounded-lg p-2 text-neutral-400 transition focus-visible:ring-2 focus-visible:outline-none active:scale-95"
                                title="Hapus barang"
                                aria-label={`Hapus ${item.nama_barang}`}
                              >
                                <IconTrash className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-brand-50/30 dark:bg-brand-950/20">
                              <td
                                colSpan={7}
                                className="border-y border-neutral-100 px-6 py-3 dark:border-neutral-800/50"
                              >
                                <div className="text-xs">
                                  <p className="mb-2 font-bold text-neutral-700 dark:text-neutral-300">
                                    Rincian Pemotongan Nota (Auto-FIFO):
                                  </p>
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {item.batches.map((b) => (
                                      <div
                                        key={b.pembelian_item_id}
                                        className={`rounded-lg border p-2.5 text-xs ${
                                          b.allocated_qty > 0
                                            ? 'border-brand-300 dark:border-brand-800 bg-white font-medium text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-neutral-100'
                                            : 'border-neutral-200 bg-neutral-50 text-neutral-400 dark:border-neutral-800 dark:bg-neutral-900/40'
                                        }`}
                                      >
                                        <div className="mb-1 flex items-center justify-between">
                                          <span className="font-mono text-[11px] font-bold">
                                            {b.nomor_nota || b.pembelian_id.slice(0, 8)}
                                          </span>
                                          <span className="text-[10px] text-neutral-500 tabular-nums">
                                            {b.tanggal_pembelian}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between text-[11px] tabular-nums">
                                          <span>
                                            Alokasi:{' '}
                                            <strong className="text-brand-600 dark:text-brand-400">
                                              {b.allocated_qty}
                                            </strong>{' '}
                                            / {b.qty_remaining} pcs
                                          </span>
                                          <span>{formatCurrency(b.harga_beli - (b.diskon || 0))}</span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* MOBILE CARD VIEW */}
              <div className="space-y-3 lg:hidden">
                {activeCartItems.map((item) => {
                  const isExpanded = !!expandedRows[item.inventory_id];
                  const itemSubtotal = getReturnItemSubtotal(item.batches);
                  const isMixedPrices = hasMixedAllocatedBatchPrices(item.batches);
                  const allocatedNotaCount = item.batches.filter((b) => b.allocated_qty > 0).length;
                  const alasanSelectId = `mobile-alasan-${item.inventory_id}`;
                  const qtyInputId = `mobile-qty-${item.inventory_id}`;

                  return (
                    <div
                      key={item.inventory_id}
                      className="rounded-2xl border border-neutral-200 bg-white/90 p-3.5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                            {item.nama_barang}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                            <span>
                              Stok Fisik: <strong>{item.stok_fisik}</strong>
                            </span>
                            <span>•</span>
                            <span>
                              Faktur: <strong>{item.total_qty_remaining}</strong>
                            </span>
                            <span>•</span>
                            <span>
                              Maks: <strong>{item.max_retur_allowed}</strong>
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.inventory_id)}
                          aria-label={`Hapus ${item.nama_barang}`}
                          className="hover:text-danger-500 focus-visible:ring-danger-500 rounded-lg p-1 text-neutral-400 focus-visible:ring-2 focus-visible:outline-none"
                        >
                          <IconTrash className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor={alasanSelectId}
                            className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400"
                          >
                            Alasan
                          </label>
                          <div className="mt-0.5">
                            <SelectInput
                              id={alasanSelectId}
                              value={item.alasan}
                              onChange={(val) =>
                                onAlasanChange(item.inventory_id, val as AlasanRetur)
                              }
                              options={ALASAN_RETUR_OPTIONS}
                              inputSize="sm"
                              required
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor={qtyInputId}
                              className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400"
                            >
                              Qty Retur
                            </label>
                            <button
                              type="button"
                              onClick={() => onSetMaxQty(item.inventory_id)}
                              disabled={item.return_qty >= item.max_retur_allowed}
                              className="text-brand-600 dark:text-brand-400 text-[11px] font-bold disabled:opacity-40"
                            >
                              Max
                            </button>
                          </div>
                          <div className="mt-0.5 inline-flex h-9 w-full items-center justify-between rounded-xl border border-neutral-200 bg-white p-0.5 shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
                            <button
                              type="button"
                              onClick={() => onQtyChange(item.inventory_id, item.return_qty - 1)}
                              aria-label={`Kurangi qty ${item.nama_barang}`}
                              className="flex h-7 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 active:scale-95"
                            >
                              <IconMinus className="h-3 w-3" stroke={2.5} />
                            </button>
                            <PriceInput
                              id={qtyInputId}
                              value={item.return_qty}
                              onChange={(val) => onQtyChange(item.inventory_id, val)}
                              className="w-10 border-none bg-transparent p-0 text-center text-xs font-bold text-neutral-900 tabular-nums focus:ring-0 dark:text-neutral-100"
                              min={0}
                              max={item.max_retur_allowed}
                              prefix=""
                            />
                            <button
                              type="button"
                              onClick={() => onQtyChange(item.inventory_id, item.return_qty + 1)}
                              disabled={item.return_qty >= item.max_retur_allowed}
                              aria-label={`Tambah qty ${item.nama_barang}`}
                              className="flex h-7 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 active:scale-95 disabled:opacity-25"
                            >
                              <IconPlus className="h-3 w-3" stroke={2.5} />
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-2 dark:border-neutral-800">
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => onToggleExpand(item.inventory_id)}
                          className="text-brand-600 dark:text-brand-400 inline-flex items-center gap-1 text-xs font-semibold"
                        >
                          <span className="tabular-nums">{allocatedNotaCount} Nota Terkait</span>
                          {isExpanded ? (
                            <IconChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <IconChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <div className="text-right tabular-nums">
                          {isMixedPrices && (
                            <span className="mr-2 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              Multi-harga FIFO
                            </span>
                          )}
                          <span className="text-brand-600 dark:text-brand-400 text-sm font-bold">
                            {formatCurrency(itemSubtotal)}
                          </span>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="mt-2.5 space-y-1.5 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
                          <p className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300">
                            Rincian Nota (Auto-FIFO):
                          </p>
                          {item.batches.map((b) => (
                            <div
                              key={b.pembelian_item_id}
                              className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] tabular-nums ${
                                b.allocated_qty > 0
                                  ? 'border-brand-300 bg-brand-50/30 dark:border-brand-800 dark:bg-brand-950/20'
                                  : 'border-neutral-200 text-neutral-400 dark:border-neutral-800'
                              }`}
                            >
                              <div>
                                <span className="font-mono font-bold">
                                  {b.nomor_nota || b.pembelian_id.slice(0, 8)}
                                </span>
                                <span className="ml-1.5 text-[10px] text-neutral-400">
                                  {b.tanggal_pembelian}
                                </span>
                              </div>
                              <div>
                                <span>
                                  {b.allocated_qty}/{b.qty_remaining} pcs
                                </span>
                                <span className="ml-2 font-semibold">
                                  {formatCurrency(b.harga_beli - (b.diskon || 0))}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* BOTTOM SETTLEMENT & NOTE OPTIONS */}
              <div className="mt-5 rounded-2xl border border-neutral-200/80 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-950/30">
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <fieldset>
                    <legend className="mb-2 block text-xs font-bold text-neutral-700 dark:text-neutral-300">
                      Metode Kompensasi Retur:
                    </legend>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {METODE_KOMPENSASI_OPTIONS.map((opt) => (
                        <label
                          key={opt.value}
                          title={opt.description}
                          className={`flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-xs transition ${
                            metodeKompensasi === opt.value
                              ? 'border-brand-500 bg-brand-50/70 text-brand-700 dark:border-brand-500 dark:bg-brand-950/40 dark:text-brand-300 font-bold'
                              : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400'
                          }`}
                        >
                          <input
                            type="radio"
                            name="kompensasi"
                            value={opt.value}
                            checked={metodeKompensasi === opt.value}
                            onChange={() => onMetodeKompensasiChange(opt.value)}
                            className="text-brand-500 focus:ring-brand-400"
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>

                    {metodeKompensasi === 'refund_kas' && (
                      <label
                        htmlFor="refund-received-checkbox"
                        className="mt-2.5 flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
                      >
                        <input
                          id="refund-received-checkbox"
                          type="checkbox"
                          checked={refundReceived}
                          onChange={(e) => onRefundReceivedChange(e.target.checked)}
                          className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>
                          Uang refund sudah diterima sekarang (langsung catat pemasukan ke Buku Besar)
                        </span>
                      </label>
                    )}
                  </fieldset>

                  <div>
                    <label
                      htmlFor="return-expedition-note"
                      className="mb-2 block text-xs font-bold text-neutral-700 dark:text-neutral-300"
                    >
                      Catatan Surat Jalan / Ekspedisi (Opsional):
                    </label>
                    <input
                      id="return-expedition-note"
                      type="text"
                      value={note}
                      onChange={(e) => onNoteChange(e.target.value)}
                      placeholder="Contoh: Dititipkan supir Bpk. Joko, box ke-2..."
                      className="focus:border-brand-500 focus:ring-brand-500/20 w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-xs transition focus:ring-2 focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM ACTION BAR */}
      {activeCartItems.length > 0 && (
        <div className="fixed right-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px)+0.5rem)] left-0 z-40 px-3 lg:sticky lg:bottom-0 lg:px-0">
          <div className="animate-fade-in-up rounded-2xl border border-white/60 bg-white/90 p-3 shadow-xl backdrop-blur-xl lg:rounded-t-3xl lg:rounded-b-none lg:p-4 dark:border-neutral-800 dark:bg-neutral-900/90">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 lg:gap-6">
                <div>
                  <span className="text-[10px] font-bold tracking-wider text-neutral-400 uppercase lg:text-xs">
                    Item Terpilih
                  </span>
                  <p className="text-sm font-extrabold text-neutral-900 tabular-nums lg:text-lg dark:text-white">
                    {activeCartItems.length} Produk ({totalReturnQty} pcs)
                  </p>
                </div>
                <div className="h-8 w-px bg-neutral-200 dark:bg-neutral-800" />
                <div>
                  <span className="text-[10px] font-bold tracking-wider text-neutral-400 uppercase lg:text-xs">
                    Total Pengembalian
                  </span>
                  <p className="from-brand-600 to-brand-400 dark:from-brand-400 dark:to-brand-200 bg-gradient-to-r bg-clip-text text-base font-extrabold text-transparent tabular-nums lg:text-2xl">
                    {formatCurrency(totalReturnAmount)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={onOpenResetConfirm}
                  disabled={submitting}
                  className="rounded-xl px-4 py-2 text-xs font-bold active:scale-[0.98] lg:text-sm"
                >
                  <IconRefresh className="h-4 w-4 lg:mr-1.5" />
                  <span className="hidden sm:inline">Reset</span>
                  <kbd className="ml-1.5 hidden rounded bg-neutral-200/80 px-1.5 py-0.5 text-[10px] font-bold text-neutral-600 lg:inline-block dark:bg-neutral-700 dark:text-neutral-300">
                    F6
                  </kbd>
                </Button>
                <Button
                  variant="primary"
                  onClick={onPrepareSubmit}
                  disabled={submitting || totalReturnQty === 0}
                  className="shadow-brand-500/20 rounded-xl px-5 py-2.5 text-xs font-bold shadow-lg active:scale-[0.98] lg:text-sm"
                >
                  <IconDeviceFloppy className="h-4 w-4 lg:mr-1.5" />
                  <span>{submitting ? 'Menyimpan...' : 'Simpan Retur'}</span>
                  <kbd className="ml-1.5 hidden rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold text-white lg:inline-block">
                    F9
                  </kbd>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
