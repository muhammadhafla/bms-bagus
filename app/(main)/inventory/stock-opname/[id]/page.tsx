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
  IconCheck,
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
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StockOpnameBulkActionBar } from '@/components/inventory/StockOpnameBulkActionBar';
import { SharedBarcodeSearch, SharedBarcodeSearchRef } from '@/components/inventory/SharedBarcodeSearch';
import type { ScannerMode, ScanResultFeedback } from '@/components/ui/MobileQrScannerModal';
import { Portal } from '@/components/ui/Portal';
import SelectInput from '@/components/ui/SelectInput';
import TextareaInput from '@/components/ui/TextareaInput';
import { Button, Breadcrumb, Badge, Card, AmbientLayout, Tabs } from '@/components/ui';
import { AdminOnly, RoleGuard } from '@/components/role';
import { useSubmitLock } from '@/hooks/useSubmitLock';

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

export default function StockOpnameDetailPage() {
  const params = useParams();
  const router = useRouter();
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
  const [activeTab, setActiveTab] = useState<'items' | 'uncounted'>('items');
  const [coverageSummary, setCoverageSummary] = useState<UncountedOpnameSummary | null>(null);

  const addToast = ({ type, message }: { type: 'success' | 'error' | 'info'; message: string }) => {
    if (type === 'success') toast.success(message);
    else if (type === 'error') toast.error(message);
    else toast.info(message);
  };
  const addSearchRef = useRef<SharedBarcodeSearchRef>(null);
  const addingInventoryIdsRef = useRef<Set<string>>(new Set());
  const selectAllDesktopRef = useRef<HTMLInputElement>(null);
  const selectAllMobileRef = useRef<HTMLInputElement>(null);

  const fetchData = useCallback(
    async (options?: { silent?: boolean; notify?: boolean }) => {
      if (options?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      const [opnameResult, itemsResult] = await Promise.all([
        stockOpnameApi.getById(opnameId),
        stockOpnameApi.getItems(opnameId),
      ]);

      if (!opnameResult.error && opnameResult.data) {
        setOpname(opnameResult.data);
        if (opnameResult.data.gudang_id && typeof stockOpnameApi.getUncountedItems === 'function') {
          void stockOpnameApi
            .getUncountedItems({
              gudangId: opnameResult.data.gudang_id,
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
        setItems(itemsResult.data);
        setOriginalItems(structuredClone(itemsResult.data));
        setHasChanges(false);
        setSelectedIds(new Set());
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
    [opnameId],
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
    void fetchData({ silent: true, notify: true });
  };

  useEffect(() => {
    let active = true;
    Promise.all([stockOpnameApi.getById(opnameId), stockOpnameApi.getItems(opnameId)]).then(
      ([opnameResult, itemsResult]) => {
        if (!active) return;
        if (!opnameResult.error && opnameResult.data) {
          setOpname(opnameResult.data);
          if (opnameResult.data.gudang_id && typeof stockOpnameApi.getUncountedItems === 'function') {
            void stockOpnameApi
              .getUncountedItems({
                gudangId: opnameResult.data.gudang_id,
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
          setItems(itemsResult.data);
          setOriginalItems(structuredClone(itemsResult.data));
          setHasChanges(false);
          setSelectedIds(new Set());
        } else if (itemsResult.error) {
          console.error('Error fetching items:', itemsResult.error);
        }
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [opnameId]);

  const hasItemChanged = (item: UIStockOpnameItem, orig: UIStockOpnameItem | undefined) => {
    return JSON.stringify(item) !== JSON.stringify(orig);
  };

  const updateItem = (itemId: string, field: string, value: string | number | null) => {
    if (opname?.status !== 'draft') return;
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

  const performSaveChanges = async () => {
    const originalById = new Map(originalItems.map((orig) => [orig.id, orig]));
    const changedFlags = await processInChunks(items, (item) =>
      hasItemChanged(item, originalById.get(item.id)),
    );
    const changedItems = items.filter((_, index) => changedFlags[index]);

    if (changedItems.length === 0) {
      return true;
    }

    setSaveProgress({ current: 0, total: changedItems.length });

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
        setSaveProgress({ current: changedPayload.length, total: changedPayload.length });
      } else {
        for (let start = 0; start < changedPayload.length; start += SAVE_BATCH_SIZE) {
          const batch = changedPayload.slice(start, start + SAVE_BATCH_SIZE);
          const bulkRes = await stockOpnameApi.bulkUpdateItems(opnameId, batch);
          if (bulkRes.error) {
            throw bulkRes.error;
          }
          const processedCount = Math.min(start + batch.length, changedPayload.length);
          setSaveProgress({ current: processedCount, total: changedPayload.length });
          if (processedCount < changedPayload.length) {
            await yieldToMain();
          }
        }
      }

      const normalizedItems = await processInChunks(items, (item) => ({
        ...item,
        physical_stock:
          item.physical_stock === '' || isNaN(Number(item.physical_stock))
            ? 0
            : Number(item.physical_stock),
      }));

      setItems(normalizedItems);
      setOriginalItems(structuredClone(normalizedItems));
      setHasChanges(false);
      addToast({ type: 'success', message: 'Perubahan berhasil disimpan' });
      setTimeout(() => setSaveProgress({ current: 0, total: 0 }), 500);
      return true;
    } catch (error) {
      addToast({ type: 'error', message: 'Gagal menyimpan perubahan' });
      setTimeout(() => setSaveProgress({ current: 0, total: 0 }), 500);
      return false;
    }
  };

  const saveChanges = () => runWithLock(performSaveChanges);

  const discardChanges = () => {
    setItems(structuredClone(originalItems));
    setHasChanges(false);
    setSelectedIds(new Set());
    setShowConfirmDiscard(false);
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

        // Auto focus ke input kuantitas barang yang baru ditambahkan (lewati saat scan kamera beruntun)
        if (!(meta?.source === 'camera' && meta.mode === 'continuous')) {
          focusItemPhysicalInput(newItem.id);
        }

        if (result.alreadyExists) {
          setSearchFilter('');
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

  const removeItem = async (itemId: string) => {
    await stockOpnameApi.deleteItem(itemId);
    setItems((prev) => {
      const filtered = prev.filter((i) => i.id !== itemId);
      return filtered;
    });
    setOriginalItems((prev) => {
      const filtered = prev.filter((i) => i.id !== itemId);
      return filtered;
    });
    setSelectedIds((prev) => {
      if (!prev.has(itemId)) return prev;
      const next = new Set(prev);
      next.delete(itemId);
      return next;
    });
  };

  const handleSubmit = async () => {
    await runWithLock(async () => {
      if (hasChanges) {
        const saved = await performSaveChanges();
        if (!saved) return;
      }

      const result = await stockOpnameApi.submitForApproval(opnameId);
      if (result.error) {
        addToast({ type: 'error', message: result.error.message });
      } else {
        addToast({ type: 'success', message: 'Stock Opname berhasil dikirim untuk approval' });
        fetchData();
      }
    });
  };

  const handleApprove = async () => {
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

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const selectInvalidItems = () => {
    const invalidIds = items.filter((i) => i.difference !== 0 && !i.reason).map((i) => i.id);
    if (invalidIds.length === 0) return;

    if (searchFilter) {
      const visibleSet = new Set(filteredItems.map((i) => i.id));
      const hasHiddenInvalid = invalidIds.some((id) => !visibleSet.has(id));
      if (hasHiddenInvalid) {
        setSearchFilter('');
      }
    }

    setSelectedIds(new Set(invalidIds));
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
        <div className="bg-danger-50 dark:bg-danger-900/20 border-danger-200 dark:border-danger-800 mb-4 rounded-lg border p-4">
          <p className="text-danger-700 dark:text-danger-300">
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

  const hasInvalidItems = items.some((item) => item.difference !== 0 && !item.reason);
  const invalidItemCount = items.filter((item) => item.difference !== 0 && !item.reason).length;

  return (
    <AmbientLayout>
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

      <div className="animate-fade-in-up mb-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3 pl-2 lg:gap-4 lg:pl-0">
          <button
            onClick={() => router.push('/dashboard')}
            className="-ml-2 rounded-xl p-2 text-neutral-600 transition-all hover:bg-neutral-100 active:scale-95 lg:hidden dark:text-neutral-400 dark:hover:bg-neutral-800"
          >
            <IconArrowLeft className="h-6 w-6" />
          </button>
          <div className="from-brand-600 to-brand-700 shadow-brand hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br lg:flex lg:h-12 lg:w-12">
            <IconSearch className="h-5 w-5 text-white lg:h-6 lg:w-6" stroke={1.5} />
          </div>
          <div>
            <h1 className="line-clamp-1 text-xl font-extrabold tracking-tight text-neutral-900 sm:text-2xl lg:text-4xl dark:text-white">
              Detail Stock Opname
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs lg:text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-brand-50 px-2.5 py-1 font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">
                <IconBuildingWarehouse className="h-4 w-4" />
                {opname?.gudang?.nama || 'Gudang Pusat'} ({opname?.gudang?.kode_gudang || 'GD-PST'})
              </span>
              {opname?.note && (
                <span className="rounded-lg bg-neutral-100 px-2.5 py-1 font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                  {opname.note}
                </span>
              )}
              <Badge variant={statusBadgeVariant[opname?.status || 'draft']} size="sm">
                {statusLabels[opname?.status || 'draft']}
              </Badge>
            </div>
          </div>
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
                <Button
                  variant="secondary"
                  onClick={() => setShowConfirmDiscard(true)}
                  disabled={saving}
                >
                  <IconRefresh size={20} />
                  <span>Batal</span>
                </Button>
              )}
              {hasChanges && (
                <Button onClick={saveChanges} disabled={saving || hasInvalidItems}>
                  {saving ? (
                    <IconLoader2 size={20} className="animate-spin" />
                  ) : (
                    <IconDeviceFloppy size={20} />
                  )}
                  <span>
                    {saving && saveProgress.total > 0
                      ? `Menyimpan (${saveProgress.current}/${saveProgress.total})...`
                      : saving
                        ? 'Menyimpan...'
                        : 'Simpan'}
                  </span>
                </Button>
              )}
              <Button
                onClick={handleSubmit}
                disabled={saving || hasInvalidItems}
                className={`shadow-brand ${hasInvalidItems ? 'cursor-not-allowed opacity-50' : ''}`}
              >
                <IconSend size={20} />
                <span>{saving ? 'Mengirim...' : 'Submit'}</span>
              </Button>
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

      {/* Summary Cards */}
      <div className="mb-6 grid w-full grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-4">
        <div className="lg:shadow-elevated flex flex-col justify-center rounded-xl border border-neutral-200/50 bg-neutral-50/80 p-3 text-center lg:rounded-2xl lg:border-white/40 lg:bg-white/70 lg:p-4 lg:text-left lg:backdrop-blur-xl dark:border-neutral-700/50 dark:bg-neutral-800/80 lg:dark:border-white/10 lg:dark:bg-neutral-900/60">
          <div className="text-[10px] leading-tight font-medium text-neutral-500 lg:text-sm dark:text-neutral-400">
            Total Item
          </div>
          <div className="mt-0.5 text-sm font-bold text-neutral-900 lg:mt-1 lg:text-2xl dark:text-white">
            {items.length}
          </div>
        </div>
        <div className="bg-success-50/80 dark:bg-success-900/20 border-success-100 dark:border-success-800 lg:shadow-elevated flex flex-col justify-center rounded-xl border p-3 text-center lg:rounded-2xl lg:border-white/40 lg:bg-white/70 lg:p-4 lg:text-left lg:backdrop-blur-xl lg:dark:border-white/10 lg:dark:bg-neutral-900/60">
          <div className="text-success-600 text-[10px] leading-tight font-medium lg:text-sm">
            Selisih Positif
          </div>
          <div className="text-success-600 mt-0.5 text-sm font-bold lg:mt-1 lg:text-2xl">
            +{items.filter((i) => i.difference > 0).reduce((sum, i) => sum + i.difference, 0)}
          </div>
        </div>
        <div className="bg-danger-50/80 dark:bg-danger-900/20 border-danger-100 dark:border-danger-800 lg:shadow-elevated flex flex-col justify-center rounded-xl border p-3 text-center lg:rounded-2xl lg:border-white/40 lg:bg-white/70 lg:p-4 lg:text-left lg:backdrop-blur-xl lg:dark:border-white/10 lg:dark:bg-neutral-900/60">
          <div className="text-danger-600 text-[10px] leading-tight font-medium lg:text-sm">
            Selisih Negatif
          </div>
          <div className="text-danger-600 mt-0.5 text-sm font-bold lg:mt-1 lg:text-2xl">
            {items.filter((i) => i.difference < 0).reduce((sum, i) => sum + i.difference, 0)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('uncounted')}
          className="bg-warning-50/80 dark:bg-warning-900/20 border-warning-100 dark:border-warning-800 lg:shadow-elevated flex flex-col justify-center rounded-xl border p-3 text-center transition-colors hover:bg-warning-100/70 lg:rounded-2xl lg:border-white/40 lg:bg-white/70 lg:p-4 lg:text-left lg:backdrop-blur-xl lg:hover:bg-white/90 lg:dark:border-white/10 lg:dark:bg-neutral-900/60"
        >
          <div className="text-warning-700 dark:text-warning-400 text-[10px] leading-tight font-medium lg:text-sm">
            Belum Diopname
          </div>
          <div className="text-warning-700 dark:text-warning-400 mt-0.5 text-sm font-bold lg:mt-1 lg:text-2xl">
            {coverageSummary ? coverageSummary.uncounted_count : '-'}
          </div>
          {coverageSummary && (
            <div className="mt-0.5 text-[10px] text-neutral-500 lg:text-xs dark:text-neutral-400">
              {coverageSummary.counted_count}/{coverageSummary.total_eligible} terhitung
            </div>
          )}
        </button>
      </div>

      {/* Mobile Sticky Action Bar */}
      <div className="fixed right-4 bottom-4 left-4 z-50 flex items-center justify-between gap-2 rounded-2xl border border-neutral-200/50 bg-white/95 p-2.5 pb-[max(env(safe-area-inset-bottom),0.625rem)] shadow-[0_8px_30px_rgb(0,0,0,0.12)] backdrop-blur-xl lg:hidden dark:border-neutral-700/50 dark:bg-neutral-900/95 dark:shadow-[0_8px_30px_rgb(0,0,0,0.3)]">
        <Button
          variant="secondary"
          className="h-10 rounded-xl !px-3"
          onClick={() => router.push('/dashboard')}
        >
          <IconArrowLeft size={18} />
        </Button>
        <Button
          variant="secondary"
          className="h-10 rounded-xl !px-3"
          onClick={handleRefreshClick}
          disabled={refreshing || saving || processing}
          aria-label="Muat Ulang"
        >
          <IconRefresh size={18} className={refreshing ? 'animate-spin' : ''} />
        </Button>
        <div className="flex flex-1 justify-end gap-2">
          {isDraft && (
            <>
              {hasChanges && (
                <Button
                  variant="secondary"
                  className="h-10 rounded-xl !px-3"
                  onClick={() => setShowConfirmDiscard(true)}
                  disabled={saving}
                >
                  <IconRefresh size={18} />
                </Button>
              )}
              {hasChanges && (
                <Button
                  className="h-10 max-w-[120px] flex-1 rounded-xl !px-3"
                  onClick={saveChanges}
                  disabled={saving || hasInvalidItems}
                >
                  {saving ? (
                    <IconLoader2 size={18} className="animate-spin" />
                  ) : (
                    <IconDeviceFloppy size={18} />
                  )}
                  <span className="truncate text-sm">Simpan</span>
                </Button>
              )}
              <Button
                onClick={handleSubmit}
                disabled={saving || hasInvalidItems}
                className={`shadow-brand h-10 max-w-[120px] flex-1 rounded-xl !px-3 ${hasInvalidItems ? 'cursor-not-allowed opacity-50' : ''}`}
              >
                <IconSend size={18} />
                <span className="truncate text-sm">Submit</span>
              </Button>
            </>
          )}
          {isPending && (
            <RoleGuard roles={['admin', 'kepala_cabang']}>
              <Button
                variant="danger"
                className="h-10 max-w-[120px] flex-1 rounded-xl !px-3"
                onClick={() => setShowRejectModal(true)}
                disabled={saving}
              >
                <IconX size={18} />
                <span className="truncate text-sm">Tolak</span>
              </Button>
              <Button
                variant="primary"
                className="shadow-brand h-10 max-w-[120px] flex-1 rounded-xl !px-3"
                onClick={handleApprove}
                disabled={saving || processing}
              >
                {processing ? (
                  <IconLoader2 size={18} className="animate-spin" />
                ) : (
                  <IconCheck size={18} />
                )}
                <span className="truncate text-sm">Setujui</span>
              </Button>
            </RoleGuard>
          )}
        </div>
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
        <div className="sticky top-[72px] z-40 mb-6 flex flex-col gap-3 rounded-2xl border border-white/40 bg-white/70 p-2 shadow-sm backdrop-blur-xl lg:flex-row lg:gap-4 dark:border-white/10 dark:bg-neutral-900/60">
          <div className="relative max-w-xl flex-1">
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

          <div className="mt-3 flex w-full gap-2 lg:mt-0 lg:ml-auto lg:w-auto">
            {items.length > 0 && (
              <div className="relative max-w-md flex-1">
                <div className="absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400">
                  <IconSearch size={18} />
                </div>
                <input
                  type="text"
                  placeholder="Cari di dalam daftar..."
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="focus:ring-brand-500 w-full rounded-lg border border-neutral-200 bg-white py-2 pr-4 pl-10 focus:ring-2 focus:outline-none focus:ring-inset dark:border-neutral-700 dark:bg-neutral-900"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {hasInvalidItems && (
        <div className="bg-danger-50 dark:bg-danger-900/20 border-danger-200 dark:border-danger-800 mb-4 flex flex-col gap-2 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-danger-700 dark:text-danger-300 font-medium">
            ⚠️ Ada {invalidItemCount} item yang belum diisi alasan selisih. Mohon isi alasan sebelum
            submit.
          </p>
          {isEditable && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={selectInvalidItems}
              className="border-danger-300 text-danger-700 hover:bg-danger-100/70 dark:border-danger-700 dark:text-danger-300 dark:hover:bg-danger-900/40 shrink-0 self-start sm:self-auto"
            >
              Pilih item tanpa alasan
            </Button>
          )}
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
            )}
          </div>
        ) : (
          <>
            <div className="block space-y-4 lg:hidden">
              {isEditable && filteredItems.length > 0 && (
                <div className="flex items-center justify-between rounded-xl border border-white/40 bg-white/70 px-3.5 py-2.5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-neutral-900/60">
                  <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-neutral-700 dark:text-neutral-200">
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
                  {selectedIds.size > 0 && (
                    <span className="text-brand-600 dark:text-brand-400 text-xs font-semibold">
                      {selectedIds.size} dipilih
                    </span>
                  )}
                </div>
              )}
              {filteredItems.map((item, index) => {
                const isValid = item.difference === 0 || item.reason;
                const isSelected = selectedIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className={`shadow-elevated space-y-3 rounded-2xl p-4 backdrop-blur-xl transition-colors ${
                      index >= 12
                        ? '[content-visibility:auto] [contain-intrinsic-block-size:auto_14rem] '
                        : ''
                    }${!isValid ? 'bg-danger-50/80 dark:bg-danger-900/40 border-danger-200 dark:border-danger-800 border' : 'border border-white/40 bg-white/70 dark:border-white/10 dark:bg-neutral-900/60'} ${isSelected ? 'ring-brand-400/70 bg-brand-50/30 dark:bg-brand-950/20 ring-1' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        {isEditable && (
                          <input
                            type="checkbox"
                            aria-label={`Pilih ${item.inventory?.nama_barang || item.inventory_id}`}
                            checked={isSelected}
                            onChange={() => toggleSelectItem(item.id)}
                            className="text-brand-600 focus:ring-brand-500 mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
                          />
                        )}
                        <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {item.inventory?.nama_barang || item.inventory_id}
                        </div>
                      </div>
                      {isEditable && (
                        <button
                          onClick={() => removeItem(item.id)}
                          className="text-danger-500 hover:bg-danger-50 dark:hover:bg-danger-900/20 shrink-0 rounded-lg bg-neutral-50 p-1.5 transition-colors dark:bg-neutral-800"
                        >
                          <IconTrash size={16} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <div className="flex flex-col justify-between rounded-lg bg-neutral-50 p-3 dark:bg-neutral-800/50">
                        <span className="mb-1 text-xs text-neutral-500">Stok Sistem</span>
                        <span className="font-mono text-lg font-medium">{item.system_stock}</span>
                      </div>

                      <div className="bg-brand-50 dark:bg-brand-900/10 border-brand-100 dark:border-brand-900/30 flex flex-col justify-between rounded-lg border p-3">
                        <span className="text-brand-600 dark:text-brand-400 mb-2 text-xs">
                          Stok Fisik
                        </span>
                        <div className="flex items-center gap-2">
                          {isEditable && (
                            <button
                              onClick={() =>
                                updateItem(
                                  item.id,
                                  'physical_stock',
                                  Math.max(0, (Number(item.physical_stock) || 0) - 1),
                                )
                              }
                              className="border-brand-200 dark:border-brand-800 text-brand-600 dark:text-brand-400 active:bg-brand-100 dark:active:bg-brand-900/40 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border bg-white shadow-sm dark:bg-neutral-800"
                            >
                              <IconMinus size={16} />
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
                            className="text-brand-700 dark:text-brand-300 border-brand-200 dark:border-brand-800 focus:ring-brand-500 focus:border-brand-500 w-full rounded-md border bg-white px-2 py-1 text-center font-mono text-lg font-bold shadow-inner focus:ring-2 focus:outline-none disabled:opacity-70 dark:bg-neutral-900"
                          />
                          {isEditable && (
                            <button
                              onClick={() =>
                                updateItem(
                                  item.id,
                                  'physical_stock',
                                  (Number(item.physical_stock) || 0) + 1,
                                )
                              }
                              className="border-brand-200 dark:border-brand-800 text-brand-600 dark:text-brand-400 active:bg-brand-100 dark:active:bg-brand-900/40 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border bg-white shadow-sm dark:bg-neutral-800"
                            >
                              <IconPlus size={16} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between px-1 text-sm">
                      <span className="text-neutral-500">Selisih:</span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono font-medium ${item.difference > 0 ? 'bg-success-100 text-success-700 dark:bg-success-900/30 dark:text-success-400' : item.difference < 0 ? 'bg-danger-100 text-danger-700 dark:bg-danger-900/30 dark:text-danger-400' : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400'}`}
                      >
                        {item.difference > 0 ? '+' : ''}
                        {item.difference}
                      </span>
                    </div>

                    {item.difference !== 0 && (
                      <div className="mt-2 space-y-3 border-t border-neutral-100 pt-4 dark:border-neutral-800">
                        <div>
                          <label className="mb-1 block text-xs text-neutral-500">
                            Alasan Selisih
                          </label>
                          <select
                            value={item.reason || ''}
                            onChange={(e) => updateItem(item.id, 'reason', e.target.value || null)}
                            disabled={!isEditable}
                            className={`focus:ring-brand-500 w-full rounded-lg border bg-neutral-50 px-3 py-2 text-sm focus:ring-2 focus:outline-none focus:ring-inset disabled:opacity-50 dark:bg-neutral-800 ${!isValid ? 'border-danger-400 bg-danger-50 dark:bg-danger-900/20' : 'border-neutral-200 dark:border-neutral-700'}`}
                          >
                            <option value="">-- Pilih Alasan --</option>
                            {reasonOptions.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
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
                );
              })}
            </div>
            <div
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
                    const isValid = item.difference === 0 || item.reason;
                    const isSelected = selectedIds.has(item.id);
                    return (
                      <tr
                        key={item.id}
                        className={`${
                          index >= 15
                            ? '[content-visibility:auto] [contain-intrinsic-block-size:auto_3.75rem] '
                            : ''
                        }${!isValid ? 'bg-danger-50/50 dark:bg-danger-900/10' : ''} ${isSelected ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''} transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/30`}
                      >
                        {isEditable && (
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${item.inventory?.nama_barang || item.inventory_id}`}
                              checked={isSelected}
                              onChange={() => toggleSelectItem(item.id)}
                              className="text-brand-600 focus:ring-brand-500 h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 dark:bg-neutral-800"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                          {item.inventory?.nama_barang || item.inventory_id}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-sm text-neutral-600 dark:text-neutral-300">
                          {item.system_stock}
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                          <input
                            id={`input-phys-qty-desk-${item.id}`}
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
                            className="focus:ring-brand-500 focus:border-brand-500 w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-right font-mono font-medium shadow-sm focus:ring-2 focus:outline-none focus:ring-inset disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800"
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={`inline-flex rounded px-2 py-0.5 font-mono text-xs font-medium ${item.difference > 0 ? 'bg-success-100 text-success-700 dark:bg-success-900/30 dark:text-success-400' : item.difference < 0 ? 'bg-danger-100 text-danger-700 dark:bg-danger-900/30 dark:text-danger-400' : 'text-neutral-500'}`}
                          >
                            {item.difference > 0 ? '+' : ''}
                            {item.difference}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                          <select
                            value={item.reason || ''}
                            onChange={(e) => updateItem(item.id, 'reason', e.target.value || null)}
                            disabled={!isEditable || item.difference === 0}
                            className={`focus:ring-brand-500 w-full rounded-md border bg-white px-2 py-1.5 text-sm shadow-sm focus:ring-2 focus:outline-none focus:ring-inset disabled:bg-neutral-50 disabled:opacity-50 dark:bg-neutral-800 ${!isValid ? 'border-danger-400' : 'border-neutral-300 dark:border-neutral-700'}`}
                          >
                            <option value="">Pilih Alasan</option>
                            {reasonOptions.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-900 dark:text-neutral-100">
                          <input
                            type="text"
                            value={item.note || ''}
                            onChange={(e) => updateItem(item.id, 'note', e.target.value)}
                            disabled={!isEditable}
                            className="focus:ring-brand-500 w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm shadow-sm focus:ring-2 focus:outline-none focus:ring-inset disabled:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800"
                            placeholder="Catatan"
                          />
                        </td>
                        {isEditable && (
                          <td className="px-4 py-3 text-right text-sm">
                            <button
                              onClick={() => removeItem(item.id)}
                              className="text-danger-500 hover:bg-danger-100 dark:hover:bg-danger-900/30 rounded-md p-1.5 transition-colors"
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
            </div>
          </>
        )}
      </div>
        </>
      )}

      <div className="pb-32 lg:pb-0" />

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
