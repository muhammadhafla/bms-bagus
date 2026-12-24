'use client';

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useBulkPrintStore, type PrintItem } from '@/lib/store';
import { promoApi } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryKeys';
import { InventoryItem } from '@/types/inventory';
import { Template } from '@/types';
import { Gudang } from '@/types/warehouse';
import { fetchApi } from '@/lib/fetchApi';
import { gudangApi } from '@/lib/api/warehouse';
import { useAuthStore } from '@/lib/auth';
import { dedupeIds } from '@/lib/utils/label-pricing';
import {
  IconPrinter,
  IconRefresh,
  IconArrowLeft,
  IconAlertTriangle,
} from '@tabler/icons-react';
import SelectInput from '@/components/ui/SelectInput';
import { Button, AmbientLayout, ConfirmDialog } from '@/components/ui';
import { toast } from 'sonner';
import { useHotkeys } from 'react-hotkeys-hook';
import { ItemCart } from './ItemCart';
import { useTableNavigation } from '@/components/inventory/useTableNavigation';
import { SharedBarcodeSearch, SharedBarcodeSearchRef } from '@/components/inventory/SharedBarcodeSearch';
import type { ScannerMode, ScanResultFeedback } from '@/components/ui/MobileQrScannerModal';
import { useSubmitLock } from '@/hooks/useSubmitLock';

