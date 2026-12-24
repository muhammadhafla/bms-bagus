'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { debounce, formatDateWIB, normalizeBarcode } from '@/lib/utils';
import { processInChunks, yieldToMain } from '@/lib/utils/yieldToMain';
import { StockOpname, StockOpnameItem, UncountedOpnameSummary, stockOpnameApi } from '@/lib/api/stockOpname';
import { UncountedOpnamePanel } from '@/components/inventory/UncountedOpnamePanel';
import { stockAdjustmentApi } from '@/lib/api/stockAdjustment';
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconClipboardCheck,
  IconX,
  IconSend,
  IconLoader2,
  IconDeviceFloppy,
  IconRefresh,
  IconPlus,
  IconMinus,
  IconSearch,
  IconTrash,
  IconBarcode,
  IconBox,
  IconBuildingWarehouse,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import { StockOpnameBulkActionBar } from '@/components/inventory/StockOpnameBulkActionBar';
import { SharedBarcodeSearch, SharedBarcodeSearchRef } from '@/components/inventory/SharedBarcodeSearch';
import type { ScannerMode, ScanResultFeedback } from '@/components/ui/MobileQrScannerModal';
import { Portal } from '@/components/ui/Portal';
import SelectInput from '@/components/ui/SelectInput';
import TextareaInput from '@/components/ui/TextareaInput';
import { Button, Breadcrumb, Badge, Card, AmbientLayout, Tabs, Modal, ConfirmDialog, useConfirm, useIsConfirmOpen } from '@/components/ui';
import { AdminOnly, RoleGuard } from '@/components/role';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { useStockOpnameKeyboard } from './_hooks/useStockOpnameKeyboard';

const statusBadgeVariant: Record<string, 'warning' | 'info' | 'success' | 'danger' | 'default'> = {
  draft: 'warning',
  pending: 'info',
  approved: 'success',
  rejected: 'danger',
  completed: 'success',
};

const statusLabels: Record<string, string> = {
  draft: 'Draft',
  pending: 'Menunggu Approval',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  completed: 'Selesai',
};

const reasonOptions = [
  { value: 'salah_input', label: 'Kesalahan Input' },
  { value: 'rusak', label: 'Barang Rusak' },
  { value: 'hilang', label: 'Barang Hilang' },
  { value: 'kadaluarsa', label: 'Kadaluarsa' },
  { value: 'salah_hitung', label: 'Kesalahan Hitung' },
  { value: 'lainnya', label: 'Lainnya' },
];

type UIStockOpnameItem = Omit<StockOpnameItem, 'physical_stock'> & {
  physical_stock: number | string;
};

interface OpnameLocalDraftEntry {
  physical_stock: number | string;
  reason: string | null;
  note: string | null;
}

interface OpnameLocalDraftPayload {
  items: Record<string, OpnameLocalDraftEntry>;
  updatedAt: string;
}

const getOpnameDraftStorageKey = (opnameId: string) => `stock_opname_draft_${opnameId}`;

