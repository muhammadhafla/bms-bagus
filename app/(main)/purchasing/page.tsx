'use client';
import { toast } from 'sonner';
import { useState, useCallback, useEffect, useRef, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { usePembelianStore, useBulkPrintStore, type CartItem } from '@/lib/store';
import { useTransferStore } from '@/lib/store/useTransferStore';
import { supplierInquiryApi } from '@/lib/api/inquiry';
import {
  inventoryApi,
  PembelianItem,
  purchaseApi,
  purchasesApi,
  kategoriApi,
  supplierApi,
  Supplier,
} from '@/lib/api';
import {
  returnApi,
  computeReturnCreditAllocations,
  type AvailableReturnCredit,
} from '@/lib/api/return';
import { gudangApi, transferStokApi } from '@/lib/api/warehouse';
import type { Gudang } from '@/types/warehouse';
import {
  ACTIVE_TRANSFER_EXCLUDED_STATUSES,
  buildPurchaseTransferPrefill,
  canUserTransferFromWarehouse,
  formatPrefillWarningMessage,
} from '@/lib/utils/purchase-to-transfer';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys, invalidatePurchasingMutation } from '@/lib/queryKeys';
import { InventoryItem } from '@/types/inventory';
import {
  formatCurrency,
  normalizeBarcode,
  generateIdempotencyKey,
  generateAutoBarcode,
  debounce,
} from '@/lib/utils';
import {
  IconShoppingCart,
  IconCamera,
  IconFileImport,
  IconX,
  IconCheck,
  IconDeviceFloppy,
  IconRefresh,
  IconSearch,
  IconPlus,
  IconPrinter,
  IconChevronUp,
  IconArrowRight,
  IconScan,
  IconArrowLeft,
  IconTrendingUp,
  IconAlertTriangle,
  IconTruckDelivery,
  IconBuildingWarehouse,
} from '@tabler/icons-react';
import { PriceInput } from '@/components/ui/PriceInput';
import DateInput from '@/components/ui/DateInput';
import SelectInput from '@/components/ui/SelectInput';
import { Button, AmbientLayout, Badge, Banner, Modal, TextInput, PageLoadingSpinner, ConfirmDialog } from '@/components/ui';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Portal } from '@/components/ui/Portal';
import { RoleGuard } from '@/components/role';
import { useAuthStore, useIsAdmin, useHasRole } from '@/lib/auth';
import { useHotkeys } from 'react-hotkeys-hook';
import { NewItemDialog } from './NewItemDialog';
import { ItemCart } from './ItemCart';
import dynamic from 'next/dynamic';

const ImportCSVWizard = dynamic(() => import('@/components/purchasing/ImportCSVWizard'), {
  loading: () => <div className="skeleton-shimmer h-64 rounded-2xl" />,
  ssr: false,
});

const ImportOCRWizard = dynamic(() => import('@/components/purchasing/ImportOCRWizard'), {
  loading: () => <div className="skeleton-shimmer h-64 rounded-2xl" />,
  ssr: false,
});

import { useSuppliers } from '@/lib/hooks/useSuppliers';

import { useTableNavigation } from '@/components/inventory/useTableNavigation';
import { usePembelianShortcuts } from '@/components/purchasing/usePembelianShortcuts';
import { SharedBarcodeSearch, type SharedBarcodeSearchRef } from '@/components/inventory/SharedBarcodeSearch';
import { CheckoutPanel } from '@/components/purchasing/CheckoutPanel';
import { PurchasingBulkActionBar } from '@/components/purchasing/PurchasingBulkActionBar';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { navigateBackOrDashboard } from '@/lib/navigation/safeBack';
import type { DiscountMode } from '@/lib/utils/pembelian-discount';
import { isSupportedOcrImageFile } from '@/lib/utils/ocr-image';
import { OCR_MAX_IMAGES } from '@/lib/utils/ocr-invoice';
import type {
  OcrHeaderUpdates,
  OcrImportedItem,
} from '@/components/purchasing/ImportOCRWizard';

