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
  getActiveReturnItemQty,
  getRejectedReturnItemQty,
  type MetodeKompensasi,
  type StatusKompensasi,
  type ReturnRejectionDisposition,
  type WriteoffTipe,
} from '@/lib/api/return';
import { Button } from '@/components/ui/Button';
import { useConfirm } from '@/components/ui';
import {
  IconAlertTriangle,
  IconBan,
  IconCheck,
  IconCopy,
  IconFileExport,
  IconGift,
  IconPackageImport,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react';
import { formatCurrency, formatDateTimeWIB, formatDateWIB, getLocalDateString } from '@/lib/utils';
import { downloadOrShareFile } from '@/lib/utils/file-share';
import {
  queryKeys,
  invalidatePurchasingMutation,
  invalidateWarehouseMutation,
} from '@/lib/queryKeys';
import { useAuthStore, useIsAdmin } from '@/lib/auth';

const RETURN_DETAIL_STALE_TIME = 2 * 60 * 1000;

interface ReturnTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactionId: string | null;
  transactionType: 'penjualan_return' | 'pembelian_return' | null;
  isBottomSheet?: boolean;
  initialData?: Record<string, any> | null;
}

function getStatusPillClass(tone: 'info' | 'warning' | 'success' | 'danger' | 'default') {
  switch (tone) {
    case 'warning':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    case 'info':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300';
    case 'success':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'danger':
      return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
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
  const confirm = useConfirm();
  const [confirmingReplacement, setConfirmingReplacement] = useState(false);
  const [pendingNewMetode, setPendingNewMetode] = useState<MetodeKompensasi | ''>('');
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectQtyMap, setRejectQtyMap] = useState<Record<string, number>>({});
  const [rejectDisposition, setRejectDisposition] = useState<ReturnRejectionDisposition>('restock');
  const [writeoffTipe, setWriteoffTipe] = useState<WriteoffTipe>('RUSAK');
  const [rejectReason, setRejectReason] = useState('');
  const [rejectDate, setRejectDate] = useState(() => getLocalDateString());
  const isAdmin = useIsAdmin();
  const hasAnyRole = useAuthStore((state) => state.hasAnyRole);
  const queryClient = useQueryClient();

  const handleClose = () => {
    setShowRejectForm(false);
    setRejectQtyMap({});
    setRejectDisposition('restock');
    setWriteoffTipe('RUSAK');
    setRejectReason('');
    setConfirmingReplacement(false);
    setPendingNewMetode('');
    onClose();
  };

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

  const rejectMutation = useMutation({
    mutationFn: async (params: {
      items: Array<{ return_item_id: string; reject_qty: number }>;
      disposition: ReturnRejectionDisposition;
      reason: string;
      writeoffTipe: WriteoffTipe;
      tanggal: string;
    }) => {
      if (!transactionId) throw new Error('ID retur tidak valid');
      const res = await returnApi.rejectReturnItems(transactionId, params);
      if (res.error) throw new Error(res.error.message);
      return res.data;
    },
    onSuccess: async (resData, vars) => {
      setShowRejectForm(false);
      setRejectQtyMap({});
      setRejectReason('');
      setRejectDisposition('restock');
      setWriteoffTipe('RUSAK');
      await Promise.all([
        invalidatePurchasingMutation(queryClient),
        invalidateWarehouseMutation(queryClient),
        queryClient.invalidateQueries({
          queryKey: queryKeys.transactions.returnDetail('pembelian_return', transactionId),
        }),
      ]);
      if (vars.disposition === 'writeoff') {
        const docNo = resData?.nomor_dokumen ? ` (${resData.nomor_dokumen})` : '';
        toast.success(`Penolakan supplier dicatat sebagai barang rusak/susut${docNo}.`);
      } else {
        toast.success('Penolakan supplier dicatat & barang dikembalikan ke stok gudang.');
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : 'Gagal mencatat penolakan retur supplier.');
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
  const canRejectRestock =
    isAdmin || hasAnyRole(['admin', 'finance', 'kepala_cabang', 'kepala_gudang']);
  const canRejectWriteoff = isAdmin || hasAnyRole(['admin', 'finance']);
  const activeReturnItems: any[] = isPembelianReturn
    ? (displayData?.items || []).filter(
        (item: any) => !item.voided_at && getActiveReturnItemQty(item) > 0,
      )
    : [];
  const canReject =
    isPembelianReturn &&
    canRejectRestock &&
    ['BELUM_DIPAKAI', 'SEBAGIAN', 'MENUNGGU_REFUND', 'MENUNGGU_PENGGANTI'].includes(statusKomp) &&
    hasUsableItems &&
    activeReturnItems.length > 0;

  const selectedRejectItems = activeReturnItems
    .map((item: any) => {
      const activeQty = getActiveReturnItemQty(item);
      const rawQty = Number(rejectQtyMap[item.id] || 0);
      const rejectQty = Math.max(0, Math.min(activeQty, Math.floor(rawQty)));
      const unitPrice = Math.max(0, Number(item.harga_beli ?? 0) - Number(item.diskon ?? 0));
      return {
        return_item_id: String(item.id),
        reject_qty: rejectQty,
        nama_barang: String(item.nama_barang || ''),
        unitPrice,
        lineNominal: unitPrice * rejectQty,
      };
    })
    .filter((entry) => entry.return_item_id && entry.reject_qty > 0);

  const totalRejectedQty = selectedRejectItems.reduce((sum, item) => sum + item.reject_qty, 0);
  const totalRejectedNominal = selectedRejectItems.reduce((sum, item) => sum + item.lineNominal, 0);
  const exceedsRemainingCredit = metode === 'potong_nota' && totalRejectedNominal > sisaSaldo;
  const canSubmitReject =
    selectedRejectItems.length > 0 &&
    rejectReason.trim().length > 0 &&
    !exceedsRemainingCredit &&
    (rejectDisposition !== 'writeoff' || canRejectWriteoff) &&
    !rejectMutation.isPending;

  const handleOpenRejectForm = () => {
    const initialMap: Record<string, number> = {};
    activeReturnItems.forEach((item: any) => {
      initialMap[item.id] = 0;
    });
    setRejectQtyMap(initialMap);
    setRejectDisposition('restock');
    setWriteoffTipe('RUSAK');
    setRejectReason('');
    setRejectDate(getLocalDateString());
    setShowRejectForm(true);
  };

  const handleRejectAllRemaining = () => {
    const allMap: Record<string, number> = {};
    activeReturnItems.forEach((item: any) => {
      allMap[item.id] = getActiveReturnItemQty(item);
    });
    setRejectQtyMap(allMap);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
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
                      onClick={() => {
                        void confirm({
                          title: 'Konfirmasi Refund Diterima?',
                          message: (
                            <>
                              Penerimaan dana refund pada tanggal <strong>{settleDate}</strong>{' '}
                              akan dicatat langsung sebagai kas masuk ke Buku Besar. Lanjutkan?
                            </>
                          ),
                          confirmLabel: 'Ya, Catat Refund',
                          onConfirm: async () => {
                            await settleMutation.mutateAsync({
                              action: 'confirm_refund',
                              tanggal: settleDate,
                            });
                          },
                        });
                      }}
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
                          Stok fisik semua barang aktif yang disetujui supplier pada retur ini akan ditambahkan kembali ke gudang asal. Lanjutkan?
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
                        onClick={() => {
                          const targetLabel =
                            METODE_KOMPENSASI_OPTIONS.find((o) => o.value === pendingNewMetode)
                              ?.label || pendingNewMetode;
                          void confirm({
                            title: 'Ubah Metode Kompensasi Retur?',
                            message: (
                              <>
                                Metode kompensasi retur akan diubah menjadi{' '}
                                <strong>{targetLabel}</strong>. Lanjutkan?
                              </>
                            ),
                            confirmLabel: 'Ya, Simpan Metode',
                            onConfirm: async () => {
                              await settleMutation.mutateAsync({
                                action: 'change_metode',
                                newMetode: pendingNewMetode,
                              });
                            },
                          });
                        }}
                      >
                        Simpan Metode
                      </Button>
                    )}
                  </div>
                )}

                {displayData.rejection_note && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
                    <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-rose-800 uppercase dark:text-rose-300">
                      <IconAlertTriangle size={14} className="shrink-0" />
                      <span>Riwayat Penolakan Supplier</span>
                    </div>
                    <p className="text-xs whitespace-pre-line text-rose-900 dark:text-rose-200">
                      {displayData.rejection_note}
                    </p>
                  </div>
                )}

                {canReject && (
                  <div className="border-t border-neutral-200/70 pt-2.5 dark:border-neutral-800">
                    {!showRejectForm ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Ada barang ditolak saat dikirim ke supplier?
                        </span>
                        <Button
                          size="sm"
                          variant="subtle"
                          type="button"
                          leftIcon={<IconBan size={14} />}
                          onClick={handleOpenRejectForm}
                          className="border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                        >
                          Ditolak Supplier
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3 dark:border-rose-900/50 dark:bg-rose-950/25">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                              Catat Penolakan Retur oleh Supplier
                            </p>
                            <p className="text-[11px] text-rose-700/90 dark:text-rose-300/80">
                              Pilih jumlah barang yang ditolak supplier (parsial atau penuh).
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="subtle"
                            type="button"
                            onClick={handleRejectAllRemaining}
                            className="border border-rose-300 bg-white text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-neutral-900 dark:text-rose-300"
                          >
                            Tolak Semua Sisa
                          </Button>
                        </div>

                        {metode === 'potong_nota' && nominalTerpakai > 0 && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/40 dark:text-amber-200">
                            Sebagian saldo kredit sudah terpakai. Maksimal nilai barang yang dapat
                            ditolak: <span className="font-bold tabular-nums">{formatCurrency(sisaSaldo)}</span>.
                          </div>
                        )}

                        <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                          {activeReturnItems.map((item: any) => {
                            const activeQty = getActiveReturnItemQty(item);
                            const unitPrice = Math.max(
                              0,
                              Number(item.harga_beli ?? 0) - Number(item.diskon ?? 0),
                            );
                            const currentRejectQty = Number(rejectQtyMap[item.id] ?? 0);

                            return (
                              <div
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200/80 bg-white px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-900"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                                    {item.nama_barang}
                                  </p>
                                  <p className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                                    Sisa aktif: {activeQty} pcs • {formatCurrency(unitPrice)}/pcs
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <label
                                    htmlFor={`reject-qty-${item.id}`}
                                    className="text-[11px] font-medium text-neutral-500"
                                  >
                                    Ditolak:
                                  </label>
                                  <input
                                    id={`reject-qty-${item.id}`}
                                    type="number"
                                    min={0}
                                    max={activeQty}
                                    value={currentRejectQty}
                                    onChange={(e) => {
                                      const parsed = Number.parseInt(e.target.value || '0', 10);
                                      const clamped = Number.isNaN(parsed)
                                        ? 0
                                        : Math.max(0, Math.min(activeQty, parsed));
                                      setRejectQtyMap((prev) => ({
                                        ...prev,
                                        [item.id]: clamped,
                                      }));
                                    }}
                                    className="w-16 rounded-lg border border-neutral-300 bg-white px-2 py-1 text-right text-xs font-semibold tabular-nums dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="space-y-1.5">
                          <span className="block text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                            Tindak Lanjut Barang Ditolak:
                          </span>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <button
                              type="button"
                              onClick={() => setRejectDisposition('restock')}
                              className={`rounded-xl border p-2.5 text-left transition ${
                                rejectDisposition === 'restock'
                                  ? 'border-brand-500 bg-brand-50/70 ring-brand-500/30 ring-2 dark:bg-brand-950/30'
                                  : 'border-neutral-200 bg-white hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900'
                              }`}
                            >
                              <p className="text-xs font-bold text-neutral-900 dark:text-white">
                                Kembalikan ke Stok Gudang
                              </p>
                              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                Stok masuk kembali (`IN`) &amp; kuota faktur beli terbuka lagi.
                              </p>
                            </button>

                            {canRejectWriteoff && (
                              <button
                                type="button"
                                onClick={() => setRejectDisposition('writeoff')}
                                className={`rounded-xl border p-2.5 text-left transition ${
                                  rejectDisposition === 'writeoff'
                                    ? 'border-rose-500 bg-rose-50/90 ring-rose-500/30 ring-2 dark:bg-rose-950/40'
                                    : 'border-neutral-200 bg-white hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900'
                                }`}
                              >
                                <div className="flex items-center gap-1.5">
                                  <IconTrash size={13} className="text-rose-600 dark:text-rose-400" />
                                  <p className="text-xs font-bold text-neutral-900 dark:text-white">
                                    Catat Rusak / Susut
                                  </p>
                                </div>
                                <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                  Buat Pengeluaran Gudang &amp; catat beban susut di Buku Besar.
                                </p>
                              </button>
                            )}
                          </div>
                        </div>

                        {rejectDisposition === 'writeoff' && canRejectWriteoff && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <div>
                              <label
                                htmlFor="reject-writeoff-tipe"
                                className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300"
                              >
                                Kategori Susut
                              </label>
                              <select
                                id="reject-writeoff-tipe"
                                value={writeoffTipe}
                                onChange={(e) => setWriteoffTipe(e.target.value as WriteoffTipe)}
                                className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                              >
                                <option value="RUSAK">Barang Rusak / Cacat</option>
                                <option value="KADALUARSA">Barang Kedaluwarsa</option>
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor="reject-writeoff-date"
                                className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300"
                              >
                                Tanggal Pencatatan
                              </label>
                              <input
                                id="reject-writeoff-date"
                                type="date"
                                value={rejectDate}
                                max={getLocalDateString()}
                                onChange={(e) => setRejectDate(e.target.value)}
                                className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                              />
                            </div>
                          </div>
                        )}

                        <div>
                          <label
                            htmlFor="reject-reason-input"
                            className="mb-1 block text-[11px] font-semibold text-neutral-700 dark:text-neutral-300"
                          >
                            Alasan Penolakan Supplier <span className="text-rose-600">*</span>
                          </label>
                          <textarea
                            id="reject-reason-input"
                            rows={2}
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="Contoh: Kemasan penyok di jalan, melewati batas klaim retur 7 hari..."
                            className="w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                          />
                        </div>

                        {exceedsRemainingCredit && (
                          <p className="rounded-lg bg-rose-100 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-950/70 dark:text-rose-200">
                            Nilai yang ditolak ({formatCurrency(totalRejectedNominal)}) melebihi sisa
                            saldo kredit yang belum dipakai ({formatCurrency(sisaSaldo)}).
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rose-200/70 pt-2 dark:border-rose-900/40">
                          <div className="text-xs font-semibold text-neutral-800 tabular-nums dark:text-neutral-200">
                            Ditolak: {totalRejectedQty} pcs ({formatCurrency(totalRejectedNominal)})
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="subtle"
                              type="button"
                              disabled={rejectMutation.isPending}
                              onClick={() => setShowRejectForm(false)}
                            >
                              Batal
                            </Button>
                            <Button
                              size="sm"
                              variant="primary"
                              type="button"
                              disabled={!canSubmitReject}
                              onClick={() =>
                                rejectMutation.mutate({
                                  items: selectedRejectItems.map((entry) => ({
                                    return_item_id: entry.return_item_id,
                                    reject_qty: entry.reject_qty,
                                  })),
                                  disposition: rejectDisposition,
                                  reason: rejectReason.trim(),
                                  writeoffTipe,
                                  tanggal: rejectDate,
                                })
                              }
                            >
                              {rejectMutation.isPending ? 'Menyimpan...' : 'Simpan Penolakan'}
                            </Button>
                          </div>
                        </div>
                      </div>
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
                      const originalQty = Number(item.qty || 0);
                      const restockQty = Number(item.qty_ditolak_restock || 0);
                      const writeoffQty = Number(item.qty_ditolak_writeoff || 0);
                      const rejectedQty = isPembelianReturn ? getRejectedReturnItemQty(item) : 0;
                      const activeQty = isPembelianReturn
                        ? getActiveReturnItemQty(item)
                        : originalQty;
                      const unitPrice = isPembelianReturn
                        ? Number(item.harga_beli ?? 0) - Number(item.diskon ?? 0)
                        : Number(item.harga_final ?? 0);
                      const lineSubtotal = isPembelianReturn
                        ? Number(item.harga_final ?? unitPrice * activeQty)
                        : Number(item.harga_final ?? 0) * originalQty;
                      const isFullyRejected =
                        isPembelianReturn && !item.voided_at && rejectedQty > 0 && activeQty === 0;

                      return (
                        <div
                          key={item.id || index}
                          className={`flex items-start justify-between py-2.5 ${
                            item.voided_at
                              ? 'line-through opacity-50'
                              : isFullyRejected
                                ? 'opacity-60'
                                : ''
                          }`}
                        >
                          <div className="min-w-0 pr-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <p
                                className={`text-sm font-medium text-neutral-900 dark:text-neutral-100 ${
                                  isFullyRejected ? 'line-through' : ''
                                }`}
                              >
                                {item.nama_barang}
                              </p>
                              {item.is_complimentary && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                                  <IconGift size={12} aria-hidden="true" />
                                  Gratis / Pelengkap
                                </span>
                              )}
                              {item.voided_at && (
                                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                  Void
                                </span>
                              )}
                              {isFullyRejected && (
                                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                                  Ditolak Supplier
                                </span>
                              )}
                              {!item.voided_at && rejectedQty > 0 && activeQty > 0 && (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                                  Ditolak Sebagian
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                              {isPembelianReturn ? activeQty : originalQty} x{' '}
                              {formatCurrency(unitPrice)}
                            </p>
                            {rejectedQty > 0 && (
                              <p className="mt-0.5 text-[11px] text-rose-700 tabular-nums dark:text-rose-300">
                                Awal: {originalQty} pcs • Aktif: {activeQty} pcs • Ditolak:{' '}
                                {rejectedQty} pcs (
                                {restockQty > 0 ? `Kembali ke Stok: ${restockQty}` : ''}
                                {restockQty > 0 && writeoffQty > 0 ? ', ' : ''}
                                {writeoffQty > 0 ? `Rusak/Susut: ${writeoffQty}` : ''})
                              </p>
                            )}
                            {item.rejection_reason && (
                              <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                                Alasan tolak: {item.rejection_reason}
                              </p>
                            )}
                          </div>
                          <p className="shrink-0 pt-0.5 text-sm font-semibold text-neutral-900 tabular-nums dark:text-neutral-100">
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
                onClick={handleClose}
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
