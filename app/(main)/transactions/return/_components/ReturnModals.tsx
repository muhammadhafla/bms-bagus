'use client';

import React from 'react';
import {
  IconPlus,
  IconAlertCircle,
  IconCheck,
  IconFileExport,
  IconExternalLink,
} from '@tabler/icons-react';
import { Button } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  AggregatedReturnItem,
  AlasanRetur,
  SupplierReturnOption,
  ALASAN_RETUR_LABEL_MAP,
  METODE_KOMPENSASI_LABEL_MAP,
  getReturnItemSubtotal,
} from '@/lib/api/return';
import { formatCurrency, formatDateWIB } from '@/lib/utils';
import { Supplier } from '@/lib/api/supplier';
import { InventoryItem } from '@/types/inventory';
import { ReturnPreviewData, ReturnSuccessModalData } from '../_hooks/useReturnSubmit';

interface ReturnModalsProps {
  supplierModalOpen: boolean;
  pendingScanItem: InventoryItem | null;
  supplierOptions: SupplierReturnOption[];
  suppliers: Supplier[];
  selectedGudangId: string;
  onCloseSupplierModal: () => void;
  onPickScannedSupplier: (
    supplier: Supplier,
    draft: Record<string, { qty: number; alasan: AlasanRetur }>,
  ) => Promise<void>;
  showResetConfirm: boolean;
  onCloseResetConfirm: () => void;
  onConfirmReset: () => void;
  showPreview: boolean;
  previewData: ReturnPreviewData | null;
  error: string | null;
  submitting: boolean;
  onClosePreview: () => void;
  onConfirmSubmit: () => void;
  successModalData: ReturnSuccessModalData | null;
  pdfError: string | null;
  exportingPdf: boolean;
  onExportPdf: (returnId: string) => void;
  onCloseSuccess: () => void;
  onNavigateHistory: () => void;
}