// Then the component:
function usePembelianPageState() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editIdParam = searchParams.get('editId');
  const initialSearchParam = searchParams.get('search') || undefined;
  const queryClient = useQueryClient();

  const resetBulkPrint = useBulkPrintStore((state) => state.reset);
  const addBulkPrintItem = useBulkPrintStore((state) => state.addItem);

  const {
    items,
    addItem,
    updateQty,
    updateHargaBeli,
    updateDiskon,
    bulkUpdateDiskon,
    bulkRemoveItems,
    updateHargaJual,
    removeItem,
    reset,
    getTotalBruto,
    getSubtotalSebelumDiskon,
    getTotalDiskonItem,
    getDiskonGlobalNominal,
    getTotalSistem,
    getSelisih,
    setTotalSupplier,
    setDiskonGlobal,
    diskonGlobalMode,
    diskonGlobalValue,
    setTanggal,
    syncTanggalHariIni,
    totalSupplier,
    tanggal,
    originalTanggal,
    nomorNota,
    setNomorNota,
    gudangId,
    setGudangId,
    editId,
    loadPembelian,
    sourceInquiry,
    clearSourceInquiry,
  } = usePembelianStore();
  const isRevisionMode = Boolean(editIdParam || editId);
  const handleChangeTanggal = useCallback(
    (val: string) => {
      if (isRevisionMode) return;
      setTanggal(val);
    },
    [isRevisionMode, setTanggal],
  );
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [lastPurchaseItems, setLastPurchaseItems] = useState<typeof items>([]);
  const [lastSavedPurchase, setLastSavedPurchase] = useState<{
    id: string;
    nomorNota: string;
    supplierNama: string | null;
    tanggal: string;
    gudangId: string | null;
    items: typeof items;
  } | null>(null);
  const [showTransferOverwriteConfirm, setShowTransferOverwriteConfirm] = useState(false);
  const [preparingTransfer, setPreparingTransfer] = useState(false);
  const loadedEditIdRef = useRef<string | null>(null);

  // Load existing purchase if editId is provided
  useEffect(() => {
    if (editIdParam) {
      if (loadedEditIdRef.current === editIdParam) {
        return;
      }
      if (editId !== null && editId !== editIdParam) {
        reset();
      }
      let cancelled = false;
      setLoading(true);
      purchasesApi.getById(editIdParam).then((res: any) => {
        if (cancelled) return;
        if (res.data) {
          loadedEditIdRef.current = editIdParam;
          loadPembelian(res.data);
          if (res.data.supplier_id) {
            setSelectedSupplierId(res.data.supplier_id);
          }
          const existingReturnIds = Array.isArray(res.data.return_allocations)
            ? res.data.return_allocations.map((a: any) => String(a.pembelian_return_id))
            : [];
          setSelectedReturnIds(existingReturnIds);
        } else {
          toast.error('Gagal memuat data transaksi');
        }
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    } else {
      if (loadedEditIdRef.current !== null || editId !== null) {
        loadedEditIdRef.current = null;
        reset();
        setSelectedSupplierId(null);
        setSelectedReturnIds([]);
        setSupplier('');
      } else {
        syncTanggalHariIni();
      }
    }
  }, [editIdParam, editId, loadPembelian, reset, syncTanggalHariIni]);

  // Keep new purchase date synced to today (WIB) when returning to an idle tab past midnight
  useEffect(() => {
    if (isRevisionMode) return;
    const handleRefreshDate = () => {
      if (document.visibilityState === 'visible') {
        syncTanggalHariIni();
      }
    };
    document.addEventListener('visibilitychange', handleRefreshDate);
    window.addEventListener('focus', handleRefreshDate);
    return () => {
      document.removeEventListener('visibilitychange', handleRefreshDate);
      window.removeEventListener('focus', handleRefreshDate);
    };
  }, [isRevisionMode, syncTanggalHariIni]);

  const [showImportWizard, setShowImportWizard] = useState(false);
  const [initialImportFile, setInitialImportFile] = useState<File | null>(null);
  const [showOcrWizard, setShowOcrWizard] = useState(false);
  const [initialOcrFiles, setInitialOcrFiles] = useState<File[]>([]);
  const [isCsvDragging, setIsCsvDragging] = useState(false);
  const csvDragCounterRef = useRef(0);
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const { submitting, runWithLock } = useSubmitLock();
  const [showNewItemDialog, setShowNewItemDialog] = useState(false);
  const [newItemBarcode, setNewItemBarcode] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [confirmDiscontinuedItem, setConfirmDiscontinuedItem] = useState<
    (import('@/types/inventory').InventoryItem & { barcode?: string }) | null
  >(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showSaveConfirmDialog, setShowSaveConfirmDialog] = useState(false);
  const [showBulkRemoveConfirm, setShowBulkRemoveConfirm] = useState(false);
  const [pendingRemoveItem, setPendingRemoveItem] = useState<CartItem | null>(null);

  const [supplier, setSupplier] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [selectedReturnIds, setSelectedReturnIds] = useState<string[]>([]);
  const { data: supplierList = [] } = useSuppliers();
  const selectableSuppliers = useMemo(
    () =>
      (Array.isArray(supplierList) ? supplierList : []).filter(
        (s) => s.is_active !== false || s.id === selectedSupplierId,
      ),
    [supplierList, selectedSupplierId],
  );

  const isAdmin = useIsAdmin();
  const isFinance = useHasRole('finance');
  const profile = useAuthStore((state) => state.profile);
  const canViewHpp = isAdmin || isFinance;

  const { data: gudangRes } = useQuery({
    queryKey: queryKeys.warehouse.list,
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
  });
  const gudangList: Gudang[] = useMemo(() => gudangRes?.data || [], [gudangRes?.data]);
  const defaultGudang = useMemo(
    () => gudangList.find((g) => g.is_default) || gudangList[0] || null,
    [gudangList],
  );

  const effectiveGudangId = useMemo(() => {
    if (editId) {
      return gudangId || defaultGudang?.id || '';
    }
    return defaultGudang?.id || '';
  }, [editId, gudangId, defaultGudang?.id]);

  useEffect(() => {
    if (!editId && defaultGudang && gudangId !== defaultGudang.id) {
      setGudangId(defaultGudang.id);
    }
  }, [editId, defaultGudang, gudangId, setGudangId]);

  const selectedGudangNama = useMemo(
    () => gudangList.find((g) => g.id === effectiveGudangId)?.nama || 'Gudang Pusat',
    [gudangList, effectiveGudangId],
  );

  const handleSelectSupplierChange = useCallback((id: string | null) => {
    setSelectedSupplierId(id);
    setSelectedReturnIds([]);
  }, []);

  const { data: editLinkedTransfersRes } = useQuery({
    queryKey: queryKeys.warehouseOps.transfersByPembelian(editId),
    queryFn: () => transferStokApi.getByPembelianId(editId!),
    enabled: Boolean(editId),
  });
  const activeEditTransfers = useMemo(
    () =>
      (editLinkedTransfersRes?.data || []).filter(
        (t) => !ACTIVE_TRANSFER_EXCLUDED_STATUSES.has(t.status),
      ),
    [editLinkedTransfersRes?.data],
  );

  // Focus management
  const searchRef = useRef<import('@/components/inventory/SharedBarcodeSearch').SharedBarcodeSearchRef>(null);

  const focusInput = useCallback(() => {
    searchRef.current?.focus();
  }, []);

  const {
    selectedLineIds,
    clearSelection,
    handleToggleSelectRow,
    handleToggleSelectAll,
    handleBulkApplyDiscount,
    handleBulkResetDiscount,
    executeBulkRemove,
    handleRequestBulkRemove,
    singleBulkRemoveItem,
  } = usePurchasingSelection({
    items,
    bulkUpdateDiskon,
    bulkRemoveItems,
    setShowBulkRemoveConfirm,
    focusInput,
  });

  const requestRemoveItem = useCallback(
    (targetId: string) => {
      const hasLineIdMatch = items.some((entry) => entry.lineId === targetId);
      const target = items.find((entry) =>
        hasLineIdMatch ? entry.lineId === targetId : entry.id === targetId,
      );
      if (!target) return;
      setPendingRemoveItem(target);
    },
    [items],
  );

  const itemsNaikCount = useMemo(() => {
    return items.filter((it) => {
      const currReal = it.harga_final ?? it.harga_beli ?? 0;
      return (it.harga_beli_terakhir || 0) > 0 && currReal > (it.harga_beli_terakhir || 0);
    }).length;
  }, [items]);

  const itemsTurunCount = useMemo(() => {
    return items.filter((it) => {
      const currReal = it.harga_final ?? it.harga_beli ?? 0;
      return (it.harga_beli_terakhir || 0) > 0 && currReal < (it.harga_beli_terakhir || 0);
    }).length;
  }, [items]);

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
    onUpdateHarga: updateHargaBeli,
    onUpdateDiskon: canViewHpp ? updateDiskon : undefined,
    onUpdateHargaJual: updateHargaJual,
    focusInput,
  });

  const handleConfirmRemoveItem = useCallback(() => {
    if (!pendingRemoveItem) return;
    const targetKey = pendingRemoveItem.lineId ?? pendingRemoveItem.id;
    const removedIdx = items.findIndex((it) => (it.lineId ?? it.id) === targetKey);
    removeItem(targetKey);
    setPendingRemoveItem(null);
    setEditMode(null);
    setSelectedIndex((prev) => {
      if (prev === null || removedIdx === -1) return null;
      const nextLength = items.length - 1;
      if (nextLength <= 0) return null;
      if (removedIdx < prev) return prev - 1;
      if (removedIdx === prev) return Math.min(prev, nextLength - 1);
      return prev;
    });
    toast.info(`"${pendingRemoveItem.nama_barang}" dihapus dari keranjang`);
    focusInput();
  }, [pendingRemoveItem, items, removeItem, setEditMode, setSelectedIndex, focusInput]);

  const totalBruto = getTotalBruto();
  const subtotalSebelumDiskon = getSubtotalSebelumDiskon();
  const totalDiskonItem = getTotalDiskonItem();
  const diskonGlobalNominal = getDiskonGlobalNominal();
  const diskonGlobalPersenPayload =
    diskonGlobalMode === 'persen' ? diskonGlobalValue : 0;
  const totalSistem = getTotalSistem();
  const {
    availableReturnCredits,
    handleToggleReturnId,
    handleSelectAllReturns,
    handleClearReturns,
    returnAllocationSummary,
    totalPotonganRetur,
    totalBayarSistem,
    returnAllocationsPayload,
  } = usePurchasingReturnCredits({
    selectedSupplierId,
    effectiveGudangId,
    editId,
    canViewHpp,
    totalSistem,
    selectedReturnIds,
    setSelectedReturnIds,
  });
  const selisih = totalSupplier > 0 ? totalSupplier - totalBayarSistem : 0;
  const isValid = totalSupplier === 0 || selisih === 0;

  const executeSimpan = async () => {
    if (items.length === 0) {
      toast.error('Keranjang belanja kosong');
      return;
    }

    await runWithLock(async () => {
      try {
        await submitPurchasingTransaction({
          editId,
          selectedSupplierId,
          tanggal,
          originalTanggal,
          nomorNota,
          diskonGlobalNominal,
          diskonGlobalPersenPayload,
          totalSupplier,
          returnAllocationsPayload,
          items,
          effectiveGudangId,
          defaultGudangId: defaultGudang?.id || null,
          supplier,
          sourceInquiry,
          onSavedItems: setLastPurchaseItems,
          onResetAfterSubmit: () => {
            reset();
            clearSelection();
            setSelectedSupplierId(null);
            setSelectedReturnIds([]);
            setSupplier('');
          },
          onClearLoadedEditId: () => {
            loadedEditIdRef.current = null;
          },
          onSetLastSavedPurchase: setLastSavedPurchase,
          onShowSuccessDialog: () => setShowSuccessDialog(true),
          onInvalidate: () => invalidatePurchasingMutation(queryClient),
          onNavigateHistory: () => router.push('/transactions/history?type=pembelian'),
          onNavigateInquiry: (inquiryId) => router.push(`/inquiry/${inquiryId}`),
        });
      } catch (err: any) {
        const msg = err?.message || 'Terjadi kesalahan saat menyimpan transaksi';
        if (msg.toLowerCase().includes('saldo retur')) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.transactions.availableReturnCreditsAll,
          });
        }
        toast.error(msg);
      }
    });
  };

  const handleRequestSimpan = useCallback(() => {
    if (items.length === 0) {
      toast.error('Keranjang belanja kosong');
      return;
    }
    setShowSaveConfirmDialog(true);
  }, [items.length]);

  const handleConfirmSimpan = async () => {
    setShowSaveConfirmDialog(false);
    setIsBottomSheetOpen(false);
    await executeSimpan();
  };

  const isAnyModalOpen =
    showNewItemDialog ||
    showImportWizard ||
    showOcrWizard ||
    showSuccessDialog ||
    showTransferOverwriteConfirm ||
    showResetConfirm ||
    showSaveConfirmDialog ||
    showBulkRemoveConfirm ||
    pendingRemoveItem !== null ||
    Boolean(confirmDiscontinuedItem);

  const isCsvFile = useCallback((file: File) => {
    const lowerName = file.name.toLowerCase();
    return (
      lowerName.endsWith('.csv') ||
      file.type === 'text/csv' ||
      file.type === 'application/csv'
    );
  }, []);

  const hasDraggedFiles = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    return Array.from(e.dataTransfer?.types ?? []).includes('Files');
  }, []);

  const handleOpenCsvFile = useCallback(
    (selectedFile: File) => {
      if (!canViewHpp) return;
      if (!isCsvFile(selectedFile)) {
        toast.error('Hanya file CSV (.csv) yang didukung');
        return;
      }
      setInitialImportFile(selectedFile);
      setShowImportWizard(true);
    },
    [canViewHpp, isCsvFile],
  );

  const handleTableDragEnter = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!canViewHpp || isAnyModalOpen || !hasDraggedFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      csvDragCounterRef.current += 1;
      setIsCsvDragging(true);
    },
    [canViewHpp, isAnyModalOpen, hasDraggedFiles],
  );

  const handleTableDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!canViewHpp || isAnyModalOpen || !hasDraggedFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    },
    [canViewHpp, isAnyModalOpen, hasDraggedFiles],
  );

  const handleTableDragLeave = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!canViewHpp || isAnyModalOpen || !hasDraggedFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      csvDragCounterRef.current = Math.max(0, csvDragCounterRef.current - 1);
      if (csvDragCounterRef.current === 0) {
        setIsCsvDragging(false);
      }
    },
    [canViewHpp, isAnyModalOpen, hasDraggedFiles],
  );

  const handleTableDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (!canViewHpp || isAnyModalOpen) return;
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      csvDragCounterRef.current = 0;
      setIsCsvDragging(false);

      const droppedFiles = Array.from(e.dataTransfer?.files ?? []);
      if (droppedFiles.length === 0) return;

      const csvFiles = droppedFiles.filter(isCsvFile);
      const imageFiles = droppedFiles.filter(isSupportedOcrImageFile);

      if (csvFiles.length === 1 && droppedFiles.length === 1) {
        handleOpenCsvFile(csvFiles[0]);
        return;
      }

      if (imageFiles.length === droppedFiles.length) {
        if (imageFiles.length > OCR_MAX_IMAGES) {
          toast.error(`Maksimal ${OCR_MAX_IMAGES} foto nota dapat dijatuhkan sekaligus`);
          return;
        }
        setInitialOcrFiles(imageFiles);
        setShowOcrWizard(true);
        return;
      }

      toast.error(
        `Harap jatuhkan 1 file CSV atau 1–${OCR_MAX_IMAGES} foto nota (JPG/PNG/WebP/HEIC), jangan dicampur`,
      );
    },
    [canViewHpp, isAnyModalOpen, hasDraggedFiles, handleOpenCsvFile, isCsvFile],
  );

  // Global Ctrl+V paste gambar nota langsung membuka modal OCR & auto-scan
  useEffect(() => {
    if (!canViewHpp || isAnyModalOpen || isCsvDragging) return;
    const handleGlobalPaste = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const imageFiles = extractClipboardOcrImages(items);
      if (imageFiles.length === 0) return;

      // Jangan ganggu paste teks normal pada input teks/barcode
      const hasPlainText = items.some((item) => item.kind === 'string' && item.type === 'text/plain');
      const target = e.target as HTMLElement | null;
      const isTextField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        Boolean(target?.isContentEditable);
      if (isTextField && hasPlainText) return;

      e.preventDefault();
      if (imageFiles.length > OCR_MAX_IMAGES) {
        toast.error(`Maksimal ${OCR_MAX_IMAGES} foto nota dapat di-paste sekaligus`);
        return;
      }
      setInitialOcrFiles(imageFiles);
      setShowOcrWizard(true);
    };
    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [canViewHpp, isAnyModalOpen, isCsvDragging]);

  const canTransferLastPurchase = useMemo(() => {
    if (!lastSavedPurchase?.id) return false;
    const roles = profile?.roles ?? [];
    const hasAnyRoleForTransfer = (targetRoles: string[]) => {
      if (roles.includes('admin')) return true;
      return targetRoles.some((r) => {
        if (r === 'kepala_cabang' || r === 'kepala_gudang') {
          return roles.includes('kepala_cabang') || roles.includes('kepala_gudang');
        }
        return roles.includes(r);
      });
    };
    return canUserTransferFromWarehouse({
      isAdmin,
      hasAnyRole: hasAnyRoleForTransfer,
      userGudangId: profile?.default_gudang_id,
      sourceGudangId: lastSavedPurchase.gudangId || defaultGudang?.id || null,
      activeWarehouseCount: gudangList.length,
    });
  }, [lastSavedPurchase, isAdmin, profile?.roles, profile?.default_gudang_id, defaultGudang?.id, gudangList.length]);

  const executeTransferFromLastPurchase = useCallback(async () => {
    if (!lastSavedPurchase?.id) return;
    setPreparingTransfer(true);
    try {
      const prefill = await buildPurchaseTransferPrefill({
        pembelian: {
          id: lastSavedPurchase.id,
          nomorNota: lastSavedPurchase.nomorNota,
          supplierNama: lastSavedPurchase.supplierNama,
          tanggal: lastSavedPurchase.tanggal,
          gudangId: lastSavedPurchase.gudangId,
          items: lastSavedPurchase.items,
        },
        fallbackGudangId: defaultGudang?.id || '',
        includeSupplierInLabel: canViewHpp,
      });

      if (prefill.items.length === 0) {
        toast.error(
          formatPrefillWarningMessage(prefill.warnings) ||
            'Tidak ada barang dengan stok tersedia untuk ditransfer.',
        );
        return;
      }

      useTransferStore.getState().prefillFromPembelian({
        pembelianId: prefill.pembelianId,
        pembelianLabel: prefill.pembelianLabel,
        gudangAsalId: prefill.gudangAsalId,
        catatan: prefill.catatan,
        items: prefill.items,
      });

      const warnMsg = formatPrefillWarningMessage(prefill.warnings);
      if (warnMsg) {
        toast.warning(warnMsg);
      }

      setShowTransferOverwriteConfirm(false);
      setShowSuccessDialog(false);
      router.push('/warehouse/transfers/new');
    } catch (err: any) {
      toast.error(err?.message || 'Gagal menyiapkan data transfer stok');
    } finally {
      setPreparingTransfer(false);
    }
  }, [lastSavedPurchase, defaultGudang?.id, canViewHpp, router]);

  const handleClickTransferAfterPurchase = useCallback(() => {
    if (!lastSavedPurchase?.id) return;
    if (useTransferStore.getState().items.length > 0) {
      setShowTransferOverwriteConfirm(true);
      return;
    }
    void executeTransferFromLastPurchase();
  }, [lastSavedPurchase, executeTransferFromLastPurchase]);

  usePembelianShortcuts({
    items,
    setSelectedIndex,
    setEditMode,
    setEditValue,
    removeItem: requestRemoveItem,
    selectedIndex,
    editMode,
    setShowResetConfirm,
    handleSimpan: handleRequestSimpan,
    submitting,
    canViewHpp,
    enabled: !isAnyModalOpen,
  });

  const performAddItem = useCallback(
    (item: import('@/types/inventory').InventoryItem & { barcode?: string }) => {
      addItem({
        id: item.id,
        barcode: item.kode_barcode,
        nama_barang: item.nama_barang,
        harga_jual: item.harga_jual,
        harga_beli: item.harga_beli_terakhir || 0,
        harga_beli_terakhir: item.harga_beli_terakhir || 0,
        // Diskon di inventory adalah diskon jual POS; pembelian baru selalu mulai dengan diskon beli 0
        diskon: 0,
        diskon_persen: 0,
        diskon_mode: 'rp',
        stok: item.stok,
        minimum_stock: item.minimum_stock,
        kategori: item.kategori,
      });
      focusInput();
      setLoading(false);
    },
    [addItem, focusInput],
  );

  const handleAddResolvedItem = useCallback(
    (item: import('@/types/inventory').InventoryItem & { barcode?: string }) => {
      if (item.is_discontinued) {
        setConfirmDiscontinuedItem(item);
        return;
      }
      performAddItem(item);
    },
    [performAddItem],
  );

  const handleConfirmDiscontinued = useCallback(async () => {
    if (!confirmDiscontinuedItem) return;
    try {
      setLoading(true);
      await inventoryApi.update(confirmDiscontinuedItem.id, { is_discontinued: false });
      performAddItem(confirmDiscontinuedItem);
    } catch (e) {
      console.error(e);
      toast.error('Gagal mengaktifkan barang.');
      setLoading(false);
    } finally {
      setConfirmDiscontinuedItem(null);
    }
  }, [confirmDiscontinuedItem, performAddItem]);

  const handleCreateNewItem = useCallback(
    async (data: {
      nama_barang: string;
      barcode: string;
      kategori: string;
      id_kategori?: string;
      harga_beli: number;
      harga_jual: number;
      diskon: number;
    }) => {
      try {
        const result = await inventoryApi.create({
          nama_barang: data.nama_barang,
          kode_barcode: data.barcode,
          id_kategori: data.id_kategori,
          kategori: data.kategori,
          harga_beli_terakhir: data.harga_beli,
          harga_jual: data.harga_jual,
          diskon: data.diskon,
        });
        if (!result.error && result.data) {
          handleAddResolvedItem({
            ...result.data,
            kategori:
              typeof result.data.id_kategori === 'object' && result.data.id_kategori !== null
                ? result.data.id_kategori
                : { id: result.data.id_kategori || '', nama: data.kategori },
          });
          setShowNewItemDialog(false);
          searchRef.current?.clearInput();
        } else if (result.error) {
          toast.error(result.error.message || 'Gagal membuat barang baru');
        }
      } catch (err) {
        console.error('Error creating item:', err);
        toast.error('Gagal membuat barang baru');
      }
    },
    [handleAddResolvedItem],
  );

  return {
    router, editIdParam, initialSearchParam, editId, isRevisionMode,
    sourceInquiry, clearSourceInquiry,
    tanggal, setTanggal, handleChangeTanggal, nomorNota, setNomorNota,
    searchRef, focusInput, loading, submitting, canViewHpp,
    selectedSupplierId, handleSelectSupplierChange, selectableSuppliers, supplier, setSupplier,
    totalSupplier, setTotalSupplier,
    handleAddResolvedItem, setNewItemBarcode, setNewItemName, setShowNewItemDialog,
    newItemBarcode, newItemName, showNewItemDialog, handleCreateNewItem,
    setInitialOcrFiles, setShowOcrWizard, showOcrWizard, initialOcrFiles,
    showImportWizard, setShowImportWizard, initialImportFile, setInitialImportFile,
    activeEditTransfers,
    selectedLineIds, clearSelection, handleBulkApplyDiscount, handleBulkResetDiscount, handleRequestBulkRemove,
    isCsvDragging, handleTableDragEnter, handleTableDragOver, handleTableDragLeave, handleTableDrop, handleOpenCsvFile,
    items, addItem, selectedIndex, setSelectedIndex, editMode, setEditMode, editValue, setEditValue,
    handleEditSubmit, handleEditKeyDown, updateDiskon, handleToggleSelectRow, handleToggleSelectAll, requestRemoveItem,
    totalBruto, totalDiskonItem, subtotalSebelumDiskon, diskonGlobalMode, diskonGlobalValue, diskonGlobalNominal,
    setDiskonGlobal, totalSistem, selisih, isValid,
    setShowResetConfirm, showResetConfirm, handleRequestSimpan, handleConfirmSimpan, itemsNaikCount, itemsTurunCount,
    isBottomSheetOpen, setIsBottomSheetOpen, selectedGudangNama, gudangList,
    availableReturnCredits, selectedReturnIds, setSelectedReturnIds,
    handleToggleReturnId, handleSelectAllReturns, handleClearReturns,
    returnAllocationSummary, totalPotonganRetur, returnAllocationsPayload, totalBayarSistem,
    showSaveConfirmDialog, setShowSaveConfirmDialog, showSuccessDialog, setShowSuccessDialog,
    lastSavedPurchase, lastPurchaseItems, canTransferLastPurchase, preparingTransfer,
    handleClickTransferAfterPurchase, resetBulkPrint, addBulkPrintItem,
    showTransferOverwriteConfirm, setShowTransferOverwriteConfirm, executeTransferFromLastPurchase,
    reset, pendingRemoveItem, setPendingRemoveItem, handleConfirmRemoveItem,
    showBulkRemoveConfirm, setShowBulkRemoveConfirm, singleBulkRemoveItem, executeBulkRemove,
    confirmDiscontinuedItem, setConfirmDiscontinuedItem, handleConfirmDiscontinued,
  };
}

