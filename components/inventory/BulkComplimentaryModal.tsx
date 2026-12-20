'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconGift,
  IconInfoCircle,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import { Modal, Button, Spinner } from '@/components/ui';
import { InventoryItem } from '@/types/inventory';
import { complimentaryApi, type ComplimentaryBulkMode } from '@/lib/api';
import {
  ComplimentaryItemsEditor,
  type DraftComplimentaryItem,
} from './ComplimentaryItemsEditor';

interface BulkComplimentaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedItems: InventoryItem[];
  onSuccess?: () => void;
  nested?: boolean;
}

const MODE_OPTIONS: {
  id: ComplimentaryBulkMode;
  title: string;
  description: string;
}[] = [
  {
    id: 'upsert',
    title: 'Tambah / Perbarui',
    description: 'Pasang atau perbarui qty pelengkap tanpa menghapus aturan pelengkap lain yang sudah ada.',
  },
  {
    id: 'replace',
    title: 'Ganti Semua',
    description: 'Timpa seluruh daftar item pelengkap barang terpilih dengan daftar di bawah ini.',
  },
  {
    id: 'clear',
    title: 'Hapus Semua Pelengkap',
    description: 'Nonaktifkan seluruh aturan item pelengkap gratis dari barang yang dipilih.',
  },
];

export function BulkComplimentaryModal({
  isOpen,
  onClose,
  selectedItems,
  onSuccess,
  nested = false,
}: BulkComplimentaryModalProps) {
  const [mode, setMode] = useState<ComplimentaryBulkMode>('upsert');
  const [draftItems, setDraftItems] = useState<DraftComplimentaryItem[]>([]);
  const [showSelectedItems, setShowSelectedItems] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setMode('upsert');
      setDraftItems([]);
      setShowSelectedItems(false);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const parentIds = useMemo(
    () => selectedItems.map((item) => item.id),
    [selectedItems],
  );

  const canSubmit =
    selectedItems.length > 0 &&
    !isSubmitting &&
    (mode === 'clear' || draftItems.length > 0);

  const handleConfirm = useCallback(async () => {
    if (!canSubmit) return;

    setIsSubmitting(true);
    try {
      const payload =
        mode === 'clear'
          ? []
          : draftItems.map((item) => ({
              child_inventory_id: item.child_inventory_id,
              qty: item.qty,
            }));

      const res = await complimentaryApi.bulkSet(parentIds, mode, payload);

      if (res.error || !res.data) {
        toast.error(res.error?.message || 'Gagal memperbarui aturan item pelengkap');
        return;
      }

      const { updated_parents, skipped_self_refs, skipped_as_child } = res.data;
      const notes: string[] = [];
      if (skipped_self_refs > 0) notes.push(`${skipped_self_refs} self-reference dilewati`);
      if (skipped_as_child > 0) notes.push(`${skipped_as_child} barang dilewati karena berstatus pelengkap`);

      const actionLabel =
        mode === 'clear'
          ? 'menghapus aturan pelengkap dari'
          : mode === 'replace'
            ? 'mengganti aturan pelengkap untuk'
            : 'memperbarui aturan pelengkap pada';

      toast.success(
        notes.length > 0
          ? `Berhasil ${actionLabel} ${updated_parents} barang (${notes.join(', ')}).`
          : `Berhasil ${actionLabel} ${updated_parents} barang.`,
      );

      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat menyimpan aturan item pelengkap';
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }, [canSubmit, mode, draftItems, parentIds, onSuccess, onClose]);

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Atur Item Pelengkap Massal"
      size="lg"
      isBottomSheetOnMobile
      nested={nested}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-200">
          <IconGift className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div>
            <p className="font-semibold text-emerald-950 dark:text-emerald-100">
              {selectedItems.length} barang utama dipilih
            </p>
            <p className="mt-0.5">
              Aturan item pelengkap gratis otomatis berlaku saat kasir menambahkan barang utama ini ke nota.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
            Mode Pembaruan
          </p>
          <div role="radiogroup" aria-label="Mode pembaruan item pelengkap" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {MODE_OPTIONS.map((opt) => {
              const isSelected = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={isSubmitting}
                  onClick={() => setMode(opt.id)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-50 ${
                    isSelected
                      ? opt.id === 'clear'
                        ? 'border-rose-300 bg-rose-50/70 text-rose-900 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200'
                        : 'border-brand-300 bg-brand-50/70 text-brand-900 dark:border-brand-800 dark:bg-brand-950/30 dark:text-brand-200'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800/80'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-bold">{opt.title}</span>
                    {isSelected && <IconCheck size={14} className="shrink-0" />}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug opacity-80">
                    {opt.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {mode === 'clear' ? (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
            <IconInfoCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Seluruh aturan item pelengkap gratis dari {selectedItems.length} barang terpilih akan dinonaktifkan (soft-delete sehingga POS offline tetap tersinkronisasi).
            </span>
          </div>
        ) : (
          <ComplimentaryItemsEditor
            value={draftItems}
            onChange={setDraftItems}
            disabled={isSubmitting}
          />
        )}

        <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/60 dark:border-neutral-800 dark:bg-neutral-900/40">
          <button
            type="button"
            onClick={() => setShowSelectedItems((prev) => !prev)}
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold text-neutral-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-300"
          >
            <span>Lihat daftar {selectedItems.length} barang utama</span>
            <IconChevronDown
              size={15}
              className={`transition-transform ${showSelectedItems ? 'rotate-180' : ''}`}
            />
          </button>
          {showSelectedItems && (
            <div className="max-h-36 space-y-1 overflow-y-auto border-t border-neutral-200/70 px-3 py-2 text-xs dark:border-neutral-800">
              {selectedItems.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 text-neutral-600 dark:text-neutral-400">
                  <span className="truncate font-medium text-neutral-800 dark:text-neutral-200">
                    {item.nama_barang}
                  </span>
                  <span className="shrink-0 font-mono text-[11px]">{item.kode_barcode || '-'}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <Button variant="subtle" size="sm" onClick={onClose} disabled={isSubmitting}>
            Batal
          </Button>
          <Button
            variant={mode === 'clear' ? 'danger' : 'primary'}
            size="sm"
            disabled={!canSubmit}
            onClick={handleConfirm}
            leftIcon={isSubmitting ? <Spinner size="sm" /> : <IconGift size={16} />}
          >
            {isSubmitting
              ? 'Menyimpan...'
              : mode === 'clear'
                ? 'Hapus Semua Pelengkap'
                : 'Simpan Aturan Pelengkap'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
