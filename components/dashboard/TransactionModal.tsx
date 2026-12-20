import React from 'react';
import { Modal } from '@/components/ui/Modal';
import { useQuery } from '@tanstack/react-query';
import { penjualanApi } from '@/lib/api/penjualan';
import { purchasesApi } from '@/lib/api/pembelian';
import { Button } from '@/components/ui/Button';
import { IconCopy, IconGift } from '@tabler/icons-react';
import { formatCurrency, formatDateTimeWIB } from '@/lib/utils';
import { queryKeys } from '@/lib/queryKeys';

const PENJUALAN_DETAIL_STALE_TIME = 10 * 60 * 1000;
const PEMBELIAN_DETAIL_STALE_TIME = 2 * 60 * 1000;

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactionId: string | null;
  transactionType: 'penjualan' | 'pembelian' | null;
  isBottomSheet?: boolean;
  initialData?: Record<string, any> | null;
}

export function TransactionModal({
  isOpen,
  onClose,
  transactionId,
  transactionType,
  isBottomSheet = true,
  initialData = null,
}: TransactionModalProps) {
  const queryKey =
    transactionType === 'pembelian'
      ? queryKeys.transactions.purchaseDetail(transactionId)
      : queryKeys.transactions.transactionDetail(transactionType, transactionId);

  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      if (!transactionId || !transactionType) return null;
      if (transactionType === 'penjualan') {
        const res = await penjualanApi.getById(transactionId, signal);
        if (res.error) throw new Error(res.error.message);
        return res.data;
      } else {
        const res = await purchasesApi.getById(transactionId, signal);
        if (res.error) throw new Error(res.error.message);
        return res.data;
      }
    },
    enabled: isOpen && !!transactionId && !!transactionType,
    staleTime:
      transactionType === 'penjualan'
        ? PENJUALAN_DETAIL_STALE_TIME
        : PEMBELIAN_DETAIL_STALE_TIME,
  });

  const displayData = data ?? initialData ?? null;
  const isItemsLoading = isLoading && !data;
  const hasCompletePaymentInfo =
    Boolean(data) || (initialData != null && 'payment_method' in initialData);

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '-';
    return formatDateTimeWIB(dateStr, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Detail ${transactionType === 'penjualan' ? 'Penjualan' : 'Pembelian'}`}
      size="lg"
      isBottomSheetOnMobile={isBottomSheet}
    >
      <div className="space-y-6">
        {!displayData && isLoading ? (
          <div
            className="min-h-[340px] space-y-5"
            aria-busy="true"
            aria-label="Memuat detail transaksi"
          >
            <div className="flex flex-col gap-3 border-b border-neutral-200 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-neutral-800">
              <div className="space-y-2">
                <div className="skeleton-shimmer h-3 w-20 rounded" />
                <div className="skeleton-shimmer h-4 w-56 rounded" />
                <div className="skeleton-shimmer h-3 w-32 rounded" />
              </div>
              <div className="space-y-1.5 sm:items-end">
                <div className="skeleton-shimmer h-3 w-16 rounded sm:ml-auto" />
                <div className="skeleton-shimmer h-4 w-32 rounded" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="skeleton-shimmer h-4 w-24 rounded" />
              <div className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex items-center justify-between py-3">
                    <div className="space-y-1.5">
                      <div className="skeleton-shimmer h-4 w-44 rounded" />
                      <div className="skeleton-shimmer h-3 w-24 rounded" />
                    </div>
                    <div className="skeleton-shimmer h-4 w-20 rounded" />
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between pt-2">
              <div className="skeleton-shimmer h-5 w-28 rounded" />
              <div className="skeleton-shimmer h-6 w-32 rounded" />
            </div>
          </div>
        ) : error && !displayData ? (
          <div className="text-accent-rose-500 flex min-h-[340px] items-center justify-center py-10 text-center">
            Gagal memuat data transaksi.
          </div>
        ) : displayData ? (
          <>
            <div className="flex flex-col gap-3 border-b border-neutral-200 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-neutral-800">
              <div className="space-y-1">
                <p className="text-xs font-medium tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                  ID Transaksi
                </p>
                <div className="flex items-center gap-1.5">
                  <p className="font-mono text-xs font-medium break-all text-neutral-900 sm:text-sm dark:text-neutral-100">
                    {displayData.id}
                  </p>
                  <button
                    onClick={() => navigator.clipboard.writeText(displayData.id)}
                    className="hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/30 shrink-0 rounded p-1 text-neutral-400 transition-colors"
                    title="Salin ID"
                  >
                    <IconCopy className="h-3.5 w-3.5" />
                  </button>
                </div>
                {displayData.profiles?.nama && (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Kasir:{' '}
                    <span className="font-medium text-neutral-800 dark:text-neutral-200">
                      {displayData.profiles.nama}
                    </span>
                  </p>
                )}
                {displayData.members?.name && (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Member:{' '}
                    <span className="font-medium text-neutral-800 dark:text-neutral-200">
                      {displayData.members.name}
                      {displayData.members.whatsapp_number && ` (${displayData.members.whatsapp_number})`}
                    </span>
                  </p>
                )}
              </div>
              <div className="shrink-0 sm:text-right">
                <p className="mb-0.5 text-xs font-medium tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                  Tanggal
                </p>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {formatDate(displayData.created_at || displayData.tanggal)}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Daftar Item
              </h4>
              {isItemsLoading ? (
                <div
                  className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800"
                  aria-busy="true"
                  aria-label="Memuat daftar item"
                >
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="flex items-center justify-between py-3">
                      <div className="space-y-1.5">
                        <div className="skeleton-shimmer h-4 w-44 rounded" />
                        <div className="skeleton-shimmer h-3 w-24 rounded" />
                      </div>
                      <div className="skeleton-shimmer h-4 w-20 rounded" />
                    </div>
                  ))}
                </div>
              ) : error && !data ? (
                <div className="text-accent-rose-500 border-y border-neutral-200 py-4 text-center text-sm dark:border-neutral-800">
                  Gagal memuat daftar item transaksi.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto pr-1">
                  <div className="divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                    {displayData.items?.map((item: any, index: number) => {
                      const unitPrice =
                        transactionType === 'pembelian'
                          ? Number(item.harga_beli || 0)
                          : Number(item.harga_jual || item.harga_beli || 0);
                      const itemDiskon = Number(item.diskon || 0);
                      const itemDiskonPersen = Number(item.diskon_persen || 0);
                      const hargaFinal = Number(
                        item.harga_final ?? Math.max(0, unitPrice - itemDiskon),
                      );
                      const lineSubtotal = Number(item.subtotal ?? hargaFinal * (item.qty || 0));

                      return (
                        <div key={index} className="flex items-start justify-between py-2.5">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                                {item.nama_barang}
                              </p>
                              {item.is_complimentary && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                                  <IconGift size={12} aria-hidden="true" />
                                  Gratis / Pelengkap
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                              {item.qty} x {formatCurrency(unitPrice)}
                              {itemDiskon > 0 && (
                                <span className="ml-1 font-medium text-emerald-600 dark:text-emerald-400">
                                  (Diskon{' '}
                                  {itemDiskonPersen > 0
                                    ? `${itemDiskonPersen}% / ${formatCurrency(itemDiskon)}`
                                    : formatCurrency(itemDiskon)}
                                  )
                                </span>
                              )}
                            </p>
                          </div>
                          <p className="pt-0.5 text-sm font-semibold text-neutral-900 tabular-nums dark:text-neutral-100">
                            {formatCurrency(lineSubtotal)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Rincian Kalkulasi & Diskon */}
            <div className="space-y-1.5 border-b border-neutral-200 pb-3 text-sm dark:border-neutral-800">
              {transactionType === 'penjualan' &&
                ((displayData.subtotal_sebelum_diskon != null &&
                  Number(displayData.subtotal_sebelum_diskon) > Number(displayData.total)) ||
                  Number(displayData.diskon_nominal) > 0 ||
                  Number(displayData.discount_member_amount) > 0) && (
                  <>
                    <div className="flex items-center justify-between text-neutral-600 dark:text-neutral-400">
                      <span>Subtotal</span>
                      <span>
                        {formatCurrency(displayData.subtotal_sebelum_diskon || displayData.total || 0)}
                      </span>
                    </div>
                    {Number(displayData.diskon_nominal) > 0 && (
                      <div className="text-accent-rose-500 flex items-center justify-between">
                        <span>Diskon Transaksi</span>
                        <span>-{formatCurrency(displayData.diskon_nominal)}</span>
                      </div>
                    )}
                    {Number(displayData.discount_member_amount) > 0 && (
                      <div className="text-accent-rose-500 flex items-center justify-between">
                        <span>Diskon Member</span>
                        <span>-{formatCurrency(displayData.discount_member_amount)}</span>
                      </div>
                    )}
                  </>
                )}
              {transactionType === 'pembelian' &&
                (Number(displayData.total_diskon_item || 0) > 0 ||
                  Number(displayData.diskon_nominal || 0) > 0) && (
                  <>
                    <div className="flex items-center justify-between text-neutral-600 dark:text-neutral-400">
                      <span>Sebelum Diskon</span>
                      <span className="tabular-nums">
                        {formatCurrency(
                          displayData.total_bruto ??
                            displayData.subtotal_sebelum_diskon ??
                            displayData.total ??
                            0,
                        )}
                      </span>
                    </div>
                    {Number(displayData.total_diskon_item || 0) > 0 && (
                      <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                        <span>Diskon Item</span>
                        <span className="tabular-nums">
                          -{formatCurrency(displayData.total_diskon_item)}
                        </span>
                      </div>
                    )}
                    {Number(displayData.diskon_nominal || 0) > 0 && (
                      <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                        <span>
                          Diskon Global
                          {Number(displayData.diskon_persen || 0) > 0
                            ? ` (${displayData.diskon_persen}%)`
                            : ''}
                        </span>
                        <span className="tabular-nums">
                          -{formatCurrency(displayData.diskon_nominal)}
                        </span>
                      </div>
                    )}
                  </>
                )}
              <div className="flex items-center justify-between pt-1">
                <span className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                  {transactionType === 'pembelian' &&
                  (Number(displayData.total_diskon_item || 0) > 0 ||
                    Number(displayData.diskon_nominal || 0) > 0)
                    ? 'Harga Netto'
                    : 'Total'}
                </span>
                <span className="text-brand-600 dark:text-brand-400 text-lg font-bold tabular-nums">
                  {formatCurrency(displayData.total || displayData.total_sistem || 0)}
                </span>
              </div>
            </div>

            {/* Rincian Pembayaran (Khusus Transaksi Penjualan) */}
            {transactionType === 'penjualan' &&
              (hasCompletePaymentInfo ? (
                <div className="rounded-2xl border border-neutral-200 bg-neutral-50/80 p-4 space-y-2.5 dark:border-neutral-800 dark:bg-neutral-900/60">
                  <p className="text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Rincian Pembayaran
                  </p>

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-neutral-600 dark:text-neutral-400">Metode</span>
                    <div>
                      {(() => {
                        const method = (displayData.payment_method || 'CASH').toUpperCase();
                        if (method === 'CASH') {
                          return (
                            <span className="inline-flex items-center rounded-full border border-emerald-200/60 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:border-emerald-800/40 dark:bg-emerald-950/40 dark:text-emerald-400">
                              Tunai (Cash)
                            </span>
                          );
                        }
                        if (method === 'QRIS') {
                          return (
                            <span className="inline-flex items-center rounded-full border border-blue-200/60 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:border-blue-800/40 dark:bg-blue-950/40 dark:text-blue-400">
                              QRIS
                            </span>
                          );
                        }
                        if (method === 'CASH_QRIS') {
                          return (
                            <span className="inline-flex items-center rounded-full border border-purple-200/60 bg-purple-50 px-2.5 py-0.5 text-xs font-semibold text-purple-700 dark:border-purple-800/40 dark:bg-purple-950/40 dark:text-purple-400">
                              Tunai + QRIS
                            </span>
                          );
                        }
                        return (
                          <span className="inline-flex items-center rounded-full bg-neutral-200 px-2.5 py-0.5 text-xs font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                            {displayData.payment_method}
                          </span>
                        );
                      })()}
                    </div>
                  </div>

                  {(displayData.payment_method === 'CASH' ||
                    displayData.payment_method === 'CASH_QRIS' ||
                    Number(displayData.cash_amount) > 0) && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-neutral-600 dark:text-neutral-400">
                        Bayar Tunai (Cash)
                      </span>
                      <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                        {formatCurrency(displayData.cash_amount || 0)}
                      </span>
                    </div>
                  )}

                  {(displayData.payment_method === 'QRIS' ||
                    displayData.payment_method === 'CASH_QRIS' ||
                    Number(displayData.qris_amount) > 0) && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-neutral-600 dark:text-neutral-400">Bayar QRIS</span>
                      <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                        {formatCurrency(displayData.qris_amount || 0)}
                      </span>
                    </div>
                  )}

                  {(displayData.payment_method === 'CASH' ||
                    displayData.payment_method === 'CASH_QRIS' ||
                    Number(displayData.kembalian) > 0) && (
                    <div className="flex items-center justify-between border-t border-neutral-200/60 pt-2 text-sm dark:border-neutral-800/60">
                      <span className="font-medium text-neutral-700 dark:text-neutral-300">
                        Kembalian
                      </span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(displayData.kembalian || 0)}
                      </span>
                    </div>
                  )}

                  {Number(displayData.points_earned) > 0 && (
                    <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                      <span>Poin Didapat</span>
                      <span className="font-medium text-amber-600 dark:text-amber-400">
                        +{displayData.points_earned} poin
                      </span>
                    </div>
                  )}
                </div>
              ) : isItemsLoading ? (
                <div
                  className="min-h-[116px] space-y-2.5 rounded-2xl border border-neutral-200 bg-neutral-50/80 p-4 dark:border-neutral-800 dark:bg-neutral-900/60"
                  aria-busy="true"
                  aria-label="Memuat rincian pembayaran"
                >
                  <div className="skeleton-shimmer h-3 w-32 rounded" />
                  <div className="flex items-center justify-between">
                    <div className="skeleton-shimmer h-4 w-16 rounded" />
                    <div className="skeleton-shimmer h-5 w-24 rounded-full" />
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="skeleton-shimmer h-4 w-24 rounded" />
                    <div className="skeleton-shimmer h-4 w-20 rounded" />
                  </div>
                </div>
              ) : null)}

            <div className="pt-2">
              <Button onClick={onClose} variant="subtle" size="sm" type="button" fullWidth>
                Tutup
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