function PembelianPageContent() {
  const s = usePembelianPageState();

  return (
    <ErrorBoundary>
      <AmbientLayout>
          <div className="flex min-h-[calc(100vh-2rem)] flex-col lg:h-[calc(100vh-2rem)]">
            {/* Source Inquiry Banner */}
            {s.sourceInquiry && !s.editId && (
              <SourceInquiryBanner
                nomorInquiry={s.sourceInquiry.nomorInquiry}
                itemCount={s.sourceInquiry.inquiryItemIds.length}
                onClear={s.clearSourceInquiry}
              />
            )}

            {/* Header Section */}
            <PurchasingHeaderSection
              editId={s.editId}
              isRevisionMode={s.isRevisionMode}
              tanggal={s.tanggal}
              nomorNota={s.nomorNota}
              onChangeTanggal={s.handleChangeTanggal}
              onChangeNomorNota={s.setNomorNota}
              searchRef={s.searchRef}
              initialSearchParam={s.initialSearchParam}
              loading={s.loading}
              submitting={s.submitting}
              canViewHpp={s.canViewHpp}
              selectedSupplierId={s.selectedSupplierId}
              selectableSuppliers={s.selectableSuppliers}
              totalSupplier={s.totalSupplier}
              onItemSelected={s.handleAddResolvedItem}
              onCreateNew={(barcode) => {
                const isLikelyBarcode = /^[A-Z0-9]{4,}$/i.test(barcode);
                s.setNewItemBarcode(isLikelyBarcode ? barcode : '');
                s.setNewItemName(isLikelyBarcode ? '' : barcode);
                s.setShowNewItemDialog(true);
              }}
              onOpenOcr={() => {
                s.setInitialOcrFiles([]);
                s.setShowOcrWizard(true);
              }}
              onSelectSupplier={(id, nama) => {
                s.handleSelectSupplierChange(id);
                s.setSupplier(nama);
              }}
              onChangeTotalSupplier={s.setTotalSupplier}
              onBack={() => navigateBackOrDashboard(s.router, '/dashboard')}
            />

            {s.editId && s.activeEditTransfers.length > 0 && (
              <ActiveEditTransfersNotice count={s.activeEditTransfers.length} />
            )}

            <PurchasingBulkActionBar
              selectedCount={s.selectedLineIds.size}
              canViewHpp={s.canViewHpp}
              onApplyDiscount={s.handleBulkApplyDiscount}
              onResetDiscount={s.handleBulkResetDiscount}
              onRemoveSelected={s.handleRequestBulkRemove}
              onClearSelection={s.clearSelection}
            />

            {/* Main Table Area */}
            <PurchasingCartDropZone
              isCsvDragging={s.isCsvDragging}
              canViewHpp={s.canViewHpp}
              onDragEnter={s.handleTableDragEnter}
              onDragOver={s.handleTableDragOver}
              onDragLeave={s.handleTableDragLeave}
              onDrop={s.handleTableDrop}
            >
              <ItemCart
                items={s.items}
                selectedIndex={s.selectedIndex}
                editMode={s.editMode}
                editValue={s.editValue}
                setSelectedIndex={s.setSelectedIndex}
                setEditMode={s.setEditMode}
                setEditValue={s.setEditValue}
                handleEditSubmit={s.handleEditSubmit}
                handleEditKeyDown={s.handleEditKeyDown}
                onUpdateDiskon={s.updateDiskon}
                selectedLineIds={s.selectedLineIds}
                onToggleSelectRow={s.handleToggleSelectRow}
                onToggleSelectAll={s.handleToggleSelectAll}
                removeItem={s.requestRemoveItem}
                canViewHpp={s.canViewHpp}
                onCsvFileSelected={s.canViewHpp ? s.handleOpenCsvFile : undefined}
                onOcrClick={
                  s.canViewHpp
                    ? () => {
                        s.setInitialOcrFiles([]);
                        s.setShowOcrWizard(true);
                      }
                    : undefined
                }
              />
            </PurchasingCartDropZone>

            <CheckoutPanel
              totalSebelumDiskon={s.totalBruto}
              totalDiskonItem={s.totalDiskonItem}
              subtotalSebelumDiskon={s.subtotalSebelumDiskon}
              diskonGlobalMode={s.diskonGlobalMode}
              diskonGlobalValue={s.diskonGlobalValue}
              diskonGlobalNominal={s.diskonGlobalNominal}
              onChangeDiskonGlobal={s.setDiskonGlobal}
              totalSistem={s.totalSistem}
              totalSupplier={s.totalSupplier}
              selisih={s.selisih}
              isValid={s.isValid}
              setShowResetConfirm={s.setShowResetConfirm}
              handleSimpan={s.handleRequestSimpan}
              submitting={s.submitting}
              itemsCount={s.items.length}
              itemsNaikCount={s.itemsNaikCount}
              itemsTurunCount={s.itemsTurunCount}
              editId={s.editId || s.editIdParam}
              isBottomSheetOpen={s.isBottomSheetOpen}
              setIsBottomSheetOpen={s.setIsBottomSheetOpen}
              tanggal={s.tanggal}
              setTanggal={s.handleChangeTanggal}
              nomorNota={s.nomorNota}
              setNomorNota={s.setNomorNota}
              selectedSupplierId={s.selectedSupplierId}
              setSelectedSupplierId={s.handleSelectSupplierChange}
              setSupplierName={s.setSupplier}
              supplierList={s.selectableSuppliers}
              setTotalSupplier={s.setTotalSupplier}
              canViewHpp={s.canViewHpp}
              selectedGudangNama={s.selectedGudangNama}
              availableReturnCredits={s.availableReturnCredits}
              selectedReturnIds={s.selectedReturnIds}
              onToggleReturnId={s.handleToggleReturnId}
              onSelectAllReturns={s.handleSelectAllReturns}
              onClearReturns={s.handleClearReturns}
              returnAllocationSummary={s.returnAllocationSummary}
            />
          </div>

          <NewItemDialog
            open={s.showNewItemDialog}
            initialBarcode={s.newItemBarcode}
            initialName={s.newItemName}
            onClose={() => {
              s.setShowNewItemDialog(false);
              s.focusInput();
            }}
            onSubmit={s.handleCreateNewItem}
          />

          <PurchaseImportWizards
            showImportWizard={s.showImportWizard}
            initialImportFile={s.initialImportFile}
            showOcrWizard={s.showOcrWizard}
            initialOcrFiles={s.initialOcrFiles}
            isRevisionMode={s.isRevisionMode}
            tanggal={s.tanggal}
            nomorNota={s.nomorNota}
            selectedSupplierId={s.selectedSupplierId}
            diskonGlobalMode={s.diskonGlobalMode}
            diskonGlobalValue={s.diskonGlobalValue}
            totalSupplier={s.totalSupplier || 0}
            selectableSuppliers={s.selectableSuppliers}
            addItem={s.addItem}
            setTanggal={s.setTanggal}
            setNomorNota={s.setNomorNota}
            handleSelectSupplierChange={s.handleSelectSupplierChange}
            setSupplier={s.setSupplier}
            setDiskonGlobal={s.setDiskonGlobal}
            setTotalSupplier={s.setTotalSupplier}
            onCloseCsv={() => {
              s.setShowImportWizard(false);
              s.setInitialImportFile(null);
              s.focusInput();
            }}
            onCloseOcr={() => {
              s.setShowOcrWizard(false);
              s.setInitialOcrFiles([]);
              s.focusInput();
            }}
          />

          {/* Modal Konfirmasi Simpan Pembelian (F9 / Klik Simpan) */}
          <SavePurchaseConfirmModal
            isOpen={s.showSaveConfirmDialog}
            onClose={() => s.setShowSaveConfirmDialog(false)}
            editId={s.editId}
            selectedGudangNama={s.selectedGudangNama}
            supplier={s.supplier}
            nomorNota={s.nomorNota}
            tanggal={s.tanggal}
            items={s.items}
            canViewHpp={s.canViewHpp}
            totalBruto={s.totalBruto}
            totalDiskonItem={s.totalDiskonItem}
            diskonGlobalNominal={s.diskonGlobalNominal}
            diskonGlobalMode={s.diskonGlobalMode}
            diskonGlobalValue={s.diskonGlobalValue}
            subtotalSebelumDiskon={s.subtotalSebelumDiskon}
            totalSistem={s.totalSistem}
            totalPotonganRetur={s.totalPotonganRetur}
            returnAllocationsCount={s.returnAllocationsPayload.length}
            totalBayarSistem={s.totalBayarSistem}
            itemsNaikCount={s.itemsNaikCount}
            totalSupplier={s.totalSupplier}
            selisih={s.selisih}
            submitting={s.submitting}
            onConfirm={s.handleConfirmSimpan}
          />

          <PurchaseSuccessModal
            isOpen={s.showSuccessDialog}
            onClose={() => s.setShowSuccessDialog(false)}
            gudangNama={
              s.gudangList.find((g) => g.id === s.lastSavedPurchase?.gudangId)?.nama ||
              s.selectedGudangNama
            }
            canTransferLastPurchase={s.canTransferLastPurchase}
            preparingTransfer={s.preparingTransfer}
            onTransfer={s.handleClickTransferAfterPurchase}
            onPrintLabels={() => {
              queueBulkPrintLabels(s.lastPurchaseItems, s.resetBulkPrint, s.addBulkPrintItem);
              s.router.push('/bulk-print');
            }}
          />

          <PurchaseConfirmDialogs
            showTransferOverwriteConfirm={s.showTransferOverwriteConfirm}
            transferCartCount={useTransferStore.getState().items.length}
            preparingTransfer={s.preparingTransfer}
            onConfirmTransferOverwrite={() => void s.executeTransferFromLastPurchase()}
            onCancelTransferOverwrite={() => s.setShowTransferOverwriteConfirm(false)}
            showResetConfirm={s.showResetConfirm}
            onConfirmReset={() => {
              s.reset();
              s.clearSelection();
              s.setSelectedReturnIds([]);
              s.setTotalSupplier(0);
              s.focusInput();
              s.setShowResetConfirm(false);
              s.setIsBottomSheetOpen(false);
            }}
            onCancelReset={() => s.setShowResetConfirm(false)}
            pendingRemoveItemName={s.pendingRemoveItem?.nama_barang ?? null}
            onConfirmRemoveItem={s.handleConfirmRemoveItem}
            onCancelRemoveItem={() => s.setPendingRemoveItem(null)}
            showBulkRemoveConfirm={s.showBulkRemoveConfirm}
            singleBulkRemoveItemName={s.singleBulkRemoveItem?.nama_barang ?? null}
            selectedLineCount={s.selectedLineIds.size}
            onConfirmBulkRemove={s.executeBulkRemove}
            onCancelBulkRemove={() => s.setShowBulkRemoveConfirm(false)}
            confirmDiscontinuedItemName={s.confirmDiscontinuedItem?.nama_barang ?? null}
            onConfirmDiscontinued={s.handleConfirmDiscontinued}
            onCancelDiscontinued={() => {
              s.setConfirmDiscontinuedItem(null);
              s.focusInput();
            }}
          />
      </AmbientLayout>
    </ErrorBoundary>
  );
}