export default function BulkPrintPage() {
  const router = useRouter();
  const profile = useAuthStore((state) => state.profile);
  const { items, addItem, updateQty, removeItem, reset } = useBulkPrintStore();

  const uniqueInventoryIds = useMemo(
    () => dedupeIds(items.map((item) => item.id)),
    [items],
  );

  const {
    data: activePromosMap,
    isLoading: isPromoLoading,
    isError: isPromoError,
    refetch: refetchPromos,
  } = useQuery({
    queryKey: queryKeys.promo.activeMapByIds(uniqueInventoryIds),
    queryFn: async () => {
      return await promoApi.getActivePromosMap({ inventoryIds: uniqueInventoryIds });
    },
    enabled: uniqueInventoryIds.length > 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState('');
  const [warehouses, setWarehouses] = useState<Gudang[]>([]);
  const [selectedGudang, setSelectedGudang] = useState('');

  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [pendingRemoveItem, setPendingRemoveItem] = useState<PrintItem | null>(null);
  const isConfirmOpen = showResetConfirm || pendingRemoveItem !== null;

  const isConfirmOpenRef = useRef(isConfirmOpen);
  useEffect(() => {
    isConfirmOpenRef.current = isConfirmOpen;
  }, [isConfirmOpen]);

  const { submitting, isLockedRef, runWithLock } = useSubmitLock();
  const searchRef = useRef<SharedBarcodeSearchRef>(null);

  useEffect(() => {
    let active = true;

    const loadTemplates = async () => {
      try {
        const { data, error } = await supabase
          .from('label_templates')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100);

        if (error) {
          console.error('Error fetching templates:', error);
          toast.error('Gagal memuat daftar template label');
          return;
        }

        if (active && data) {
          setTemplates(data);
          if (data.length > 0) {
            const defaultTemplate = data.find((t) => t.name.toLowerCase() === 'label harga');
            setSelectedTemplate(defaultTemplate ? defaultTemplate.id : data[0].id);
          }
        }
      } catch (err) {
        console.error('Error fetching templates', err);
        toast.error('Gagal memuat daftar template label');
      }
    };

    const loadWarehouses = async () => {
      try {
        const { data } = await gudangApi.getAll({ activeOnly: true });
        if (active && data && data.length > 0) {
          setWarehouses(data);
          const userGudang = profile?.default_gudang_id
            ? data.find((g) => g.id === profile.default_gudang_id)
            : null;
          const defaultGudang = data.find((g) => g.is_default);
          setSelectedGudang((userGudang || defaultGudang || data[0]).id);
        }
      } catch (err) {
        console.error('Error fetching warehouses:', err);
        toast.error('Gagal memuat daftar gudang');
      }
    };

    loadTemplates();
    loadWarehouses();

    return () => {
      active = false;
    };
  }, [profile]);

  const focusInput = useCallback(() => {
    setTimeout(() => {
      if (!isConfirmOpenRef.current) {
        searchRef.current?.focus();
      }
    }, 0);
  }, []);

  const requestReset = useCallback(() => {
    if (items.length === 0 || isLockedRef.current || submitting) return;
    setShowResetConfirm(true);
  }, [items.length, isLockedRef, submitting]);

  const requestRemoveItem = useCallback(
    (id: string) => {
      if (isLockedRef.current) return;
      const target = items.find((item) => item.id === id);
      if (!target) return;
      setPendingRemoveItem(target);
    },
    [items, isLockedRef],
  );

  const {
    selectedIndex,
    setSelectedIndex,
    editMode,
    setEditMode,
    editValue,
    setEditValue,
    handleEditSubmit,
    handleEditKeyDown,
  } = useTableNavigation({
    items,
    onRemoveItem: requestRemoveItem,
    onUpdateQty: updateQty,
    focusInput,
  });

  const handleConfirmReset = useCallback(() => {
    reset();
    setEditMode(null);
    setSelectedIndex(null);
    setShowResetConfirm(false);
    isConfirmOpenRef.current = false;
    focusInput();
  }, [reset, setEditMode, setSelectedIndex, focusInput]);

  const handleConfirmRemoveItem = useCallback(() => {
    if (!pendingRemoveItem) return;
    const removedIdx = items.findIndex((item) => item.id === pendingRemoveItem.id);
    removeItem(pendingRemoveItem.id);
    setPendingRemoveItem(null);
    isConfirmOpenRef.current = false;
    setEditMode(null);
    setSelectedIndex((prev) => {
      if (prev === null || removedIdx === -1) return null;
      const nextLength = items.length - 1;
      if (nextLength <= 0) return null;
      if (removedIdx < prev) return prev - 1;
      if (removedIdx === prev) return Math.min(prev, nextLength - 1);
      return prev;
    });
    focusInput();
  }, [pendingRemoveItem, items, removeItem, setEditMode, setSelectedIndex, focusInput]);

  const handleAddResolvedItem = useCallback(
    (
      item: InventoryItem & { barcode?: string },
      meta?: { source: 'manual' | 'camera'; mode?: ScannerMode },
    ): ScanResultFeedback | void => {
      if (item.is_discontinued) {
        toast.error('Barang ini sudah tidak aktif (discontinue) sehingga tidak dapat dicetak.');
        return {
          status: 'error',
          message: `${item.nama_barang} sudah discontinue`,
        };
      }

      addItem(
        {
          id: item.id,
          kode_barcode: item.kode_barcode || item.barcode,
          nama_barang: item.nama_barang,
          harga_jual: item.harga_jual,
          harga_beli_terakhir: item.harga_beli_terakhir || 0,
          diskon: item.diskon || 0,
          stok: item.stok,
          minimum_stock: item.minimum_stock,
          kategori: item.kategori,
        },
        1,
      ); // default qty is 1
      if (!(meta?.source === 'camera' && meta.mode === 'continuous')) {
        focusInput();
      }
      return {
        status: 'success',
        message: `${item.nama_barang} ditambahkan ke antrean`,
      };
    },
    [addItem, focusInput],
  );

  const handleSubmit = useCallback(async () => {
    if (items.length === 0 || isLockedRef.current) return;

    if (!selectedGudang) {
      toast.error('Silakan pilih Gudang Tujuan terlebih dahulu');
      return;
    }

    if (!selectedTemplate) {
      toast.error('Silakan pilih Template Label terlebih dahulu');
      return;
    }

    const invalidItem = items.find((item) => !item.qty || item.qty <= 0);
    if (invalidItem) {
      toast.error(`Qty untuk barang ${invalidItem.nama_barang} harus lebih dari 0`);
      return;
    }

    await runWithLock(async () => {
      try {
        const res = await fetchApi('/api/print', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            template_id: selectedTemplate,
            gudang_id: selectedGudang,
            items: items.map((item) => ({
              inventory_id: item.id,
              qty: item.qty,
            })),
          }),
        });

        if (res.ok) {
          toast.success('Antrean cetak berhasil dibuat');
          reset();
          focusInput();
        } else {
          const errorData = await res.json();
          toast.error(errorData.error || 'Gagal membuat antrean cetak');
        }
      } catch (err: unknown) {
        console.error('Error submitting:', err);
        toast.error('Terjadi kesalahan sistem');
      }
    });
  }, [items, selectedTemplate, selectedGudang, reset, focusInput, isLockedRef, runWithLock]);

  useHotkeys(
    'f2',
    (e) => {
      e.preventDefault();
      if (items.length > 0) {
        setSelectedIndex(0);
        setEditMode('qty');
        setEditValue(items[0].qty);
      }
    },
    { enableOnFormTags: true, enabled: !isConfirmOpen },
    [items, isConfirmOpen, setSelectedIndex, setEditMode, setEditValue],
  );

  useHotkeys(
    'delete',
    (e) => {
      if (editMode !== null) return;
      if (selectedIndex !== null && items[selectedIndex]) {
        e.preventDefault();
        requestRemoveItem(items[selectedIndex].id);
      }
    },
    { enableOnFormTags: true, enabled: !isConfirmOpen },
    [editMode, selectedIndex, items, isConfirmOpen, requestRemoveItem],
  );

  useHotkeys(
    'f4',
    (e) => {
      e.preventDefault();
      requestReset();
    },
    { enableOnFormTags: true, enabled: !isConfirmOpen },
    [isConfirmOpen, requestReset],
  );

  useHotkeys(
    'f9',
    (e) => {
      e.preventDefault();
      if (e.repeat) return;
      if (items.length > 0 && !isLockedRef.current) {
        handleSubmit();
      }
    },
    { enableOnFormTags: true, enabled: !isConfirmOpen },
    [items, isConfirmOpen, isLockedRef, handleSubmit],
  );

  useHotkeys(
    'escape',
    (e) => {
      e.preventDefault();
      setEditMode(null);
      setSelectedIndex(null);
    },
    { enableOnFormTags: true, enabled: !isConfirmOpen },
    [isConfirmOpen, setEditMode, setSelectedIndex],
  );

  const totalLabels = items.reduce((sum, item) => sum + item.qty, 0);

  return (
    <AmbientLayout>
      <div className="flex min-h-[calc(100dvh-8rem)] flex-col lg:h-[calc(100dvh-8.75rem)] lg:min-h-0">
        {/* Header Section */}
        <div className="mb-4 flex-shrink-0 lg:mb-4">
          <div className="mb-4 flex flex-col gap-3 lg:mb-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3 pl-2 lg:gap-4 lg:pl-0">
              <button
                onClick={() => router.push('/dashboard')}
                className="-ml-2 rounded-xl p-2 text-neutral-600 transition-all hover:bg-neutral-100 active:scale-95 lg:hidden dark:text-neutral-400 dark:hover:bg-neutral-800"
              >
                <IconArrowLeft className="h-6 w-6" />
              </button>
              <IconPrinter
                className="text-brand-500 hidden h-6 w-6 shrink-0 lg:block lg:h-7 lg:w-7"
                stroke={1.5}
              />
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-2xl dark:text-white">
                  Cetak Massal
                </h1>
                <p className="mt-0.5 hidden text-xs font-medium text-neutral-500 md:block lg:mt-0.5 lg:text-sm dark:text-neutral-400">
                  Scan barang untuk cetak label sekaligus
                </p>
              </div>
            </div>

            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-end sm:gap-3">
              <div className="w-full sm:w-[220px]">
                <SelectInput
                  label="Gudang:"
                  value={selectedGudang}
                  onChange={setSelectedGudang}
                  clearable={false}
                  inputSize="sm"
                  options={warehouses.map((w) => ({
                    value: w.id,
                    label: `${w.nama} (${w.kode_gudang})${w.is_default ? ' - Utama' : ''}`,
                  }))}
                  placeholder="-- Pilih Gudang --"
                />
              </div>
              <div className="w-full sm:w-[200px]">
                <SelectInput
                  label="Template:"
                  value={selectedTemplate}
                  onChange={setSelectedTemplate}
                  clearable={false}
                  inputSize="sm"
                  options={templates.map((t) => ({ value: t.id, label: t.name }))}
                  placeholder="-- Pilih Template --"
                />
              </div>
            </div>
          </div>

          <div className="relative z-30 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="relative max-w-2xl flex-1">
              <SharedBarcodeSearch
                ref={searchRef}
                onItemSelected={handleAddResolvedItem}
                allowCreateNew={false} // Users shouldn't create new items during bulk print
                disabled={submitting}
                icon="barcode"
                mobileCameraScan={{
                  enabled: true,
                  defaultMode: 'continuous',
                  allowModeToggle: true,
                  title: 'Scan QR Cetak Label',
                  subtitle: 'Arahkan kamera ke QR Code barang',
                }}
              />
            </div>
          </div>
        </div>

        {isPromoError && items.length > 0 && (
          <div
            role="alert"
            className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-800/50 dark:bg-amber-950/50 dark:text-amber-200"
          >
            <div className="flex items-center gap-2">
              <IconAlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Preview promo aktif gagal dimuat. Harga final akan tetap diverifikasi ulang di
                server saat mencetak.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void refetchPromos()}
              className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/60"
            >
              Coba lagi
            </button>
          </div>
        )}

        {/* Main Table Area */}
        <div className="shadow-elevated mb-4 flex min-h-[260px] flex-1 flex-col overflow-hidden rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl lg:mb-4 lg:min-h-0 dark:border-white/10 dark:bg-neutral-900/60">
          <ItemCart
            items={items}
            selectedIndex={selectedIndex}
            editMode={editMode as 'qty' | null}
            editValue={editValue}
            setSelectedIndex={setSelectedIndex}
            setEditMode={setEditMode}
            setEditValue={setEditValue}
            handleEditSubmit={handleEditSubmit}
            handleEditKeyDown={handleEditKeyDown}
            updateQty={updateQty}
            removeItem={requestRemoveItem}
            activePromosMap={activePromosMap}
            isPromoLoading={isPromoLoading}
          />
        </div>

        {/* Desktop Footer Section */}
        <div className="hidden flex-shrink-0 lg:sticky lg:bottom-3 lg:z-20 lg:block">
          <div className="shadow-elevated rounded-2xl border border-neutral-200/70 bg-white/95 px-5 py-3.5 backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/95">
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-1 flex-wrap items-center gap-x-6 gap-y-1">
                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                  Total Macam Barang:{' '}
                  <strong className="font-bold text-neutral-900 tabular-nums dark:text-white">
                    {items.length}
                  </strong>
                </p>
                <span className="h-4 w-px bg-neutral-200 dark:bg-neutral-700" aria-hidden="true" />
                <p className="text-sm text-neutral-500 dark:text-neutral-400">
                  Total Label yang Dicetak:{' '}
                  <strong className="text-brand-600 dark:text-brand-400 font-bold tabular-nums">
                    {totalLabels}
                  </strong>
                </p>
              </div>

              <div className="flex items-center justify-end gap-3">
                <div className="group relative">
                  <span className="pointer-events-none absolute -top-2 -right-1 z-10 hidden -translate-y-1/2 transform rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-bold text-neutral-600 group-hover:block sm:block dark:bg-neutral-700 dark:text-neutral-300">
                    F4
                  </span>
                  <Button
                    variant="secondary"
                    disabled={items.length === 0 || submitting}
                    onClick={requestReset}
                    className="border-white/40 bg-white/50 backdrop-blur-md dark:border-white/10 dark:bg-neutral-800/50"
                    leftIcon={<IconRefresh className="h-5 w-5" />}
                  >
                    Reset
                  </Button>
                </div>
                <div className="group relative">
                  <span className="bg-brand-200 dark:bg-brand-900 text-brand-700 dark:text-brand-300 pointer-events-none absolute -top-2 -right-1 z-10 hidden -translate-y-1/2 transform rounded px-1.5 py-0.5 text-[10px] font-bold group-hover:block sm:block">
                    F9
                  </span>
                  <Button
                    onClick={handleSubmit}
                    disabled={items.length === 0 || submitting}
                    variant="primary"
                    className="shadow-brand px-8"
                    leftIcon={<IconPrinter className="h-5 w-5" />}
                  >
                    {submitting ? 'Memproses...' : 'Cetak Semua'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Floating Footer Section */}
        <div className="fixed right-4 bottom-4 left-4 z-50 pb-[env(safe-area-inset-bottom)] lg:hidden">
          <div className="rounded-[2rem] border border-neutral-200/50 bg-white/95 p-3 shadow-[0_8px_30px_rgb(0,0,0,0.12)] backdrop-blur-xl dark:border-neutral-700/50 dark:bg-neutral-900/95 dark:shadow-[0_8px_30px_rgb(0,0,0,0.3)]">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1 pl-1">
                <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                  Total Macam Barang: <strong className="tabular-nums">{items.length}</strong>
                </p>
                <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                  Total Label Dicetak: <strong className="tabular-nums">{totalLabels}</strong>
                </p>
              </div>

              <div className="flex flex-shrink-0 items-center justify-end gap-2">
                <div className="relative">
                  <Button
                    variant="secondary"
                    disabled={items.length === 0 || submitting}
                    aria-label="Reset antrean cetak"
                    onClick={requestReset}
                    className="h-10 rounded-xl border-neutral-200/50 bg-white/50 !px-4 backdrop-blur-md dark:border-neutral-700/50 dark:bg-neutral-800/50"
                    leftIcon={<IconRefresh className="h-5 w-5" />}
                  >
                    <span className="hidden sm:inline">Reset</span>
                  </Button>
                </div>
                <div className="relative">
                  <Button
                    onClick={handleSubmit}
                    disabled={items.length === 0 || submitting}
                    variant="primary"
                    className="shadow-brand h-10 rounded-xl !px-6"
                    leftIcon={<IconPrinter className="h-5 w-5" />}
                  >
                    <span>{submitting ? '...' : 'Cetak'}</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={showResetConfirm}
        title="Konfirmasi Reset"
        message={`Apakah Anda yakin ingin mengosongkan antrean cetak? ${items.length} macam barang (${totalLabels} label) akan dihapus dari daftar.`}
        confirmLabel="Ya, Reset"
        cancelLabel="Batal"
        onConfirm={handleConfirmReset}
        onCancel={() => setShowResetConfirm(false)}
        danger
      />

      <ConfirmDialog
        isOpen={pendingRemoveItem !== null}
        title="Hapus Barang?"
        message={`Barang "${pendingRemoveItem?.nama_barang ?? ''}" (${pendingRemoveItem?.qty ?? 0} label) akan dihapus dari antrean cetak.`}
        confirmLabel="Ya, Hapus"
        cancelLabel="Batal"
        onConfirm={handleConfirmRemoveItem}
        onCancel={() => setPendingRemoveItem(null)}
        danger
      />
    </AmbientLayout>
  );
}
