'use client';

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { toast } from 'sonner';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  InventoryItem,
  InventoryDeletionCheck,
  ComplimentaryParentRef,
  ComplimentaryRuleItem,
} from '@/types/inventory';
import { InventoryStock } from '@/types/warehouse';
import { inventoryApi, kategoriApi, complimentaryApi } from '@/lib/api';
import { warehouseStockApi } from '@/lib/api/warehouse';
import { useIsAdmin, useHasRole } from '@/lib/auth';
import { useConfirm } from '@/components/ui';
import type { DraftComplimentaryItem } from '../ComplimentaryItemsEditor';

export interface InventoryEditForm {
  nama_barang: string;
  kode_barcode: string;
  id_kategori: string;
  harga_beli_terakhir: number;
  harga_jual: number;
  diskon: number;
  minimum_stock: number;
}

export interface InventoryPaginationProps {
  page: number;
  totalPages: number;
  total?: number;
  limit?: number;
  onPageChange: (page: number) => void;
}

function mapRuleItemsToDraft(rows: ComplimentaryRuleItem[]): DraftComplimentaryItem[] {
  return rows.map((row) => ({
    child_inventory_id: row.child_inventory_id,
    qty: row.qty,
    child: row.child || {
      id: row.child_inventory_id,
      nama_barang: 'Barang Pelengkap',
      kode_barcode: '',
      harga_jual: 0,
      stok: 0,
      is_discontinued: false,
    },
  }));
}

function serializeComplimentaryDraft(rows: DraftComplimentaryItem[]): string {
  return rows
    .map((r) => `${r.child_inventory_id}:${r.qty}`)
    .sort()
    .join('|');
}

interface UseInventoryTableStateParams {
  items: InventoryItem[];
  onUpdate: (id: string, data: Partial<InventoryItem>) => void;
  onDelete?: (id: string) => Promise<boolean | void> | void;
  onRefresh?: () => void;
}

