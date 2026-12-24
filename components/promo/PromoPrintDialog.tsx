'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  IconAlertTriangle,
  IconCheck,
  IconCrown,
  IconInfoCircle,
  IconPrinter,
  IconReplace,
  IconStackPush,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import { Badge, Button, Modal } from '@/components/ui';
import type { Promo } from '@/lib/api/promo';
import { useBulkPrintStore } from '@/lib/store';
import {
  getPromoPrintActionLabel,
  getPromoPrintNotices,
  getPromoStatusInfo,
  MAX_PRINT_LINE_ITEMS,
  mergePromoItemsIntoBulkPrint,
  type PreparedPromoPrintResult,
} from '@/lib/utils/promo-label-handoff';

export interface PromoPrintDialogProps {
  isOpen: boolean;
  promo: Promo | null;
  prepared: PreparedPromoPrintResult | null;
  mode?: 'default' | 'post-save';
  onClose: () => void;
  onAfterQueued?: () => void;
}

export function PromoPrintDialog({
  isOpen,
  promo,
  prepared,
  mode = 'default',
  onClose,
  onAfterQueued,
}: PromoPrintDialogProps) {
  const router = useRouter();
  const existingItems = useBulkPrintStore((state) => state.items);
  const resetBulkPrint = useBulkPrintStore((state) => state.reset);
  const addBulkPrintItem = useBulkPrintStore((state) => state.addItem);
  const [isApplying, setIsApplying] = useState(false);

  const statusInfo = useMemo(() => (promo ? getPromoStatusInfo(promo) : null), [promo]);
  const notices = useMemo(() => (promo ? getPromoPrintNotices(promo) : []), [promo]);

  const overlapCount = useMemo(() => {
    if (!prepared || existingItems.length === 0) return 0;
    const existingIds = new Set(existingItems.map((item) => item.id));
    return prepared.printable.filter((item) => existingIds.has(item.id)).length;
  }, [prepared, existingItems]);

  if (!promo || !prepared || !statusInfo) {
    return null;
  }

  const hasExistingQueue = existingItems.length > 0;
  const canPrint = prepared.printable.length > 0;
  const primaryLabel = getPromoPrintActionLabel(statusInfo.status, Boolean(promo.is_member_only));
  const cancelLabel = mode === 'post-save' ? 'Kembali ke Daftar Promo' : 'Batal';

  const skippedDetails: string[] = [];
  if (prepared.skippedDiscontinued > 0) {
    skippedDetails.push(`${prepared.skippedDiscontinued} discontinue`);
  }
  if (prepared.skippedNoBarcode > 0) {
    skippedDetails.push(`${prepared.skippedNoBarcode} tanpa barcode`);
  }
  if (prepared.skippedMissing > 0) {
    skippedDetails.push(`${prepared.skippedMissing} data barang hilang`);
  }

  const handleApply = (applyMode: 'replace' | 'merge') => {
    if (!canPrint || isApplying) return;
    setIsApplying(true);

    try {
      const { toAdd, skippedExisting } = mergePromoItemsIntoBulkPrint(
        prepared.printable,
        existingItems,
        applyMode,
      );

      if (applyMode === 'replace') {
        resetBulkPrint();
      }

      for (const item of toAdd) {
        addBulkPrintItem(item, 1);
      }

      const skipParts: string[] = [];
      if (prepared.skippedTotal > 0) {
        skipParts.push(`${prepared.skippedTotal} dilewati`);
      }
      if (skippedExisting > 0) {
        skipParts.push(`${skippedExisting} sudah ada di antrean`);
      }

      const suffix = skipParts.length > 0 ? ` (${skipParts.join(', ')})` : '';
      if (applyMode === 'merge' && toAdd.length === 0) {
        toast.info(`Semua barang promo sudah ada di antrean /bulk-print${suffix}`);
      } else {
        toast.success(`${toAdd.length} barang dikirim ke antrean cetak label${suffix}`);
      }

      onAfterQueued?.();
      router.push('/bulk-print');
    } finally {
      setIsApplying(false);
    }
  };

  const footer = hasExistingQueue ? (
    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
      <Button
        variant="ghost"
        size="sm"
        onClick={onClose}
        disabled={isApplying}
        className="w-full sm:w-auto"
      >
        {cancelLabel}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => handleApply('merge')}
        disabled={!canPrint || isApplying}
        leftIcon={<IconStackPush size={16} stroke={1.75} />}
        className="w-full sm:w-auto"
      >
        Gabung (Tambahkan)
      </Button>
      <Button
        variant="primary"
        size="sm"
        onClick={() => handleApply('replace')}
        disabled={!canPrint || isApplying}
        loading={isApplying}
        leftIcon={<IconReplace size={16} stroke={1.75} />}
        className="w-full sm:w-auto"
      >
        Timpa Antrean
      </Button>
    </div>
  ) : (
    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button
        variant="secondary"
        size="sm"
        onClick={onClose}
        disabled={isApplying}
        className="w-full sm:w-auto"
      >
        {cancelLabel}
      </Button>
      <Button
        variant="primary"
        size="sm"
        onClick={() => handleApply('replace')}
        disabled={!canPrint || isApplying}
        loading={isApplying}
        leftIcon={<IconPrinter size={16} stroke={1.75} />}
        className="w-full sm:w-auto"
      >
        {primaryLabel}
      </Button>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={mode === 'post-save' ? 'Promo Tersimpan — Cetak Label?' : 'Kirim ke Cetak Label'}
      size="md"
      isBottomSheetOnMobile
      footer={footer}
    >
      <div className="space-y-3">
        {mode === 'post-save' && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <IconCheck size={18} stroke={2} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Promo berhasil disimpan. Lanjutkan kirim barang ke antrean cetak label?
            </span>
          </div>
        )}

        <div className="rounded-xl border border-neutral-200 bg-neutral-50/80 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-neutral-900 dark:text-white">{promo.nama}</h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {promo.is_member_only && (
                <Badge
                  variant="warning"
                  size="sm"
                  icon={<IconCrown size={12} stroke={2} aria-hidden="true" />}
                >
                  Member
                </Badge>
              )}
              <Badge variant={statusInfo.badgeVariant} size="sm">
                {statusInfo.label}
              </Badge>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-neutral-200/70 bg-white px-3 py-2 dark:border-neutral-700/70 dark:bg-neutral-900">
              <div className="text-neutral-500 dark:text-neutral-400">Siap Cetak</div>
              <div className="mt-0.5 text-base font-bold text-neutral-900 tabular-nums dark:text-white">
                {prepared.printable.length} barang
              </div>
            </div>
            <div className="rounded-lg border border-neutral-200/70 bg-white px-3 py-2 dark:border-neutral-700/70 dark:bg-neutral-900">
              <div className="text-neutral-500 dark:text-neutral-400">Dilewati</div>
              <div className="mt-0.5 text-base font-bold text-neutral-900 tabular-nums dark:text-white">
                {prepared.skippedTotal} barang
              </div>
            </div>
          </div>

          {skippedDetails.length > 0 && (
            <p className="mt-2 text-xs text-neutral-600 dark:text-neutral-400">
              Barang dilewati otomatis: <span className="font-medium">{skippedDetails.join(', ')}</span>.
            </p>
          )}
        </div>

        {!canPrint && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <IconAlertTriangle size={16} stroke={2} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Tidak ada barang yang dapat dicetak. Pastikan promo memiliki barang aktif dengan
              barcode yang valid.
            </span>
          </div>
        )}

        {notices.map((notice) => (
          <div
            key={notice.id}
            role={notice.tone === 'amber' ? 'alert' : 'status'}
            className={
              notice.tone === 'amber'
                ? 'flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200'
                : 'flex items-start gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800/60 dark:text-neutral-200'
            }
          >
            {notice.tone === 'amber' ? (
              <IconAlertTriangle
                size={16}
                stroke={2}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />
            ) : (
              <IconInfoCircle size={16} stroke={2} className="mt-0.5 shrink-0" aria-hidden="true" />
            )}
            <div>
              <div className="font-semibold">{notice.title}</div>
              <p className="mt-0.5 leading-relaxed">{notice.message}</p>
            </div>
          </div>
        ))}

        {prepared.exceedsJobLimit && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <IconAlertTriangle size={16} stroke={2} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <div className="font-semibold">Melebihi batas {MAX_PRINT_LINE_ITEMS} baris per antrean</div>
              <p className="mt-0.5 leading-relaxed">
                Seluruh {prepared.printable.length} barang akan dikirim ke /bulk-print, namun Anda
                perlu membaginya menjadi beberapa kali cetak (maksimal {MAX_PRINT_LINE_ITEMS} baris
                barang per antrean di server).
              </p>
            </div>
          </div>
        )}

        {hasExistingQueue && canPrint && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200"
          >
            <IconInfoCircle size={16} stroke={2} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <div className="font-semibold">
                Antrean /bulk-print masih berisi {existingItems.length} barang
              </div>
              <p className="mt-0.5 leading-relaxed">
                Pilih <strong>Timpa Antrean</strong> untuk mengganti seluruh isi antrean, atau{' '}
                <strong>Gabung (Tambahkan)</strong> untuk menambah barang baru saja
                {overlapCount > 0
                  ? ` (${overlapCount} barang promo yang sudah ada akan dipertahankan qty-nya).`
                  : '.'}
              </p>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