export function ReturnModals({
  supplierModalOpen,
  pendingScanItem,
  supplierOptions,
  suppliers,
  onCloseSupplierModal,
  onPickScannedSupplier,
  showResetConfirm,
  onCloseResetConfirm,
  onConfirmReset,
  showPreview,
  previewData,
  error,
  submitting,
  onClosePreview,
  onConfirmSubmit,
  successModalData,
  pdfError,
  exportingPdf,
  onExportPdf,
  onCloseSuccess,
  onNavigateHistory,
}: ReturnModalsProps) {
  return (
    <>
      {/* MODAL MULTI-SUPPLIER PICKER */}
      <Modal
        isOpen={supplierModalOpen && Boolean(pendingScanItem)}
        onClose={onCloseSupplierModal}
        title="Pilih Supplier Sumber Barang"
        size="lg"
        isBottomSheetOnMobile
        footer={
          <Button
            variant="subtle"
            size="sm"
            type="button"
            fullWidth
            className="whitespace-nowrap"
            onClick={onCloseSupplierModal}
          >
            Batal
          </Button>
        }
      >
        {pendingScanItem && (
          <div className="space-y-4">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Barang <strong>&quot;{pendingScanItem.nama_barang}&quot;</strong> tercatat pernah
              dibeli dari beberapa supplier berbeda:
            </p>

            <div className="space-y-3">
              {supplierOptions.map((sup, idx) => {
                const isLatest = idx === 0 && !!sup.tanggal_terakhir;
                const hargaBersih = (sup.harga_beli ?? 0) - (sup.diskon ?? 0);

                return (
                  <div
                    key={sup.supplier_id}
                    className={`rounded-2xl border p-4 transition-all ${
                      isLatest
                        ? 'border-brand-300 bg-brand-50/40 dark:border-brand-800 dark:bg-brand-950/20 shadow-sm'
                        : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-neutral-900 dark:text-white">
                        {sup.supplier_nama}
                      </span>
                      {isLatest && (
                        <span className="bg-brand-100 text-brand-700 dark:bg-brand-900/60 dark:text-brand-300 rounded-full px-2 py-0.5 text-[10px] font-bold">
                          Rekomendasi (Terakhir)
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 border-t border-neutral-100 pt-2.5 text-xs text-neutral-600 sm:grid-cols-3 dark:border-neutral-800/60 dark:text-neutral-400">
                      <div>
                        <span className="block text-[10px] font-medium text-neutral-400">
                          Beli Terakhir
                        </span>
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                          {sup.tanggal_terakhir ? formatDateWIB(sup.tanggal_terakhir) : '-'}
                        </span>
                        {sup.nomor_nota && (
                          <span className="block font-mono text-[10px] text-neutral-400">
                            #{sup.nomor_nota}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="block text-[10px] font-medium text-neutral-400">
                          Harga Beli
                        </span>
                        <span className="font-semibold text-neutral-800 tabular-nums dark:text-neutral-200">
                          {sup.harga_beli !== undefined ? formatCurrency(hargaBersih) : '-'}
                        </span>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <span className="block text-[10px] font-medium text-neutral-400">
                          Sisa Kuota Retur
                        </span>
                        <span className="text-brand-600 dark:text-brand-400 font-bold tabular-nums">
                          {sup.total_qty_remaining} pcs
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 flex justify-end border-t border-neutral-100 pt-2.5 dark:border-neutral-800/60">
                      <Button
                        variant={isLatest ? 'primary' : 'secondary'}
                        size="sm"
                        type="button"
                        leftIcon={<IconPlus size={16} />}
                        className="rounded-xl whitespace-nowrap"
                        onClick={async () => {
                          const matchedSup: Supplier = suppliers.find(
                            (s) => s.id === sup.supplier_id,
                          ) ?? {
                            id: sup.supplier_id,
                            nama: sup.supplier_nama,
                            is_active: false,
                            created_at: null,
                          };
                          await onPickScannedSupplier(matchedSup, {
                            [pendingScanItem.id]: { qty: 1, alasan: 'rusak' },
                          });
                        }}
                      >
                        Pilih Supplier Ini
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL RESET CONFIRMATION */}
      <ConfirmDialog
        isOpen={showResetConfirm}
        title="Kosongkan Keranjang Retur?"
        message="Seluruh barang retur yang telah dipilih dan draft yang tersimpan akan dihapus."
        confirmLabel="Ya, Kosongkan"
        cancelLabel="Batal"
        danger
        onConfirm={onConfirmReset}
        onCancel={onCloseResetConfirm}
      />

      {/* MODAL PREVIEW & KONFIRMASI RETUR */}
      <Modal
        isOpen={showPreview && Boolean(previewData)}
        onClose={onClosePreview}
        title="Konfirmasi Retur Pembelian"
        size="xl"
        isBottomSheetOnMobile
        footer={
          <div className="flex gap-2">
            <Button
              variant="subtle"
              size="sm"
              type="button"
              className="flex-1 whitespace-nowrap"
              onClick={onClosePreview}
              disabled={submitting}
            >
              Periksa Kembali
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="button"
              className="flex-1 whitespace-nowrap"
              onClick={onConfirmSubmit}
              disabled={submitting}
            >
              {submitting ? 'Menyimpan...' : 'Konfirmasi Retur'}
            </Button>
          </div>
        }
      >
        {previewData && (
          <div className="space-y-4">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Periksa kembali rincian barang, gudang, dan metode penyelesaian sebelum menyimpan.
            </p>

            {error && (
              <div
                role="alert"
                className="border-danger-200 bg-danger-50 text-danger-700 dark:border-danger-900/50 dark:bg-danger-950/40 dark:text-danger-400 flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold"
              >
                <IconAlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="border-brand-100 bg-brand-50/50 dark:border-brand-900/30 dark:bg-brand-950/20 grid grid-cols-2 gap-3 rounded-2xl border p-3.5 text-xs sm:grid-cols-4">
              <div>
                <span className="text-neutral-400">Supplier Tujuan:</span>
                <p className="font-bold text-neutral-900 dark:text-white">
                  {previewData.supplierNama}
                </p>
              </div>
              <div>
                <span className="text-neutral-400">Gudang Asal:</span>
                <p className="font-bold text-neutral-900 dark:text-white">
                  {previewData.gudangNama}
                </p>
              </div>
              <div>
                <span className="text-neutral-400">Tanggal Retur:</span>
                <p className="font-bold text-neutral-900 tabular-nums dark:text-white">
                  {formatDateWIB(previewData.tanggal)}
                </p>
              </div>
              <div>
                <span className="text-neutral-400">Penyelesaian:</span>
                <p className="text-brand-600 dark:text-brand-400 font-bold">
                  {METODE_KOMPENSASI_LABEL_MAP[previewData.metodeKompensasi]}
                </p>
                {previewData.metodeKompensasi === 'refund_kas' && (
                  <span className="mt-0.5 block text-[10px] font-semibold text-neutral-500 dark:text-neutral-400">
                    {previewData.refundReceived
                      ? 'Uang diterima (masuk Buku Besar)'
                      : 'Status: Menunggu Refund'}
                  </span>
                )}
              </div>
            </div>

            {previewData.note && (
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 text-xs dark:border-neutral-800 dark:bg-neutral-950/40">
                <span className="font-semibold text-neutral-500">Catatan Ekspedisi: </span>
                <span className="text-neutral-800 dark:text-neutral-200">{previewData.note}</span>
              </div>
            )}

            <div>
              <h4 className="mb-2 text-xs font-bold text-neutral-700 dark:text-neutral-300">
                Daftar Barang ({previewData.productCount} Produk / {previewData.totalQty} pcs)
              </h4>
              <div className="space-y-2">
                {previewData.items.map((item: AggregatedReturnItem) => (
                  <div
                    key={item.inventory_id}
                    className="flex items-center justify-between rounded-xl border border-neutral-200 p-3 text-xs dark:border-neutral-800"
                  >
                    <div>
                      <p className="font-bold text-neutral-900 dark:text-white">
                        {item.nama_barang}
                      </p>
                      <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        Alasan: {ALASAN_RETUR_LABEL_MAP[item.alasan] || item.alasan}
                      </span>
                    </div>
                    <div className="text-right tabular-nums">
                      <span className="font-bold text-neutral-900 dark:text-white">
                        {item.return_qty} pcs
                      </span>
                      <p className="text-brand-600 dark:text-brand-400 font-semibold">
                        {formatCurrency(getReturnItemSubtotal(item.batches))}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-neutral-100 pt-3 dark:border-neutral-800">
              <span className="text-xs font-semibold text-neutral-500">Total Nilai Retur:</span>
              <span className="text-lg font-extrabold text-neutral-900 tabular-nums dark:text-white">
                {formatCurrency(previewData.totalAmount)}
              </span>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL SUKSES TRANSAKSI RETUR */}
      <Modal
        isOpen={Boolean(successModalData)}
        onClose={onCloseSuccess}
        title="Retur Berhasil Disimpan"
        size="md"
        isBottomSheetOnMobile
      >
        {successModalData && (
          <div className="space-y-4 text-center">
            <div className="bg-success-50 text-success-600 dark:bg-success-950/40 mx-auto flex h-14 w-14 items-center justify-center rounded-2xl">
              <IconCheck className="h-8 w-8" />
            </div>

            <div>
              <h3 className="text-lg font-extrabold text-neutral-900 dark:text-white">
                Retur Berhasil Disimpan!
              </h3>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Dokumen retur ke <strong>{successModalData.supplierNama}</strong> telah berhasil
                dicatat.
              </p>
            </div>

            <div className="space-y-1.5 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3.5 text-left text-xs dark:border-neutral-800 dark:bg-neutral-950/40">
              <div className="flex justify-between">
                <span className="text-neutral-400">No. Bukti Retur:</span>
                <span className="font-mono font-bold text-neutral-800 dark:text-neutral-200">
                  RET-{successModalData.returnId.slice(0, 8).toUpperCase()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Total Barang:</span>
                <span className="font-bold text-neutral-800 tabular-nums dark:text-neutral-200">
                  {successModalData.productCount} Produk ({successModalData.itemCount} pcs)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Kompensasi:</span>
                <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                  {METODE_KOMPENSASI_LABEL_MAP[successModalData.metodeKompensasi]}
                  {successModalData.metodeKompensasi === 'refund_kas'
                    ? successModalData.refundReceived
                      ? ' (Diterima)'
                      : ' (Menunggu)'
                    : ''}
                </span>
              </div>
              <div className="flex justify-between border-t border-neutral-200/70 pt-1.5 dark:border-neutral-800">
                <span className="text-neutral-400">Total Nominal:</span>
                <span className="text-brand-600 dark:text-brand-400 font-extrabold tabular-nums">
                  {formatCurrency(successModalData.total)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              {pdfError && (
                <div
                  role="alert"
                  className="border-danger-200 bg-danger-50 text-danger-700 dark:border-danger-900/50 dark:bg-danger-950/40 dark:text-danger-400 flex items-center gap-2 rounded-xl border p-2.5 text-left text-xs font-semibold"
                >
                  <IconAlertCircle className="h-4 w-4 shrink-0" />
                  <span>{pdfError}</span>
                </div>
              )}

              <Button
                variant="primary"
                size="sm"
                type="button"
                fullWidth
                leftIcon={<IconFileExport size={16} />}
                className="whitespace-nowrap shadow-lg"
                onClick={() => onExportPdf(successModalData.returnId)}
                disabled={exportingPdf}
              >
                {exportingPdf ? 'Menyiapkan PDF...' : 'Cetak Retur (PDF)'}
              </Button>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  className="flex-1 whitespace-nowrap"
                  onClick={onCloseSuccess}
                >
                  Buat Retur Baru
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  rightIcon={<IconExternalLink size={16} />}
                  className="flex-1 whitespace-nowrap"
                  onClick={onNavigateHistory}
                >
                  Lihat Riwayat
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