export function useInventoryTableState({
  items,
  onUpdate,
  onDelete,
  onRefresh,
}: UseInventoryTableStateParams) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkSnoozing, setIsBulkSnoozing] = useState(false);
  const [showBulkSnoozeOpts, setShowBulkSnoozeOpts] = useState(false);
  const bulkSnoozeRef = useRef<HTMLDivElement>(null);

  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [isSlideOverOpen, setIsSlideOverOpen] = useState(false);
  const [editForm, setEditForm] = useState<InventoryEditForm>({
    nama_barang: '',
    kode_barcode: '',
    id_kategori: '',
    harga_beli_terakhir: 0,
    harga_jual: 0,
    diskon: 0,
    minimum_stock: 0,
  });

  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeSourceItems, setMergeSourceItems] = useState<InventoryItem[]>([]);
  const [bulkDeleteModalOpen, setBulkDeleteModalOpen] = useState(false);
  const [bulkCategoryModalOpen, setBulkCategoryModalOpen] = useState(false);
  const [bulkComplimentaryModalOpen, setBulkComplimentaryModalOpen] = useState(false);
  const [bulkDiscontinueModalOpen, setBulkDiscontinueModalOpen] = useState(false);
  const [bulkDiscontinueTarget, setBulkDiscontinueTarget] = useState(true);
  const [bulkDiscontinueItems, setBulkDiscontinueItems] = useState<InventoryItem[]>([]);
  const [isCheckingDelete, setIsCheckingDelete] = useState(false);
  const [deletionBlockedInfo, setDeletionBlockedInfo] =
    useState<InventoryDeletionCheck | null>(null);
  const [discontinueConfirm, setDiscontinueConfirm] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [warehouseStocks, setWarehouseStocks] = useState<InventoryStock[]>([]);
  const [loadingWarehouseStocks, setLoadingWarehouseStocks] = useState(false);
  const [complimentaryItems, setComplimentaryItems] = useState<DraftComplimentaryItem[]>([]);
  const [initialComplimentaryKey, setInitialComplimentaryKey] = useState('');
  const [complimentaryParentRefs, setComplimentaryParentRefs] = useState<ComplimentaryParentRef[]>([]);
  const [loadingComplimentary, setLoadingComplimentary] = useState(false);
  const [isCheckingParentRefs, setIsCheckingParentRefs] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const complimentaryRequestIdRef = useRef(0);
  const parentRefsPromiseRef = useRef<Promise<ComplimentaryParentRef[]> | null>(null);

  const isAdminUser = useIsAdmin();
  const isFinance = useHasRole('finance');
  const isKepalaCabang = useHasRole('kepala_cabang');
  const canViewHPP = isAdminUser || isFinance;
  const canEdit = isAdminUser || isKepalaCabang;

  useEffect(() => {
    const validIds = new Set(items.map((item) => item.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [items]);

  const selectedItems = useMemo(
    () => items.filter((item) => selectedIds.has(item.id)),
    [items, selectedIds],
  );

  const activeSelectedCount = useMemo(
    () => selectedItems.filter((item) => !item.is_discontinued).length,
    [selectedItems],
  );

  const discontinuedSelectedCount = useMemo(
    () => selectedItems.filter((item) => Boolean(item.is_discontinued)).length,
    [selectedItems],
  );

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        bulkSnoozeRef.current &&
        !bulkSnoozeRef.current.contains(event.target as Node)
      ) {
        setShowBulkSnoozeOpts(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const confirm = useConfirm();
  const handleBulkSnooze = useCallback(
    (days: number) => {
      if (selectedIds.size === 0) return;
      const idsArray = Array.from(selectedIds);
      const durationLabel =
        days === 1
          ? '1 hari'
          : days === 7
            ? '1 minggu'
            : days === 30
              ? '1 bulan'
              : `${days} hari`;
      void confirm({
        title: 'Tunda Peringatan Massal?',
        message: `Peringatan stok menipis untuk ${idsArray.length} barang terpilih akan ditunda selama ${durationLabel}.`,
        confirmLabel: 'Ya, Tunda',
        onConfirm: async () => {
          setIsBulkSnoozing(true);
          try {
            await inventoryApi.snoozeLowStockBulk(idsArray, days);
            toast.success(`${idsArray.length} barang berhasil di-snooze`);
            setSelectedIds(new Set());
            onRefresh?.();
          } catch {
            toast.error('Gagal melakukan snooze massal');
          } finally {
            setIsBulkSnoozing(false);
            setShowBulkSnoozeOpts(false);
          }
        },
      });
    },
    [selectedIds, onRefresh, confirm],
  );

  const toggleSelectAll = useCallback(() => {
    if (selectedIds.size === items.length && items.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((item) => item.id)));
    }
  }, [items, selectedIds]);

  const toggleSelect = useCallback((id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const openSlideOver = useCallback((item: InventoryItem) => {
    setSelectedItem(item);
    setEditForm({
      nama_barang: item.nama_barang || '',
      kode_barcode: item.kode_barcode || '',
      id_kategori:
        typeof item.id_kategori === 'object'
          ? item.id_kategori?.nama || ''
          : item.id_kategori || '',
      harga_beli_terakhir: item.harga_beli_terakhir || 0,
      harga_jual: item.harga_jual || 0,
      diskon: item.diskon || 0,
      minimum_stock: item.minimum_stock || 0,
    });
    setIsSlideOverOpen(true);
    setLoadingWarehouseStocks(true);
    warehouseStockApi
      .getStockByItem(item.id)
      .then((res) => {
        setWarehouseStocks(res.data || []);
        setLoadingWarehouseStocks(false);
      })
      .catch(() => {
        setWarehouseStocks([]);
        setLoadingWarehouseStocks(false);
      });

    const requestId = ++complimentaryRequestIdRef.current;
    parentRefsPromiseRef.current = null;
    setComplimentaryParentRefs([]);
    setIsCheckingParentRefs(false);

    const hasFlag = Boolean(item.has_complimentary_items);
    if (hasFlag && item.complimentary_items === undefined) {
      // Fallback bila caller tidak membawa array complimentary_items
      setComplimentaryItems([]);
      setInitialComplimentaryKey('');
      setLoadingComplimentary(true);
      complimentaryApi
        .getByParentId(item.id)
        .then((childrenRes) => {
          if (complimentaryRequestIdRef.current !== requestId) return;
          const draftRows = mapRuleItemsToDraft(childrenRes.data || []);
          setComplimentaryItems(draftRows);
          setInitialComplimentaryKey(serializeComplimentaryDraft(draftRows));
        })
        .catch(() => {
          if (complimentaryRequestIdRef.current !== requestId) return;
          setComplimentaryItems([]);
          setInitialComplimentaryKey('');
        })
        .finally(() => {
          if (complimentaryRequestIdRef.current !== requestId) return;
          setLoadingComplimentary(false);
        });
    } else {
      // Pre-populate instan dari data baris tabel (tanpa skeleton)
      const initialRows = hasFlag
        ? mapRuleItemsToDraft(item.complimentary_items || [])
        : [];
      setComplimentaryItems(initialRows);
      setInitialComplimentaryKey(serializeComplimentaryDraft(initialRows));
      setLoadingComplimentary(false);
    }

    // Sesuai aturan DB (maks 1 tingkat), barang yang sudah punya pelengkap
    // tidak boleh menjadi pelengkap barang lain, sehingga check hanya perlu saat !hasFlag.
    if (!hasFlag) {
      setIsCheckingParentRefs(true);
      const refsPromise = complimentaryApi
        .getParentReferences(item.id)
        .then((res) => {
          const refs = res.data || [];
          if (complimentaryRequestIdRef.current === requestId) {
            setComplimentaryParentRefs(refs);
            if (refs.length > 0) {
              setComplimentaryItems([]);
              setInitialComplimentaryKey('');
            }
          }
          return refs;
        })
        .catch(() => {
          if (complimentaryRequestIdRef.current === requestId) {
            setComplimentaryParentRefs([]);
          }
          return [] as ComplimentaryParentRef[];
        })
        .finally(() => {
          if (complimentaryRequestIdRef.current === requestId) {
            setIsCheckingParentRefs(false);
            parentRefsPromiseRef.current = null;
          }
        });
      parentRefsPromiseRef.current = refsPromise;
    }
  }, []);

  const closeSlideOver = useCallback(() => {
    complimentaryRequestIdRef.current += 1;
    parentRefsPromiseRef.current = null;
    setIsSlideOverOpen(false);
    setSelectedItem(null);
    setWarehouseStocks([]);
    setComplimentaryItems([]);
    setInitialComplimentaryKey('');
    setComplimentaryParentRefs([]);
    setLoadingComplimentary(false);
    setIsCheckingParentRefs(false);
    setIsSaving(false);
  }, []);

  const handleSave = useCallback(async () => {
    if (!selectedItem || isSaving) return;
    setIsSaving(true);

    try {
      let id_kategori: string | undefined;
      if (editForm.id_kategori) {
        const kategoriResult = await kategoriApi.getByName(editForm.id_kategori);
        id_kategori = kategoriResult.data?.id;
      }

      const updateData: Record<string, unknown> = {
        nama_barang: editForm.nama_barang,
        kode_barcode: editForm.kode_barcode,
        ...(id_kategori && { id_kategori }),
        harga_beli_terakhir: editForm.harga_beli_terakhir,
        harga_jual: editForm.harga_jual,
        diskon: editForm.diskon,
        minimum_stock: editForm.minimum_stock,
      };

      const result = await inventoryApi.update(selectedItem.id, updateData);
      if (result.error || !result.data) {
        toast.error('Gagal menyimpan perubahan');
        return;
      }

      const currentCompKey = serializeComplimentaryDraft(complimentaryItems);
      const isComplimentaryDirty = currentCompKey !== initialComplimentaryKey;

      if (canEdit && isComplimentaryDirty) {
        const resolvedParentRefs = parentRefsPromiseRef.current
          ? await parentRefsPromiseRef.current
          : complimentaryParentRefs;

        if (resolvedParentRefs.length > 0) {
          toast.warning(
            'Barang tersimpan. Perubahan item pelengkap diabaikan karena barang ini dipakai sebagai pelengkap produk lain.',
          );
          onUpdate(selectedItem.id, {
            ...result.data,
            id_kategori: result.data.id_kategori || result.data.kategori,
          });
          onRefresh?.();
          closeSlideOver();
          return;
        }

        const compRes = await complimentaryApi.syncForParent(
          selectedItem.id,
          complimentaryItems.map((r) => ({
            child_inventory_id: r.child_inventory_id,
            qty: r.qty,
          })),
        );
        if (compRes.error) {
          toast.error(
            `Barang tersimpan, namun gagal menyimpan item pelengkap: ${compRes.error.message}`,
          );
          onRefresh?.();
          closeSlideOver();
          return;
        }
      }

      const updatedItem = {
        ...result.data,
        id_kategori: result.data.id_kategori || result.data.kategori,
      };
      onUpdate(selectedItem.id, updatedItem);
      if (isComplimentaryDirty) {
        onRefresh?.();
      }
      toast.success('Perubahan disimpan');
      closeSlideOver();
    } finally {
      setIsSaving(false);
    }
  }, [
    selectedItem,
    isSaving,
    editForm,
    complimentaryItems,
    initialComplimentaryKey,
    complimentaryParentRefs,
    canEdit,
    onUpdate,
    onRefresh,
    closeSlideOver,
  ]);

  const handleDelete = useCallback(async () => {
    if (!selectedItem || !onDelete) return;

    const res = await onDelete(selectedItem.id);
    if (res !== false) {
      setDeleteConfirm(false);
      closeSlideOver();
    }
  }, [selectedItem, onDelete, closeSlideOver]);

  const handlePromptDelete = useCallback(async () => {
    if (!selectedItem) return;
    setIsCheckingDelete(true);
    try {
      const res = await inventoryApi.checkCanDelete(selectedItem.id);
      if (res.error || !res.data) {
        toast.error(res.error?.message || 'Gagal memeriksa kelayakan hapus');
        return;
      }

      if (res.data.can_delete) {
        setDeleteConfirm(true);
      } else {
        setDeletionBlockedInfo(res.data);
      }
    } catch (err: any) {
      toast.error(err.message || 'Terjadi kesalahan saat memeriksa data');
    } finally {
      setIsCheckingDelete(false);
    }
  }, [selectedItem]);

  const handleOpenBulkMerge = useCallback(() => {
    const selected = items.filter((i) => selectedIds.has(i.id));
    if (selected.length === 0) return;
    setMergeSourceItems(selected);
    setMergeModalOpen(true);
  }, [items, selectedIds]);

  const handleOpenBulkDelete = useCallback(() => {
    const selected = items.filter((i) => selectedIds.has(i.id));
    if (selected.length === 0) return;
    setBulkDeleteModalOpen(true);
  }, [items, selectedIds]);

  const handleOpenBulkCategory = useCallback(() => {
    if (selectedIds.size === 0) return;
    setBulkCategoryModalOpen(true);
  }, [selectedIds]);

  const handleOpenBulkComplimentary = useCallback(() => {
    if (selectedIds.size === 0) return;
    setBulkComplimentaryModalOpen(true);
  }, [selectedIds]);

  const handleBulkCategorySuccess = useCallback(() => {
    setSelectedIds(new Set());
    if (onRefresh) onRefresh();
  }, [onRefresh]);

  const handleBulkComplimentarySuccess = useCallback(() => {
    setSelectedIds(new Set());
    if (onRefresh) onRefresh();
  }, [onRefresh]);

  const handleMergeSuccess = useCallback(() => {
    setSelectedIds(new Set());
    closeSlideOver();
    if (onRefresh) onRefresh();
  }, [closeSlideOver, onRefresh]);

  const handleBulkDeleteSuccess = useCallback(() => {
    setSelectedIds(new Set());
    if (onRefresh) onRefresh();
  }, [onRefresh]);

  const handleClearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const handleOpenBulkDiscontinue = useCallback(
    (targetDiscontinued: boolean, overrideItems?: InventoryItem[]) => {
      const source =
        overrideItems ?? items.filter((item) => selectedIds.has(item.id));
      if (source.length === 0) return;
      setBulkDiscontinueItems(source);
      setBulkDiscontinueTarget(targetDiscontinued);
      setBulkDiscontinueModalOpen(true);
    },
    [items, selectedIds],
  );

  const handleBulkDiscontinueSuccess = useCallback(() => {
    setSelectedIds(new Set());
    setBulkDiscontinueItems([]);
    if (onRefresh) onRefresh();
  }, [onRefresh]);

  const handleToggleDiscontinue = useCallback(async () => {
    if (!selectedItem) return;

    const result = await inventoryApi.toggleDiscontinued(selectedItem.id);
    if (!result.error && result.data) {
      toast.success(
        `Barang berhasil ${selectedItem.is_discontinued ? 'diaktifkan' : 'dihentikan'}`,
      );
      onUpdate(selectedItem.id, result.data);
    } else {
      toast.error('Gagal mengubah status');
    }
    setDiscontinueConfirm(false);
    closeSlideOver();
  }, [selectedItem, onUpdate, closeSlideOver]);

  useHotkeys(
    'ctrl+s, cmd+s',
    (e) => {
      e.preventDefault();
      handleSave();
    },
    { enableOnFormTags: true, enabled: isSlideOverOpen },
  );

  return {
    selectedIds,
    selectedItems,
    activeSelectedCount,
    discontinuedSelectedCount,
    isBulkSnoozing,
    showBulkSnoozeOpts,
    setShowBulkSnoozeOpts,
    bulkSnoozeRef,
    selectedItem,
    isSlideOverOpen,
    editForm,
    setEditForm,
    deleteConfirm,
    setDeleteConfirm,
    mergeModalOpen,
    setMergeModalOpen,
    mergeSourceItems,
    setMergeSourceItems,
    bulkDeleteModalOpen,
    setBulkDeleteModalOpen,
    bulkCategoryModalOpen,
    setBulkCategoryModalOpen,
    bulkComplimentaryModalOpen,
    setBulkComplimentaryModalOpen,
    bulkDiscontinueModalOpen,
    setBulkDiscontinueModalOpen,
    bulkDiscontinueTarget,
    bulkDiscontinueItems,
    isCheckingDelete,
    deletionBlockedInfo,
    setDeletionBlockedInfo,
    discontinueConfirm,
    setDiscontinueConfirm,
    printModalOpen,
    setPrintModalOpen,
    historyModalOpen,
    setHistoryModalOpen,
    warehouseStocks,
    loadingWarehouseStocks,
    complimentaryItems,
    setComplimentaryItems,
    complimentaryParentRefs,
    loadingComplimentary,
    isCheckingParentRefs,
    isSaving,
    isAdminUser,
    canViewHPP,
    canEdit,
    handleBulkSnooze,
    toggleSelectAll,
    toggleSelect,
    handleClearSelection,
    openSlideOver,
    closeSlideOver,
    handleSave,
    handleDelete,
    handlePromptDelete,
    handleOpenBulkMerge,
    handleOpenBulkDelete,
    handleOpenBulkCategory,
    handleOpenBulkComplimentary,
    handleOpenBulkDiscontinue,
    handleMergeSuccess,
    handleBulkDeleteSuccess,
    handleBulkCategorySuccess,
    handleBulkComplimentarySuccess,
    handleBulkDiscontinueSuccess,
    handleToggleDiscontinue,
  };
}