const readOpnameDraft = (opnameId: string): OpnameLocalDraftPayload | null => {
  if (typeof window === 'undefined' || !opnameId) return null;
  try {
    const raw = window.localStorage.getItem(getOpnameDraftStorageKey(opnameId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OpnameLocalDraftPayload>;
    if (!parsed || typeof parsed !== 'object' || !parsed.items || typeof parsed.items !== 'object') {
      return null;
    }
    return {
      items: parsed.items,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
};

const clearOpnameDraft = (opnameId: string) => {
  if (typeof window === 'undefined' || !opnameId) return;
  try {
    window.localStorage.removeItem(getOpnameDraftStorageKey(opnameId));
  } catch {
    // Ignore storage errors
  }
};

const hasItemChanged = (item: UIStockOpnameItem, orig: UIStockOpnameItem | undefined) => {
  if (!orig) return true;
  return (
    item.physical_stock !== orig.physical_stock ||
    (item.reason || null) !== (orig.reason || null) ||
    (item.note || null) !== (orig.note || null)
  );
};

const mergeOpnameDraftItems = (
  serverItems: StockOpnameItem[],
  draft: OpnameLocalDraftPayload | null,
): { mergedItems: UIStockOpnameItem[]; hasRestoredChanges: boolean } => {
  if (!draft) {
    return { mergedItems: serverItems, hasRestoredChanges: false };
  }

  let hasRestoredChanges = false;
  const mergedItems: UIStockOpnameItem[] = serverItems.map((item) => {
    const entry = draft.items[item.id];
    if (!entry || typeof entry !== 'object') return item;

    const rawPhys = entry.physical_stock;
    const phys =
      rawPhys === ''
        ? ''
        : typeof rawPhys === 'number' || (typeof rawPhys === 'string' && rawPhys.trim() !== '')
          ? Math.max(0, Number(rawPhys) || 0)
          : item.physical_stock;
    const numPhys = phys === '' ? 0 : Number(phys);
    const updated: UIStockOpnameItem = {
      ...item,
      physical_stock: phys,
      difference: (isNaN(numPhys) ? 0 : numPhys) - item.system_stock,
      reason: entry.reason ?? item.reason ?? null,
      note: entry.note ?? item.note ?? null,
    };

    if (hasItemChanged(updated, item)) {
      hasRestoredChanges = true;
    }
    return updated;
  });

  return { mergedItems, hasRestoredChanges };
};

export default function StockOpnameDetailPage() {
  const params = useParams();
  const router = useRouter();
  const confirm = useConfirm();
  const isConfirmOpen = useIsConfirmOpen();
  const opnameId = params.id as string;

  const [opname, setOpname] = useState<StockOpname | null>(null);
  const [items, setItems] = useState<UIStockOpnameItem[]>([]);
  const [originalItems, setOriginalItems] = useState<UIStockOpnameItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { submitting: saving, runWithLock } = useSubmitLock();
  const [processing, setProcessing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [saveProgress, setSaveProgress] = useState({ current: 0, total: 0 });
  const [rejectNote, setRejectNote] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [showConfirmDiscard, setShowConfirmDiscard] = useState(false);
  const [showConfirmRefresh, setShowConfirmRefresh] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showConfirmBulkDelete, setShowConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<UIStockOpnameItem | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [activeTab, setActiveTab] = useState<'items' | 'uncounted'>('items');
  const [coverageSummary, setCoverageSummary] = useState<UncountedOpnameSummary | null>(null);
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const [isMobileSelectionMode, setIsMobileSelectionMode] = useState(false);
  const [showMobileInListSearch, setShowMobileInListSearch] = useState(false);
  const [expandedNoteIds, setExpandedNoteIds] = useState<Set<string>>(new Set());
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [submittingAction, setSubmittingAction] = useState<'save' | 'submit' | null>(null);
  const [selectedRowIndex, setSelectedRowIndex] = useState<number | null>(null);

  const addToast = ({ type, message }: { type: 'success' | 'error' | 'info'; message: string }) => {
    if (type === 'success') toast.success(message);
    else if (type === 'error') toast.error(message);
    else toast.info(message);
  };
  const addSearchRef = useRef<SharedBarcodeSearchRef>(null);
  const addingInventoryIdsRef = useRef<Set<string>>(new Set());
  const deletingItemRef = useRef(false);
  const selectAllDesktopRef = useRef<HTMLInputElement>(null);
  const selectAllMobileRef = useRef<HTMLInputElement>(null);
  const isHydratedRef = useRef(false);
  const opnameStatusRef = useRef<string | undefined>(undefined);
  const itemsRef = useRef<UIStockOpnameItem[]>(items);
  const originalItemsRef = useRef<UIStockOpnameItem[]>(originalItems);
  itemsRef.current = items;
  originalItemsRef.current = originalItems;

  useEffect(() => {
    opnameStatusRef.current = opname?.status;
  }, [opname?.status]);

  const applyServerSnapshot = useCallback(
    (
      opnameData: StockOpname | null,
      itemsData: StockOpnameItem[] | null,
      options?: { discardDraft?: boolean; notifyRestore?: boolean },
    ) => {
      if (opnameData) {
        opnameStatusRef.current = opnameData.status;
        if (opnameData.status !== 'draft') {
          clearOpnameDraft(opnameId);
        }
      }

      if (!itemsData) return;

      const origSnapshot = structuredClone(itemsData) as UIStockOpnameItem[];
      const canRestoreDraft =
        !options?.discardDraft && (opnameData?.status ?? opnameStatusRef.current) === 'draft';
      const draft = canRestoreDraft ? readOpnameDraft(opnameId) : null;
      const { mergedItems, hasRestoredChanges } = mergeOpnameDraftItems(itemsData, draft);

      setItems(mergedItems);
      setOriginalItems(origSnapshot);
      setHasChanges(hasRestoredChanges);
      setSelectedIds(new Set());
      setIsMobileSelectionMode(false);
      setAutoSaveStatus('idle');

      if (hasRestoredChanges && options?.notifyRestore) {
        addToast({ type: 'info', message: 'Draft lokal sebelumnya dipulihkan' });
      }
    },
    [opnameId],
  );

  const fetchData = useCallback(
    async (options?: { silent?: boolean; notify?: boolean; discardDraft?: boolean }) => {
      if (options?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      const [opnameResult, itemsResult] = await Promise.all([
        stockOpnameApi.getById(opnameId),
        stockOpnameApi.getItems(opnameId),
      ]);

      const fetchedOpname = !opnameResult.error && opnameResult.data ? opnameResult.data : null;
      if (fetchedOpname) {
        setOpname(fetchedOpname);
        if (fetchedOpname.gudang_id && typeof stockOpnameApi.getUncountedItems === 'function') {
          void stockOpnameApi
            .getUncountedItems({
              gudangId: fetchedOpname.gudang_id,
              opnameId,
              limit: 1,
              offset: 0,
            })
            .then((covRes) => {
              if (!covRes.error && covRes.data?.summary) {
                setCoverageSummary(covRes.data.summary);
              }
            });
        }
      } else if (opnameResult.error) {
        console.error('Error fetching opname:', opnameResult.error);
      }

      if (!itemsResult.error && itemsResult.data) {
        applyServerSnapshot(fetchedOpname, itemsResult.data, {
          discardDraft: options?.discardDraft,
        });
      } else if (itemsResult.error) {
        console.error('Error fetching items:', itemsResult.error);
      }

      if (options?.notify) {
        if (opnameResult.error || itemsResult.error) {
          addToast({ type: 'error', message: 'Gagal memuat ulang data opname' });
        } else {
          addToast({ type: 'info', message: 'Data opname diperbarui' });
        }
      }

      if (options?.silent) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    },
    [applyServerSnapshot, opnameId],
  );

  const handleRefreshClick = () => {
    if (hasChanges) {
      setShowConfirmRefresh(true);
    } else {
      void fetchData({ silent: true, notify: true });
    }
  };

  const confirmRefresh = () => {
    setShowConfirmRefresh(false);
    clearOpnameDraft(opnameId);
    void fetchData({ silent: true, notify: true, discardDraft: true });
  };

  useEffect(() => {
    let active = true;
    isHydratedRef.current = false;
    Promise.all([stockOpnameApi.getById(opnameId), stockOpnameApi.getItems(opnameId)]).then(
      ([opnameResult, itemsResult]) => {
        if (!active) return;
        const fetchedOpname = !opnameResult.error && opnameResult.data ? opnameResult.data : null;
        if (fetchedOpname) {
          setOpname(fetchedOpname);
          if (fetchedOpname.gudang_id && typeof stockOpnameApi.getUncountedItems === 'function') {
            void stockOpnameApi
              .getUncountedItems({
                gudangId: fetchedOpname.gudang_id,
                opnameId,
                limit: 1,
                offset: 0,
              })
              .then((covRes) => {
                if (active && !covRes.error && covRes.data?.summary) {
                  setCoverageSummary(covRes.data.summary);
                }
              });
          }
        } else if (opnameResult.error) {
          console.error('Error fetching opname:', opnameResult.error);
        }

        if (!itemsResult.error && itemsResult.data) {
          applyServerSnapshot(fetchedOpname, itemsResult.data, { notifyRestore: true });
        } else if (itemsResult.error) {
          console.error('Error fetching items:', itemsResult.error);
        }

        isHydratedRef.current = true;
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [applyServerSnapshot, opnameId]);

  useEffect(() => {
    if (!isHydratedRef.current || loading || !opname) return;

    if (opname.status !== 'draft') {
      clearOpnameDraft(opnameId);
      return;
    }

    const originalById = new Map(originalItems.map((orig) => [orig.id, orig]));
    const draftItems: Record<string, OpnameLocalDraftEntry> = {};

    for (const item of items) {
      if (hasItemChanged(item, originalById.get(item.id))) {
        draftItems[item.id] = {
          physical_stock: item.physical_stock,
          reason: item.reason ?? null,
          note: item.note ?? null,
        };
      }
    }

    if (Object.keys(draftItems).length === 0) {
      clearOpnameDraft(opnameId);
      return;
    }

    try {
      const payload: OpnameLocalDraftPayload = {
        items: draftItems,
        updatedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(getOpnameDraftStorageKey(opnameId), JSON.stringify(payload));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [items, originalItems, opname, opnameId, loading]);

  const updateItem = (itemId: string, field: string, value: string | number | null) => {
    if (opname?.status !== 'draft') return;
    setAutoSaveStatus('idle');
    setItems((prev) => {
      const newItems = prev.map((item) => {
        if (item.id !== itemId) return item;

        const updated = { ...item, [field]: value } as UIStockOpnameItem;

        if (field === 'physical_stock') {
          const numVal =
            value === '' || value === null || value === undefined ? 0 : Number(value);
          updated.difference = (isNaN(numVal) ? 0 : numVal) - item.system_stock;
        }

        return updated;
      });

      const originalById = new Map(originalItems.map((orig) => [orig.id, orig]));
      setHasChanges(newItems.some((it) => hasItemChanged(it, originalById.get(it.id))));
      return newItems;
    });
  };

  const performSaveChanges = async (options?: { silent?: boolean }) => {
    const currentItems = itemsRef.current;
    const currentOriginals = originalItemsRef.current;
    const originalById = new Map(currentOriginals.map((orig) => [orig.id, orig]));
    const changedFlags = await processInChunks(currentItems, (item) =>
      hasItemChanged(item, originalById.get(item.id)),
    );
    const changedItems = currentItems.filter((_, index) => changedFlags[index]);

    if (changedItems.length === 0) {
      return true;
    }

    if (options?.silent) {
      setAutoSaveStatus('saving');
    } else {
      setSubmittingAction('save');
      setSaveProgress({ current: 0, total: changedItems.length });
    }

    try {
      const changedPayload = await processInChunks(changedItems, (item) => {
        const cleanPhysicalStock =
          item.physical_stock === '' || isNaN(Number(item.physical_stock))
            ? 0
            : Number(item.physical_stock);

        return {
          id: item.id,
          physical_stock: cleanPhysicalStock,
          reason: item.reason || null,
          note: item.note || null,
        };
      });

      const SAVE_BATCH_SIZE = 200;
      if (changedPayload.length <= SAVE_BATCH_SIZE) {
        const bulkRes = await stockOpnameApi.bulkUpdateItems(opnameId, changedPayload);
        if (bulkRes.error) {
          throw bulkRes.error;
        }
        if (!options?.silent) {
          setSaveProgress({ current: changedPayload.length, total: changedPayload.length });
        }
      } else {
        for (let start = 0; start < changedPayload.length; start += SAVE_BATCH_SIZE) {
          const batch = changedPayload.slice(start, start + SAVE_BATCH_SIZE);
          const bulkRes = await stockOpnameApi.bulkUpdateItems(opnameId, batch);
          if (bulkRes.error) {
            throw bulkRes.error;
          }
          const processedCount = Math.min(start + batch.length, changedPayload.length);
          if (!options?.silent) {
            setSaveProgress({ current: processedCount, total: changedPayload.length });
          }
          if (processedCount < changedPayload.length) {
            await yieldToMain();
          }
        }
      }

      const savedById = new Map(changedPayload.map((p) => [p.id, p]));
      const nextOriginalItems = currentOriginals.map((orig) => {
        const saved = savedById.get(orig.id);
        if (!saved) return orig;
        return {
          ...orig,
          physical_stock: saved.physical_stock,
          difference: saved.physical_stock - orig.system_stock,
          reason: saved.reason ?? null,
          note: saved.note ?? null,
        };
      });

      const nextOriginalById = new Map(nextOriginalItems.map((orig) => [orig.id, orig]));
      const latestItems = itemsRef.current.map((item) => {
        const saved = savedById.get(item.id);
        if (!options?.silent && saved && item.physical_stock === '') {
          return {
            ...item,
            physical_stock: saved.physical_stock,
            difference: saved.physical_stock - item.system_stock,
          };
        }
        return item;
      });

      if (!options?.silent) {
        setItems(latestItems);
      }

      const stillHasChanges = latestItems.some((it) =>
        hasItemChanged(it, nextOriginalById.get(it.id)),
      );

      setOriginalItems(nextOriginalItems);
      setHasChanges(stillHasChanges);
      if (!stillHasChanges) {
        clearOpnameDraft(opnameId);
      }
      setAutoSaveStatus(stillHasChanges ? 'idle' : 'saved');

      if (!options?.silent) {
        setIsMobileSheetOpen(false);
        addToast({ type: 'success', message: 'Perubahan berhasil disimpan' });
        setTimeout(() => setSaveProgress({ current: 0, total: 0 }), 500);
      }
      return true;
    } catch (error) {
      setAutoSaveStatus('error');
      if (!options?.silent) {
        addToast({ type: 'error', message: 'Gagal menyimpan perubahan' });
        setTimeout(() => setSaveProgress({ current: 0, total: 0 }), 500);
      }
      return false;
    } finally {
      if (!options?.silent) {
        setSubmittingAction(null);
      }
    }
  };

  useEffect(() => {
    if (!isHydratedRef.current || loading || !opname || opname.status !== 'draft') {
      return;
    }
    if (!hasChanges || saving) {
      return;
    }
    if (items.some((item) => item.physical_stock === '')) {
      return;
    }

    const timer = setTimeout(() => {
      void runWithLock(() => performSaveChanges({ silent: true }));
    }, 1500);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, originalItems, hasChanges, opname, loading, saving]);

  const saveChanges = () => runWithLock(() => performSaveChanges());

  const discardChanges = () => {
    setItems(structuredClone(originalItems));
    setHasChanges(false);
    setSelectedIds(new Set());
    setIsMobileSelectionMode(false);
    setShowConfirmDiscard(false);
    setIsMobileSheetOpen(false);
    setAutoSaveStatus('idle');
    clearOpnameDraft(opnameId);
    addToast({ type: 'info', message: 'Perubahan dibatalkan' });
  };

  // Manual search logic was replaced by SharedBarcodeSearch

  const focusItemPhysicalInput = (itemId: string) => {
    setTimeout(() => {
      const mobileInput = document.getElementById(`input-phys-qty-${itemId}`);
      const deskInput = document.getElementById(`input-phys-qty-desk-${itemId}`);
      const inputToFocus = deskInput && window.innerWidth >= 1024 ? deskInput : mobileInput;

      if (inputToFocus) {
        inputToFocus.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        inputToFocus.focus();
        (inputToFocus as HTMLInputElement).select();
      }
    }, 100);
  };

  const addItemToOpname = async (
    inventory: import('@/types/inventory').InventoryItem,
    meta?: { source: 'manual' | 'camera'; mode?: ScannerMode },
  ): Promise<ScanResultFeedback | void> => {
    // The search component handles resetting its own state internally
    if (addingInventoryIdsRef.current.has(inventory.id)) {
      return;
    }
    addingInventoryIdsRef.current.add(inventory.id);

    try {
      const result = await stockOpnameApi.addItem(opnameId, inventory.id, {
        gudangId: opname ? (opname.gudang_id ?? null) : undefined,
        inventory: {
          id: inventory.id,
          nama_barang: inventory.nama_barang,
          stok: inventory.stok,
          kode_barcode: inventory.kode_barcode,
          unit: inventory.unit,
        },
      });
      if (!result.error && result.data) {
        const newItem = result.data as StockOpnameItem;
        setItems((prev) => (prev.some((i) => i.id === newItem.id) ? prev : [newItem, ...prev]));
        setOriginalItems((prev) =>
          prev.some((i) => i.id === newItem.id) ? prev : [newItem, ...prev],
        );
        setSearchFilter('');

        // Auto focus ke input kuantitas barang yang baru ditambahkan (lewati saat scan kamera beruntun)
        if (!(meta?.source === 'camera' && meta.mode === 'continuous')) {
          focusItemPhysicalInput(newItem.id);
        }

        if (result.alreadyExists) {
          const duplicateMsg = `${inventory.nama_barang} sudah ada di daftar opname`;
          addToast({ type: 'info', message: duplicateMsg });
          return {
            status: 'duplicate',
            message: duplicateMsg,
          };
        }

        const successMsg = `${inventory.nama_barang} ditambahkan`;
        addToast({ type: 'success', message: successMsg });
        return {
          status: 'success',
          message: successMsg,
        };
      } else {
        const errMsg = result.error?.message || 'Gagal menambahkan barang';
        addToast({ type: 'error', message: errMsg });
        return {
          status: 'error',
          message: errMsg,
        };
      }
    } finally {
      addingInventoryIdsRef.current.delete(inventory.id);
    }
  };

  const focusSearchInput = useCallback(() => {
    setSelectedRowIndex(null);
    addSearchRef.current?.focus();
  }, []);

  const executeRemoveItem = useCallback(
    async (
      targetItem: UIStockOpnameItem,
      options?: { fromKeyboard?: boolean; deletedIndex?: number },
    ) => {
      if (deletingItemRef.current) return;
      deletingItemRef.current = true;
      const itemId = targetItem.id;
      const itemName = targetItem.inventory?.nama_barang || targetItem.inventory_id;

      setDeletingItem(true);
      try {
        const res = await stockOpnameApi.deleteItem(itemId);
        if (res?.error) {
          addToast({
            type: 'error',
            message: res.error.message || 'Gagal menghapus barang dari daftar opname',
          });
          return;
        }

        const nextItems = itemsRef.current.filter((i) => i.id !== itemId);
        const nextOriginalItems = originalItemsRef.current.filter((i) => i.id !== itemId);
        const originalById = new Map(nextOriginalItems.map((orig) => [orig.id, orig]));

        setItems(nextItems);
        setOriginalItems(nextOriginalItems);
        setHasChanges(nextItems.some((it) => hasItemChanged(it, originalById.get(it.id))));
        setSelectedIds((prev) => {
          if (!prev.has(itemId)) return prev;
          const next = new Set(prev);
          next.delete(itemId);
          return next;
        });

        if (options?.fromKeyboard) {
          const remainingFiltered = nextItems.filter((it) => {
            if (!searchFilter) return true;
            const search = searchFilter.toLowerCase();
            return (
              it.inventory?.nama_barang?.toLowerCase().includes(search) ||
              it.inventory?.kode_barcode?.toLowerCase().includes(search)
            );
          });

          if (remainingFiltered.length === 0) {
            setSelectedRowIndex(null);
            addSearchRef.current?.focus();
          } else {
            const nextIdx = Math.min(options.deletedIndex ?? 0, remainingFiltered.length - 1);
            const nextTarget = remainingFiltered[nextIdx];
            setSelectedRowIndex(nextIdx);
            requestAnimationFrame(() => {
              const nextEl = document.getElementById(
                `input-phys-qty-desk-${nextTarget.id}`,
              ) as HTMLInputElement | null;
              if (nextEl) {
                nextEl.scrollIntoView?.({ block: 'nearest' });
                nextEl.focus();
                nextEl.select?.();
              }
            });
          }
        } else {
          setItemToDelete(null);
        }

        addToast({
          type: 'success',
          message: `${itemName} dihapus dari daftar opname`,
        });
      } finally {
        deletingItemRef.current = false;
        setDeletingItem(false);
      }
    },
    [searchFilter],
  );

  const confirmRemoveItem = async () => {
    if (!itemToDelete) return;
    await executeRemoveItem(itemToDelete);
  };

  const handleSubmit = async () => {
    await runWithLock(async () => {
      if (hasChanges) {
        const saved = await performSaveChanges();
        if (!saved) return;
      }

      setSubmittingAction('submit');
      try {
        const result = await stockOpnameApi.submitForApproval(opnameId);
        if (result.error) {
          addToast({ type: 'error', message: result.error.message });
        } else {
          setIsMobileSheetOpen(false);
          clearOpnameDraft(opnameId);
          addToast({ type: 'success', message: 'Stock Opname berhasil dikirim untuk approval' });
          fetchData({ discardDraft: true });
        }
      } finally {
        setSubmittingAction(null);
      }
    });
  };

  const handleApprove = async () => {
    const ok = await confirm({
      title: 'Setujui Stock Opname?',
      message:
        'Stok gudang akan disesuaikan secara permanen sesuai hasil opname ini. Tindakan ini tidak dapat dibatalkan.',
      confirmLabel: 'Ya, Setujui & Sesuaikan',
      onConfirm: async () => {
        await runWithLock(async () => {
          setProcessing(true);
          try {
            const result = await stockOpnameApi.approve(opnameId);
            if (result.error) {
              addToast({
                type: 'error',
                message: `Gagal menyetujui dan menyesuaikan stok: ${result.error.message}`,
              });
            } else {
              setIsMobileSheetOpen(false);
              addToast({
                type: 'success',
                message: 'Stock Opname berhasil disetujui dan stok telah disesuaikan',
              });
              fetchData();
            }
          } finally {
            setProcessing(false);
          }
        });
      },
    });
    if (!ok) return;
  };

  const handleReject = async () => {
    if (!rejectNote.trim()) {
      addToast({ type: 'error', message: 'Mohon masukkan alasan penolakan' });
      return;
    }
    await runWithLock(async () => {
      const result = await stockOpnameApi.reject(opnameId, rejectNote);
      if (result.error) {
        addToast({ type: 'error', message: result.error.message });
      } else {
        setShowRejectModal(false);
        fetchData();
      }
    });
  };

  const isDraft = opname?.status === 'draft';
  const isPending = opname?.status === 'pending';
  const isEditable = isDraft;

  const filteredItems = useMemo(() => {
    if (!searchFilter) return items;
    const search = searchFilter.toLowerCase();
    return items.filter(
      (item) =>
        item.inventory?.nama_barang?.toLowerCase().includes(search) ||
        item.inventory?.kode_barcode?.toLowerCase().includes(search),
    );
  }, [items, searchFilter]);

  useEffect(() => {
    setSelectedRowIndex(null);
  }, [searchFilter, activeTab, isEditable]);

  useEffect(() => {
    if (selectedRowIndex !== null && selectedRowIndex >= filteredItems.length) {
      setSelectedRowIndex(filteredItems.length > 0 ? filteredItems.length - 1 : null);
    }
  }, [selectedRowIndex, filteredItems.length]);

  const isAnyModalOpen =
    showConfirmDiscard ||
    showConfirmRefresh ||
    showConfirmBulkDelete ||
    Boolean(itemToDelete) ||
    showRejectModal ||
    isMobileSheetOpen ||
    isConfirmOpen;

  const keyboardEnabled = !loading && isEditable && activeTab === 'items' && !isAnyModalOpen;

  const handleClearSearchFilter = useCallback(() => setSearchFilter(''), []);
  const handleRequestDiscard = useCallback(() => setShowConfirmDiscard(true), []);
  const handleKeyboardInfoToast = useCallback((message: string) => {
    toast.info(message);
  }, []);
  const handleDirectDeleteByKeyboard = useCallback(
    (itemId: string, index: number) => {
      const target = filteredItems[index];
      if (!target || target.id !== itemId) return;
      setItemToDelete(target);
    },
    [filteredItems],
  );

  const { handleCellKeyDown } = useStockOpnameKeyboard({
    filteredItems,
    selectedIndex: selectedRowIndex,
    setSelectedIndex: setSelectedRowIndex,
    hasChanges,
    saving,
    deleting: deletingItem,
    enabled: keyboardEnabled,
    searchFilter,
    focusSearchInput,
    onClearSearchFilter: handleClearSearchFilter,
    onRequestDiscard: handleRequestDiscard,
    onSaveChanges: saveChanges,
    onSubmit: handleSubmit,
    onDirectDeleteItem: handleDirectDeleteByKeyboard,
    onInfoToast: handleKeyboardInfoToast,
  });

  const selectedVisibleCount = useMemo(
    () => filteredItems.filter((i) => selectedIds.has(i.id)).length,
    [filteredItems, selectedIds],
  );
  const allVisibleSelected =
    filteredItems.length > 0 && selectedVisibleCount === filteredItems.length;
  const someVisibleSelected =
    selectedVisibleCount > 0 && selectedVisibleCount < filteredItems.length;

  useEffect(() => {
    if (selectAllDesktopRef.current) {
      selectAllDesktopRef.current.indeterminate = someVisibleSelected;
    }
    if (selectAllMobileRef.current) {
      selectAllMobileRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const eligibleReasonCount = useMemo(
    () => items.filter((i) => selectedIds.has(i.id) && i.difference !== 0).length,
    [items, selectedIds],
  );

  const toggleSelectItem = (itemId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredItems.map((i) => i.id);
    if (visibleIds.length === 0) return;

    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const positiveDiffTotal = useMemo(
    () => items.filter((i) => i.difference > 0).reduce((sum, i) => sum + i.difference, 0),
    [items],
  );
  const negativeDiffTotal = useMemo(
    () => items.filter((i) => i.difference < 0).reduce((sum, i) => sum + i.difference, 0),
    [items],
  );

  const toggleNoteExpanded = (itemId: string) => {
    setExpandedNoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setIsMobileSelectionMode(false);
  };

  const handleBulkApplyReason = (reason: string) => {
    if (!isEditable || !reason || selectedIds.size === 0) return;

    const selectedItems = items.filter((i) => selectedIds.has(i.id));
    const appliedCount = selectedItems.filter((i) => i.difference !== 0).length;
    const skippedCount = selectedItems.length - appliedCount;

    if (appliedCount === 0) {
      addToast({ type: 'info', message: 'Tidak ada item terpilih yang memiliki selisih' });
      clearSelection();
      return;
    }

    setAutoSaveStatus('idle');
    setItems((prev) => {
      const nextItems = prev.map((item) => {
        if (!selectedIds.has(item.id) || item.difference === 0) return item;
        return { ...item, reason };
      });
      const originalById = new Map(originalItems.map((orig) => [orig.id, orig]));
      setHasChanges(nextItems.some((it) => hasItemChanged(it, originalById.get(it.id))));
      return nextItems;
    });

    clearSelection();

    if (skippedCount > 0) {
      addToast({
        type: 'success',
        message: `Alasan diterapkan ke ${appliedCount} barang (${skippedCount} barang tanpa selisih dilewati)`,
      });
    } else {
      addToast({
        type: 'success',
        message: `Alasan diterapkan ke ${appliedCount} barang`,
      });
    }
  };

  const confirmBulkDelete = async () => {
    const idsToDelete = Array.from(selectedIds);
    if (idsToDelete.length === 0) {
      setShowConfirmBulkDelete(false);
      return;
    }

    setBulkDeleting(true);
    try {
      const res = await stockOpnameApi.bulkDeleteItems(opnameId, idsToDelete);
      if (res.error) {
        addToast({
          type: 'error',
          message: res.error.message || 'Gagal menghapus barang terpilih',
        });
        return;
      }

      const deletedSet = new Set(idsToDelete);
      const nextItems = items.filter((i) => !deletedSet.has(i.id));
      const nextOriginalItems = originalItems.filter((i) => !deletedSet.has(i.id));
      const originalById = new Map(nextOriginalItems.map((orig) => [orig.id, orig]));

      setItems(nextItems);
      setOriginalItems(nextOriginalItems);
      setHasChanges(nextItems.some((it) => hasItemChanged(it, originalById.get(it.id))));
      setSelectedIds(new Set());
      setIsMobileSelectionMode(false);
      setShowConfirmBulkDelete(false);
      addToast({
        type: 'success',
        message: `${idsToDelete.length} barang berhasil dihapus dari daftar opname`,
      });
    } finally {
      setBulkDeleting(false);
    }
  };

  if (loading) {
    return (
      <AmbientLayout>
        <div className="py-12 text-center text-neutral-500">Loading...</div>
      </AmbientLayout>
    );
  }

  if (!opname) {
    return (
      <AmbientLayout>
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-4 dark:border-rose-800 dark:bg-rose-900/20">
          <p className="text-rose-700 dark:text-rose-300">
            Gagal memuat data stock opname. Pastikan Anda memiliki akses yang tepat.
          </p>
        </div>
        <button
          onClick={() => router.push('/stock-opname')}
          className="flex items-center gap-2 rounded-lg bg-neutral-100 px-4 py-2 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700"
        >
          <IconArrowLeft size={18} />
          Kembali ke Daftar
        </button>
      </AmbientLayout>
    );
  }

  return (
    <AmbientLayout>
      <div className="hidden lg:block">
        <Breadcrumb
          items={[
            { label: 'Inventory', href: '/inventory' },
            { label: 'Stock Opname', href: '/inventory/stock-opname' },
            {
              label: opname?.opname_date ? formatDateWIB(opname.opname_date) : 'Detail',
              isActive: true,
            },
          ]}
          className="mb-4"
        />
      </div>

      <div className="animate-fade-in-up mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-2 lg:justify-start lg:gap-4">
          <div className="flex min-w-0 items-center gap-2.5 lg:gap-4">
            <button
              type="button"
              aria-label="Kembali ke Daftar Stock Opname"
              onClick={() => router.push('/inventory/stock-opname')}
              className="-ml-1.5 rounded-xl p-2 text-neutral-600 transition-all hover:bg-neutral-100 active:scale-95 lg:hidden dark:text-neutral-400 dark:hover:bg-neutral-800"
            >
              <IconArrowLeft className="h-5 w-5" />
            </button>
            <div className="from-brand-600 to-brand-700 shadow-brand hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br lg:flex lg:h-12 lg:w-12">
              <IconSearch className="h-5 w-5 text-white lg:h-6 lg:w-6" stroke={1.5} />
            </div>
            <div className="min-w-0">
              <h1 className="line-clamp-1 text-lg font-extrabold tracking-tight text-neutral-900 sm:text-2xl lg:text-4xl dark:text-white">
                Detail Stock Opname
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs lg:gap-2 lg:text-sm">
                <span className="inline-flex items-center gap-1 rounded-lg bg-brand-50 px-2 py-0.5 font-semibold text-brand-700 lg:gap-1.5 lg:px-2.5 lg:py-1 dark:bg-brand-900/30 dark:text-brand-300">
                  <IconBuildingWarehouse className="h-3.5 w-3.5 lg:h-4 lg:w-4" />
                  {opname?.gudang?.nama || 'Gudang Pusat'} ({opname?.gudang?.kode_gudang || 'GD-PST'})
                </span>
                {opname?.note && (
                  <span className="rounded-lg bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600 lg:px-2.5 lg:py-1 dark:bg-neutral-800 dark:text-neutral-400">
                    {opname.note}
                  </span>
                )}
                <Badge variant={statusBadgeVariant[opname?.status || 'draft']} size="sm">
                  {statusLabels[opname?.status || 'draft']}
                </Badge>
                {isDraft && autoSaveStatus === 'saving' && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                    <IconLoader2 size={12} className="animate-spin" />
                    Menyimpan otomatis...
                  </span>
                )}
                {isDraft && autoSaveStatus === 'saved' && !hasChanges && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                    <IconCheck size={12} />
                    Tersimpan
                  </span>
                )}
                {isDraft && autoSaveStatus === 'error' && hasChanges && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                    Tersimpan lokal
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefreshClick}
            disabled={refreshing || saving || processing}
            aria-label="Muat Ulang"
            className="shrink-0 rounded-xl border border-neutral-200/80 bg-white/80 p-2 text-neutral-600 shadow-xs transition-all hover:bg-neutral-100 active:scale-95 disabled:opacity-50 lg:hidden dark:border-neutral-700/80 dark:bg-neutral-900/80 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            <IconRefresh size={18} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Desktop Action Buttons */}
        <div className="hidden items-center gap-2 lg:flex">
          <Button variant="secondary" onClick={() => router.push('/inventory/stock-opname')}>
            <IconArrowLeft size={20} />
            <span>Kembali</span>
          </Button>
          <Button
            variant="secondary"
            onClick={handleRefreshClick}
            disabled={refreshing || saving || processing}
          >
            <IconRefresh size={20} className={refreshing ? 'animate-spin' : ''} />
            <span>{refreshing ? 'Memuat...' : 'Muat Ulang'}</span>
          </Button>

          {isDraft && (
            <>
              {hasChanges && (
                <div className="group relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-2 -right-1 z-10 hidden -translate-y-1/2 transform rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-bold text-neutral-600 group-hover:block sm:block dark:bg-neutral-700 dark:text-neutral-300"
                  >
                    F6
                  </span>
                  <Button
                    variant="secondary"
                    onClick={() => setShowConfirmDiscard(true)}
                    disabled={saving}
                    aria-keyshortcuts="F6"
                  >
                    <IconRefresh size={20} />
                    <span>Batal</span>
                  </Button>
                </div>
              )}
              {hasChanges && (
                <div className="group relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-2 -right-1 z-10 hidden -translate-y-1/2 transform rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-bold text-neutral-600 group-hover:block sm:block dark:bg-neutral-700 dark:text-neutral-300"
                  >
                    F8
                  </span>
                  <Button onClick={saveChanges} disabled={saving} aria-keyshortcuts="F8">
                    {submittingAction === 'save' ? (
                      <IconLoader2 size={20} className="animate-spin" />
                    ) : (
                      <IconDeviceFloppy size={20} />
                    )}
                    <span>
                      {submittingAction === 'save' && saveProgress.total > 0
                        ? `Menyimpan (${saveProgress.current}/${saveProgress.total})...`
                        : submittingAction === 'save'
                          ? 'Menyimpan...'
                          : 'Simpan'}
                    </span>
                  </Button>
                </div>
              )}
              <div className="group relative">
                <span
                  aria-hidden="true"
                  className="bg-brand-200 dark:bg-brand-900 text-brand-700 dark:text-brand-300 pointer-events-none absolute -top-2 -right-1 z-10 hidden -translate-y-1/2 transform rounded px-1.5 py-0.5 text-[10px] font-bold group-hover:block sm:block"
                >
                  F9
                </span>
                <Button
                  onClick={handleSubmit}
                  disabled={saving}
                  className="shadow-brand"
                  aria-keyshortcuts="F9"
                >
                  <IconSend size={20} />
                  <span>{submittingAction === 'submit' ? 'Mengirim...' : 'Submit'}</span>
                </Button>
              </div>
            </>
          )}
          {isPending && (
            <RoleGuard roles={['admin', 'kepala_cabang']}>
              <Button variant="danger" onClick={() => setShowRejectModal(true)} disabled={saving}>
                <IconX size={20} />
                <span>Tolak</span>
              </Button>
              <Button
                variant="primary"
                className="shadow-brand"
                onClick={handleApprove}
                disabled={saving || processing}
              >
                {processing ? (
                  <IconLoader2 size={20} className="animate-spin" />
                ) : (
                  <IconCheck size={20} />
                )}
                <span>{processing ? 'Memproses...' : 'Setujui'}</span>
              </Button>
            </RoleGuard>
          )}
        </div>
      </div>

      {/* Desktop Summary Cards */}
      <div className="mb-6 hidden w-full gap-4 lg:grid lg:grid-cols-4">
        <div className="lg:shadow-elevated flex flex-col justify-center rounded-2xl border border-white/40 bg-white/70 p-4 text-left backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60">
          <div className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
            Total Item
          </div>
          <div className="mt-1 text-2xl font-bold text-neutral-900 dark:text-white">
            {items.length}
          </div>
        </div>
        <div className="lg:shadow-elevated flex flex-col justify-center rounded-2xl border border-white/40 bg-white/70 p-4 text-left backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60">
          <div className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
            Selisih Positif
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            +{positiveDiffTotal}
          </div>
        </div>
        <div className="lg:shadow-elevated flex flex-col justify-center rounded-2xl border border-white/40 bg-white/70 p-4 text-left backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60">
          <div className="text-sm font-medium text-rose-600 dark:text-rose-400">
            Selisih Negatif
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {negativeDiffTotal}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('uncounted')}
          className="lg:shadow-elevated flex flex-col justify-center rounded-2xl border border-white/40 bg-white/70 p-4 text-left backdrop-blur-xl transition-colors hover:bg-white/90 dark:border-white/10 dark:bg-neutral-900/60"
        >
          <div className="text-sm font-medium text-amber-700 dark:text-amber-400">
            Belum Diopname
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-700 dark:text-amber-400">
            {coverageSummary ? coverageSummary.uncounted_count : '-'}
          </div>
          {coverageSummary && (
            <div className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              {coverageSummary.counted_count}/{coverageSummary.total_eligible} terhitung
            </div>
          )}
        </button>
      </div>

      {/* Mobile Mini Bar (CheckoutPanel pattern) */}
      <div className="fixed right-0 bottom-0 left-0 z-40 rounded-t-3xl border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_40px_rgba(0,0,0,0.1)] lg:hidden dark:border-neutral-800 dark:bg-neutral-900 dark:shadow-[0_-10px_40px_rgba(0,0,0,0.3)]">
        <button
          type="button"
          onClick={() => setIsMobileSheetOpen(true)}
          aria-label="Buka ringkasan dan aksi stock opname"
          className="flex h-[4.5rem] w-full items-center justify-between rounded-t-3xl px-4 text-left transition-colors hover:bg-neutral-50 active:bg-neutral-100 dark:hover:bg-neutral-800/50 dark:active:bg-neutral-800"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div className="bg-brand-50 dark:bg-brand-900/30 relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
              <IconClipboardCheck className="text-brand-600 dark:text-brand-400" size={20} />
              {isDraft && hasChanges && (
                <span
                  aria-label="Ada perubahan belum disimpan"
                  className="bg-brand-500 absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-neutral-900"
                />
              )}
            </div>
            <div className="min-w-0">
              <p className="mb-0.5 truncate text-[11px] leading-tight font-medium text-neutral-500 dark:text-neutral-400">
                {isDraft && autoSaveStatus === 'saving'
                  ? 'Menyimpan otomatis...'
                  : isDraft && autoSaveStatus === 'error' && hasChanges
                    ? 'Tersimpan lokal (belum tersinkron)'
                    : isDraft && hasChanges
                      ? 'Perubahan belum disimpan'
                      : isDraft && autoSaveStatus === 'saved'
                        ? coverageSummary
                          ? `Tersimpan • ${coverageSummary.counted_count}/${coverageSummary.total_eligible} terhitung`
                          : 'Semua perubahan tersimpan'
                        : coverageSummary
                          ? `${coverageSummary.counted_count}/${coverageSummary.total_eligible} terhitung`
                          : statusLabels[opname?.status || 'draft']}
              </p>
              <div className="flex items-center gap-2">
                <span className="text-base leading-tight font-black text-neutral-900 tabular-nums dark:text-white">
                  {items.length} Barang
                </span>
                {(positiveDiffTotal > 0 || negativeDiffTotal < 0) && (
                  <span className="flex items-center gap-1 text-xs font-bold tabular-nums">
                    {positiveDiffTotal > 0 && (
                      <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                        +{positiveDiffTotal}
                      </span>
                    )}
                    {negativeDiffTotal < 0 && (
                      <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400">
                        {negativeDiffTotal}
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="text-brand-600 dark:text-brand-400 flex shrink-0 items-center gap-1 pl-2 text-sm font-bold">
            <span>{isDraft ? 'Proses' : isPending ? 'Tinjau' : 'Ringkasan'}</span>
            <IconArrowRight size={18} />
          </div>
        </button>
      </div>

      <div className="mb-4">
        <Tabs
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as 'items' | 'uncounted')}
          items={[
            { id: 'items', label: `Daftar Opname (${items.length})` },
            {
              id: 'uncounted',
              label: coverageSummary
                ? `Belum Diopname (${coverageSummary.uncounted_count})`
                : 'Belum Diopname',
            },
          ]}
        />
      </div>

      {activeTab === 'uncounted' ? (
        <div className="mb-6">
          <UncountedOpnamePanel
            mode="session"
            opnameId={opnameId}
            gudangId={opname?.gudang_id || undefined}
            opnameDate={opname?.opname_date}
            isDraft={isDraft}
            onItemsAdded={() => fetchData({ silent: true })}
            onSummaryChange={setCoverageSummary}
          />
        </div>
      ) : (
        <>
      {isDraft && (
        <div className="sticky top-2 z-30 mb-4 flex flex-col gap-3 rounded-2xl border border-neutral-200/70 bg-white/85 p-2 shadow-sm backdrop-blur-xl lg:top-[72px] lg:z-40 lg:mb-6 lg:flex-row lg:gap-4 lg:border-white/40 lg:bg-white/70 dark:border-neutral-800/80 dark:bg-neutral-900/80 lg:dark:border-white/10 lg:dark:bg-neutral-900/60">
          <div
            data-opname-search
            onFocusCapture={() => setSelectedRowIndex(null)}
            className="relative max-w-xl flex-1"
          >
            <SharedBarcodeSearch
              ref={addSearchRef}
              onItemSelected={addItemToOpname}
              allowCreateNew={false}
              filterPredicate={(inventoryItem: import('@/types/inventory').InventoryItem) => !items.map((i) => i.inventory_id).includes(inventoryItem.id)}
              disabled={saving}
              placeholder="Scan barcode atau cari barang..."
              icon="barcode"
              mobileCameraScan={{
                enabled: true,
                defaultMode: 'single',
                allowModeToggle: true,
                title: 'Scan QR Stock Opname',
                subtitle: 'Arahkan kamera ke QR Code barang',
                duplicateMessage: 'Barang sudah ada di daftar opname',
              }}
            />
          </div>

          <div className="hidden w-full gap-2 lg:mt-0 lg:ml-auto lg:flex lg:w-auto">
            {items.length > 0 && (
              <div data-opname-filter className="relative max-w-md flex-1">
                <div className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400">
                  <IconSearch size={18} />
                </div>
                <input
                  type="text"
                  placeholder="Cari di dalam daftar..."
                  value={searchFilter}
                  onFocus={() => setSelectedRowIndex(null)}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="focus:ring-brand-500 w-full rounded-lg border border-neutral-200 bg-white py-2 pr-4 pl-10 focus:ring-2 focus:outline-none focus:ring-inset dark:border-neutral-700 dark:bg-neutral-900"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {isEditable && items.length > 0 && (
        <StockOpnameBulkActionBar
          selectedCount={selectedIds.size}
          eligibleReasonCount={eligibleReasonCount}
          reasonOptions={reasonOptions}
          disabled={saving}
          deleting={bulkDeleting}
          onApplyReason={handleBulkApplyReason}
          onRequestDelete={() => setShowConfirmBulkDelete(true)}
          onClearSelection={clearSelection}
        />
      )}

      <div className="mb-6">
        {items.length === 0 ? (
          <div
            className="shadow-elevated animate-fade-in-up flex flex-col items-center justify-center rounded-3xl border border-white/40 bg-white/70 px-4 py-20 text-center backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60"
            style={{ animationDelay: '100ms' }}
          >
            <div className="bg-brand-50 dark:bg-brand-900/20 text-brand-500 dark:text-brand-400 mb-6 flex h-20 w-20 items-center justify-center rounded-full">
              <IconBox size={40} stroke={1.5} />
            </div>
            <h3 className="mb-2 text-lg font-bold text-neutral-900 dark:text-white">
              Belum ada barang
            </h3>
            <p className="mb-8 max-w-sm text-sm text-neutral-500 dark:text-neutral-400">
              Scan barcode atau cari nama barang untuk mulai melakukan perhitungan stok fisik.
            </p>
            {isDraft && (
              <>
                <Button
                  onClick={() => {
                    if (addSearchRef.current?.openCameraScanner) {
                      addSearchRef.current.openCameraScanner();
                    } else {
                      addSearchRef.current?.focus();
                    }
                  }}
                  className="shadow-brand h-12 rounded-xl px-6"
                >
                  <IconBarcode size={20} className="mr-2" />
                  Mulai Scan Barang
                </Button>
                <p className="mt-6 hidden rounded-xl border border-neutral-200/50 bg-neutral-100/80 px-4 py-2.5 text-xs text-neutral-400 sm:text-sm lg:block dark:border-neutral-800/50 dark:bg-neutral-900/80">
                  <span className="font-semibold text-neutral-500 dark:text-neutral-300">
                    Shortcut:
                  </span>{' '}
                  Tekan <kbd className="font-mono font-semibold">/</kbd> (Scan/Cari),{' '}
                  <kbd className="font-mono font-semibold">F2</kbd> (Stok Fisik),{' '}
                  <kbd className="font-mono font-semibold">F3</kbd> (Alasan),{' '}
                  <kbd className="font-mono font-semibold">F4</kbd> (Catatan),{' '}
                  <kbd className="font-mono font-semibold">F8</kbd> (Simpan),{' '}
                  <kbd className="font-mono font-semibold">F9</kbd> (Submit).
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="block space-y-3 lg:hidden">
              {items.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    {isEditable && isMobileSelectionMode ? (
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                        <input
                          ref={selectAllMobileRef}
                          type="checkbox"
                          aria-label="Pilih semua barang"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                          className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
                        />
                        <span>Pilih Semua ({filteredItems.length})</span>
                      </label>
                    ) : (
                      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                        {filteredItems.length === items.length
                          ? `${items.length} barang`
                          : `${filteredItems.length} dari ${items.length} barang`}
                      </span>
                    )}

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Cari di dalam daftar"
                        aria-expanded={showMobileInListSearch || searchFilter !== ''}
                        onClick={() => {
                          if (showMobileInListSearch && searchFilter === '') {
                            setShowMobileInListSearch(false);
                          } else {
                            setShowMobileInListSearch((prev) => !prev);
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          showMobileInListSearch || searchFilter
                            ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-300'
                            : 'border-neutral-200 bg-white/80 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900/80 dark:text-neutral-300'
                        }`}
                      >
                        <IconSearch size={14} />
                        <span>Cari</span>
                      </button>

                      {isEditable && filteredItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isMobileSelectionMode) {
                              clearSelection();
                            } else {
                              setIsMobileSelectionMode(true);
                            }
                          }}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                            isMobileSelectionMode
                              ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-300'
                              : 'border-neutral-200 bg-white/80 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900/80 dark:text-neutral-300'
                          }`}
                        >
                          {isMobileSelectionMode ? 'Selesai' : 'Pilih'}
                        </button>
                      )}
                    </div>
                  </div>

                  {(showMobileInListSearch || searchFilter !== '') && (
                    <div className="relative">
                      <div className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400">
                        <IconSearch size={16} />
                      </div>
                      <input
                        type="text"
                        placeholder="Cari di dalam daftar..."
                        value={searchFilter}
                        onChange={(e) => setSearchFilter(e.target.value)}
                        className="focus:ring-brand-500 w-full rounded-xl border border-neutral-200 bg-white py-2 pr-8 pl-9 text-sm focus:ring-2 focus:outline-none focus:ring-inset dark:border-neutral-700 dark:bg-neutral-900"
                      />
                      {searchFilter && (
                        <button
                          type="button"
                          aria-label="Hapus pencarian daftar"
                          onClick={() => setSearchFilter('')}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                        >
                          <IconX size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {filteredItems.map((item, index) => {
                const isSelected = selectedIds.has(item.id);
                const hasReasonOrNote = Boolean(item.reason || item.note);
                const isNoteExpanded = expandedNoteIds.has(item.id) || hasReasonOrNote;
                const reasonLabel = item.reason
                  ? reasonOptions.find((opt) => opt.value === item.reason)?.label || item.reason
                  : null;
                return (
                  <div
                    key={item.id}
                    className={`relative rounded-2xl border border-neutral-200/60 bg-white/70 p-3.5 shadow-sm backdrop-blur-md transition-colors dark:border-neutral-800/60 dark:bg-neutral-900/60 ${
                      index >= 12
                        ? '[content-visibility:auto] [contain-intrinsic-block-size:auto_12rem] '
                        : ''
                    }${isSelected ? 'ring-brand-400/70 bg-brand-50/30 dark:bg-brand-950/20 ring-1' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        {isEditable && isMobileSelectionMode && (
                          <input
                            type="checkbox"
                            aria-label={`Pilih ${item.inventory?.nama_barang || item.inventory_id}`}
                            checked={isSelected}
                            onChange={() => toggleSelectItem(item.id)}
                            className="text-brand-600 focus:ring-brand-500 mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="leading-snug font-bold text-neutral-900 dark:text-neutral-100">
                            {item.inventory?.nama_barang || item.inventory_id}
                          </div>
                          {item.inventory?.kode_barcode && (
                            <div className="mt-0.5 font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                              {item.inventory.kode_barcode}
                            </div>
                          )}
                        </div>
                      </div>
                      {isEditable && (
                        <button
                          type="button"
                          aria-label={`Hapus ${item.inventory?.nama_barang || item.inventory_id}`}
                          onClick={() => setItemToDelete(item)}
                          className="shrink-0 rounded-lg p-1.5 text-rose-500 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-900/20"
                        >
                          <IconTrash size={16} />
                        </button>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-[1fr_auto] items-stretch gap-2.5">
                      <div className="flex items-center justify-between rounded-xl border border-neutral-200/60 bg-neutral-50/80 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-800/50">
                        <div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            Stok Sistem
                          </div>
                          <div className="font-mono text-base font-semibold text-neutral-900 dark:text-neutral-100">
                            {item.system_stock}
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold ${
                            item.difference > 0
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                              : item.difference < 0
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400'
                                : 'bg-neutral-200/70 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300'
                          }`}
                        >
                          {item.difference > 0 ? `+${item.difference}` : item.difference}
                        </span>
                      </div>

                      <div className="border-brand-200/70 bg-brand-50/70 dark:border-brand-900/40 dark:bg-brand-950/20 flex flex-col justify-center rounded-xl border px-2.5 py-1.5">
                        <span className="text-brand-600 dark:text-brand-400 mb-1 text-[11px] font-medium">
                          Stok Fisik
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isEditable && (
                            <button
                              type="button"
                              aria-label={`Kurangi stok fisik ${item.inventory?.nama_barang || item.inventory_id}`}
                              onClick={() =>
                                updateItem(
                                  item.id,
                                  'physical_stock',
                                  Math.max(0, (Number(item.physical_stock) || 0) - 1),
                                )
                              }
                              className="border-brand-200 dark:border-brand-800 text-brand-600 dark:text-brand-400 active:bg-brand-100 dark:active:bg-brand-900/40 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-white shadow-2xs dark:bg-neutral-800"
                            >
                              <IconMinus size={15} />
                            </button>
                          )}
                          <input
                            id={`input-phys-qty-${item.id}`}
                            type="number"
                            min={0}
                            value={item.physical_stock ?? ''}
                            onFocus={(e) => e.target.select()}
                            onKeyDown={(e) => {
                              if (['e', 'E', '+', '-'].includes(e.key)) {
                                e.preventDefault();
                              }
                            }}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '') {
                                updateItem(item.id, 'physical_stock', '');
                                return;
                              }
                              const parsed = parseInt(val, 10);
                              const num = isNaN(parsed) ? 0 : Math.max(0, parsed);
                              updateItem(item.id, 'physical_stock', num);
                              if (e.target.value !== String(num)) {
                                e.target.value = String(num);
                              }
                            }}
                            onBlur={(e) => {
                              if (
                                item.physical_stock === '' ||
                                item.physical_stock === null ||
                                item.physical_stock === undefined
                              ) {
                                updateItem(item.id, 'physical_stock', 0);
                                e.target.value = '0';
                              } else {
                                const num = Math.max(0, Number(item.physical_stock) || 0);
                                updateItem(item.id, 'physical_stock', num);
                                e.target.value = String(num);
                              }
                            }}
                            disabled={!isEditable}
                            className="text-brand-700 dark:text-brand-300 border-brand-200 dark:border-brand-800 focus:ring-brand-500 focus:border-brand-500 w-14 rounded-lg border bg-white px-1.5 py-1 text-center font-mono text-base font-bold shadow-inner focus:ring-2 focus:outline-none disabled:opacity-70 dark:bg-neutral-900"
                          />
                          {isEditable && (
                            <button
                              type="button"
                              aria-label={`Tambah stok fisik ${item.inventory?.nama_barang || item.inventory_id}`}
                              onClick={() =>
                                updateItem(
                                  item.id,
                                  'physical_stock',
                                  (Number(item.physical_stock) || 0) + 1,
                                )
                              }
                              className="border-brand-200 dark:border-brand-800 text-brand-600 dark:text-brand-400 active:bg-brand-100 dark:active:bg-brand-900/40 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-white shadow-2xs dark:bg-neutral-800"
                            >
                              <IconPlus size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {(item.difference !== 0 || hasReasonOrNote) && (
                      <div className="mt-2.5 border-t border-neutral-100 pt-2 dark:border-neutral-800/70">
                        {!isNoteExpanded ? (
                          isEditable && (
                            <button
                              type="button"
                              onClick={() => toggleNoteExpanded(item.id)}
                              className="flex w-full items-center justify-between text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                            >
                              <span>+ Alasan / Catatan (opsional)</span>
                              <IconChevronDown size={15} />
                            </button>
                          )
                        ) : (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                                {reasonLabel ? `Alasan: ${reasonLabel}` : 'Alasan & Catatan'}
                              </span>
                              {isEditable && !hasReasonOrNote && (
                                <button
                                  type="button"
                                  onClick={() => toggleNoteExpanded(item.id)}
                                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
                                >
                                  <span>Tutup</span>
                                  <IconChevronUp size={14} />
                                </button>
                              )}
                            </div>
                            {item.difference !== 0 && (
                              <div>
                                <label className="mb-1 block text-xs text-neutral-500">
                                  Alasan Selisih
                                </label>
                                <SelectInput
                                  ariaLabel={`Alasan selisih ${item.inventory?.nama_barang || item.inventory_id}`}
                                  value={item.reason || ''}
                                  onChange={(val) => updateItem(item.id, 'reason', val || null)}
                                  options={[
                                    { value: '', label: '-- Pilih Alasan --' },
                                    ...reasonOptions,
                                  ]}
                                  placeholder="-- Pilih Alasan --"
                                  disabled={!isEditable}
                                  searchable={false}
                                  inputSize="sm"
                                />
                              </div>
                            )}
                            <div>
                              <label className="mb-1 block text-xs text-neutral-500">
                                Catatan Tambahan
                              </label>
                              <input
                                type="text"
                                value={item.note || ''}
                                onChange={(e) => updateItem(item.id, 'note', e.target.value)}
                                disabled={!isEditable}
                                className="focus:ring-brand-500 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:ring-2 focus:outline-none focus:ring-inset disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800"
                                placeholder="Opsional..."
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div
              data-opname-table
              className="shadow-elevated animate-fade-in-up hidden overflow-x-auto rounded-3xl border border-white/40 bg-white/70 backdrop-blur-xl lg:block dark:border-white/10 dark:bg-neutral-900/60"
              style={{ animationDelay: '100ms' }}
            >
              <table className="w-full min-w-[600px]">
                <thead>
                  <tr className="border-b border-neutral-200/50 bg-white/50 backdrop-blur-md dark:border-neutral-800/50 dark:bg-neutral-950/50">
                    {isEditable && (
                      <th className="w-10 px-4 py-4 text-left">
                        <input
                          ref={selectAllDesktopRef}
                          type="checkbox"
                          aria-label="Pilih semua barang"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                          className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
                        />
                      </th>
                    )}
                    <th className="px-4 py-4 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Barang
                    </th>
                    <th className="px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Stok Sistem
                    </th>
                    <th className="w-32 px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Stok Fisik
                    </th>
                    <th className="w-24 px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Selisih
                    </th>
                    <th className="w-48 px-4 py-4 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Alasan
                    </th>
                    <th className="w-64 px-4 py-4 text-left text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Catatan
                    </th>
                    {isEditable && (
                      <th className="w-12 px-4 py-4 text-right text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400"></th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {filteredItems.map((item, index) => {
                    const isSelected = selectedIds.has(item.id);
                    const isRowActive = isEditable && selectedRowIndex === index;
                    const itemDisplayName = item.inventory?.nama_barang || item.inventory_id;
                    return (
                      <tr
                        key={item.id}
                        data-opname-row-index={index}
                        className={`${
                          index >= 15
                            ? '[content-visibility:auto] [contain-intrinsic-block-size:auto_3.75rem] '
                            : ''
                        }${
                          isSelected
                            ? 'bg-brand-50/40 dark:bg-brand-950/20'
                            : isRowActive
                              ? 'bg-brand-50/30 ring-brand-200/80 dark:bg-brand-900/20 dark:ring-brand-800/50 ring-1 ring-inset'
                              : ''
                        } transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/30`}
                      >
                        {isEditable && (
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${itemDisplayName}`}
                              checked={isSelected}
                              onChange={() => toggleSelectItem(item.id)}
                              className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                          {itemDisplayName}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-sm text-neutral-600 dark:text-neutral-300">
                          {item.system_stock}
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                          <input
                            id={`input-phys-qty-desk-${item.id}`}
                            aria-label={`Stok fisik ${itemDisplayName}`}
                            type="number"
                            min={0}
                            value={item.physical_stock ?? ''}
                            onFocus={(e) => {
                              setSelectedRowIndex(index);
                              e.target.select();
                            }}
                            onKeyDown={(e) => {
                              if (['e', 'E', '+', '-'].includes(e.key)) {
                                e.preventDefault();
                                return;
                              }
                              handleCellKeyDown(e, index, 'phys');
                            }}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '') {
                                updateItem(item.id, 'physical_stock', '');
                                return;
                              }
                              const parsed = parseInt(val, 10);
                              const num = isNaN(parsed) ? 0 : Math.max(0, parsed);
                              updateItem(item.id, 'physical_stock', num);
                              if (e.target.value !== String(num)) {
                                e.target.value = String(num);
                              }
                            }}
                            onBlur={(e) => {
                              if (
                                item.physical_stock === '' ||
                                item.physical_stock === null ||
                                item.physical_stock === undefined
                              ) {
                                updateItem(item.id, 'physical_stock', 0);
                                e.target.value = '0';
                              } else {
                                const num = Math.max(0, Number(item.physical_stock) || 0);
                                updateItem(item.id, 'physical_stock', num);
                                e.target.value = String(num);
                              }
                            }}
                            disabled={!isEditable}
                            className="focus:ring-brand-500 focus:border-brand-500 w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-right font-mono font-medium shadow-sm focus:ring-2 focus:outline-none focus:ring-inset disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800"
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={`inline-flex rounded px-2 py-0.5 font-mono text-xs font-medium ${item.difference > 0 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : item.difference < 0 ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400' : 'text-neutral-500'}`}
                          >
                            {item.difference > 0 ? '+' : ''}
                            {item.difference}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                          <SelectInput
                            triggerId={`select-reason-desk-${item.id}`}
                            ariaLabel={`Alasan selisih ${itemDisplayName}`}
                            value={item.reason || ''}
                            onChange={(val) => updateItem(item.id, 'reason', val || null)}
                            options={[
                              { value: '', label: 'Pilih Alasan' },
                              ...reasonOptions,
                            ]}
                            placeholder="Pilih Alasan"
                            disabled={!isEditable || item.difference === 0}
                            searchable={false}
                            inputSize="sm"
                            usePortal
                            onFocus={() => setSelectedRowIndex(index)}
                            onTriggerKeyDown={(e, dropdownOpen) => {
                              if (dropdownOpen) return;
                              handleCellKeyDown(e, index, 'reason');
                            }}
                          />
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                          <input
                            id={`input-note-desk-${item.id}`}
                            data-opname-col="note"
                            aria-label={`Catatan ${itemDisplayName}`}
                            type="text"
                            value={item.note || ''}
                            onFocus={(e) => {
                              setSelectedRowIndex(index);
                              e.currentTarget.select();
                            }}
                            onKeyDown={(e) => handleCellKeyDown(e, index, 'note')}
                            onChange={(e) => updateItem(item.id, 'note', e.target.value)}
                            disabled={!isEditable}
                            className="focus:ring-brand-500 w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm shadow-sm focus:ring-2 focus:outline-none focus:ring-inset disabled:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800"
                            placeholder="Catatan"
                          />
                        </td>
                        {isEditable && (
                          <td className="px-4 py-3 text-right text-sm">
                            <button
                              type="button"
                              aria-label={`Hapus ${itemDisplayName}`}
                              onClick={() => setItemToDelete(item)}
                              className="rounded-md p-1.5 text-rose-500 transition-colors hover:bg-rose-100 dark:text-rose-400 dark:hover:bg-rose-900/30"
                            >
                              <IconTrash size={16} />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {isEditable && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200/60 bg-neutral-50/70 px-4 py-2.5 text-xs text-neutral-500 dark:border-neutral-800/60 dark:bg-neutral-900/50 dark:text-neutral-400">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold text-neutral-600 dark:text-neutral-300">
                      Shortcut:
                    </span>
                    <span>
                      <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                        /
                      </kbd>{' '}
                      Cari Barang
                    </span>
                    <span>
                      <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                        F2
                      </kbd>{' '}
                      Stok Fisik
                    </span>
                    <span>
                      <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                        F3
                      </kbd>{' '}
                      Alasan
                    </span>
                    <span>
                      <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                        F4
                      </kbd>{' '}
                      Catatan
                    </span>
                    <span>
                      <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                        ↑↓
                      </kbd>{' '}
                      /{' '}
                      <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                        Tab
                      </kbd>{' '}
                      Pindah Sel
                    </span>
                    <span>
                      <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                        Enter
                      </kbd>{' '}
                      Scan / Buka Alasan
                    </span>
                    <span>
                      <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                        Del
                      </kbd>{' '}
                      Hapus Baris
                    </span>
                    <span>
                      <kbd className="rounded border border-neutral-300/80 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-neutral-700 dark:bg-neutral-800">
                        Esc
                      </kbd>{' '}
                      Keluar
                    </span>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
        </>
      )}

      <div className="pb-24 lg:pb-0" />

      {/* Mobile Bottom Sheet (CheckoutPanel pattern) */}
      <Modal
        isOpen={isMobileSheetOpen}
        onClose={() => setIsMobileSheetOpen(false)}
        isBottomSheetOnMobile
        title={
          isDraft
            ? 'Selesaikan Stock Opname'
            : isPending
              ? 'Tinjau Stock Opname'
              : 'Ringkasan Stock Opname'
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-neutral-200/70 bg-neutral-50/80 p-3 dark:border-neutral-800 dark:bg-neutral-800/50">
              <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                Total Item
              </div>
              <div className="mt-0.5 text-lg font-bold text-neutral-900 tabular-nums dark:text-white">
                {items.length}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsMobileSheetOpen(false);
                setActiveTab('uncounted');
              }}
              className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 text-left transition-colors hover:bg-amber-100/70 dark:border-amber-900/50 dark:bg-amber-950/30"
            >
              <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                Belum Diopname
              </div>
              <div className="mt-0.5 text-lg font-bold text-amber-700 tabular-nums dark:text-amber-400">
                {coverageSummary ? coverageSummary.uncounted_count : '-'}
              </div>
              {coverageSummary && (
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {coverageSummary.counted_count}/{coverageSummary.total_eligible} terhitung
                </div>
              )}
            </button>
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
              <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Selisih Positif
              </div>
              <div className="mt-0.5 text-lg font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                +{positiveDiffTotal}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200/80 bg-rose-50/70 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
              <div className="text-xs font-medium text-rose-700 dark:text-rose-400">
                Selisih Negatif
              </div>
              <div className="mt-0.5 text-lg font-bold text-rose-700 tabular-nums dark:text-rose-400">
                {negativeDiffTotal}
              </div>
            </div>
          </div>

          {isDraft && (
            <div className="flex flex-col gap-2 pt-1">
              {hasChanges && (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setIsMobileSheetOpen(false);
                      setShowConfirmDiscard(true);
                    }}
                    disabled={saving}
                    className="flex-1 whitespace-nowrap"
                  >
                    <IconX size={16} />
                    <span>Batalkan Perubahan</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={saveChanges}
                    disabled={saving}
                    className="flex-1 whitespace-nowrap"
                  >
                    {submittingAction === 'save' ? (
                      <IconLoader2 size={16} className="animate-spin" />
                    ) : (
                      <IconDeviceFloppy size={16} />
                    )}
                    <span>
                      {submittingAction === 'save' && saveProgress.total > 0
                        ? `Simpan (${saveProgress.current}/${saveProgress.total})`
                        : 'Simpan Draft'}
                    </span>
                  </Button>
                </div>
              )}
              <Button
                type="button"
                variant="primary"
                onClick={handleSubmit}
                disabled={saving}
                className="shadow-brand w-full whitespace-nowrap"
              >
                {submittingAction === 'submit' ? (
                  <IconLoader2 size={18} className="animate-spin" />
                ) : (
                  <IconSend size={18} />
                )}
                <span>{submittingAction === 'submit' ? 'Mengirim...' : 'Submit untuk Approval'}</span>
              </Button>
            </div>
          )}

          {isPending && (
            <RoleGuard roles={['admin', 'kepala_cabang']}>
              <div className="flex gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => {
                    setIsMobileSheetOpen(false);
                    setShowRejectModal(true);
                  }}
                  disabled={saving || processing}
                  className="flex-1 whitespace-nowrap"
                >
                  <IconX size={18} />
                  <span>Tolak</span>
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleApprove}
                  disabled={saving || processing}
                  className="shadow-brand flex-1 whitespace-nowrap"
                >
                  {processing ? (
                    <IconLoader2 size={18} className="animate-spin" />
                  ) : (
                    <IconCheck size={18} />
                  )}
                  <span>{processing ? 'Memproses...' : 'Setujui'}</span>
                </Button>
              </div>
            </RoleGuard>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={showConfirmDiscard}
        title="Batalkan Perubahan"
        message="Semua perubahan yang belum disimpan akan hilang. Yakin ingin melanjutkan?"
        confirmLabel="Ya, Batalkan"
        cancelLabel="Tidak, Tetap"
        onConfirm={discardChanges}
        onCancel={() => setShowConfirmDiscard(false)}
      />

      <ConfirmDialog
        isOpen={showConfirmRefresh}
        title="Muat Ulang Data"
        message="Ada perubahan yang belum disimpan. Muat ulang akan membatalkan perubahan lokal Anda. Lanjutkan?"
        confirmLabel="Ya, Muat Ulang"
        cancelLabel="Batal"
        onConfirm={confirmRefresh}
        onCancel={() => setShowConfirmRefresh(false)}
      />

      <ConfirmDialog
        isOpen={showConfirmBulkDelete}
        title="Hapus Barang Terpilih"
        message={`Yakin ingin menghapus ${selectedIds.size} barang terpilih dari daftar opname? Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel={bulkDeleting ? 'Menghapus...' : 'Ya, Hapus'}
        cancelLabel="Batal"
        danger
        isLoading={bulkDeleting}
        onConfirm={confirmBulkDelete}
        onCancel={() => !bulkDeleting && setShowConfirmBulkDelete(false)}
      />

      <ConfirmDialog
        isOpen={!!itemToDelete}
        title="Hapus Barang"
        message={`Yakin ingin menghapus "${itemToDelete?.inventory?.nama_barang || itemToDelete?.inventory_id}" dari daftar opname?`}
        confirmLabel={deletingItem ? 'Menghapus...' : 'Ya, Hapus'}
        cancelLabel="Batal"
        danger
        isLoading={deletingItem}
        onConfirm={confirmRemoveItem}
        onCancel={() => !deletingItem && setItemToDelete(null)}
      />

      {showRejectModal && (
        <Portal>
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50">
            <div className="w-full max-w-md rounded-lg bg-white p-6 dark:bg-neutral-900">
              <h3 className="mb-4 text-lg font-bold">Tolak Stock Opname</h3>
              <textarea
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                className="mb-4 h-24 w-full resize-none rounded-lg border border-neutral-200 p-3 dark:border-neutral-700"
                placeholder="Masukkan alasan penolakan..."
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="subtle"
                  size="sm"
                  onClick={() => setShowRejectModal(false)}
                  disabled={saving}
                  className="whitespace-nowrap"
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={handleReject}
                  loading={saving}
                  disabled={!rejectNote.trim() || saving}
                  className="whitespace-nowrap"
                >
                  Tolak
                </Button>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </AmbientLayout>
  );
}