export default function PembelianPage() {
  return (
    <RoleGuard
      mode="page"
      roles={['kepala_gudang', 'kepala_cabang', 'finance']}
      description="Halaman Pembelian Stok hanya dapat diakses oleh Administrator, Kepala Cabang, Kepala Gudang, atau Finance."
    >
      <Suspense fallback={<PageLoadingSpinner />}>
        <PembelianPageContent />
      </Suspense>
    </RoleGuard>
  );
}

interface SavePurchaseConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  editId: string | null;
  selectedGudangNama: string;
  supplier: string;
  nomorNota: string;
  tanggal: string;
  items: Array<{ qty?: number }>;
  canViewHpp: boolean;
  totalBruto: number;
  totalDiskonItem: number;
  diskonGlobalNominal: number;
  diskonGlobalMode: 'rp' | 'persen';
  diskonGlobalValue: number;
  subtotalSebelumDiskon: number;
  totalSistem: number;
  totalPotonganRetur: number;
  returnAllocationsCount: number;
  totalBayarSistem: number;
  itemsNaikCount: number;
  totalSupplier: number;
  selisih: number;
  submitting: boolean;
  onConfirm: () => void;
}

function SavePurchaseConfirmModal({
  isOpen,
  onClose,
  editId,
  selectedGudangNama,
  supplier,
  nomorNota,
  tanggal,
  items,
  canViewHpp,
  totalBruto,
  totalDiskonItem,
  diskonGlobalNominal,
  diskonGlobalMode,
  diskonGlobalValue,
  subtotalSebelumDiskon,
  totalSistem,
  totalPotonganRetur,
  returnAllocationsCount,
  totalBayarSistem,
  itemsNaikCount,
  totalSupplier,
  selisih,
  submitting,
  onConfirm,
}: SavePurchaseConfirmModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editId ? 'Konfirmasi Simpan Revisi' : 'Konfirmasi Simpan Pembelian'}
      size="md"
      isBottomSheetOnMobile
      nested
    >
      <div className="space-y-4 p-5">
        <p className="text-sm text-neutral-600 dark:text-neutral-300">
          Pastikan ringkasan transaksi pembelian berikut sudah sesuai sebelum disimpan ke sistem:
        </p>

        <div className="space-y-2.5 rounded-2xl border border-neutral-200/80 bg-neutral-50/70 p-4 dark:border-neutral-800/80 dark:bg-neutral-900/50">
          <div className="flex justify-between text-sm">
            <span className="text-neutral-500 dark:text-neutral-400">Gudang Masuk</span>
            <span className="inline-flex items-center gap-1 font-semibold text-neutral-900 dark:text-white">
              <IconBuildingWarehouse size={14} className="text-brand-600 dark:text-brand-400" />
              {selectedGudangNama}
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-neutral-500 dark:text-neutral-400">Supplier</span>
            <span className="font-semibold text-neutral-900 dark:text-white">
              {supplier || 'Tanpa Supplier (Umum)'}
            </span>
          </div>
          {nomorNota && (
            <div className="flex justify-between text-sm">
              <span className="text-neutral-500 dark:text-neutral-400">Nomor Nota</span>
              <span className="font-mono font-medium text-neutral-900 dark:text-white">
                {nomorNota}
              </span>
            </div>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-neutral-500 dark:text-neutral-400">Tanggal</span>
            <span className="font-medium text-neutral-900 dark:text-white">{tanggal}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-neutral-500 dark:text-neutral-400">Jumlah Macam Barang</span>
            <span className="font-semibold text-neutral-900 dark:text-white">
              {items.length} macam
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-neutral-500 dark:text-neutral-400">Total Qty Fisik</span>
            <span className="font-semibold text-neutral-900 dark:text-white">
              {items.reduce((acc, it) => acc + (it.qty || 0), 0)} unit
            </span>
          </div>
          {canViewHpp && (totalDiskonItem > 0 || diskonGlobalNominal > 0) && (
            <>
              <div className="flex justify-between border-t border-neutral-200 pt-2 text-sm dark:border-neutral-700/60">
                <span className="text-neutral-500 dark:text-neutral-400">Total Sebelum Diskon</span>
                <span className="font-semibold text-neutral-900 tabular-nums dark:text-white">
                  {formatCurrency(totalBruto)}
                </span>
              </div>
              {totalDiskonItem > 0 && (
                <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-400">
                  <span>Diskon Item</span>
                  <span className="font-semibold tabular-nums">
                    -{formatCurrency(totalDiskonItem)}
                  </span>
                </div>
              )}
              {diskonGlobalNominal > 0 && (
                <div className="flex justify-between text-sm text-emerald-700 dark:text-emerald-400">
                  <span>
                    Diskon Global
                    {diskonGlobalMode === 'persen' && diskonGlobalValue > 0
                      ? ` (${diskonGlobalValue}%)`
                      : ''}
                    {diskonGlobalMode === 'persen' && totalDiskonItem > 0 && (
                      <span className="ml-1 text-[11px] font-normal text-neutral-400 dark:text-neutral-500">
                        (dari subtotal {formatCurrency(subtotalSebelumDiskon)})
                      </span>
                    )}
                  </span>
                  <span className="font-semibold tabular-nums">
                    -{formatCurrency(diskonGlobalNominal)}
                  </span>
                </div>
              )}
            </>
          )}
          <div className="flex items-baseline justify-between border-t border-neutral-200 pt-2 dark:border-neutral-700/60">
            <span className="text-sm font-bold text-neutral-700 dark:text-neutral-200">
              Total Transaksi
            </span>
            <span className="text-brand-600 dark:text-brand-400 text-lg font-black tabular-nums">
              {formatCurrency(totalSistem)}
            </span>
          </div>
          {canViewHpp && totalPotonganRetur > 0 && (
            <>
              <div className="flex items-center justify-between text-sm text-sky-700 dark:text-sky-300">
                <span>Potongan Saldo Retur ({returnAllocationsCount} dok)</span>
                <span className="font-bold tabular-nums">
                  -{formatCurrency(totalPotonganRetur)}
                </span>
              </div>
              <div className="flex items-baseline justify-between border-t border-dashed border-neutral-200 pt-2 dark:border-neutral-700/60">
                <span className="text-sm font-bold text-neutral-900 dark:text-white">
                  Total Bayar Bersih
                </span>
                <span className="text-lg font-black text-emerald-600 tabular-nums dark:text-emerald-400">
                  {formatCurrency(totalBayarSistem)}
                </span>
              </div>
            </>
          )}
        </div>

        {itemsNaikCount > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50/70 p-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
            <IconTrendingUp
              className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400"
              size={16}
              stroke={2.5}
            />
            <div>
              <span className="font-bold">Perhatian Kenaikan Harga: </span>
              Terdapat <span className="font-black underline">{itemsNaikCount} barang</span> yang
              harga beli realnya naik dibanding harga beli terakhir di sistem.
            </div>
          </div>
        )}

        {totalSupplier > 0 && selisih !== 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
            <IconAlertTriangle
              className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
              size={16}
            />
            <div>
              <span className="font-bold">Perbedaan Total Nota: </span>
              {totalPotonganRetur > 0 && totalSupplier === totalSistem
                ? `Total Tagihan Supplier (${formatCurrency(totalSupplier)}) masih sama dengan Total Bruto sebelum dikurangi Potongan Retur (${formatCurrency(totalPotonganRetur)}). Seharusnya Total Tagihan Akhir adalah ${formatCurrency(totalBayarSistem)}.`
                : `Terdapat selisih ${formatCurrency(Math.abs(selisih))} antara Total Tagihan Supplier (${formatCurrency(totalSupplier)}) dan ${totalPotonganRetur > 0 ? 'Total Bayar Bersih' : 'Total Sistem'} (${formatCurrency(totalBayarSistem)}).`}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <Button
            variant="subtle"
            size="sm"
            className="whitespace-nowrap"
            onClick={onClose}
            disabled={submitting}
          >
            Periksa Kembali
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="whitespace-nowrap"
            onClick={onConfirm}
            disabled={submitting}
            leftIcon={submitting ? undefined : <IconCheck size={16} />}
          >
            {submitting ? 'Menyimpan...' : 'Simpan Transaksi'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

interface PurchaseSuccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  gudangNama: string;
  canTransferLastPurchase: boolean;
  preparingTransfer: boolean;
  onTransfer: () => void;
  onPrintLabels: () => void;
}

function PurchaseSuccessModal({
  isOpen,
  onClose,
  gudangNama,
  canTransferLastPurchase,
  preparingTransfer,
  onTransfer,
  onPrintLabels,
}: PurchaseSuccessModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Pembelian Berhasil"
      isBottomSheetOnMobile
    >
      <div className="p-6">
        <p className="mb-6 text-neutral-600 dark:text-neutral-400">
          Transaksi pembelian berhasil disimpan ke{' '}
          <strong className="text-neutral-900 dark:text-white">{gudangNama}</strong>. Anda dapat
          langsung mencetak label barcode atau mendistribusikan barang ke gudang lain.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end sm:gap-2.5">
          <Button
            variant="subtle"
            size="sm"
            className="w-full whitespace-nowrap sm:w-auto"
            onClick={onClose}
          >
            Nanti Saja
          </Button>
          {canTransferLastPurchase && (
            <Button
              variant="secondary"
              size="sm"
              className="w-full whitespace-nowrap sm:w-auto"
              leftIcon={<IconTruckDelivery size={16} />}
              disabled={preparingTransfer}
              onClick={onTransfer}
            >
              {preparingTransfer ? 'Menyiapkan...' : 'Transfer ke Gudang Lain'}
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            className="w-full whitespace-nowrap sm:w-auto"
            leftIcon={<IconPrinter size={16} />}
            onClick={onPrintLabels}
          >
            Cetak Label Sekarang
          </Button>
        </div>
      </div>
    </Modal>
  );
}

interface PurchaseImportWizardsProps {
  showImportWizard: boolean;
  initialImportFile: File | null;
  showOcrWizard: boolean;
  initialOcrFiles: File[];
  isRevisionMode: boolean;
  tanggal: string;
  nomorNota: string;
  selectedSupplierId: string | null;
  diskonGlobalMode: 'rp' | 'persen';
  diskonGlobalValue: number;
  totalSupplier: number;
  selectableSuppliers: Array<{ id: string; nama: string; kontak?: string | null }>;
  addItem: (item: any, qty: number) => void;
  setTanggal: (val: string) => void;
  setNomorNota: (val: string) => void;
  handleSelectSupplierChange: (id: string | null) => void;
  setSupplier: (nama: string) => void;
  setDiskonGlobal: (val: number, mode: 'rp' | 'persen') => void;
  setTotalSupplier: (val: number) => void;
  onCloseCsv: () => void;
  onCloseOcr: () => void;
}

function PurchaseImportWizards({
  showImportWizard,
  initialImportFile,
  showOcrWizard,
  initialOcrFiles,
  isRevisionMode,
  tanggal,
  nomorNota,
  selectedSupplierId,
  diskonGlobalMode,
  diskonGlobalValue,
  totalSupplier,
  selectableSuppliers,
  addItem,
  setTanggal,
  setNomorNota,
  handleSelectSupplierChange,
  setSupplier,
  setDiskonGlobal,
  setTotalSupplier,
  onCloseCsv,
  onCloseOcr,
}: PurchaseImportWizardsProps) {
  return (
    <>
      <ImportCSVWizard
        open={showImportWizard}
        initialFile={initialImportFile}
        onClose={onCloseCsv}
        onComplete={(
          importedItems: {
            item: import('@/types/inventory').InventoryItem;
            qty: number;
            harga_beli: number;
          }[],
        ) => {
          importedItems.forEach(({ item, qty, harga_beli }) => {
            addItem(
              {
                ...item,
                barcode: item.kode_barcode || item.barcode,
                harga_beli: harga_beli || item.harga_beli_terakhir || 0,
                harga_beli_terakhir: item.harga_beli_terakhir || 0,
                diskon: 0,
                diskon_persen: 0,
                diskon_mode: 'rp',
              },
              qty,
            );
          });
          onCloseCsv();
          toast.success(`${importedItems.length} macam barang berhasil diimpor`);
        }}
      />

      <ImportOCRWizard
        open={showOcrWizard}
        initialFiles={initialOcrFiles}
        lockTanggal={isRevisionMode}
        currentHeader={{
          tanggal,
          nomorNota,
          supplierId: selectedSupplierId,
          diskonGlobalMode,
          diskonGlobalValue,
          totalSupplier,
        }}
        suppliers={selectableSuppliers}
        onClose={onCloseOcr}
        onComplete={({
          items: importedItems,
          headerUpdates,
        }: {
          items: OcrImportedItem[];
          headerUpdates: OcrHeaderUpdates;
        }) => {
          importedItems.forEach(({ item, qty, harga_beli, diskon_mode, diskon_value }) => {
            addItem(
              {
                ...item,
                barcode: item.kode_barcode || item.barcode,
                harga_beli: harga_beli || item.harga_beli_terakhir || 0,
                harga_beli_terakhir: item.harga_beli_terakhir || 0,
                diskon: diskon_mode === 'rp' ? diskon_value : 0,
                diskon_persen: diskon_mode === 'persen' ? diskon_value : 0,
                diskon_mode,
              },
              qty,
            );
          });

          if (!isRevisionMode && headerUpdates.tanggal) setTanggal(headerUpdates.tanggal);
          if (headerUpdates.nomorNota !== undefined) setNomorNota(headerUpdates.nomorNota);
          if (headerUpdates.supplierId) {
            handleSelectSupplierChange(headerUpdates.supplierId);
            if (headerUpdates.supplierNama) setSupplier(headerUpdates.supplierNama);
          }
          if (
            headerUpdates.diskonGlobalMode !== undefined &&
            headerUpdates.diskonGlobalValue !== undefined
          ) {
            setDiskonGlobal(headerUpdates.diskonGlobalValue, headerUpdates.diskonGlobalMode);
          }
          if (headerUpdates.totalSupplier !== undefined) {
            setTotalSupplier(headerUpdates.totalSupplier);
          }

          onCloseOcr();
          toast.success(`${importedItems.length} macam barang dari scan nota ditambahkan`);
        }}
      />
    </>
  );
}

interface PurchaseConfirmDialogsProps {
  showTransferOverwriteConfirm: boolean;
  transferCartCount: number;
  preparingTransfer: boolean;
  onConfirmTransferOverwrite: () => void;
  onCancelTransferOverwrite: () => void;
  showResetConfirm: boolean;
  onConfirmReset: () => void;
  onCancelReset: () => void;
  pendingRemoveItemName: string | null;
  onConfirmRemoveItem: () => void;
  onCancelRemoveItem: () => void;
  showBulkRemoveConfirm: boolean;
  singleBulkRemoveItemName: string | null;
  selectedLineCount: number;
  onConfirmBulkRemove: () => void;
  onCancelBulkRemove: () => void;
  confirmDiscontinuedItemName: string | null;
  onConfirmDiscontinued: () => void;
  onCancelDiscontinued: () => void;
}

function PurchaseConfirmDialogs({
  showTransferOverwriteConfirm,
  transferCartCount,
  preparingTransfer,
  onConfirmTransferOverwrite,
  onCancelTransferOverwrite,
  showResetConfirm,
  onConfirmReset,
  onCancelReset,
  pendingRemoveItemName,
  onConfirmRemoveItem,
  onCancelRemoveItem,
  showBulkRemoveConfirm,
  singleBulkRemoveItemName,
  selectedLineCount,
  onConfirmBulkRemove,
  onCancelBulkRemove,
  confirmDiscontinuedItemName,
  onConfirmDiscontinued,
  onCancelDiscontinued,
}: PurchaseConfirmDialogsProps) {
  return (
    <>
      <ConfirmDialog
        isOpen={showTransferOverwriteConfirm}
        title="Timpa Draft Transfer?"
        message={`Keranjang transfer stok saat ini masih berisi ${transferCartCount} barang. Timpa daftar tersebut dengan barang dari transaksi pembelian ini?`}
        confirmLabel="Ya, Timpa"
        cancelLabel="Batal"
        isLoading={preparingTransfer}
        onConfirm={onConfirmTransferOverwrite}
        onCancel={onCancelTransferOverwrite}
      />

      <ConfirmDialog
        isOpen={showResetConfirm}
        title="Konfirmasi Reset"
        message="Apakah Anda yakin ingin mengosongkan daftar pembelian? Semua item yang telah dimasukkan akan dihapus."
        confirmLabel="Ya, Reset"
        cancelLabel="Batal"
        onConfirm={onConfirmReset}
        onCancel={onCancelReset}
        danger={true}
      />

      <ConfirmDialog
        isOpen={pendingRemoveItemName !== null}
        title="Hapus Barang?"
        message={`Apakah Anda yakin ingin menghapus "${pendingRemoveItemName ?? ''}" dari keranjang pembelian?`}
        confirmLabel="Ya, Hapus"
        cancelLabel="Batal"
        onConfirm={onConfirmRemoveItem}
        onCancel={onCancelRemoveItem}
        danger={true}
      />

      <ConfirmDialog
        isOpen={showBulkRemoveConfirm}
        title="Hapus Barang Terpilih"
        message={
          singleBulkRemoveItemName
            ? `Apakah Anda yakin ingin menghapus "${singleBulkRemoveItemName}" dari keranjang pembelian?`
            : `Apakah Anda yakin ingin menghapus ${selectedLineCount} barang terpilih dari keranjang pembelian?`
        }
        confirmLabel={
          selectedLineCount === 1 ? 'Ya, Hapus' : `Ya, Hapus (${selectedLineCount})`
        }
        cancelLabel="Batal"
        onConfirm={onConfirmBulkRemove}
        onCancel={onCancelBulkRemove}
        danger={true}
      />

      <ConfirmDialog
        isOpen={!!confirmDiscontinuedItemName}
        title="Aktifkan Barang"
        message={`Barang "${confirmDiscontinuedItemName}" saat ini berstatus Discontinue. Yakin ingin menambahkannya ke daftar pembelian? (Status barang akan otomatis kembali aktif).`}
        confirmLabel="Ya, Aktifkan"
        cancelLabel="Batal"
        onConfirm={onConfirmDiscontinued}
        onCancel={onCancelDiscontinued}
      />
    </>
  );
}

interface PurchasingHeaderSectionProps {
  editId: string | null;
  isRevisionMode: boolean;
  tanggal: string;
  nomorNota: string;
  onChangeTanggal: (val: string) => void;
  onChangeNomorNota: (val: string) => void;
  searchRef: React.RefObject<SharedBarcodeSearchRef | null>;
  initialSearchParam?: string;
  loading: boolean;
  submitting: boolean;
  canViewHpp: boolean;
  selectedSupplierId: string | null;
  selectableSuppliers: Array<{ id: string; nama: string; kontak?: string | null }>;
  totalSupplier: number;
  onItemSelected: (item: import('@/types/inventory').InventoryItem & { barcode?: string }) => void;
  onCreateNew: (barcode: string) => void;
  onOpenOcr: () => void;
  onSelectSupplier: (id: string | null, nama: string) => void;
  onChangeTotalSupplier: (val: number) => void;
  onBack: () => void;
}

function PurchasingHeaderSection({
  editId,
  isRevisionMode,
  tanggal,
  nomorNota,
  onChangeTanggal,
  onChangeNomorNota,
  searchRef,
  initialSearchParam,
  loading,
  submitting,
  canViewHpp,
  selectedSupplierId,
  selectableSuppliers,
  totalSupplier,
  onItemSelected,
  onCreateNew,
  onOpenOcr,
  onSelectSupplier,
  onChangeTotalSupplier,
  onBack,
}: PurchasingHeaderSectionProps) {
  return (
    <div className="mb-4 flex-shrink-0 lg:mb-6">
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3 pl-2 lg:gap-4 lg:pl-0">
          <button
            onClick={onBack}
            className="-ml-2 rounded-xl p-2 text-neutral-600 transition-all hover:bg-neutral-100 active:scale-95 lg:hidden dark:text-neutral-400 dark:hover:bg-neutral-800"
          >
            <IconArrowLeft className="h-6 w-6" />
          </button>
          <IconShoppingCart
            className="text-brand-500 hidden h-6 w-6 shrink-0 lg:block lg:h-8 lg:w-8"
            stroke={1.5}
          />
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-neutral-900 lg:text-3xl dark:text-white">
              {editId ? 'Revisi Transaksi' : 'Transaksi Baru'}
            </h1>
            <p className="mt-0.5 hidden md:block text-xs font-medium text-neutral-500 lg:mt-2 lg:text-base dark:text-neutral-400">
              {editId
                ? 'Ubah detail barang, supplier, dan faktur untuk transaksi pembelian'
                : 'Catat pembelian barang dari supplier (barang masuk)'}
            </p>
          </div>
        </div>

        <div className="hidden items-end gap-3 lg:gap-4 xl:flex">
          <div className="min-w-[140px] flex-1">
            <DateInput
              value={tanggal}
              onChange={onChangeTanggal}
              label={isRevisionMode ? 'Tanggal (Terkunci)' : 'Tanggal:'}
              title={isRevisionMode ? 'Tanggal nota tidak dapat diubah saat revisi' : undefined}
              disabled={isRevisionMode}
              inputSize="md"
            />
          </div>
          <div className="min-w-[140px] flex-1">
            <TextInput
              label="Nota:"
              value={nomorNota}
              onChange={(e) => onChangeNomorNota(e.target.value)}
              placeholder="Nomor nota..."
              inputSize="md"
            />
          </div>
        </div>
      </div>

      <div className="relative z-10 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="flex w-full flex-1 gap-2">
          <SharedBarcodeSearch
            ref={searchRef}
            onItemSelected={onItemSelected}
            allowCreateNew={true}
            initialQuery={initialSearchParam}
            onCreateNew={onCreateNew}
            disabled={loading || submitting}
            trailingAction={
              canViewHpp
                ? {
                    icon: <IconCamera size={18} />,
                    label: 'Scan Nota (OCR)',
                    onClick: onOpenOcr,
                  }
                : undefined
            }
          />
        </div>

        <div className="animate-fade-in-up hidden xl:block">
          <SelectInput
            label="Supplier"
            value={selectedSupplierId || ''}
            onChange={(id) => {
              const s = selectableSuppliers.find((x) => x.id === id);
              onSelectSupplier(id || null, s ? s.nama : '');
            }}
            options={selectableSuppliers.map((s) => ({
              value: s.id,
              label: s.nama + (s.kontak ? ` (${s.kontak})` : ''),
            }))}
            placeholder="-- Pilih Supplier --"
            className="min-w-[18rem]"
          />
        </div>

        {canViewHpp && (
          <div className="hidden min-w-[18rem] flex-col gap-2 xl:flex">
            <label className="text-sm font-semibold text-neutral-600 dark:text-neutral-300">
              Total Tagihan:
            </label>
            <PriceInput
              value={totalSupplier || 0}
              onChange={onChangeTotalSupplier}
              className="focus:border-brand-500 focus:shadow-brand w-full rounded-xl border border-white/40 bg-white/50 px-4 py-3 shadow-sm backdrop-blur-md transition-all focus:outline-none dark:border-white/10 dark:bg-neutral-900/50"
              placeholder="0"
              min={0}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function PurchasingCartDropZone({
  isCsvDragging,
  canViewHpp,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  children,
}: {
  isCsvDragging: boolean;
  canViewHpp: boolean;
  onDragEnter: React.DragEventHandler<HTMLDivElement>;
  onDragOver: React.DragEventHandler<HTMLDivElement>;
  onDragLeave: React.DragEventHandler<HTMLDivElement>;
  onDrop: React.DragEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}) {
  return (
    <div
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`relative shadow-elevated mb-6 flex min-h-[400px] flex-1 flex-col overflow-hidden rounded-3xl border bg-white/70 backdrop-blur-xl transition-colors lg:min-h-0 dark:bg-neutral-900/60 ${
        isCsvDragging
          ? 'border-2 border-dashed border-brand-500'
          : 'border-white/40 dark:border-white/10'
      }`}
    >
      {isCsvDragging && canViewHpp && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 rounded-3xl bg-brand-50/90 px-6 text-center backdrop-blur-sm dark:bg-brand-950/85">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-dashed border-brand-500 bg-white text-brand-600 shadow-sm dark:bg-neutral-900 dark:text-brand-400">
            <IconFileImport size={30} stroke={1.75} />
          </div>
          <p className="text-lg font-bold text-brand-800 dark:text-brand-200">
            Lepaskan file CSV atau foto nota
          </p>
          <p className="max-w-sm text-sm text-brand-700/80 dark:text-brand-300/80">
            1 file CSV membuka impor kolom; 1–{OCR_MAX_IMAGES} foto (JPG/PNG/WebP/HEIC) membuka Scan
            Nota (OCR).
          </p>
        </div>
      )}
      {children}
    </div>
  );
}

interface SubmitPurchasingParams {
  editId: string | null;
  selectedSupplierId: string | null;
  tanggal: string;
  originalTanggal: string | null;
  nomorNota: string;
  diskonGlobalNominal: number;
  diskonGlobalPersenPayload: number;
  totalSupplier: number;
  returnAllocationsPayload: Array<{ pembelian_return_id: string; nominal: number }>;
  items: CartItem[];
  effectiveGudangId: string | null;
  defaultGudangId: string | null;
  supplier: string;
  sourceInquiry: ReturnType<typeof usePembelianStore.getState>['sourceInquiry'];
  onSavedItems: (items: CartItem[]) => void;
  onResetAfterSubmit: () => void;
  onClearLoadedEditId: () => void;
  onSetLastSavedPurchase: (data: {
    id: string;
    nomorNota: string;
    supplierNama: string | null;
    tanggal: string;
    gudangId: string | null;
    items: CartItem[];
  }) => void;
  onShowSuccessDialog: () => void;
  onInvalidate: () => Promise<void>;
  onNavigateHistory: () => void;
  onNavigateInquiry: (inquiryId: string) => void;
}

async function submitPurchasingTransaction(params: SubmitPurchasingParams) {
  if (params.editId) {
    const result = await purchaseApi.updateBatch({
      pembelian_id: params.editId,
      supplier_id: params.selectedSupplierId,
      tanggal: params.originalTanggal || params.tanggal,
      nomor_nota: params.nomorNota,
      diskon_nominal: params.diskonGlobalNominal,
      diskon_persen: params.diskonGlobalPersenPayload,
      total_supplier: params.totalSupplier,
      return_allocations: params.returnAllocationsPayload,
      items: params.items.map((item) => ({
        id: item.id,
        pembelian_item_id: item.pembelian_item_id,
        nama_barang: item.nama_barang,
        qty: item.qty,
        harga_beli: item.harga_beli || 0,
        harga_final: item.harga_final ?? item.harga_beli ?? 0,
        harga_jual: item.harga_jual,
        diskon: item.diskon || 0,
        diskon_persen: item.diskon_persen || 0,
      })),
    });

    if (result.error) {
      throw new Error(result.error.message || 'Gagal merevisi transaksi');
    }

    toast.success('Revisi transaksi berhasil disimpan');
    params.onSavedItems([...params.items]);
    params.onClearLoadedEditId();
    params.onResetAfterSubmit();
    await params.onInvalidate();
    params.onNavigateHistory();
    return;
  }

  const pembelianItems = params.items.map((item) => ({
    inventory_id: item.id,
    barcode: item.barcode,
    nama_barang: item.nama_barang,
    qty: item.qty,
    harga_beli: item.harga_beli || 0,
    harga_jual: item.harga_jual,
    diskon: item.diskon || 0,
    diskon_persen: item.diskon_persen || 0,
    harga_final: item.harga_final ?? item.harga_beli ?? 0,
    subtotal: item.subtotal,
  }));

  const result = await purchaseApi.submit({
    supplier_id: params.selectedSupplierId,
    tanggal: params.tanggal,
    nomor_nota: params.nomorNota,
    gudang_id: params.effectiveGudangId || undefined,
    items: pembelianItems as any[],
    total_supplier: params.totalSupplier,
    diskon_nominal: params.diskonGlobalNominal,
    diskon_persen: params.diskonGlobalPersenPayload,
    return_allocations: params.returnAllocationsPayload,
  });

  if (result.error) {
    throw new Error(result.error.message || 'Gagal menyimpan transaksi');
  }

  const savedPembelianId = String(result.data?.pembelian_id || '');
  const activeInquiry = params.sourceInquiry;
  toast.success('Transaksi berhasil disimpan');
  params.onSavedItems([...params.items]);
  params.onSetLastSavedPurchase({
    id: savedPembelianId,
    nomorNota: params.nomorNota,
    supplierNama: params.supplier || null,
    tanggal: params.tanggal,
    gudangId: params.effectiveGudangId || params.defaultGudangId || null,
    items: [...params.items],
  });

  if (activeInquiry && savedPembelianId) {
    const convRes = await supplierInquiryApi.markItemsConverted(
      activeInquiry.inquiryId,
      activeInquiry.inquiryItemIds,
      savedPembelianId,
    );
    if (convRes.error || !convRes.data) {
      toast.warning(
        `Pembelian tersimpan, namun status ${activeInquiry.nomorInquiry} gagal diperbarui.`,
        {
          action: {
            label: 'Buka Inquiry',
            onClick: () => params.onNavigateInquiry(activeInquiry.inquiryId),
          },
        },
      );
    } else {
      const skipped = convRes.data.skipped_sibling_count || 0;
      toast.success(
        skipped > 0
          ? `${activeInquiry.nomorInquiry} diperbarui (${skipped} item kompetitor otomatis dilewati).`
          : `${activeInquiry.nomorInquiry} berhasil dikonversi.`,
      );
    }
  }

  params.onShowSuccessDialog();
  params.onResetAfterSubmit();
  await params.onInvalidate();
}

function extractClipboardOcrImages(items: DataTransferItem[]): File[] {
  const imageFiles: File[] = [];
  for (const item of items) {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) continue;
    const raw = item.getAsFile();
    if (!raw) continue;
    const rawType = raw.type.toLowerCase();
    const ext = rawType.includes('png')
      ? 'png'
      : rawType.includes('webp')
        ? 'webp'
        : rawType.includes('heif')
          ? 'heif'
          : rawType.includes('heic')
            ? 'heic'
            : 'jpg';
    const namedFile =
      raw.name && raw.name.trim().length > 0
        ? raw
        : new File([raw], `paste-nota-${Date.now()}-${imageFiles.length + 1}.${ext}`, {
            type: raw.type || `image/${ext}`,
          });
    if (isSupportedOcrImageFile(namedFile)) {
      imageFiles.push(namedFile);
    }
  }
  return imageFiles;
}

function SourceInquiryBanner({
  nomorInquiry,
  itemCount,
  onClear,
}: {
  nomorInquiry: string;
  itemCount: number;
  onClear: () => void;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <Banner variant="info" className="w-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs sm:text-sm">
            Mengonversi dari inquiry <strong>{nomorInquiry}</strong> ({itemCount} item). Simpan
            transaksi ini untuk memperbarui status inquiry.
          </span>
          <button
            type="button"
            onClick={onClear}
            className="text-xs font-semibold underline hover:opacity-80"
          >
            Lepas Tautan
          </button>
        </div>
      </Banner>
    </div>
  );
}

function ActiveEditTransfersNotice({ count }: { count: number }) {
  return (
    <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
      <IconTruckDelivery className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" size={18} />
      <div>
        <span className="font-bold">Terhubung dengan {count} Transfer Stok Aktif: </span>
        Anda tetap dapat merevisi harga, diskon, atau menambah qty, namun qty item tidak dapat
        dikurangi di bawah total yang sudah ditransfer dan nota tidak dapat dihapus penuh selama
        transfer masih aktif.
      </div>
    </div>
  );
}

interface UsePurchasingSelectionParams {
  items: CartItem[];
  bulkUpdateDiskon: ReturnType<typeof usePembelianStore.getState>['bulkUpdateDiskon'];
  bulkRemoveItems: ReturnType<typeof usePembelianStore.getState>['bulkRemoveItems'];
  setShowBulkRemoveConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  focusInput: () => void;
}

function usePurchasingSelection({
  items,
  bulkUpdateDiskon,
  bulkRemoveItems,
  setShowBulkRemoveConfirm,
  focusInput,
}: UsePurchasingSelectionParams) {
  const [rawSelectedLineIds, setSelectedLineIds] = useState<Set<string>>(new Set());
  const lastClickedIndexRef = useRef<number | null>(null);

  const selectedLineIds = useMemo(() => {
    const validKeys = new Set(items.map((it) => it.lineId ?? it.id));
    const next = new Set<string>();
    rawSelectedLineIds.forEach((id) => {
      if (validKeys.has(id)) next.add(id);
    });
    return next.size === rawSelectedLineIds.size ? rawSelectedLineIds : next;
  }, [items, rawSelectedLineIds]);

  const clearSelection = useCallback(() => {
    setSelectedLineIds(new Set());
  }, []);

  const handleToggleSelectRow = useCallback(
    (lineId: string, index: number, shiftKey: boolean) => {
      setSelectedLineIds((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastClickedIndexRef.current !== null && items[lastClickedIndexRef.current]) {
          const start = Math.min(lastClickedIndexRef.current, index);
          const end = Math.max(lastClickedIndexRef.current, index);
          const shouldSelect = !prev.has(lineId);
          for (let i = start; i <= end; i++) {
            const key = items[i]?.lineId ?? items[i]?.id;
            if (key) {
              if (shouldSelect) next.add(key);
              else next.delete(key);
            }
          }
        } else {
          if (next.has(lineId)) next.delete(lineId);
          else next.add(lineId);
        }
        return next;
      });
      lastClickedIndexRef.current = index;
    },
    [items],
  );

  const handleToggleSelectAll = useCallback(() => {
    setSelectedLineIds((prev) => {
      const allKeys = items.map((it) => it.lineId ?? it.id);
      if (allKeys.length > 0 && allKeys.every((k) => prev.has(k))) {
        return new Set();
      }
      return new Set(allKeys);
    });
  }, [items]);

  const handleBulkApplyDiscount = useCallback(
    (value: number, mode: DiscountMode) => {
      const targetIds = Array.from(selectedLineIds);
      if (targetIds.length === 0) return;

      const { appliedCount, skippedIds, skippedNames } = bulkUpdateDiskon(targetIds, value, mode);
      setSelectedLineIds(new Set(skippedIds));

      if (skippedIds.length > 0 && appliedCount > 0) {
        toast.warning(
          `Diskon diterapkan ke ${appliedCount} barang. ${skippedIds.length} barang dilewati karena harga beli < diskon (${skippedNames.slice(0, 2).join(', ')}${skippedNames.length > 2 ? ', ...' : ''}).`,
        );
      } else if (skippedIds.length > 0) {
        toast.warning(
          `${skippedIds.length} barang dilewati karena harga beli lebih kecil dari diskon.`,
        );
      } else if (appliedCount > 0) {
        toast.success(`Diskon berhasil diterapkan ke ${appliedCount} barang`);
      }
    },
    [selectedLineIds, bulkUpdateDiskon],
  );

  const handleBulkResetDiscount = useCallback(() => {
    const targetIds = Array.from(selectedLineIds);
    if (targetIds.length === 0) return;
    bulkUpdateDiskon(targetIds, 0, 'rp');
    setSelectedLineIds(new Set());
    toast.success(`Diskon direset untuk ${targetIds.length} barang`);
  }, [selectedLineIds, bulkUpdateDiskon]);

  const executeBulkRemove = useCallback(() => {
    const targetIds = Array.from(selectedLineIds);
    if (targetIds.length === 0) return;
    bulkRemoveItems(targetIds);
    setSelectedLineIds(new Set());
    setShowBulkRemoveConfirm(false);
    toast.info(`${targetIds.length} barang dihapus dari keranjang`);
    focusInput();
  }, [selectedLineIds, bulkRemoveItems, setShowBulkRemoveConfirm, focusInput]);

  const handleRequestBulkRemove = useCallback(() => {
    if (selectedLineIds.size === 0) return;
    setShowBulkRemoveConfirm(true);
  }, [selectedLineIds.size, setShowBulkRemoveConfirm]);

  const singleBulkRemoveItem = useMemo(() => {
    if (selectedLineIds.size !== 1) return null;
    return items.find((it) => selectedLineIds.has(it.lineId ?? it.id)) ?? null;
  }, [items, selectedLineIds]);

  return {
    selectedLineIds,
    clearSelection,
    handleToggleSelectRow,
    handleToggleSelectAll,
    handleBulkApplyDiscount,
    handleBulkResetDiscount,
    executeBulkRemove,
    handleRequestBulkRemove,
    singleBulkRemoveItem,
  };
}

interface UsePurchasingReturnCreditsParams {
  selectedSupplierId: string | null;
  effectiveGudangId: string;
  editId: string | null;
  canViewHpp: boolean;
  totalSistem: number;
  selectedReturnIds: string[];
  setSelectedReturnIds: React.Dispatch<React.SetStateAction<string[]>>;
}

function usePurchasingReturnCredits({
  selectedSupplierId,
  effectiveGudangId,
  editId,
  canViewHpp,
  totalSistem,
  selectedReturnIds,
  setSelectedReturnIds,
}: UsePurchasingReturnCreditsParams) {
  const { data: availableReturnCredits = [] } = useQuery<AvailableReturnCredit[]>({
    queryKey: queryKeys.transactions.availableReturnCredits(
      selectedSupplierId,
      effectiveGudangId,
      editId,
    ),
    queryFn: async () => {
      if (!selectedSupplierId) return [];
      const res = await returnApi.getAvailableReturnCredits(
        selectedSupplierId,
        effectiveGudangId || undefined,
        editId || undefined,
      );
      if (res.error) return [];
      return res.data || [];
    },
    enabled: Boolean(selectedSupplierId) && canViewHpp,
  });

  const handleToggleReturnId = useCallback(
    (returnId: string) => {
      setSelectedReturnIds((prev) =>
        prev.includes(returnId) ? prev.filter((id) => id !== returnId) : [...prev, returnId],
      );
    },
    [setSelectedReturnIds],
  );

  const handleSelectAllReturns = useCallback(() => {
    setSelectedReturnIds(availableReturnCredits.map((c) => c.return_id));
  }, [availableReturnCredits, setSelectedReturnIds]);

  const handleClearReturns = useCallback(() => {
    setSelectedReturnIds([]);
  }, [setSelectedReturnIds]);

  const returnAllocationSummary = useMemo(
    () => computeReturnCreditAllocations(availableReturnCredits, selectedReturnIds, totalSistem),
    [availableReturnCredits, selectedReturnIds, totalSistem],
  );

  const returnAllocationsPayload = useMemo(
    () =>
      returnAllocationSummary.allocations.map((a) => ({
        pembelian_return_id: a.pembelian_return_id,
        nominal: a.nominal,
      })),
    [returnAllocationSummary.allocations],
  );

  return {
    availableReturnCredits,
    handleToggleReturnId,
    handleSelectAllReturns,
    handleClearReturns,
    returnAllocationSummary,
    totalPotonganRetur: returnAllocationSummary.totalPotongan,
    totalBayarSistem: returnAllocationSummary.totalBayarBersih,
    returnAllocationsPayload,
  };
}

function queueBulkPrintLabels(
  lastPurchaseItems: CartItem[],
  resetBulkPrint: ReturnType<typeof useBulkPrintStore.getState>['reset'],
  addBulkPrintItem: ReturnType<typeof useBulkPrintStore.getState>['addItem'],
) {
  resetBulkPrint();
  lastPurchaseItems.forEach((item) => {
    if (item.qty > 0) {
      addBulkPrintItem(
        {
          id: item.id,
          kode_barcode: item.kode_barcode || item.barcode,
          barcode: item.barcode || item.kode_barcode,
          nama_barang: item.nama_barang,
          harga_jual: item.harga_jual,
          harga_beli_terakhir: item.harga_beli_terakhir ?? item.harga_beli ?? 0,
          diskon: 0,
          stok: item.stok ?? null,
          minimum_stock: item.minimum_stock ?? null,
          kategori: item.kategori ?? null,
        },
        item.qty,
      );
    }
  });
}
