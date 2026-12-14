'use client';

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  returnApi,
  AvailableReturnItem,
  AggregatedReturnItem,
  BatchAllocationItem,
  SupplierReturnOption,
  AlasanRetur,
  MetodeKompensasi,
  calculateAutoFifoBatches,
  normalizeMetodeKompensasi,
} from '@/lib/api/return';
import { gudangApi } from '@/lib/api/warehouse';
import { useSuppliers } from '@/lib/hooks/useSuppliers';
import { useAuthStore } from '@/lib/auth';
import { queryKeys } from '@/lib/queryKeys';
import { getLocalDateString } from '@/lib/utils';
import { Gudang } from '@/types/warehouse';
import { Supplier } from '@/lib/api/supplier';
import { InventoryItem } from '@/types/inventory';
import { SharedBarcodeSearchRef } from '@/components/inventory/SharedBarcodeSearch';
import type { ScanResultFeedback } from '@/components/ui/MobileQrScannerModal';

export const RETURN_DRAFT_STORAGE_KEY = 'draft_retur_pembelian_v2';

export interface ReturnDraftPayload {
  supplier: Supplier;
  gudangId: string;
  tanggal?: string;
  metodeKompensasi?: string;
  refundReceived?: boolean;
  note?: string;
  itemsMap?: Record<string, { qty: number; alasan: AlasanRetur }>;
  savedAt?: string;
}

export function parseReturnDraft(raw: string | null): ReturnDraftPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ReturnDraftPayload>;
    if (!parsed || typeof parsed !== 'object' || !parsed.supplier || !parsed.gudangId) {
      return null;
    }
    return {
      supplier: parsed.supplier,
      gudangId: String(parsed.gudangId),
      tanggal:
        typeof parsed.tanggal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.tanggal)
          ? parsed.tanggal
          : undefined,
      metodeKompensasi: normalizeMetodeKompensasi(parsed.metodeKompensasi),
      refundReceived: Boolean(parsed.refundReceived),
      note: typeof parsed.note === 'string' ? parsed.note : '',
      itemsMap:
        parsed.itemsMap && typeof parsed.itemsMap === 'object' ? parsed.itemsMap : undefined,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : undefined,
    };
  } catch {
    return null;
  }
}

