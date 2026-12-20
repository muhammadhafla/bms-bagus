'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  IconCategory,
  IconCheck,
  IconChevronDown,
  IconInfoCircle,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import { Modal, Button, Spinner } from '@/components/ui';
import { InventoryItem } from '@/types/inventory';
import { inventoryApi, kategoriApi } from '@/lib/api';

function getCategoryName(item: InventoryItem): string {
  if (typeof item.id_kategori === 'object') {
    return item.id_kategori?.nama || '';
  }
  return item.id_kategori || '';
}

interface BulkCategoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedItems: InventoryItem[];
  kategoriList: string[];
  onSuccess?: () => void;
  nested?: boolean;
}

export function BulkCategoryModal({
  isOpen,
  onClose,
  selectedItems,
  kategoriList,
  onSuccess,
  nested = false,
}: BulkCategoryModalProps) {
  const [selectedKategori, setSelectedKategori] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSelectedItems, setShowSelectedItems] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setSelectedKategori('');
      setSearchQuery('');
      setShowSelectedItems(false);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  const sortedCategories = useMemo(() => kategoriList.toSorted(), [kategoriList]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sortedCategories;
    return sortedCategories.filter((k) => k.toLowerCase().includes(q));
  }, [sortedCategories, searchQuery]);

  const eligibleItems = useMemo(() => {
    if (!selectedKategori) return [];
    return selectedItems.filter(
      (item) => getCategoryName(item) !== selectedKategori,
    );
  }, [selectedItems, selectedKategori]);

  const skippedItems = useMemo(() => {
    if (!selectedKategori) return [];
    return selectedItems.filter(
      (item) => getCategoryName(item) === selectedKategori,
    );
  }, [selectedItems, selectedKategori]);

  const handleConfirm = useCallback(async () => {
    if (!selectedKategori || eligibleItems.length === 0 || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const kategoriRes = await kategoriApi.getByName(selectedKategori);
      const kategoriId = kategoriRes.data?.id;
      if (kategoriRes.error || !kategoriId) {
        toast.error(
          kategoriRes.error?.message ||
            `Kategori "${selectedKategori}" tidak ditemukan`,
        );
        return;
      }

      const ids = eligibleItems.map((item) => item.id);
      const result = await inventoryApi.updateCategoryBatch(ids, kategoriId);

      if (result.error) {
        toast.error(result.error.message || 'Gagal mengganti kategori barang');
        return;
      }

      const updatedCount = result.data?.updated_count ?? 0;
      if (updatedCount === 0) {
        toast.warning(
          'Tidak ada barang yang berhasil diperbarui. Periksa hak akses atau muat ulang data.',
        );
        return;
      }

      const skippedCount = skippedItems.length;
      toast.success(
        skippedCount > 0
          ? `Berhasil memindahkan ${updatedCount} barang ke "${selectedKategori}" (${skippedCount} dilewati).`
          : `Berhasil memindahkan ${updatedCount} barang ke "${selectedKategori}".`,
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
          : 'Terjadi kesalahan saat mengganti kategori barang';
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }, [
    selectedKategori,
    eligibleItems,
    skippedItems.length,
    isSubmitting,
    onSuccess,
    onClose,
  ]);

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Ganti Kategori Massal"
      size="md"
      isBottomSheetOnMobile
      nested={nested}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl border border-brand-200 bg-brand-50/70 p-3.5 text-xs leading-relaxed text-brand-900 dark:border-brand-900/40 dark:bg-brand-950/30 dark:text-brand-200">
          <IconCategory className="mt-0.5 h-5 w-5 shrink-0 text-brand-600 dark:text-brand-400" />
          <div>
            <p className="font-semibold text-brand-950 dark:text-brand-100">
              {selectedItems.length} barang dipilih
            </p>
            <p className="mt-0.5">
              Pilih kategori tujuan untuk memindahkan seluruh barang yang dipilih
              sekaligus.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="bulk-category-search"
            className="block text-xs font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400"
          >
            Kategori Tujuan
          </label>

          <div className="relative">
            <IconSearch
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
            />
            <input
              id="bulk-category-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kategori..."
              disabled={isSubmitting}
              className="w-full rounded-xl border border-neutral-200 bg-white py-2 pr-9 pl-9 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:placeholder:text-neutral-500"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Hapus pencarian kategori"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
              >
                <IconX size={14} />
              </button>
            )}
          </div>

          <div
            role="radiogroup"
            aria-label="Kategori Tujuan"
            className="max-h-56 space-y-1 overflow-y-auto rounded-2xl border border-neutral-200/80 bg-neutral-50/60 p-2 dark:border-neutral-800 dark:bg-neutral-900/50"
          >
            {sortedCategories.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                Belum ada kategori tersedia
              </p>
            ) : filteredCategories.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                Kategori tidak ditemukan
              </p>
            ) : (
              filteredCategories.map((kat) => {
                const isSelected = selectedKategori === kat;
                return (
                  <button
                    key={kat}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={isSubmitting}
                    onClick={() => setSelectedKategori(kat)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-50 ${
                      isSelected
                        ? 'bg-brand-50 font-semibold text-brand-700 ring-1 ring-brand-200 dark:bg-brand-900/30 dark:text-brand-300 dark:ring-brand-800'
                        : 'text-neutral-700 hover:bg-white dark:text-neutral-200 dark:hover:bg-neutral-800/80'
                    }`}
                  >
                    <span className="truncate">{kat}</span>
                    {isSelected && (
                      <IconCheck
                        size={16}
                        className="shrink-0 text-brand-600 dark:text-brand-400"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {skippedItems.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
            <IconInfoCircle className="h-4 w-4 shrink-0 text-neutral-500" />
            <span>
              {eligibleItems.length === 0
                ? `Seluruh barang sudah berada di kategori "${selectedKategori}".`
                : `${skippedItems.length} barang dilewati karena sudah berada di kategori "${selectedKategori}".`}
            </span>
          </div>
        )}

        <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50/40 dark:border-neutral-800 dark:bg-neutral-900/30">
          <button
            type="button"
            aria-expanded={showSelectedItems}
            onClick={() => setShowSelectedItems((prev) => !prev)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium text-neutral-600 transition-colors hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-400 dark:hover:text-white"
          >
            <span>
              {showSelectedItems
                ? `Sembunyikan daftar ${selectedItems.length} barang`
                : `Lihat daftar ${selectedItems.length} barang dipilih`}
            </span>
            <IconChevronDown
              size={16}
              className={`shrink-0 transition-transform ${
                showSelectedItems ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showSelectedItems && (
            <div className="max-h-40 space-y-1.5 overflow-y-auto border-t border-neutral-200/80 p-2.5 dark:border-neutral-800">
              {selectedItems.map((item) => {
                const currentKategori = getCategoryName(item);
                const isSameCategory =
                  Boolean(selectedKategori) && currentKategori === selectedKategori;

                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      isSameCategory
                        ? 'border-neutral-200 bg-neutral-100/70 opacity-65 dark:border-neutral-700/40 dark:bg-neutral-800/40'
                        : 'border-neutral-100 bg-white dark:border-neutral-700/50 dark:bg-neutral-800'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-neutral-900 dark:text-white">
                        {item.nama_barang}
                      </p>
                      <p className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        {item.kode_barcode || '-'}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-700 dark:bg-neutral-700/70 dark:text-neutral-300">
                      {currentKategori || '-'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <Button
            variant="subtle"
            size="sm"
            onClick={onClose}
            disabled={isSubmitting}
            className="shrink-0 px-4 whitespace-nowrap"
          >
            Batal
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleConfirm}
            disabled={
              isSubmitting || !selectedKategori || eligibleItems.length === 0
            }
            leftIcon={
              isSubmitting ? (
                <Spinner size="sm" />
              ) : (
                <IconCategory size={16} />
              )
            }
            className="flex-1 whitespace-nowrap"
          >
            {isSubmitting
              ? 'Memproses...'
              : selectedKategori
                ? `Terapkan (${eligibleItems.length})`
                : 'Terapkan'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
