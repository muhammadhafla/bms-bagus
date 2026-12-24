'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { downloadOrShareFile } from '@/lib/utils/file-share';
import {
  IconTruckDelivery,
  IconArrowLeft,
  IconPrinter,
  IconPlus,
  IconHistory,
  IconCheck,
  IconReceipt,
  IconX,
  IconBuildingWarehouse,
  IconArrowRight,
  IconChevronDown,
  IconLock,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Button,
  Modal,
  ConfirmDialog,
  TextInput,
  SelectInput,
  PageLoadingSpinner,
  useConfirm,
  useIsConfirmOpen,
} from '@/components/ui';
import DateInput from '@/components/ui/DateInput';
import { gudangApi, transferStokApi } from '@/lib/api/warehouse';
import { inventoryApi } from '@/lib/api';
import { supabase } from '@/lib/api/client';
import { Gudang, TransferStok } from '@/types/warehouse';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '@/lib/auth';
import { useTransferStore, type TransferBulkQtyMode } from '@/lib/store/useTransferStore';
import { invalidateWarehouseMutation } from '@/lib/queryKeys';
import { WarehouseBarcodeSearch, WarehouseBarcodeSearchRef, WarehouseSearchResultItem } from '@/components/warehouse/WarehouseBarcodeSearch';
import { TransferItemCart } from '@/components/warehouse/TransferItemCart';
import { TransferBulkActionBar } from '@/components/warehouse/TransferBulkActionBar';
import { TransferCheckoutPanel } from '@/components/warehouse/TransferCheckoutPanel';
import { useTransferShortcuts } from '@/components/warehouse/useTransferShortcuts';
import { useTransferTableNavigation } from '@/components/warehouse/useTransferTableNavigation';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import type { ScanResultFeedback } from '@/components/ui/MobileQrScannerModal';


export default function NewTransferPage() {
  return (
    <Suspense fallback={<PageLoadingSpinner />}>
      <NewTransferContent />
    </Suspense>
  );
}

function NewTransferContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const isConfirmOpen = useIsConfirmOpen();
  const { user, profile, isAdmin } = useAuthStore(
    useShallow((state) => ({
      user: state.user,
      profile: state.profile,
      isAdmin: state.isAdmin,
    })),
  );
  const canChangeOriginWarehouse = isAdmin();

  const paramAsal = searchParams.get('asal') || (!canChangeOriginWarehouse ? profile?.default_gudang_id : null);
  const paramBarcode = searchParams.get('itemBarcode');
  const initialParamsHandledRef = useRef(false);

  const searchRef = useRef<WarehouseBarcodeSearchRef>(null);
  const focusSearchInput = useCallback(() => {
    searchRef.current?.focus();
  }, []);

  // Zustand Store
  const {
    items,
    gudangAsalId,
    gudangTujuanId,
    kurir,
    catatan,
    tanggalKirim,
    highlightedItemId,
    sourcePembelianId,
    sourcePembelianLabel,
    setGudangAsalId,
    setGudangTujuanId,
    setKurir,
    setCatatan,
    setTanggalKirim,
    setHighlightedItemId,
    clearSourcePembelian,
    addItem,
    updateQty,
    updateCatatan,
    removeItem,
    bulkUpdateQty,
    bulkSetMaxQty,
    bulkUpdateCatatan,
    bulkRemoveItems,
    reset,
    clearItemsOnly,
    getTotalItems,
    getTotalQty,
  } = useTransferStore();

  // Local state for modals & confirmations
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [pendingGudangAsalId, setPendingGudangAsalId] = useState<string | null>(null);
  const [showWarehouseChangeConfirm, setShowWarehouseChangeConfirm] = useState(false);
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [isWarehouseSheetOpen, setIsWarehouseSheetOpen] = useState(false);
  const [isMobileSelectionMode, setIsMobileSelectionMode] = useState(false);
  const { submitting, runWithLock } = useSubmitLock();
  const [createdTransfer, setCreatedTransfer] = useState<TransferStok | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const lastClickedIndexRef = useRef<number | null>(null);
  const [showBulkRemoveConfirm, setShowBulkRemoveConfirm] = useState(false);

  // Fetch Gudang List
  const { data: gudangRes } = useQuery({
    queryKey: ['warehouse-list'],
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
  });
  const gudangList: Gudang[] = useMemo(() => gudangRes?.data || [], [gudangRes?.data]);

  // Set default warehouses or handle URL params / prefill
  useEffect(() => {
    if (gudangList.length >= 2) {
      if (paramAsal && gudangList.some((g) => g.id === paramAsal)) {
        if (gudangAsalId !== paramAsal) {
          setGudangAsalId(paramAsal);
        }
        if (
          !gudangTujuanId ||
          gudangTujuanId === paramAsal ||
          !gudangList.some((g) => g.id === gudangTujuanId)
        ) {
          const other = gudangList.find((g) => g.id !== paramAsal);
          if (other) setGudangTujuanId(other.id);
        }
      } else if (gudangAsalId && gudangList.some((g) => g.id === gudangAsalId)) {
        if (
          !gudangTujuanId ||
          gudangTujuanId === gudangAsalId ||
          !gudangList.some((g) => g.id === gudangTujuanId)
        ) {
          const other = gudangList.find((g) => g.id !== gudangAsalId);
          if (other) setGudangTujuanId(other.id);
        }
      } else {
        const def = gudangList.find((g) => g.is_default) || gudangList[0];
        const other = gudangList.find((g) => g.id !== def.id) || gudangList[1];
        setGudangAsalId(def.id);
        setGudangTujuanId(other?.id || '');
      }
    }
  }, [gudangList, gudangAsalId, gudangTujuanId, paramAsal, setGudangAsalId, setGudangTujuanId]);

  // Handle auto-adding item from barcode param
  useEffect(() => {
    if (paramBarcode && gudangAsalId && !initialParamsHandledRef.current) {
      initialParamsHandledRef.current = true;
      inventoryApi.getByExactBarcode(paramBarcode).then(async (res) => {
        if (res.data && !res.data.is_discontinued) {
          const item = res.data;
          const { data: stockData } = await supabase
            .from('inventory_stocks')
            .select('stok, rak_lokasi')
            .eq('gudang_id', gudangAsalId)
            .eq('inventory_id', item.id)
            .maybeSingle();

          addItem({
            inventory_id: item.id,
            nama_barang: item.nama_barang,
            kode_barcode: item.kode_barcode || '',
            unit: item.unit || 'pcs',
            stok_tersedia: stockData?.stok || 0,
            rak_lokasi: stockData?.rak_lokasi || null,
          });
        }
      });
    }
  }, [paramBarcode, gudangAsalId, addItem]);

  // Clear highlighted item after animation
  useEffect(() => {
    if (highlightedItemId) {
      const timer = setTimeout(() => {
        setHighlightedItemId(null);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [highlightedItemId, setHighlightedItemId]);

  // Sinkronkan selectedIds saat item berubah / di-reset
  useEffect(() => {
    if (items.length === 0) {
      lastClickedIndexRef.current = null;
      setIsMobileSelectionMode(false);
    }
    const validIds = new Set(items.map((it) => it.inventory_id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [items]);

  const handleToggleSelectRow = useCallback(
    (inventoryId: string, index: number, shiftKey: boolean) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (
          shiftKey &&
          lastClickedIndexRef.current !== null &&
          items[lastClickedIndexRef.current]
        ) {
          const start = Math.min(lastClickedIndexRef.current, index);
          const end = Math.max(lastClickedIndexRef.current, index);
          const shouldSelect = !prev.has(inventoryId);
          for (let i = start; i <= end; i++) {
            const key = items[i]?.inventory_id;
            if (key) {
              if (shouldSelect) next.add(key);
              else next.delete(key);
            }
          }
        } else {
          if (next.has(inventoryId)) next.delete(inventoryId);
          else next.add(inventoryId);
        }
        return next;
      });
      lastClickedIndexRef.current = index;
    },
    [items],
  );

  const handleToggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      const allKeys = items.map((it) => it.inventory_id);
      if (allKeys.length > 0 && allKeys.every((k) => prev.has(k))) {
        return new Set();
      }
      return new Set(allKeys);
    });
  }, [items]);

  const handleClearSelection = useCallback(() => {
    setSelectedIds(new Set());
    lastClickedIndexRef.current = null;
    setIsMobileSelectionMode(false);
  }, []);

  const handleToggleMobileSelectionMode = useCallback(() => {
    setIsMobileSelectionMode((prev) => {
      if (prev) {
        setSelectedIds(new Set());
        lastClickedIndexRef.current = null;
      }
      return !prev;
    });
  }, []);

  const handleBulkApplyQty = useCallback(
    (value: number, mode: TransferBulkQtyMode) => {
      const targetIds = Array.from(selectedIds);
      if (targetIds.length === 0) return;

      const {
        updatedCount,
        clampedIds,
        clampedNames,
        skippedZeroStockIds,
        skippedZeroStockNames,
      } = bulkUpdateQty(targetIds, value, mode);

      const formatPreview = (names: string[]) =>
        `${names.slice(0, 2).join(', ')}${names.length > 2 ? ', ...' : ''}`;

      if (clampedIds.length > 0 || skippedZeroStockIds.length > 0) {
        const parts: string[] = [];
        if (updatedCount > 0) {
          parts.push(`Qty diperbarui untuk ${updatedCount} barang.`);
        }
        if (clampedIds.length > 0) {
          parts.push(
            `${clampedIds.length} barang disesuaikan ke stok tersedia (${formatPreview(clampedNames)}).`,
          );
        }
        if (skippedZeroStockIds.length > 0) {
          parts.push(
            `${skippedZeroStockIds.length} barang dilewati karena stok asal kosong (${formatPreview(skippedZeroStockNames)}).`,
          );
        }
        toast.warning(parts.join(' '));
      } else if (updatedCount > 0) {
        toast.success(`Qty berhasil diterapkan ke ${updatedCount} barang`);
      }
    },
    [selectedIds, bulkUpdateQty],
  );

  const handleBulkSetMaxQty = useCallback(() => {
    const targetIds = Array.from(selectedIds);
    if (targetIds.length === 0) return;

    const { updatedCount, skippedZeroStockIds, skippedZeroStockNames } = bulkSetMaxQty(targetIds);
    if (skippedZeroStockIds.length > 0) {
      const preview = `${skippedZeroStockNames.slice(0, 2).join(', ')}${skippedZeroStockNames.length > 2 ? ', ...' : ''}`;
      toast.warning(
        updatedCount > 0
          ? `Qty ${updatedCount} barang dipenuhkan ke stok tersedia. ${skippedZeroStockIds.length} barang stok kosong dilewati (${preview}).`
          : `${skippedZeroStockIds.length} barang dilewati karena stok asal kosong (${preview}).`,
      );
    } else if (updatedCount > 0) {
      toast.success(`Qty ${updatedCount} barang dipenuhkan ke stok tersedia`);
    }
  }, [selectedIds, bulkSetMaxQty]);

  const handleBulkApplyCatatan = useCallback(
    (nextCatatan: string) => {
      const targetIds = Array.from(selectedIds);
      if (targetIds.length === 0) return;

      const updatedCount = bulkUpdateCatatan(targetIds, nextCatatan);
      if (updatedCount > 0) {
        toast.success(`Catatan diterapkan ke ${updatedCount} barang`);
      }
    },
    [selectedIds, bulkUpdateCatatan],
  );

  const handleBulkClearCatatan = useCallback(() => {
    const targetIds = Array.from(selectedIds);
    if (targetIds.length === 0) return;

    const updatedCount = bulkUpdateCatatan(targetIds, '');
    if (updatedCount > 0) {
      toast.info(`Catatan dikosongkan untuk ${updatedCount} barang`);
    }
  }, [selectedIds, bulkUpdateCatatan]);

  // Handle warehouse origin change with confirmation
  const handleOriginWarehouseChange = (newGudangId: string) => {
    if (newGudangId === gudangAsalId) return;

    if (items.length > 0) {
      setIsWarehouseSheetOpen(false);
      setPendingGudangAsalId(newGudangId);
      setShowWarehouseChangeConfirm(true);
    } else {
      clearSourcePembelian();
      setGudangAsalId(newGudangId);
      if (gudangTujuanId === newGudangId) {
        const other = gudangList.find((g) => g.id !== newGudangId);
        if (other) setGudangTujuanId(other.id);
      }
    }
  };

  const confirmWarehouseChange = () => {
    if (pendingGudangAsalId) {
      clearItemsOnly();
      clearSourcePembelian();
      setGudangAsalId(pendingGudangAsalId);
      if (gudangTujuanId === pendingGudangAsalId) {
        const other = gudangList.find((g) => g.id !== pendingGudangAsalId);
        if (other) setGudangTujuanId(other.id);
      }
      toast.info('Gudang asal diubah. Daftar barang telah dikosongkan.');
    }
    setPendingGudangAsalId(null);
    setShowWarehouseChangeConfirm(false);
    focusSearchInput();
  };

  // Handle item selected from search
  const handleItemSelected = (
    item: WarehouseSearchResultItem,
    meta?: { source: 'manual' | 'camera'; mode?: 'single' | 'continuous' },
  ): ScanResultFeedback | void => {
    if (!gudangAsalId) {
      toast.error('Pilih gudang asal terlebih dahulu');
      focusSearchInput();
      return { status: 'error', message: 'Pilih gudang asal terlebih dahulu' };
    }

    const result = addItem({
      inventory_id: item.inventory_id,
      nama_barang: item.nama_barang,
      kode_barcode: item.kode_barcode,
      unit: item.unit,
      stok_tersedia: item.stok_tersedia,
      rak_lokasi: item.rak_lokasi,
    });

    if (result.added) {
      if (result.isIncremented) {
        if (meta?.source !== 'camera') {
          toast.info(`Qty ${item.nama_barang} ditambah (+1)`);
        }
        focusSearchInput();
        return {
          status: 'success',
          message: `${item.nama_barang} (+1)`,
        };
      }
      focusSearchInput();
      return {
        status: 'success',
        message: `${item.nama_barang} ditambahkan`,
      };
    }

    if (result.message) {
      if (meta?.source !== 'camera') {
        toast.error(result.message);
      }
      focusSearchInput();
      return {
        status: 'error',
        message: result.message,
      };
    }

    focusSearchInput();
  };

  // Table Navigation
  const {
    selectedIndex,
    setSelectedIndex,
    editMode,
    setEditMode,
    editValue,
    setEditValue,
    handleEditSubmit,
    handleEditKeyDown,
  } = useTransferTableNavigation({
    items,
    onRemoveItem: removeItem,
    onUpdateQty: updateQty,
    onUpdateCatatan: updateCatatan,
    focusInput: focusSearchInput,
  });

  const executeBulkRemove = useCallback(() => {
    const targetIds = Array.from(selectedIds);
    if (targetIds.length === 0) return;

    const removedCount = bulkRemoveItems(targetIds);
    setSelectedIds(new Set());
    lastClickedIndexRef.current = null;
    setShowBulkRemoveConfirm(false);
    setSelectedIndex(null);
    setEditMode(null);
    if (removedCount > 0) {
      toast.info(`${removedCount} barang dihapus dari daftar kirim`);
    }
    focusSearchInput();
  }, [selectedIds, bulkRemoveItems, focusSearchInput, setSelectedIndex, setEditMode]);

  const handleRequestBulkRemove = useCallback(() => {
    if (selectedIds.size === 0) return;
    if (selectedIds.size === 1) {
      executeBulkRemove();
      return;
    }
    setShowBulkRemoveConfirm(true);
  }, [selectedIds.size, executeBulkRemove]);

  // Submit Mutation
  const submitTransfer = async (autoKirim: boolean) => {
    if (!gudangAsalId || !gudangTujuanId) {
      toast.error('Pilih gudang asal dan gudang tujuan');
      return;
    }
    if (gudangAsalId === gudangTujuanId) {
      toast.error('Gudang asal dan tujuan tidak boleh sama');
      return;
    }
    if (items.length === 0) {
      toast.error('Daftar barang kirim tidak boleh kosong');
      return;
    }

    // Double check stock availability
    for (const item of items) {
      if (item.qty_kirim > item.stok_tersedia) {
        toast.error(
          `Stok untuk ${item.nama_barang} tidak mencukupi (Tersedia: ${item.stok_tersedia}, Diminta: ${item.qty_kirim})`,
        );
        return;
      }
    }

    await runWithLock(async () => {
      try {
        const payload = {
          gudang_asal_id: gudangAsalId,
          gudang_tujuan_id: gudangTujuanId,
          kurir_pengirim: kurir || null,
          catatan: catatan || null,
          autoKirim,
          pembelian_id: sourcePembelianId || null,
          items: items.map((ci) => ({
            inventory_id: ci.inventory_id,
            qty_kirim: ci.qty_kirim,
            catatan: ci.catatan || null,
          })),
        };

        const res = await transferStokApi.create(payload, user?.id);
        if (res.error || !res.data) {
          throw res.error || new Error('Gagal membuat transfer stok');
        }

        // Fetch full transfer for PDF generation
        const fullRes = await transferStokApi.getById(res.data.id);
        const transferDoc = fullRes.data || res.data;
        setCreatedTransfer(transferDoc);

        invalidateWarehouseMutation(queryClient);
        reset();

        toast.success(
          autoKirim
            ? 'Transfer berhasil dibuat dan langsung berstatus IN_TRANSIT'
            : 'Draft transfer berhasil disimpan',
        );

        setIsBottomSheetOpen(false);
        setShowSuccessModal(true);
      } catch (err: any) {
        toast.error(err.message || 'Gagal membuat transfer stok');
      }
    });
  };

  const isAnyModalOpen =
    showResetConfirm ||
    showWarehouseChangeConfirm ||
    showBulkRemoveConfirm ||
    showSuccessModal ||
    isWarehouseSheetOpen ||
    isBottomSheetOpen ||
    isConfirmOpen;

  const handleF9Submit = () => {
    if (items.length === 0) return;
    const asalLabel =
      gudangList.find((g) => g.id === gudangAsalId)?.nama || 'Gudang Asal belum dipilih';
    const tujuanLabel =
      gudangList.find((g) => g.id === gudangTujuanId)?.nama || 'Gudang Tujuan belum dipilih';
    const totalQty = items.reduce((sum, ci) => sum + (Number(ci.qty_kirim) || 0), 0);
    void confirm({
      title: 'Kirim Transfer Stok Sekarang?',
      message: (
        <div className="space-y-1.5">
          <p>
            Transfer dari <strong>{asalLabel}</strong> ke <strong>{tujuanLabel}</strong> akan
            langsung berstatus <strong>IN_TRANSIT</strong>.
          </p>
          <p className="text-xs text-neutral-600 dark:text-neutral-300">
            Jumlah item: <strong>{items.length} jenis</strong> · Total qty:{' '}
            <strong>{totalQty}</strong>
          </p>
        </div>
      ),
      confirmLabel: 'Ya, Kirim IN_TRANSIT',
      onConfirm: async () => {
        await submitTransfer(true);
      },
    });
  };

  // Shortcuts hook
  useTransferShortcuts({
    items,
    setSelectedIndex,
    setEditMode,
    setEditValue,
    removeItem,
    selectedIndex,
    setShowResetConfirm,
    handleSimpan: handleF9Submit,
    submitting,
    enabled: !isAnyModalOpen,
    hasSelection: selectedIds.size > 0,
    onClearSelection: handleClearSelection,
  });

  const gudangAsalNama =
    gudangList.find((g) => g.id === gudangAsalId)?.nama || 'Pilih Gudang Asal';
  const gudangTujuanNama =
    gudangList.find((g) => g.id === gudangTujuanId)?.nama || 'Pilih Gudang Tujuan';
  const isOriginWarehouseLocked = !canChangeOriginWarehouse && !!profile?.default_gudang_id;

  return (
    <AmbientLayout>
      <div className="flex min-h-[calc(100dvh-2rem)] flex-col pb-24 lg:h-[calc(100vh-2rem)] xl:pb-0">
        {/* Header Section */}
        <div className="mb-4 flex-shrink-0 lg:mb-5">
          {/* Top Row: Back button, Title & Form header */}
          <div className="mb-3 flex flex-col gap-4 lg:mb-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3 pl-1 lg:gap-4 lg:pl-0">
              <button
                type="button"
                aria-label="Kembali ke Daftar Transfer"
                onClick={() => router.push('/warehouse/transfers')}
                className="-ml-2 rounded-2xl p-2 text-neutral-600 transition-all hover:bg-neutral-100 active:scale-95 lg:p-2.5 dark:text-neutral-400 dark:hover:bg-neutral-800"
                title="Kembali ke Daftar Transfer"
              >
                <IconArrowLeft className="h-6 w-6" />
              </button>
              <div className="hidden rounded-2xl bg-brand-500/10 p-2 text-brand-600 lg:flex dark:bg-brand-400/10 dark:text-brand-400">
                <IconTruckDelivery className="h-6 w-6 lg:h-7 lg:w-7" stroke={1.5} />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-2xl dark:text-white">
                  Transfer Stok Antar Gudang
                </h1>
                <p className="hidden text-xs text-neutral-500 md:block dark:text-neutral-400">
                  Buat surat jalan & mutasi logistik persediaan antar cabang
                </p>
              </div>
            </div>

            {/* Desktop Quick Header Inputs: Kurir & Tanggal */}
            <div className="hidden items-end gap-3 xl:flex">
              <div className="w-44">
                <DateInput
                  label="Tanggal:"
                  value={tanggalKirim}
                  onChange={setTanggalKirim}
                  inputSize="md"
                />
              </div>
              <div className="w-56">
                <TextInput
                  label="Kurir / Armada:"
                  value={kurir}
                  onChange={(e) => setKurir(e.target.value)}
                  placeholder="Contoh: Pak Budi / Pickup"
                  inputSize="md"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
              </div>
            </div>
          </div>

          {/* Mobile Compact Warehouse Chip */}
          <div className="mb-2.5 lg:hidden">
            <button
              type="button"
              onClick={() => setIsWarehouseSheetOpen(true)}
              aria-label="Pilih gudang asal dan tujuan"
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-left text-xs shadow-xs transition-all active:scale-[0.99] ${
                !gudangAsalId || !gudangTujuanId
                  ? 'border-amber-300 bg-amber-50/80 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'border-neutral-200/80 bg-white/85 text-neutral-800 backdrop-blur-md hover:bg-white dark:border-neutral-700/80 dark:bg-neutral-900/85 dark:text-neutral-100'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <IconBuildingWarehouse
                  size={18}
                  className="shrink-0 text-brand-600 dark:text-brand-400"
                  aria-hidden="true"
                />
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5 font-semibold">
                  <span className="truncate">{gudangAsalNama}</span>
                  <IconArrowRight
                    size={14}
                    className="shrink-0 text-neutral-400"
                    aria-hidden="true"
                  />
                  <span className="truncate text-brand-600 dark:text-brand-400">
                    {gudangTujuanNama}
                  </span>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-neutral-100 px-2 py-1 text-[11px] font-bold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                <span>Ubah</span>
                <IconChevronDown size={13} aria-hidden="true" />
              </span>
            </button>
          </div>

          {/* Form Filter Row: Desktop Warehouse Selectors & Barcode Search */}
          <div className="relative z-10 grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
            <div className="hidden lg:col-span-3 lg:block">
              <SelectInput
                label="Gudang Asal (Pengirim)"
                value={gudangAsalId}
                onChange={handleOriginWarehouseChange}
                disabled={isOriginWarehouseLocked}
                options={gudangList.map((g) => ({
                  value: g.id,
                  label: `${g.nama} (${g.kode_gudang})`,
                }))}
                placeholder="-- Pilih Gudang Asal --"
              />
            </div>

            <div className="hidden lg:col-span-3 lg:block">
              <SelectInput
                label="Gudang Tujuan (Penerima)"
                value={gudangTujuanId}
                onChange={setGudangTujuanId}
                options={gudangList
                  .filter((g) => g.id !== gudangAsalId)
                  .map((g) => ({
                    value: g.id,
                    label: `${g.nama} (${g.kode_gudang})`,
                  }))}
                placeholder="-- Pilih Gudang Tujuan --"
              />
            </div>

            <div className="lg:col-span-6">
              <WarehouseBarcodeSearch
                ref={searchRef}
                gudangAsalId={gudangAsalId}
                onItemSelected={handleItemSelected}
                disabled={submitting}
                mobileCameraScan={{
                  enabled: true,
                  defaultMode: 'continuous',
                  allowModeToggle: true,
                  title: 'Scan Barang Transfer',
                  subtitle: `Stok dicek dari ${gudangAsalNama}`,
                }}
              />
            </div>
          </div>

          {sourcePembelianId && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-200/80 bg-brand-50/70 px-4 py-2.5 text-xs text-brand-900 dark:border-brand-800/60 dark:bg-brand-950/40 dark:text-brand-200">
              <div className="flex items-center gap-2.5">
                <IconReceipt size={18} className="shrink-0 text-brand-600 dark:text-brand-400" />
                <div>
                  <span className="font-bold">
                    Transfer dari Pembelian: {sourcePembelianLabel || 'Nota Pembelian'}
                  </span>
                  <span className="ml-2 hidden text-brand-700/80 sm:inline dark:text-brand-300/80">
                    • Anda bebas menyesuaikan qty atau menghapus item untuk pengiriman parsial.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={clearSourcePembelian}
                className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-brand-700 transition-colors hover:bg-white dark:border-brand-700 dark:bg-neutral-900/60 dark:text-brand-300"
              >
                <IconX size={13} />
                Lepas Tautan
              </button>
            </div>
          )}
        </div>

        <TransferBulkActionBar
          selectedCount={selectedIds.size}
          onApplyQty={handleBulkApplyQty}
          onSetMaxQty={handleBulkSetMaxQty}
          onApplyCatatan={handleBulkApplyCatatan}
          onClearCatatan={handleBulkClearCatatan}
          onRemoveSelected={handleRequestBulkRemove}
          onClearSelection={handleClearSelection}
        />

        {/* Main Cart Table Area */}
        <div className="shadow-elevated mb-4 flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl lg:mb-5 lg:min-h-0 dark:border-white/10 dark:bg-neutral-900/60">
          <TransferItemCart
            items={items}
            selectedIndex={selectedIndex}
            editMode={editMode}
            editValue={editValue}
            setSelectedIndex={setSelectedIndex}
            setEditMode={setEditMode}
            setEditValue={setEditValue}
            handleEditSubmit={handleEditSubmit}
            handleEditKeyDown={handleEditKeyDown}
            removeItem={removeItem}
            updateQty={updateQty}
            updateCatatan={updateCatatan}
            selectedIds={selectedIds}
            onToggleSelectRow={handleToggleSelectRow}
            onToggleSelectAll={handleToggleSelectAll}
            highlightedItemId={highlightedItemId}
            isMobileSelectionMode={isMobileSelectionMode}
            onToggleMobileSelectionMode={handleToggleMobileSelectionMode}
          />
        </div>

        {/* Bottom Checkout / Dispatch Summary Panel */}
        <TransferCheckoutPanel
          totalItems={getTotalItems()}
          totalQty={getTotalQty()}
          gudangAsalNama={gudangAsalNama}
          gudangTujuanNama={gudangTujuanNama}
          gudangList={gudangList}
          gudangAsalId={gudangAsalId}
          gudangTujuanId={gudangTujuanId}
          onChangeGudangTujuan={setGudangTujuanId}
          submitting={submitting}
          onReset={() => setShowResetConfirm(true)}
          onSaveDraft={() => submitTransfer(false)}
          onSaveAndSend={() => submitTransfer(true)}
          isBottomSheetOpen={isBottomSheetOpen}
          setIsBottomSheetOpen={setIsBottomSheetOpen}
          kurir={kurir}
          setKurir={setKurir}
          catatan={catatan}
          setCatatan={setCatatan}
          tanggalKirim={tanggalKirim}
          setTanggalKirim={setTanggalKirim}
        />

        {/* Modal: Mobile Warehouse Route Picker */}
        <Modal
          isOpen={isWarehouseSheetOpen}
          onClose={() => setIsWarehouseSheetOpen(false)}
          isBottomSheetOnMobile
          title="Pilih Rute Gudang"
        >
          <div className="flex flex-col gap-5">
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Gudang Asal (Pengirim)
                </span>
                {isOriginWarehouseLocked && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                    <IconLock size={12} aria-hidden="true" />
                    Terkunci
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2">
                {gudangList.map((g) => {
                  const active = g.id === gudangAsalId;
                  const disabledOpt = isOriginWarehouseLocked && !active;
                  return (
                    <button
                      key={`asal-${g.id}`}
                      type="button"
                      disabled={disabledOpt}
                      onClick={() => handleOriginWarehouseChange(g.id)}
                      className={`flex min-h-11 items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-sm transition-all ${
                        active
                          ? 'border-brand-500 bg-brand-50/80 font-bold text-brand-800 dark:border-brand-500 dark:bg-brand-950/50 dark:text-brand-200'
                          : disabledOpt
                            ? 'cursor-not-allowed border-neutral-200/60 bg-neutral-50 text-neutral-400 opacity-50 dark:border-neutral-800 dark:bg-neutral-900/40'
                            : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50 active:scale-[0.99] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200'
                      }`}
                    >
                      <span className="truncate">
                        {g.nama}{' '}
                        <span className="font-mono text-xs font-normal text-neutral-500 dark:text-neutral-400">
                          ({g.kode_gudang})
                        </span>
                      </span>
                      {active && (
                        <IconCheck
                          size={18}
                          className="shrink-0 text-brand-600 dark:text-brand-400"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Gudang Tujuan (Penerima)
              </span>
              <div className="grid grid-cols-1 gap-2">
                {gudangList
                  .filter((g) => g.id !== gudangAsalId)
                  .map((g) => {
                    const active = g.id === gudangTujuanId;
                    return (
                      <button
                        key={`tujuan-${g.id}`}
                        type="button"
                        onClick={() => setGudangTujuanId(g.id)}
                        className={`flex min-h-11 items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-sm transition-all ${
                          active
                            ? 'border-brand-500 bg-brand-50/80 font-bold text-brand-800 dark:border-brand-500 dark:bg-brand-950/50 dark:text-brand-200'
                            : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50 active:scale-[0.99] dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200'
                        }`}
                      >
                        <span className="truncate">
                          {g.nama}{' '}
                          <span className="font-mono text-xs font-normal text-neutral-500 dark:text-neutral-400">
                            ({g.kode_gudang})
                          </span>
                        </span>
                        {active && (
                          <IconCheck
                            size={18}
                            className="shrink-0 text-brand-600 dark:text-brand-400"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={() => {
                setIsWarehouseSheetOpen(false);
                focusSearchInput();
              }}
            >
              Selesai
            </Button>
          </div>
        </Modal>

        {/* Modal: Confirm Bulk Remove Items */}
        <ConfirmDialog
          isOpen={showBulkRemoveConfirm}
          title="Hapus Barang Terpilih"
          message={`Apakah Anda yakin ingin menghapus ${selectedIds.size} barang yang dipilih dari daftar kirim?`}
          confirmLabel="Ya, Hapus"
          cancelLabel="Batal"
          onConfirm={executeBulkRemove}
          onCancel={() => setShowBulkRemoveConfirm(false)}
          danger
        />

        {/* Modal: Confirm Reset Cart (F6) */}
        <ConfirmDialog
          isOpen={showResetConfirm}
          title="Konfirmasi Reset Keranjang"
          message="Apakah Anda yakin ingin mengosongkan seluruh daftar transfer ini? Item yang sudah dimasukkan akan dihapus."
          confirmLabel="Ya, Kosongkan"
          cancelLabel="Batal"
          onConfirm={() => {
            reset();
            setShowResetConfirm(false);
            focusSearchInput();
          }}
          onCancel={() => setShowResetConfirm(false)}
          danger
        />

        {/* Modal: Confirm Origin Warehouse Change */}
        <ConfirmDialog
          isOpen={showWarehouseChangeConfirm}
          title="Ganti Gudang Asal"
          message="Mengubah Gudang Asal akan mengosongkan daftar barang yang sudah dipilih, karena stok barang terikat pada gudang pengirim. Lanjutkan perubahan gudang?"
          confirmLabel="Ya, Ganti & Reset"
          cancelLabel="Batalkan"
          onConfirm={confirmWarehouseChange}
          onCancel={() => {
            setPendingGudangAsalId(null);
            setShowWarehouseChangeConfirm(false);
          }}
          danger
        />

        {/* Modal: Transfer Success Dialog */}
        {createdTransfer && (
          <Modal
            isOpen={showSuccessModal}
            onClose={() => {
              setShowSuccessModal(false);
              reset();
              router.push('/warehouse/transfers');
            }}
            title="Transfer Stok Berhasil Dibuat"
            size="md"
            isBottomSheetOnMobile
          >
            <div className="p-5 text-center space-y-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                <IconCheck className="h-8 w-8" />
              </div>

              <div>
                <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
                  {createdTransfer.nomor_transfer}
                </h3>
                <p className="text-xs text-neutral-500 mt-1">
                  Status: <span className="font-semibold text-brand-600">{createdTransfer.status}</span> • {createdTransfer.total_items} jenis barang ({createdTransfer.total_qty_kirim} pcs)
                </p>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-2">
                  Dokumen transfer telah tercatat dalam sistem logistik. Anda dapat langsung mencetak Surat Jalan fisik untuk kurir/sopir pengantar.
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full shadow-brand"
                  leftIcon={<IconPrinter className="h-5 w-5" />}
                  onClick={() => downloadOrShareFile(`/api/export/warehouse/surat-jalan/${createdTransfer.id}`, `Surat_Jalan_${createdTransfer.id}.pdf`, 'Surat Jalan')}
                >
                  Cetak Surat Jalan (PDF)
                </Button>

                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-1 whitespace-nowrap"
                    leftIcon={<IconPlus size={16} />}
                    onClick={() => {
                      setShowSuccessModal(false);
                      setCreatedTransfer(null);
                      reset();
                      focusSearchInput();
                    }}
                  >
                    Buat Baru Lagi
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-1 whitespace-nowrap"
                    leftIcon={<IconHistory size={16} />}
                    onClick={() => {
                      setShowSuccessModal(false);
                      reset();
                      router.push('/warehouse/transfers');
                    }}
                  >
                    Lihat Riwayat
                  </Button>
                </div>
              </div>
            </div>
          </Modal>
        )}
      </div>
    </AmbientLayout>
  );
}
