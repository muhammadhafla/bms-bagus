'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useHotkeys } from 'react-hotkeys-hook';
import { toast } from 'sonner';
import { useShallow } from 'zustand/react/shallow';
import { pengeluaranGudangApi, gudangApi } from '@/lib/api/warehouse';
import {
  Gudang,
  PengeluaranGudang,
  StatusPengeluaranGudang,
  TipePengeluaranGudang,
} from '@/types/warehouse';
import { useAuthStore } from '@/lib/auth';
import { getLocalDateString } from '@/lib/utils';
import { queryKeys, invalidateWarehouseMutation } from '@/lib/queryKeys';
import type { WarehouseSearchResultItem } from '@/components/warehouse/WarehouseBarcodeSearch';

export type OutboundTabStatus = 'ALL' | StatusPengeluaranGudang;
export type OutboundDatePreset = 'all' | 'today' | '7days' | '30days' | 'custom';

export interface OutboundCartItem {
  inventory_id: string;
  nama_barang: string;
  kode_barcode: string;
  unit: string;
  stok_tersedia: number;
  harga_beli_terakhir: number;
  qty: number | string;
  alasan: string;
}

export function getCartItemQtyValidationError(item: OutboundCartItem): string | null {
  if (item.qty === '' || item.qty === null || item.qty === undefined) {
    return 'Qty wajib diisi';
  }
  const num = Number(item.qty);
  if (!Number.isFinite(num) || !Number.isInteger(num)) {
    return 'Qty harus berupa bilangan bulat';
  }
  if (num < 1) {
    return 'Qty minimal 1';
  }
  if (num > item.stok_tersedia) {
    return `Melebihi stok tersedia (${item.stok_tersedia} ${item.unit})`;
  }
  return null;
}

interface UseWarehouseOutboundsParams {
  limit: number;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

const VALID_TABS: OutboundTabStatus[] = ['ALL', 'DRAFT', 'APPROVED', 'REJECTED'];

export function useWarehouseOutbounds({
  limit,
  searchInputRef,
}: UseWarehouseOutboundsParams) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const { user, profile, initialized, profileLoading, hasAnyRole, isAdmin } = useAuthStore(
    useShallow((state) => ({
      user: state.user,
      profile: state.profile,
      initialized: state.initialized,
      profileLoading: state.profileLoading,
      hasAnyRole: state.hasAnyRole,
      isAdmin: state.isAdmin,
    })),
  );

  const authReady = initialized && !profileLoading;
  const adminUser = isAdmin();
  const isSupervisorOrAdmin =
    adminUser || hasAnyRole(['kepala_cabang', 'kepala_gudang']);
  const userGudangId = profile?.default_gudang_id || '';
  const isRestrictedBranchUser = !adminUser && !!userGudangId;

  const initialTab = searchParams.get('status') as OutboundTabStatus | null;
  const [activeTab, setActiveTab] = useState<OutboundTabStatus>(
    initialTab && VALID_TABS.includes(initialTab) ? initialTab : 'ALL',
  );
  const [selectedGudangId, setSelectedGudangId] = useState<string>(
    searchParams.get('gudangId') || '',
  );
  const effectiveGudangId = isRestrictedBranchUser ? userGudangId : selectedGudangId;

  const [selectedTipe, setSelectedTipe] = useState<TipePengeluaranGudang | ''>(
    (searchParams.get('tipe') as TipePengeluaranGudang) || '',
  );
  const [startDate, setStartDate] = useState(searchParams.get('startDate') || '');
  const [endDate, setEndDate] = useState(searchParams.get('endDate') || '');
  const [dateFilterPreset, setDateFilterPreset] = useState<OutboundDatePreset>(() =>
    searchParams.get('startDate') || searchParams.get('endDate') ? 'custom' : 'all',
  );
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(searchParams.get('search') || '');
  const [page, setPage] = useState<number>(Math.max(1, Number(searchParams.get('page')) || 1));
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  // Create panel state (handles ?action=new cleanly)
  const actionParam = searchParams.get('action');
  const [isCreateOpen, setIsCreateOpen] = useState(() => actionParam === 'new');
  const [prevActionParam, setPrevActionParam] = useState(actionParam);
  if (actionParam !== prevActionParam) {
    setPrevActionParam(actionParam);
    if (actionParam === 'new') {
      setIsCreateOpen(true);
    }
  }

