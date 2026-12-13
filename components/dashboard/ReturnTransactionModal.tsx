import React, { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  returnApi,
  METODE_KOMPENSASI_LABEL_MAP,
  METODE_KOMPENSASI_OPTIONS,
  STATUS_KOMPENSASI_META,
  normalizeMetodeKompensasi,
  type MetodeKompensasi,
  type StatusKompensasi,
} from '@/lib/api/return';
import { Button } from '@/components/ui/Button';
import { IconCheck, IconCopy, IconFileExport, IconPackageImport, IconRefresh } from '@tabler/icons-react';
import { formatCurrency, formatDateTimeWIB, formatDateWIB, getLocalDateString } from '@/lib/utils';
import { downloadOrShareFile } from '@/lib/utils/file-share';
import { queryKeys, invalidatePurchasingMutation } from '@/lib/queryKeys';

const RETURN_DETAIL_STALE_TIME = 2 * 60 * 1000;

interface ReturnTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactionId: string | null;
  transactionType: 'penjualan_return' | 'pembelian_return' | null;
  isBottomSheet?: boolean;
  initialData?: Record<string, any> | null;
}

function getStatusPillClass(tone: 'info' | 'warning' | 'success' | 'default') {
  switch (tone) {
    case 'warning':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    case 'info':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300';
    case 'success':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
    default:
      return 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300';
  }
}

