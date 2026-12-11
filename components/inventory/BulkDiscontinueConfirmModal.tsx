'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  IconBan,
  IconCheck,
  IconAlertTriangle,
  IconInfoCircle,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import { Modal, Button, Spinner } from '@/components/ui';
import { InventoryItem } from '@/types/inventory';
import { inventoryApi } from '@/lib/api';

interface BulkDiscontinueConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedItems: InventoryItem[];
  targetDiscontinued: boolean;
  onSuccess?: () => void;
  nested?: boolean;
}

export function BulkDiscontinueConfirmModal({
  isOpen,
  onClose,
  selectedItems,
  targetDiscontinued,
  onSuccess,
  nested = false,
}: BulkDiscontinueConfirmModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const eligibleItems = useMemo(
    () =>
      selectedItems.filter(
        (item) => Boolean(item.is_discontinued) !== targetDiscontinued,
      ),
    [selectedItems, targetDiscontinued],
  );

  const skippedItems = useMemo(
    () =>
      selectedItems.filter(
        (item) => Boolean(item.is_discontinued) === targetDiscontinued,
      ),
    [selectedItems, targetDiscontinued],
  );

  const stockedEligibleItems = useMemo(
    () =>
      targetDiscontinued
        ? eligibleItems.filter((item) => (item.stok ?? 0) > 0)
        : [],
    [eligibleItems, targetDiscontinued],
  );

  const handleConfirm = useCallback(async () => {
    if (eligibleItems.length === 0 || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const ids = eligibleItems.map((item) => item.id);
      const result = await inventoryApi.setDiscontinuedBatch(
        ids,
        targetDiscontinued,
      );

      if (result.error) {
        toast.error(
          result.error.message ||
            `Gagal ${targetDiscontinued ? 'me-discontinue' : 'mengaktifkan'} barang`,
        );
        return;
      }

      const updatedCount = result.data?.updated_count ?? eligibleItems.length;
      const skippedCount = result.data?.skipped_count ?? 0;
      const actionLabel = targetDiscontinued
        ? 'di-discontinue'
        : 'diaktifkan kembali';

      toast.success(
        skippedCount > 0
          ? `Berhasil ${updatedCount} barang ${actionLabel} (${skippedCount} dilewati).`
          : `Berhasil ${updatedCount} barang ${actionLabel}.`,
      );

      if (onSuccess) {
        try {
          onSuccess();
        } catch (err) {
          console.error(err);
        }
      }
      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat memperbarui status barang';
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }, [eligibleItems, isSubmitting, targetDiscontinued, onSuccess, onClose]);

  if (!isOpen) return null;

  const title = targetDiscontinued
    ? 'Konfirmasi Discontinue Massal'
    : 'Konfirmasi Aktifkan Massal';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="md"
      isBottomSheetOnMobile
      nested={nested}
    >
      <div className="space-y-4">
        {eligibleItems.length === 0 ? (
          <div className="flex items-start gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-4 text-xs leading-relaxed text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-300">
            <IconInfoCircle className="mt-0.5 h-5 w-5 shrink-0 text-neutral-500" />
            <div>
              <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                Tidak ada barang yang perlu diperbarui
              </p>
              <p className="mt-1">
                Seluruh barang yang dipilih sudah berstatus{' '}
                {targetDiscontinued ? 'Discontinued' : 'Aktif'}.
              </p>
            </div>
          </div>
        ) : (
          <>
            {targetDiscontinued ? (
              <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
                <IconBan className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold text-amber-950 dark:text-amber-100">
                    {eligibleItems.length} barang akan ditandai Discontinued
                  </p>
                  <p className="mt-1">
                    Barang yang di-discontinue tidak akan muncul di pencarian
                    kasir dan dikecualikan dari peringatan stok menipis. Data
                    riwayat transaksi tetap aman.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-200">
                <IconCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                    {eligibleItems.length} barang akan diaktifkan kembali
                  </p>
                  <p className="mt-1">
                    Barang yang diaktifkan akan muncul kembali di pencarian
                    kasir dan transaksi pembelian/stok baru.
                  </p>
                </div>
              </div>
            )}

            {targetDiscontinued && stockedEligibleItems.length > 0 && (
              <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs leading-relaxed text-rose-900 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-200">
                <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <div>
                  <p className="font-semibold text-rose-950 dark:text-rose-100">
                    Peringatan: {stockedEligibleItems.length} barang masih
                    memiliki stok &gt; 0
                  </p>
                  <p className="mt-0.5">
                    Stok gudang/toko tidak akan dihapus. Anda tetap dapat
                    melanjutkan jika barang memang tidak lagi dijual atau
                    direstock.
                  </p>
                </div>
              </div>
            )}

            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-2xl border border-neutral-200/80 bg-neutral-50/60 p-3 dark:border-neutral-800 dark:bg-neutral-900/50">
              {eligibleItems.map((item) => {
                const stok = item.stok ?? 0;
                const hasStockWarning = targetDiscontinued && stok > 0;

                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-neutral-100 bg-white px-2.5 py-1.5 text-xs dark:border-neutral-700/50 dark:bg-neutral-800"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-neutral-900 dark:text-white">
                        {item.nama_barang}
                      </p>
                      <p className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        {item.kode_barcode || '-'}
                      </p>
                    </div>
                    {hasStockWarning && (
                      <span className="shrink-0 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/30 dark:text-amber-300">
                        Stok: {stok}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {skippedItems.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
            <IconInfoCircle className="h-4 w-4 shrink-0 text-neutral-500" />
            <span>
              {skippedItems.length} barang dilewati karena sudah berstatus{' '}
              {targetDiscontinued ? 'Discontinued' : 'Aktif'}.
            </span>
          </div>
        )}

        <div className="flex gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1 whitespace-nowrap"
          >
            Batal
          </Button>
          <Button
            variant={targetDiscontinued ? 'danger' : 'primary'}
            size="sm"
            onClick={handleConfirm}
            disabled={isSubmitting || eligibleItems.length === 0}
            leftIcon={
              isSubmitting ? (
                <Spinner size="sm" />
              ) : targetDiscontinued ? (
                <IconBan size={16} />
              ) : (
                <IconCheck size={16} />
              )
            }
            className="flex-1 whitespace-nowrap"
          >
            {isSubmitting
              ? targetDiscontinued
                ? 'Memproses...'
                : 'Mengaktifkan...'
              : targetDiscontinued
                ? `Ya, Discontinue (${eligibleItems.length})`
                : `Ya, Aktifkan (${eligibleItems.length})`}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