  const [selectedFormGudangId, setSelectedFormGudangId] = useState('');
  const [formTipe, setFormTipe] = useState<TipePengeluaranGudang>('RUSAK');
  const [formCatatan, setFormCatatan] = useState('');
  const [cartItems, setCartItems] = useState<OutboundCartItem[]>([]);

  // Detail panel state
  const [selectedDoc, setSelectedDoc] = useState<PengeluaranGudang | null>(null);
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  // Clear search input debounced
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // URL Sync (excluding ?action=new once handled)
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (activeTab !== 'ALL') params.set('status', activeTab);
    if (!isRestrictedBranchUser && selectedGudangId) params.set('gudangId', selectedGudangId);
    if (selectedTipe) params.set('tipe', selectedTipe);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (page > 1) params.set('page', page.toString());
    if (isCreateOpen && searchParams.get('action') === 'new') {
      params.set('action', 'new');
    }

    const queryString = params.toString();
    if (queryString !== searchParams.toString()) {
      router.replace(`${pathname}${queryString ? '?' + queryString : ''}`, { scroll: false });
    }
  }, [
    debouncedSearch,
    activeTab,
    selectedGudangId,
    selectedTipe,
    startDate,
    endDate,
    page,
    isCreateOpen,
    isRestrictedBranchUser,
    pathname,
    router,
    searchParams,
  ]);

  // Ctrl/Cmd+K shortcut for search focus
  useHotkeys(
    'ctrl+k, meta+k',
    (e) => {
      e.preventDefault();
      searchInputRef.current?.focus();
    },
    { enableOnFormTags: false },
  );

  // Fetch Gudangs
  const { data: gudangRes } = useQuery({
    queryKey: queryKeys.warehouse.list,
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
    enabled: authReady,
  });
  const warehouses: Gudang[] = useMemo(() => gudangRes?.data || [], [gudangRes?.data]);

  const userAssignedWarehouse = useMemo(() => {
    if (!userGudangId) return null;
    return warehouses.find((g) => g.id === userGudangId) || null;
  }, [warehouses, userGudangId]);

  const selectedWarehouseObj = useMemo(() => {
    if (!effectiveGudangId) return undefined;
    return warehouses.find((g) => g.id === effectiveGudangId);
  }, [warehouses, effectiveGudangId]);

  const defaultFormGudangId = useMemo(() => {
    if (warehouses.length === 0) return '';
    const userDef = userGudangId ? warehouses.find((g) => g.id === userGudangId) : null;
    const def = userDef || warehouses.find((g) => g.is_default) || warehouses[0];
    return def?.id || '';
  }, [warehouses, userGudangId]);

  const formGudangId = isRestrictedBranchUser
    ? userGudangId
    : selectedFormGudangId || defaultFormGudangId;

  // Fetch Outbound List
  const statusParam = activeTab === 'ALL' ? undefined : activeTab;
  const {
    data: outboundRes,
    isLoading: isListLoading,
    isError: isListQueryError,
    error: listQueryError,
    refetch: refetchList,
  } = useQuery({
    queryKey: [
      ...queryKeys.warehouseOps.outbounds,
      'list',
      effectiveGudangId,
      selectedTipe,
      statusParam || 'ALL',
      debouncedSearch,
      startDate,
      endDate,
      page,
      limit,
    ],
    queryFn: () =>
      pengeluaranGudangApi.getAll({
        gudangId: effectiveGudangId || undefined,
        tipe: selectedTipe || undefined,
        status: statusParam,
        search: debouncedSearch || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page,
        limit,
      }),
    enabled: authReady,
  });

  const outbounds: PengeluaranGudang[] = outboundRes?.data?.data || [];
  const totalCount = outboundRes?.data?.count || 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / limit));
  const isListError = isListQueryError || Boolean(outboundRes?.error);
  const listErrorMessage =
    outboundRes?.error?.message ||
    (listQueryError instanceof Error ? listQueryError.message : 'Gagal memuat data pengeluaran gudang.');

  // Fetch Summary KPI & Tab Counts
  const {
    data: summaryRes,
    isLoading: isSummaryLoading,
    isError: isSummaryQueryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: [
      ...queryKeys.warehouseOps.outbounds,
      'summary',
      effectiveGudangId,
      selectedTipe,
      debouncedSearch,
      startDate,
      endDate,
    ],
    queryFn: () =>
      pengeluaranGudangApi.getSummary({
        gudangId: effectiveGudangId || undefined,
        tipe: selectedTipe || undefined,
        search: debouncedSearch || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      }),
    enabled: authReady,
  });

  const summary = summaryRes?.data || null;
  const isSummaryError = isSummaryQueryError || Boolean(summaryRes?.error);

  // Pre-flight stale stock check when inspecting a DRAFT document
  const selectedDocItemIds = useMemo(() => {
    if (!selectedDoc || selectedDoc.status !== 'DRAFT') return [];
    return Array.from(
      new Set((selectedDoc.items || []).map((it) => it.inventory_id).filter(Boolean)),
    );
  }, [selectedDoc]);

  const { data: currentStockRes, isLoading: isCurrentStockLoading } = useQuery({
    queryKey: [
      ...queryKeys.warehouseOps.outbounds,
      'draft-stocks',
      selectedDoc?.id || '',
      selectedDoc?.gudang_id || '',
      selectedDocItemIds,
    ],
    queryFn: () =>
      pengeluaranGudangApi.getCurrentStocksForItems(
        selectedDoc!.gudang_id,
        selectedDocItemIds,
      ),
    enabled:
      Boolean(selectedDoc) &&
      selectedDoc?.status === 'DRAFT' &&
      selectedDocItemIds.length > 0,
    staleTime: 0,
  });

  const currentStockMap: Record<string, number> | null = currentStockRes?.data ?? null;

  const canApproveDoc = useCallback(
    (doc: PengeluaranGudang) => {
      if (!isSupervisorOrAdmin || doc.status !== 'DRAFT') return false;
      if (adminUser) return true;
      return !!userGudangId && doc.gudang_id === userGudangId;
    },
    [isSupervisorOrAdmin, adminUser, userGudangId],
  );

  // Date presets (WIB local date string)
  const applyDatePreset = useCallback((preset: Exclude<OutboundDatePreset, 'custom'>) => {
    setDateFilterPreset(preset);
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const today = new Date();
    const endStr = getLocalDateString(today);
    const start = new Date(today);
    if (preset === '7days') {
      start.setDate(start.getDate() - 6);
    } else if (preset === '30days') {
      start.setDate(start.getDate() - 29);
    }
    setStartDate(getLocalDateString(start));
    setEndDate(endStr);
  }, []);

  const handleResetFilters = useCallback(() => {
    setActiveTab('ALL');
    setSearch('');
    setDebouncedSearch('');
    if (!isRestrictedBranchUser) {
      setSelectedGudangId('');
    }
    setSelectedTipe('');
    setStartDate('');
    setEndDate('');
    setDateFilterPreset('all');
    setPage(1);
  }, [isRestrictedBranchUser]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (!isRestrictedBranchUser && selectedGudangId) count += 1;
    if (selectedTipe) count += 1;
    if (startDate || endDate) count += 1;
    if (debouncedSearch) count += 1;
    return count;
  }, [isRestrictedBranchUser, selectedGudangId, selectedTipe, startDate, endDate, debouncedSearch]);

  const stripActionParam = useCallback(() => {
    if (searchParams.get('action')) {
      const next = new URLSearchParams(searchParams.toString());
      next.delete('action');
      const qs = next.toString();
      router.replace(`${pathname}${qs ? '?' + qs : ''}`, { scroll: false });
    }
  }, [pathname, router, searchParams]);

  const resetCreateForm = useCallback(() => {
    setCartItems([]);
    setFormCatatan('');
    setFormTipe('RUSAK');
    setSelectedFormGudangId('');
  }, []);

  const handleOpenCreate = useCallback(() => {
    resetCreateForm();
    setIsCreateOpen(true);
  }, [resetCreateForm]);

  const forceCloseCreate = useCallback(() => {
    setIsCreateOpen(false);
    resetCreateForm();
    stripActionParam();
  }, [resetCreateForm, stripActionParam]);

  const handleOpenDetail = useCallback((doc: PengeluaranGudang) => {
    setSelectedDoc(doc);
    setShowRejectInput(false);
    setRejectNote('');
    setRejectError(null);
  }, []);

  const handleCloseDetail = useCallback(() => {
    setSelectedDoc(null);
    setShowRejectInput(false);
    setRejectNote('');
    setRejectError(null);
  }, []);

  // Cart handlers
  const handleAddItemToCart = useCallback(
    (item: WarehouseSearchResultItem) => {
      if (item.stok_tersedia <= 0) {
        toast.error(`Stok ${item.nama_barang} di gudang ini kosong (0)`);
        return { status: 'error' as const, message: 'Stok gudang kosong (0)' };
      }
      const alreadyExists = cartItems.some((ci) => ci.inventory_id === item.inventory_id);
      if (alreadyExists) {
        toast.info(`${item.nama_barang} sudah ada di daftar pengeluaran`);
        return { status: 'error' as const, message: 'Barang sudah ada di daftar' };
      }
      setCartItems((prev) => [
        ...prev,
        {
          inventory_id: item.inventory_id,
          nama_barang: item.nama_barang,
          kode_barcode: item.kode_barcode,
          unit: item.unit || 'pcs',
          stok_tersedia: item.stok_tersedia,
          harga_beli_terakhir: Number(item.harga_beli_terakhir || 0),
          qty: 1,
          alasan: '',
        },
      ]);
      return { status: 'success' as const, message: `${item.nama_barang} ditambahkan` };
    },
    [cartItems],
  );

  const handleRemoveCartItem = useCallback((inventoryId: string) => {
    setCartItems((prev) => prev.filter((it) => it.inventory_id !== inventoryId));
  }, []);

  const handleUpdateCartQty = useCallback((inventoryId: string, qty: number | string) => {
    setCartItems((prev) =>
      prev.map((it) => (it.inventory_id === inventoryId ? { ...it, qty } : it)),
    );
  }, []);

  const handleUpdateCartAlasan = useCallback((inventoryId: string, alasan: string) => {
    setCartItems((prev) =>
      prev.map((it) => (it.inventory_id === inventoryId ? { ...it, alasan } : it)),
    );
  }, []);

  // Submit mutation (explicit autoApprove param)
  const submitMutation = useMutation({
    mutationFn: async ({ autoApprove }: { autoApprove: boolean }) => {
      if (!formGudangId) throw new Error('Pilih lokasi gudang sumber terlebih dahulu');
      if (cartItems.length === 0) throw new Error('Daftar barang keluar tidak boleh kosong');

      for (const item of cartItems) {
        const err = getCartItemQtyValidationError(item);
        if (err) {
          throw new Error(`${item.nama_barang}: ${err}`);
        }
      }

      const res = await pengeluaranGudangApi.create(
        {
          gudang_id: formGudangId,
          tipe: formTipe,
          catatan: formCatatan.trim() || null,
          autoApprove: isSupervisorOrAdmin && autoApprove,
          items: cartItems.map((it) => ({
            inventory_id: it.inventory_id,
            qty: Number(it.qty),
            harga_pokok: it.harga_beli_terakhir,
            alasan: it.alasan.trim() || null,
          })),
        },
        user?.id,
      );

      if (res.error) throw res.error;
      return { id: res.data, autoApproved: isSupervisorOrAdmin && autoApprove };
    },
    onSuccess: async ({ autoApproved }) => {
      toast.success(
        autoApproved
          ? 'Pengeluaran barang disetujui, stok fisik dipotong & jurnal beban tercatat'
          : 'Draft pengajuan pengeluaran berhasil disimpan untuk ditinjau Supervisor',
      );
      await invalidateWarehouseMutation(queryClient);
      forceCloseCreate();
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Gagal mencatat pengeluaran barang';
      toast.error(message);
    },
  });

  // Approve mutation
  const approveMutation = useMutation({
    mutationFn: async (docId: string) => {
      const res = await pengeluaranGudangApi.approve(docId, user?.id || '');
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: async () => {
      toast.success('Pengajuan pengeluaran disetujui, stok fisik dipotong & jurnal beban tercatat');
      await invalidateWarehouseMutation(queryClient);
      handleCloseDetail();
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Gagal menyetujui pengeluaran';
      toast.error(message);
    },
  });

  // Reject mutation
  const rejectMutation = useMutation({
    mutationFn: async ({ docId, note }: { docId: string; note: string }) => {
      const trimmed = note.trim();
      if (!trimmed) throw new Error('Alasan penolakan wajib diisi');
      const res = await pengeluaranGudangApi.reject(docId, trimmed, user?.id || '');
      if (res.error) throw res.error;
      return res.data;
    },
    onSuccess: async () => {
      toast.info('Pengajuan pengeluaran barang ditolak');
      await invalidateWarehouseMutation(queryClient);
      handleCloseDetail();
    },
    onError: (err: unknown) => {
      const message = err instanceof Error ? err.message : 'Gagal menolak pengajuan';
      toast.error(message);
    },
  });

  const handleManualRefresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.warehouseOps.outbounds });
  }, [queryClient]);

  return {
    // Auth & RBAC
    authReady,
    isSupervisorOrAdmin,
    isRestrictedBranchUser,
    userGudangId,
    userAssignedWarehouse,
    canApproveDoc,

    // Warehouses & Filters
    warehouses,
    activeTab,
    setActiveTab,
    selectedGudangId,
    setSelectedGudangId,
    effectiveGudangId,
    selectedWarehouseObj,
    selectedTipe,
    setSelectedTipe,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    dateFilterPreset,
    setDateFilterPreset,
    applyDatePreset,
    search,
    setSearch,
    debouncedSearch,
    page,
    setPage,
    isFilterOpen,
    setIsFilterOpen,
    activeFilterCount,
    handleResetFilters,

    // List & Summary Data
    outbounds,
    totalCount,
    totalPages,
    isListLoading: !authReady || isListLoading,
    isListError,
    listErrorMessage,
    refetchList,
    summary,
    isSummaryLoading: !authReady || isSummaryLoading,
    isSummaryError,
    refetchSummary,
    handleManualRefresh,

    // Create Panel
    isCreateOpen,
    handleOpenCreate,
    forceCloseCreate,
    formGudangId,
    setSelectedFormGudangId,
    formTipe,
    setFormTipe,
    formCatatan,
    setFormCatatan,
    cartItems,
    setCartItems,
    handleAddItemToCart,
    handleRemoveCartItem,
    handleUpdateCartQty,
    handleUpdateCartAlasan,
    submitMutation,

    // Detail Panel
    selectedDoc,
    handleOpenDetail,
    handleCloseDetail,
    currentStockMap,
    isCurrentStockLoading,
    showRejectInput,
    setShowRejectInput,
    rejectNote,
    setRejectNote,
    rejectError,
    setRejectError,
    approveMutation,
    rejectMutation,
  };
}