export function ReturnTransactionModal({
  isOpen,
  onClose,
  transactionId,
  transactionType,
  isBottomSheet = true,
  initialData = null,
}: ReturnTransactionModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [settleDate, setSettleDate] = useState(() => getLocalDateString());
  const [confirmingReplacement, setConfirmingReplacement] = useState(false);
  const [pendingNewMetode, setPendingNewMetode] = useState<MetodeKompensasi | ''>('');
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.transactions.returnDetail(transactionType, transactionId),
    queryFn: async () => {
      if (!transactionId || !transactionType) return null;
      if (transactionType === 'penjualan_return') {
        const res = await returnApi.getPenjualanReturnDetail(transactionId);
        if (res.error) throw new Error(res.error.message);
        return res.data;
      } else {
        const res = await returnApi.getReturnDetail(transactionId);
        if (res.error) throw new Error(res.error.message);
        return res.data;
      }
    },
    enabled: isOpen && !!transactionId && !!transactionType,
    staleTime: RETURN_DETAIL_STALE_TIME,
  });

  const settleMutation = useMutation({
    mutationFn: async (params: {
      action: 'change_metode' | 'confirm_refund' | 'confirm_replacement';
      newMetode?: MetodeKompensasi;
      tanggal?: string;
    }) => {
      if (!transactionId) throw new Error('ID retur tidak valid');
      const res = await returnApi.settleReturn(transactionId, params.action, {
        newMetode: params.newMetode,
        tanggal: params.tanggal,
      });
      if (res.error) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: async (_data, vars) => {
      setConfirmingReplacement(false);
      setPendingNewMetode('');
      await invalidatePurchasingMutation(queryClient);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.transactions.returnDetail('pembelian_return', transactionId),
      });
      if (vars.action === 'confirm_refund') {
        toast.success('Refund diterima & pemasukan berhasil dicatat ke Buku Besar.');
      } else if (vars.action === 'confirm_replacement') {
        toast.success('Barang pengganti dikonfirmasi & stok gudang telah ditambahkan.');
      } else {
        toast.success('Metode kompensasi retur berhasil diubah.');
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Gagal memperbarui penyelesaian retur.');
    },
  });

  const displayData = data ?? initialData ?? null;
  const hasUsableItems =
    Boolean(data) ||
    (Array.isArray(initialData?.items) &&
      (initialData.items.length === 0 || typeof initialData.items[0]?.nama_barang === 'string'));
  const isItemsLoading = isLoading && !hasUsableItems;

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

  const isPembelianReturn = transactionType === 'pembelian_return';

  // Calculate total return based on items (pembelian_return_items.harga_final is line subtotal; penjualan_return_items.harga_final is unit price)
  const totalReturn = isPembelianReturn
    ? (displayData?.items?.reduce(
        (sum: number, item: any) => (item.voided_at ? sum : sum + Number(item.harga_final || 0)),
        0,
      ) ?? Number(displayData?.nominal_kompensasi ?? displayData?.total ?? 0))
    : (displayData?.items?.reduce(
        (sum: number, item: any) => sum + Number(item.harga_final || 0) * Number(item.qty || 0),
        0,
      ) ?? Number(displayData?.total || 0));

  const metode = normalizeMetodeKompensasi(displayData?.metode_kompensasi);
  const statusKomp = (displayData?.status_kompensasi || 'SELESAI') as StatusKompensasi;
  const statusMeta = STATUS_KOMPENSASI_META[statusKomp] || STATUS_KOMPENSASI_META.SELESAI;
  const nominalKompensasi = Number(displayData?.nominal_kompensasi ?? totalReturn ?? 0);
  const nominalTerpakai = Number(displayData?.nominal_terpakai ?? 0);
  const sisaSaldo = Math.max(0, nominalKompensasi - nominalTerpakai);
  const canChangeMetode =
    isPembelianReturn &&
    ['BELUM_DIPAKAI', 'MENUNGGU_REFUND', 'MENUNGGU_PENGGANTI'].includes(statusKomp) &&
    nominalTerpakai === 0;
  const allocations: any[] = Array.isArray(displayData?.allocations) ? displayData.allocations : [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Detail ${transactionType === 'penjualan_return' ? 'Retur Penjualan' : 'Retur Pembelian'}`}
      size="lg"
      isBottomSheetOnMobile={isBottomSheet}
    >
      <div className="space-y-5">
        {!displayData && isLoading ? (
          <div
            className="min-h-[300px] space-y-5"
            aria-busy="true"
            aria-label="Memuat detail retur"
          >
            <div className="flex flex-col gap-3 border-b border-neutral-200 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-neutral-800">
              <div className="space-y-2">
                <div className="skeleton-shimmer h-3 w-20 rounded" />
                <div className="skeleton-shimmer h-4 w-52 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="skeleton-shimmer h-3 w-24 rounded sm:ml-auto" />
                <div className="skeleton-shimmer h-4 w-32 rounded" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="skeleton-shimmer h-4 w-32 rounded" />
              <div className="divide-y divide-neutral-200 border-b border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex items-center justify-between py-3">
                    <div className="space-y-1.5">
                      <div className="skeleton-shimmer h-4 w-40 rounded" />
                      <div className="skeleton-shimmer h-3 w-24 rounded" />
                    </div>
                    <div className="skeleton-shimmer h-4 w-20 rounded" />
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between pt-2">
              <div className="skeleton-shimmer h-5 w-36 rounded" />
              <div className="skeleton-shimmer h-6 w-28 rounded" />
            </div>
          </div>
        ) : error && !displayData ? (
          <div className="text-accent-rose-500 flex min-h-[300px] items-center justify-center py-10 text-center">
            Gagal memuat data retur.
          </div>
        ) : displayData ? (
          <>
            <div className="flex flex-col gap-3 border-b border-neutral-200 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-neutral-800">
              <div>
                <p className="mb-0.5 text-xs font-medium tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                  ID Retur
                </p>
                <div className="flex items-center gap-1.5">
                  <p className="font-mono text-xs font-medium break-all text-neutral-900 sm:text-sm dark:text-neutral-100">
                    {displayData.id}
                  </p>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(displayData.id)}
                    className="hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/30 shrink-0 rounded p-1 text-neutral-400 transition-colors"
                    title="Salin ID"
                    aria-label="Salin ID Retur"
                  >
                    <IconCopy className="h-3.5 w-3.5" />
                  </button>
                </div>
                {isPembelianReturn && displayData.supplier_nama && (
                  <p className="mt-1 text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                    Supplier: {displayData.supplier_nama}
                    {displayData.gudang?.nama ? ` • ${displayData.gudang.nama}` : ''}
                  </p>
                )}
              </div>
              <div className="shrink-0 sm:text-right">
                <p className="mb-0.5 text-xs font-medium tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                  Tanggal Retur
                </p>
                <p className="text-sm font-medium text-neutral-900 tabular-nums dark:text-neutral-100">
                  {formatDate(displayData.created_at || displayData.tanggal)}
                </p>
              </div>
            </div>

            {isPembelianReturn && (
              <div className="space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-950/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="block text-[11px] font-semibold text-neutral-500 uppercase">
                      Penyelesaian &amp; Kompensasi
                    </span>
                    <span className="text-sm font-bold text-neutral-900 dark:text-white">
                      {METODE_KOMPENSASI_LABEL_MAP[metode]}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${getStatusPillClass(statusMeta.tone)}`}
                  >
                    {statusMeta.label}
                  </span>
                </div>

                {metode === 'potong_nota' && (
                  <div className="grid grid-cols-3 gap-2 border-t border-neutral-200/70 pt-2.5 tabular-nums dark:border-neutral-800">
                    <div>
                      <span className="block text-[10px] text-neutral-400">Total Kredit</span>
                      <span className="font-bold text-neutral-900 dark:text-white">
                        {formatCurrency(nominalKompensasi)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-neutral-400">Terpakai</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(nominalTerpakai)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-neutral-400">Sisa Saldo</span>
                      <span className="font-bold text-sky-600 dark:text-sky-400">
                        {formatCurrency(sisaSaldo)}
                      </span>
                    </div>
                  </div>
                )}

                {displayData.settled_tanggal && statusKomp === 'SELESAI' && (
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Diselesaikan pada tanggal {formatDateWIB(displayData.settled_tanggal)}.
                  </p>
                )}

                {allocations.length > 0 && (
                  <div className="border-t border-neutral-200/70 pt-2.5 dark:border-neutral-800">
                    <span className="mb-1.5 block text-[11px] font-semibold text-neutral-500">
                      Digunakan pada Nota Pembelian:
                    </span>
                    <div className="space-y-1">
                      {allocations.map((alloc: any) => (
                        <div
                          key={alloc.id}
                          className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11px] dark:bg-neutral-900"
                        >
                          <span className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
                            {alloc.pembelian?.nomor_nota ||
                              `Nota ${String(alloc.pembelian?.id || '').slice(0, 8)}`}
                            {alloc.pembelian?.tanggal ? ` (${alloc.pembelian.tanggal})` : ''}
                          </span>
                          <span className="font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                            -{formatCurrency(Number(alloc.nominal || 0))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Interactive settlement actions */}
                {metode === 'refund_kas' && statusKomp === 'MENUNGGU_REFUND' && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-neutral-200/70 pt-2.5 dark:border-neutral-800">
                    <label
                      htmlFor="settle-refund-date"
                      className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300"
                    >
                      Tgl Terima:
                    </label>
                    <input
                      id="settle-refund-date"
                      type="date"
                      value={settleDate}
                      max={getLocalDateString()}
                      onChange={(e) => setSettleDate(e.target.value)}
                      className="rounded-lg border border-neutral-300 bg-white px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      type="button"
                      disabled={settleMutation.isPending}
                      leftIcon={<IconCheck size={14} />}
                      onClick={() =>
                        settleMutation.mutate({
                          action: 'confirm_refund',
                          tanggal: settleDate,
                        })
                      }
                    >
                      {settleMutation.isPending
                        ? 'Memproses...'
                        : 'Konfirmasi Refund Diterima'}
                    </Button>
                  </div>
                )}

                {metode === 'tukar_barang' && statusKomp === 'MENUNGGU_PENGGANTI' && (
                  <div className="border-t border-neutral-200/70 pt-2.5 dark:border-neutral-800">
                    {!confirmingReplacement ? (
                      <Button
                        size="sm"
                        variant="primary"
                        type="button"
                        leftIcon={<IconPackageImport size={15} />}
                        onClick={() => setConfirmingReplacement(true)}
                      >
                        Konfirmasi Barang Pengganti Diterima
                      </Button>
                    ) : (
                      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 dark:border-amber-900/40 dark:bg-amber-950/30">
                        <p className="text-[11px] font-medium text-amber-900 dark:text-amber-200">
                          Stok fisik semua barang non-void pada retur ini akan ditambahkan kembali ke gudang asal. Lanjutkan?
                        </p>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="subtle"
                            type="button"
                            disabled={settleMutation.isPending}
                            onClick={() => setConfirmingReplacement(false)}
                          >
                            Batal
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            type="button"
                            disabled={settleMutation.isPending}
                            onClick={() =>
                              settleMutation.mutate({
                                action: 'confirm_replacement',
                                tanggal: getLocalDateString(),
                              })
                            }
                          >
                            {settleMutation.isPending ? 'Memproses...' : 'Ya, Tambah Stok Pengganti'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {canChangeMetode && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-neutral-200/70 pt-2.5 dark:border-neutral-800">
                    <label
                      htmlFor="change-metode-select"
                      className="text-[11px] font-semibold text-neutral-500"
                    >
                      Ubah Metode:
                    </label>
                    <select
                      id="change-metode-select"
                      value={pendingNewMetode || metode}
                      onChange={(e) => setPendingNewMetode(e.target.value as MetodeKompensasi)}
                      className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                    >
                      {METODE_KOMPENSASI_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {pendingNewMetode && pendingNewMetode !== metode && (
                      <Button
                        size="sm"
                        variant="secondary"
                        type="button"
                        disabled={settleMutation.isPending}
                        leftIcon={<IconRefresh size={14} />}
                        onClick={() =>
                          settleMutation.mutate({
                            action: 'change_metode',
                            newMetode: pendingNewMetode,
                          })
                        }
                      >
                        Simpan Metode
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}

            {displayData.note && (
              <div className="rounded-lg border border-orange-100 bg-orange-50 p-3 dark:border-orange-800/30 dark:bg-orange-900/20">
                <p className="mb-1 text-xs font-semibold tracking-wider text-orange-800 uppercase dark:text-orange-300">
                  Catatan / Alasan
                </p>
                <p className="text-sm text-orange-900 dark:text-orange-200">{displayData.note}</p>
              </div>
            )}

            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Daftar Item Retur
              </h4>
              {isItemsLoading ? (
                <div
                  className="divide-y divide-neutral-200 border-b border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800"
                  aria-busy="true"
                  aria-label="Memuat daftar item retur"
                >
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="flex items-center justify-between py-3">
                      <div className="space-y-1.5">
                        <div className="skeleton-shimmer h-4 w-40 rounded" />
                        <div className="skeleton-shimmer h-3 w-24 rounded" />
                      </div>
                      <div className="skeleton-shimmer h-4 w-20 rounded" />
                    </div>
                  ))}
                </div>
              ) : error && !data && !hasUsableItems ? (
                <div className="text-accent-rose-500 border-b border-neutral-200 py-4 text-center text-sm dark:border-neutral-800">
                  Gagal memuat daftar item retur.
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto pr-2">
                  <div className="divide-y divide-neutral-200 border-b border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                    {displayData.items?.map((item: any, index: number) => {
                      const qty = Number(item.qty || 0);
                      const unitPrice = isPembelianReturn
                        ? Number(item.harga_beli ?? 0) - Number(item.diskon ?? 0)
                        : Number(item.harga_final ?? 0);
                      const lineSubtotal = isPembelianReturn
                        ? Number(item.harga_final ?? unitPrice * qty)
                        : Number(item.harga_final ?? 0) * qty;

                      return (
                        <div
                          key={item.id || index}
                          className={`flex items-start justify-between py-2.5 ${
                            item.voided_at ? 'line-through opacity-50' : ''
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                                {item.nama_barang}
                              </p>
                              {item.voided_at && (
                                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                  Void
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                              {qty} x {formatCurrency(unitPrice)}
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

            <div className="flex items-center justify-between pt-2">
              <p className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                Total Nominal Retur
              </p>
              <p className="text-accent-rose-600 dark:text-accent-rose-400 text-lg font-bold tabular-nums">
                {formatCurrency(totalReturn)}
              </p>
            </div>

            <div className="flex gap-2.5 pt-4">
              <Button
                onClick={onClose}
                variant="subtle"
                size="sm"
                className="shrink-0 px-4 whitespace-nowrap"
              >
                Tutup
              </Button>
              {transactionType === 'pembelian_return' && displayData?.id && (
                <Button
                  onClick={async () => {
                    setDownloading(true);
                    try {
                      await downloadOrShareFile(
                        `/api/export/inventory/return/${displayData.id}`,
                        `Surat_Retur_${displayData.id.slice(0, 8)}.pdf`,
                        'Surat Retur Barang',
                      );
                    } finally {
                      setDownloading(false);
                    }
                  }}
                  variant="primary"
                  size="sm"
                  disabled={downloading}
                  leftIcon={<IconFileExport size={16} />}
                  className="flex-1 whitespace-nowrap"
                >
                  {downloading ? 'Menyiapkan...' : 'Cetak Retur (PDF)'}
                </Button>
              )}
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