export function syncReturnDraftStorage(params: {
  isHydrated: boolean;
  loadingItems: boolean;
  selectedSupplier: Supplier | null;
  effectiveGudangId: string;
  tanggal: string;
  metodeKompensasi: MetodeKompensasi;
  refundReceived: boolean;
  note: string;
  aggregatedItems: AggregatedReturnItem[];
}): void {
  if (!params.isHydrated || params.loadingItems) {
    return;
  }

  if (!params.selectedSupplier || !params.effectiveGudangId) {
    localStorage.removeItem(RETURN_DRAFT_STORAGE_KEY);
    return;
  }

  const activeItems = params.aggregatedItems.filter((i) => i.return_qty > 0);
  if (activeItems.length === 0 && !params.note) {
    localStorage.removeItem(RETURN_DRAFT_STORAGE_KEY);
    return;
  }

  const itemsMap: Record<string, { qty: number; alasan: AlasanRetur }> = {};
  activeItems.forEach((i) => {
    itemsMap[i.inventory_id] = { qty: i.return_qty, alasan: i.alasan };
  });

  const draft: ReturnDraftPayload = {
    supplier: params.selectedSupplier,
    gudangId: params.effectiveGudangId,
    tanggal: params.tanggal,
    metodeKompensasi: params.metodeKompensasi,
    refundReceived: params.metodeKompensasi === 'refund_kas' ? params.refundReceived : false,
    note: params.note,
    itemsMap,
    savedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(RETURN_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch (e) {
    console.warn('Failed to save return draft', e);
  }
}

export function buildAggregatedReturnItems(
  rawList: AvailableReturnItem[],
  preservedDraft?: Record<string, { qty: number; alasan: AlasanRetur }>,
): {
  items: AggregatedReturnItem[];
  adjustedItemsCount: number;
} {
  const groups: Record<string, AvailableReturnItem[]> = {};
  for (const item of rawList) {
    if (!groups[item.inventory_id]) groups[item.inventory_id] = [];
    groups[item.inventory_id].push(item);
  }

  let adjustedItemsCount = 0;

  const items: AggregatedReturnItem[] = Object.keys(groups).map((invId) => {
    const batchList = [...groups[invId]];
    batchList.sort(
      (a, b) =>
        new Date(a.tanggal_pembelian).getTime() - new Date(b.tanggal_pembelian).getTime(),
    );

    const totalRemaining = batchList.reduce((sum, b) => sum + (b.qty_remaining || 0), 0);
    const stokFisik = batchList[0]?.stok_fisik ?? 0;
    const maxAllowed = Math.max(0, Math.min(stokFisik, totalRemaining));

    const latestBatch = batchList[batchList.length - 1];
    const repPrice = latestBatch.harga_beli - (latestBatch.diskon || 0);

    const draftVal = preservedDraft ? preservedDraft[invId] : null;
    const requestedQty = draftVal ? draftVal.qty : 0;
    const initialQty = draftVal ? Math.min(requestedQty, maxAllowed) : 0;
    if (draftVal && requestedQty > maxAllowed) {
      adjustedItemsCount += 1;
    }
    const initialAlasan = draftVal ? draftVal.alasan : 'rusak';

    const batchesWithAlloc: BatchAllocationItem[] = batchList.map((b) => ({
      pembelian_item_id: b.pembelian_item_id,
      pembelian_id: b.pembelian_id,
      nomor_nota: b.nomor_nota,
      tanggal_pembelian: b.tanggal_pembelian,
      harga_beli: b.harga_beli,
      diskon: b.diskon || 0,
      qty_original: b.qty_original,
      qty_returned: b.qty_returned,
      qty_remaining: b.qty_remaining,
      allocated_qty: 0,
    }));

    const allocated = calculateAutoFifoBatches(batchesWithAlloc, initialQty);

    return {
      inventory_id: invId,
      nama_barang: batchList[0].nama_barang,
      barcode: batchList[0].barcode,
      harga_beli_satuan: repPrice,
      stok_fisik: stokFisik,
      total_qty_remaining: totalRemaining,
      max_retur_allowed: maxAllowed,
      return_qty: initialQty,
      alasan: initialAlasan,
      batches: allocated,
    };
  });

  // Also count items from draft that no longer exist in rawList at all
  if (preservedDraft) {
    for (const invId of Object.keys(preservedDraft)) {
      if (preservedDraft[invId].qty > 0 && !groups[invId]) {
        adjustedItemsCount += 1;
      }
    }
  }

  return { items, adjustedItemsCount };
}

export function useReturnCart() {
  const profileDefaultGudangId = useAuthStore((state) => state.profile?.default_gudang_id ?? null);
  const isAdmin = useAuthStore((state) => state.isAdmin());
  const hasRole = useAuthStore((state) => state.hasRole);
  const canSwitchGudang = isAdmin || hasRole('finance');

  const { data: suppliers = [] } = useSuppliers();

  const { data: warehouses = [] } = useQuery<Gudang[]>({
    queryKey: queryKeys.warehouse.list,
    queryFn: async () => {
      const res = await gudangApi.getAll({ activeOnly: true });
      return res.data || [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const [selectedGudangId, setSelectedGudangId] = useState<string>('');
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(null);
  const [tanggal, setTanggal] = useState<string>(() => getLocalDateString());

  const [aggregatedItems, setAggregatedItems] = useState<AggregatedReturnItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);

  const [metodeKompensasi, setMetodeKompensasiState] = useState<MetodeKompensasi>('potong_nota');
  const [refundReceived, setRefundReceived] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [supplierOptions, setSupplierOptions] = useState<SupplierReturnOption[]>([]);
  const [pendingScanItem, setPendingScanItem] = useState<InventoryItem | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const searchRef = useRef<SharedBarcodeSearchRef>(null);
  const isHydratedRef = useRef(false);
  const loadSeqRef = useRef(0);
  const loadedContextRef = useRef<{ supplierId: string; gudangId: string } | null>(null);
  const aggregatedItemsRef = useRef<AggregatedReturnItem[]>(aggregatedItems);

  useEffect(() => {
    aggregatedItemsRef.current = aggregatedItems;
  }, [aggregatedItems]);

  const defaultGudangFromList = useMemo(() => {
    if (warehouses.length === 0) return '';
    const userDef = profileDefaultGudangId
      ? warehouses.find((g) => g.id === profileDefaultGudangId)
      : null;
    return (userDef || warehouses.find((g) => g.is_default) || warehouses[0])?.id || '';
  }, [warehouses, profileDefaultGudangId]);

  const effectiveGudangId = useMemo(() => {
    if (!canSwitchGudang && profileDefaultGudangId) {
      return profileDefaultGudangId;
    }
    return selectedGudangId || defaultGudangFromList;
  }, [canSwitchGudang, profileDefaultGudangId, selectedGudangId, defaultGudangFromList]);

  const selectedGudangNama = useMemo(() => {
    const found = warehouses.find((g) => g.id === effectiveGudangId);
    if (!found) return 'Gudang Utama';
    return `${found.nama}${found.is_default ? ' [Pusat]' : ''}`;
  }, [warehouses, effectiveGudangId]);

  const setMetodeKompensasi = useCallback((nextMetode: MetodeKompensasi) => {
    setMetodeKompensasiState(nextMetode);
    if (nextMetode !== 'refund_kas') {
      setRefundReceived(false);
    }
  }, []);

  // Fetch Supplier Items with Real Physical Stock (protected against stale responses)
  const loadSupplierItems = useCallback(
    async (
      supplierId: string,
      gudangId: string,
      preservedDraft?: Record<string, { qty: number; alasan: AlasanRetur }>,
      options?: { warnOnAdjustment?: boolean },
    ) => {
      const seq = ++loadSeqRef.current;
      setLoadingItems(true);
      setError(null);

      try {
        const res = await returnApi.getAvailableItemsWithStock(
          supplierId,
          gudangId || undefined,
        );
        if (seq !== loadSeqRef.current) return;

        if (res.error) {
          setError(res.error.message || 'Gagal memuat barang supplier');
          setAggregatedItems([]);
          return;
        }

        const rawList = res.data || [];
        const { items, adjustedItemsCount } = buildAggregatedReturnItems(rawList, preservedDraft);
        loadedContextRef.current = { supplierId, gudangId };
        setAggregatedItems(items);

        if (options?.warnOnAdjustment && adjustedItemsCount > 0) {
          toast.warning(
            `${adjustedItemsCount} barang di keranjang disesuaikan karena stok fisik di gudang tujuan lebih kecil atau kosong.`,
          );
        }
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        console.error('Error fetching return items:', err);
        setError('Terjadi kesalahan saat memuat data barang retur.');
      } finally {
        if (seq === loadSeqRef.current) {
          setLoadingItems(false);
        }
      }
    },
    [],
  );

  // LocalStorage Recovery on initial mount (async microtask avoids sync setState in effect)
  useEffect(() => {
    let active = true;
    const rawDraft =
      typeof window !== 'undefined' ? localStorage.getItem(RETURN_DRAFT_STORAGE_KEY) : null;
    const parsed = parseReturnDraft(rawDraft);

    Promise.resolve().then(async () => {
      if (!active) return;
      if (parsed) {
        const targetGudangId =
          !canSwitchGudang && profileDefaultGudangId ? profileDefaultGudangId : parsed.gudangId;
        setSelectedSupplier(parsed.supplier);
        setSelectedGudangId(targetGudangId);
        if (parsed.tanggal) setTanggal(parsed.tanggal);
        setMetodeKompensasiState(normalizeMetodeKompensasi(parsed.metodeKompensasi));
        setRefundReceived(Boolean(parsed.refundReceived));
        if (parsed.note) setNote(parsed.note);

        await loadSupplierItems(parsed.supplier.id, targetGudangId, parsed.itemsMap);
      }
      if (active) {
        isHydratedRef.current = true;
      }
    });

    return () => {
      active = false;
    };
  }, [canSwitchGudang, profileDefaultGudangId, loadSupplierItems]);

  // If supplier was selected before warehouses resolved effectiveGudangId, re-fetch with accurate gudang stock
  useEffect(() => {
    if (!selectedSupplier || !effectiveGudangId) return;
    const loaded = loadedContextRef.current;
    if (loaded && loaded.supplierId === selectedSupplier.id && loaded.gudangId === '') {
      const currentDraft: Record<string, { qty: number; alasan: AlasanRetur }> = {};
      aggregatedItemsRef.current.forEach((i) => {
        if (i.return_qty > 0) currentDraft[i.inventory_id] = { qty: i.return_qty, alasan: i.alasan };
      });
      void loadSupplierItems(selectedSupplier.id, effectiveGudangId, currentDraft, {
        warnOnAdjustment: true,
      });
    }
  }, [selectedSupplier, effectiveGudangId, loadSupplierItems]);

  // Auto-save to LocalStorage when return items or options change (only after hydration & when not loading)
  useEffect(() => {
    syncReturnDraftStorage({
      isHydrated: isHydratedRef.current,
      loadingItems,
      selectedSupplier,
      effectiveGudangId,
      tanggal,
      metodeKompensasi,
      refundReceived,
      note,
      aggregatedItems,
    });
  }, [
    loadingItems,
    selectedSupplier,
    effectiveGudangId,
    tanggal,
    metodeKompensasi,
    refundReceived,
    note,
    aggregatedItems,
  ]);

  const handleGudangChange = useCallback(
    (newGudangId: string) => {
      if (!canSwitchGudang) return;
      setSelectedGudangId(newGudangId);
      if (selectedSupplier) {
        const currentDraft: Record<string, { qty: number; alasan: AlasanRetur }> = {};
        aggregatedItemsRef.current.forEach((i) => {
          if (i.return_qty > 0) {
            currentDraft[i.inventory_id] = { qty: i.return_qty, alasan: i.alasan };
          }
        });
        void loadSupplierItems(selectedSupplier.id, newGudangId, currentDraft, {
          warnOnAdjustment: true,
        });
      }
    },
    [canSwitchGudang, selectedSupplier, loadSupplierItems],
  );

  const handleSelectSupplier = useCallback(
    (supplier: Supplier) => {
      setSelectedSupplier(supplier);
      void loadSupplierItems(supplier.id, effectiveGudangId);
    },
    [effectiveGudangId, loadSupplierItems],
  );

  const addItemToCart = useCallback((inventoryId: string, increment: number = 1) => {
    const current = aggregatedItemsRef.current.find((i) => i.inventory_id === inventoryId);
    if (!current) return;

    const newQty = Math.max(0, Math.min(current.return_qty + increment, current.max_retur_allowed));
    if (newQty === current.return_qty && increment > 0) {
      setError(
        `Maksimal retur untuk "${current.nama_barang}" adalah ${current.max_retur_allowed} pcs (Stok Fisik: ${current.stok_fisik}, Sisa Nota: ${current.total_qty_remaining}).`,
      );
      return;
    }

    setError(null);
    setAggregatedItems((prev) =>
      prev.map((item) =>
        item.inventory_id === inventoryId
          ? {
              ...item,
              return_qty: newQty,
              batches: calculateAutoFifoBatches(item.batches, newQty),
            }
          : item,
      ),
    );
  }, []);

  const handleItemSelectedFromSearch = useCallback(
    async (item: InventoryItem): Promise<ScanResultFeedback | void> => {
      setError(null);

      if (selectedSupplier) {
        const existsInSupplier = aggregatedItemsRef.current.find((i) => i.inventory_id === item.id);
        if (existsInSupplier) {
          addItemToCart(item.id, 1);
          searchRef.current?.clearInput();
          return {
            status: 'success',
            message: `${item.nama_barang} (+1)`,
          };
        } else {
          const msg = `Barang "${item.nama_barang}" tidak memiliki riwayat pembelian dari ${selectedSupplier.nama}.`;
          setError(msg);
          return {
            status: 'error',
            message: msg,
          };
        }
      }

      try {
        const res = await returnApi.findSuppliersByBarcode(
          item.barcode || item.nama_barang,
          item.id,
        );
        if (res.error) throw res.error;

        const sups = res.data || [];
        if (sups.length === 0) {
          const msg = `Barang "${item.nama_barang}" tidak memiliki riwayat pembelian atau sisa kuota retur telah habis.`;
          setError(msg);
          return {
            status: 'not_found',
            message: msg,
          };
        } else if (sups.length === 1) {
          const onlySup = sups[0];
          const matchedSup: Supplier = suppliers.find((s) => s.id === onlySup.supplier_id) ?? {
            id: onlySup.supplier_id,
            nama: onlySup.supplier_nama,
            is_active: false,
            created_at: null,
          };
          setSelectedSupplier(matchedSup);
          const draft: Record<string, { qty: number; alasan: AlasanRetur }> = {
            [item.id]: { qty: 1, alasan: 'rusak' },
          };
          await loadSupplierItems(matchedSup.id, effectiveGudangId, draft, {
            warnOnAdjustment: true,
          });
          searchRef.current?.clearInput();
          toast.success(`Supplier diset ke ${matchedSup.nama} dan barang ditambahkan.`);
          return {
            status: 'success',
            message: `Supplier: ${matchedSup.nama}`,
          };
        } else {
          setPendingScanItem(item);
          setSupplierOptions(sups);
          setSupplierModalOpen(true);
          return {
            status: 'success',
            message: `Pilih supplier untuk ${item.nama_barang}`,
          };
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Gagal mencari data supplier untuk barang ini.';
        setError(msg);
        return {
          status: 'error',
          message: msg,
        };
      }
    },
    [selectedSupplier, suppliers, effectiveGudangId, addItemToCart, loadSupplierItems],
  );

  const handleSelectAggregatedItem = useCallback(
    (item: AggregatedReturnItem) => {
      addItemToCart(item.inventory_id, 1);
    },
    [addItemToCart],
  );

  const handleQtyChange = useCallback((inventoryId: string, qty: number) => {
    setError(null);
    setAggregatedItems((prev) =>
      prev.map((item) => {
        if (item.inventory_id !== inventoryId) return item;
        const validQty = Math.max(0, Math.min(qty, item.max_retur_allowed));
        return {
          ...item,
          return_qty: validQty,
          batches: calculateAutoFifoBatches(item.batches, validQty),
        };
      }),
    );
  }, []);

  const handleSetMaxQty = useCallback((inventoryId: string) => {
    const current = aggregatedItemsRef.current.find((i) => i.inventory_id === inventoryId);
    if (!current || current.max_retur_allowed <= 0) return;
    setError(null);
    setAggregatedItems((prev) =>
      prev.map((item) =>
        item.inventory_id === inventoryId
          ? {
              ...item,
              return_qty: item.max_retur_allowed,
              batches: calculateAutoFifoBatches(item.batches, item.max_retur_allowed),
            }
          : item,
      ),
    );
  }, []);

  const handleAlasanChange = useCallback((inventoryId: string, alasan: AlasanRetur) => {
    setAggregatedItems((prev) =>
      prev.map((item) => (item.inventory_id === inventoryId ? { ...item, alasan } : item)),
    );
  }, []);

  const handleSetAllAlasan = useCallback((alasan: AlasanRetur) => {
    setAggregatedItems((prev) =>
      prev.map((item) => (item.return_qty > 0 ? { ...item, alasan } : item)),
    );
  }, []);

  const handleRemoveItem = useCallback(
    (inventoryId: string) => {
      handleQtyChange(inventoryId, 0);
    },
    [handleQtyChange],
  );

  const handleConfirmReset = useCallback(() => {
    loadSeqRef.current += 1;
    loadedContextRef.current = null;
    setSelectedSupplier(null);
    setAggregatedItems([]);
    setExpandedRows({});
    setNote('');
    setMetodeKompensasiState('potong_nota');
    setRefundReceived(false);
    setTanggal(getLocalDateString());
    setError(null);
    setShowResetConfirm(false);
    localStorage.removeItem(RETURN_DRAFT_STORAGE_KEY);
    searchRef.current?.clearInput();
  }, []);

  const clearAfterSubmit = useCallback(() => {
    loadSeqRef.current += 1;
    loadedContextRef.current = null;
    localStorage.removeItem(RETURN_DRAFT_STORAGE_KEY);
    setSelectedSupplier(null);
    setAggregatedItems([]);
    setExpandedRows({});
    setNote('');
    setMetodeKompensasiState('potong_nota');
    setRefundReceived(false);
  }, []);

  const activeCartItems = useMemo(
    () => aggregatedItems.filter((i) => i.return_qty > 0),
    [aggregatedItems],
  );

  const handleClearSupplierOrPrompt = useCallback(() => {
    if (activeCartItems.length === 0 && !note.trim()) {
      handleConfirmReset();
      return;
    }
    setShowResetConfirm(true);
  }, [activeCartItems.length, note, handleConfirmReset]);

  const totalReturnAmount = useMemo(() => {
    return activeCartItems.reduce((total, item) => {
      const itemSubtotal = item.batches.reduce((sub, b) => {
        const netPrice = b.harga_beli - (b.diskon || 0);
        return sub + b.allocated_qty * netPrice;
      }, 0);
      return total + itemSubtotal;
    }, 0);
  }, [activeCartItems]);

  const totalReturnQty = useMemo(() => {
    return activeCartItems.reduce((sum, item) => sum + item.return_qty, 0);
  }, [activeCartItems]);

  return {
    suppliers,
    warehouses,
    selectedGudangId: effectiveGudangId,
    selectedGudangNama,
    canSwitchGudang,
    selectedSupplier,
    setSelectedSupplier,
    tanggal,
    setTanggal,
    aggregatedItems,
    loadingItems,
    metodeKompensasi,
    setMetodeKompensasi,
    refundReceived,
    setRefundReceived,
    note,
    setNote,
    error,
    setError,
    expandedRows,
    setExpandedRows,
    supplierModalOpen,
    setSupplierModalOpen,
    supplierOptions,
    pendingScanItem,
    setPendingScanItem,
    showResetConfirm,
    setShowResetConfirm,
    searchRef,
    loadSupplierItems,
    handleGudangChange,
    handleSelectSupplier,
    handleItemSelectedFromSearch,
    handleSelectAggregatedItem,
    handleQtyChange,
    handleSetMaxQty,
    handleAlasanChange,
    handleSetAllAlasan,
    handleRemoveItem,
    handleConfirmReset,
    handleClearSupplierOrPrompt,
    clearAfterSubmit,
    activeCartItems,
    totalReturnAmount,
    totalReturnQty,
  };
}
