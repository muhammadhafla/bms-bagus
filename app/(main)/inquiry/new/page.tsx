'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowsSort,
  IconBrandWhatsapp,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconDeviceFloppy,
  IconFileTypePdf,
  IconHistory,
  IconNote,
  IconPlus,
  IconRestore,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Badge,
  Button,
  CheckboxInput,
  ConfirmDialog,
  useConfirm,
  DateInput,
  Modal,
  PageLoadingSpinner,
  SelectInput,
  TextInput,
} from '@/components/ui';
import { DropdownMenu } from '@/components/ui/DropdownMenu/DropdownMenu';
import { RoleGuard } from '@/components/role';
import { SharedBarcodeSearch } from '@/components/inventory/SharedBarcodeSearch';
import { PurchaseHistoryModal } from '@/components/inventory/PurchaseHistoryModal';
import { InquirySupplierPicker } from '@/components/purchasing/InquirySupplierPicker';
import { InquiryBulkActionBar } from '@/components/purchasing/InquiryBulkActionBar';
import { QtyDraftInput } from '@/components/purchasing/QtyDraftInput';
import { useAuthStore, useIsAdmin } from '@/lib/auth';
import { useSuppliers } from '@/lib/hooks/useSuppliers';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { supabase } from '@/lib/api/client';
import { gudangApi } from '@/lib/api/warehouse';
import { supplierInquiryApi } from '@/lib/api/inquiry';
import { invalidateInquiryMutation, queryKeys } from '@/lib/queryKeys';
import { downloadOrShareFile } from '@/lib/utils/file-share';
import { formatCurrency, formatDateForInputWIB } from '@/lib/utils';
import {
  buildInquiryPdfFilename,
  buildInquiryPdfIntroMessage,
  buildInquiryWhatsAppMessage,
  buildInquiryWhatsAppUrl,
  computeDraftGroupSummary,
  groupDraftRowsBySupplier,
  isDraftRowRefStale,
  pickRecommendedSupplier,
} from '@/lib/utils/inquiry';
import type { InventoryItem } from '@/types/inventory';
import {
  INQUIRY_HANDOFF_STORAGE_KEY,
  type ActiveInquiryRef,
  type InquiryDraftRow,
  type ItemSupplierHistory,
  type SupplierInquiry,
} from '@/types/inquiry';

const DRAFT_STORAGE_KEY = 'bms_inquiry_new_draft_v1';

type RowFilterMode = 'all' | 'unassigned' | 'compared';

interface StoredDraftPayload {
  gudangId?: string;
  tanggal?: string;
  catatan?: string;
  rows: InquiryDraftRow[];
}

function createRowKey(prefix: string) {
  return `${prefix}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
}

function clearStoredDraft() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Abaikan jika sessionStorage tidak tersedia
  }
}

function InquiryNewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const isAdmin = useIsAdmin();
  const hasAnyRole = useAuthStore((s) => s.hasAnyRole);
  const userGudangId = useAuthStore((s) => s.profile?.default_gudang_id ?? null);
  const isAdminOrFinance = isAdmin || hasAnyRole(['finance']);

  const { data: suppliers = [] } = useSuppliers({ activeOnly: true });
  const { data: gudangRes } = useQuery({
    queryKey: queryKeys.warehouse.list,
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
    staleTime: 5 * 60 * 1000,
  });
  const gudangs = useMemo(
    () => (Array.isArray(gudangRes?.data) ? gudangRes.data : []),
    [gudangRes],
  );

  const initialGudangParam = searchParams.get('gudangId');
  const [gudangId, setGudangId] = useState<string>('');
  const [tanggal, setTanggal] = useState(() => formatDateForInputWIB(new Date()));
  const [catatan, setCatatan] = useState('');
  const [rows, setRows] = useState<InquiryDraftRow[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [expandedNoteKeys, setExpandedNoteKeys] = useState<Set<string>>(new Set());
  const [loadingSource, setLoadingSource] = useState(false);

  const [rowSearch, setRowSearch] = useState('');
  const [rowFilterMode, setRowFilterMode] = useState<RowFilterMode>('all');
  const [restoredFromStorage, setRestoredFromStorage] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<
    { kind: 'single'; rowKey: string; namaBarang: string } | { kind: 'bulk'; count: number } | null
  >(null);

  const [showNewFreeItemModal, setShowNewFreeItemModal] = useState(false);
  const [freeNama, setFreeNama] = useState('');
  const [freeBarcode, setFreeBarcode] = useState('');
  const [freeUnit, setFreeUnit] = useState('pcs');
  const [freeQty, setFreeQty] = useState(1);
  const [freeNote, setFreeNote] = useState('');

  const [historyTarget, setHistoryTarget] = useState<{ id: string; name: string } | null>(null);
  const [createdBatch, setCreatedBatch] = useState<SupplierInquiry[] | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const { submitting, runWithLock } = useSubmitLock();
  const autoLoadDoneRef = useRef(false);
  const draftHydratedRef = useRef(false);

  useEffect(() => {
    if (gudangId) return;
    if (!isAdminOrFinance && userGudangId) {
      setGudangId(userGudangId);
    } else if (initialGudangParam) {
      setGudangId(initialGudangParam);
    } else if (userGudangId) {
      setGudangId(userGudangId);
    } else if (gudangs.length > 0) {
      setGudangId(gudangs[0].id);
    }
  }, [gudangId, isAdminOrFinance, userGudangId, initialGudangParam, gudangs]);

  const effectiveGudangId = isAdminOrFinance ? gudangId || null : userGudangId;

  const hydrateInventoryRows = useCallback(
    async (
      inventoryItems: Array<Partial<InventoryItem> & { id: string; nama_barang: string }>,
    ): Promise<{ addedCount: number; skippedCount: number }> => {
      if (inventoryItems.length === 0) return { addedCount: 0, skippedCount: 0 };
      const ids = inventoryItems.map((i) => i.id);

      const [histRes, activeRes] = await Promise.all([
        supplierInquiryApi.getSupplierHistory(ids, 180),
        supplierInquiryApi.getActiveInquiryRefs(effectiveGudangId),
      ]);

      const historyByInv = new Map<string, ItemSupplierHistory[]>();
      for (const h of histRes.data || []) {
        const list = historyByInv.get(h.inventory_id) || [];
        list.push(h);
        historyByInv.set(h.inventory_id, list);
      }

      const activeByInv = new Map<string, ActiveInquiryRef>();
      for (const a of activeRes.data || []) {
        activeByInv.set(a.inventory_id, a);
      }

      let addedCount = 0;
      let skippedCount = 0;

      setRows((prev) => {
        const existingInvIds = new Set(prev.map((r) => r.inventory_id).filter(Boolean));
        const additions: InquiryDraftRow[] = [];

        for (const item of inventoryItems) {
          if (existingInvIds.has(item.id)) {
            skippedCount += 1;
            continue;
          }
          existingInvIds.add(item.id);
          addedCount += 1;

          const hist = historyByInv.get(item.id) || [];
          const rec = hist.find((h) => h.is_recommended) || pickRecommendedSupplier(hist, 180);
          const stok = item.stok !== null && item.stok !== undefined ? Number(item.stok) : null;
          const minStock =
            item.minimum_stock !== null && item.minimum_stock !== undefined
              ? Number(item.minimum_stock)
              : null;
          const defaultQty =
            stok !== null && minStock !== null ? Math.max(1, minStock - stok) : 1;

          additions.push({
            rowKey: createRowKey(`inv-${item.id}`),
            inventory_id: item.id,
            kode_barcode: item.kode_barcode || null,
            nama_barang: item.nama_barang,
            unit: item.unit || 'pcs',
            qty_minta: defaultQty,
            stok,
            minimum_stock: minStock,
            harga_referensi:
              rec?.last_harga_final ??
              (item.harga_beli_terakhir !== null && item.harga_beli_terakhir !== undefined
                ? Number(item.harga_beli_terakhir)
                : null),
            catatan_item: '',
            supplierIds: rec ? [rec.supplier_id] : [],
            history: hist,
            activeRef: activeByInv.get(item.id) || null,
          });
        }

        return [...prev, ...additions];
      });

      return { addedCount, skippedCount };
    },
    [effectiveGudangId],
  );

  const handleLoadLowStock = useCallback(async () => {
    setLoadingSource(true);
    try {
      const { data, error } = await supabase
        .rpc('get_low_stock_items', { p_search: undefined })
        .select('id, kode_barcode, nama_barang, unit, stok, minimum_stock, harga_beli_terakhir')
        .order('stok', { ascending: true });

      if (error) {
        toast.error(error.message || 'Gagal memuat barang stok menipis');
        return;
      }

      if (!data || data.length === 0) {
        toast.info('Tidak ada barang stok menipis saat ini.');
        return;
      }

      const { addedCount, skippedCount } = await hydrateInventoryRows(data as any[]);
      if (addedCount === 0 && skippedCount > 0) {
        toast.info(`Semua ${skippedCount} barang stok menipis sudah ada di daftar.`);
      } else if (skippedCount > 0) {
        toast.success(`${addedCount} barang baru ditambahkan (${skippedCount} sudah ada di daftar).`);
      } else {
        toast.success(`${addedCount} barang stok menipis dimuat.`);
      }
    } finally {
      setLoadingSource(false);
    }
  }, [hydrateInventoryRows]);

  const loadSpecificItemIds = useCallback(
    async (ids: string[]) => {
      const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
      if (uniqueIds.length === 0) return;
      setLoadingSource(true);
      try {
        const { data, error } = await supabase
          .from('inventory')
          .select('id, kode_barcode, nama_barang, unit, stok, minimum_stock, harga_beli_terakhir')
          .in('id', uniqueIds);
        if (error) {
          toast.error('Gagal memuat barang terpilih');
          return;
        }
        if (data && data.length > 0) {
          await hydrateInventoryRows(data as any[]);
        }
      } finally {
        setLoadingSource(false);
      }
    },
    [hydrateInventoryRows],
  );

  // Auto-load dari query params (?source=low-stock | ?addItemIds=... | ?handoff=1) atau pulihkan auto-draft lokal
  useEffect(() => {
    if (autoLoadDoneRef.current) return;
    const source = searchParams.get('source');
    const addItemIdsParam = searchParams.get('addItemIds') || searchParams.get('addItemId');
    const handoffFlag = searchParams.get('handoff');

    if (source === 'low-stock') {
      autoLoadDoneRef.current = true;
      draftHydratedRef.current = true;
      void handleLoadLowStock();
    } else if (handoffFlag === '1' && typeof window !== 'undefined') {
      autoLoadDoneRef.current = true;
      draftHydratedRef.current = true;
      try {
        const raw = window.sessionStorage.getItem(INQUIRY_HANDOFF_STORAGE_KEY);
        window.sessionStorage.removeItem(INQUIRY_HANDOFF_STORAGE_KEY);
        const ids = raw ? (JSON.parse(raw) as string[]) : [];
        if (Array.isArray(ids) && ids.length > 0) {
          void loadSpecificItemIds(ids);
        }
      } catch {
        toast.error('Gagal membaca daftar barang dari Katalog');
      }
    } else if (addItemIdsParam) {
      autoLoadDoneRef.current = true;
      draftHydratedRef.current = true;
      const ids = addItemIdsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length > 0) void loadSpecificItemIds(ids);
    } else if (typeof window !== 'undefined') {
      autoLoadDoneRef.current = true;
      try {
        const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as StoredDraftPayload;
          if (Array.isArray(parsed.rows) && parsed.rows.length > 0) {
            setRows(parsed.rows);
            if (parsed.gudangId && isAdminOrFinance) setGudangId(parsed.gudangId);
            if (parsed.tanggal) setTanggal(parsed.tanggal);
            if (typeof parsed.catatan === 'string') setCatatan(parsed.catatan);
            setRestoredFromStorage(true);
          }
        }
      } catch {
        clearStoredDraft();
      } finally {
        draftHydratedRef.current = true;
      }
    }
  }, [searchParams, handleLoadLowStock, loadSpecificItemIds, isAdminOrFinance]);

  // Simpan auto-draft ke sessionStorage agar perubahan 25+ baris aman dari refresh tidak sengaja
  useEffect(() => {
    if (!draftHydratedRef.current || typeof window === 'undefined' || createdBatch) return;
    try {
      if (rows.length === 0 && !catatan.trim()) {
        window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
        return;
      }
      const payload: StoredDraftPayload = {
        gudangId: isAdminOrFinance ? gudangId : undefined,
        tanggal,
        catatan,
        rows,
      };
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Abaikan quota error
    }
  }, [rows, gudangId, tanggal, catatan, isAdminOrFinance, createdBatch]);

  // Peringatan sebelum menutup tab jika ada draft belum tersimpan
  useEffect(() => {
    if (rows.length === 0 || createdBatch) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [rows.length, createdBatch]);

  const handleBarcodeSelect = useCallback(
    async (item: InventoryItem) => {
      if (rows.some((r) => r.inventory_id === item.id)) {
        toast.info(`${item.nama_barang} sudah ada di daftar.`);
        return;
      }
      await hydrateInventoryRows([item]);
    },
    [rows, hydrateInventoryRows],
  );

  const handleAddFreeItem = () => {
    if (!freeNama.trim()) {
      toast.error('Nama barang wajib diisi');
      return;
    }
    const newKey = createRowKey('new');
    const trimmedNote = freeNote.trim();
    setRows((prev) => [
      ...prev,
      {
        rowKey: newKey,
        inventory_id: null,
        kode_barcode: freeBarcode.trim() || null,
        nama_barang: freeNama.trim(),
        unit: freeUnit.trim() || 'pcs',
        qty_minta: Math.max(1, Number(freeQty) || 1),
        harga_referensi: null,
        catatan_item: trimmedNote,
        supplierIds: [],
        history: [],
        activeRef: null,
      },
    ]);
    if (trimmedNote) {
      setExpandedNoteKeys((prev) => new Set(prev).add(newKey));
    }
    setFreeNama('');
    setFreeBarcode('');
    setFreeUnit('pcs');
    setFreeQty(1);
    setFreeNote('');
    setShowNewFreeItemModal(false);
  };

  const supplierNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of suppliers) m.set(s.id, s.nama);
    for (const r of rows) {
      for (const h of r.history) {
        if (!m.has(h.supplier_id)) m.set(h.supplier_id, h.supplier_nama);
      }
    }
    return m;
  }, [suppliers, rows]);

  const groups = useMemo(() => groupDraftRowsBySupplier(rows), [rows]);
  const summary = useMemo(() => computeDraftGroupSummary(rows, groups), [rows, groups]);
  const isSingleNamedSupplier = groups.length === 1 && groups[0].supplierId !== null;

  const filteredRows = useMemo(() => {
    const q = rowSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (rowFilterMode === 'unassigned' && row.supplierIds.length > 0) return false;
      if (rowFilterMode === 'compared' && row.supplierIds.length <= 1) return false;
      if (q) {
        const matchName = row.nama_barang.toLowerCase().includes(q);
        const matchBarcode = (row.kode_barcode || '').toLowerCase().includes(q);
        const matchSupplier = row.supplierIds.some((id) =>
          (supplierNameMap.get(id) || '').toLowerCase().includes(q),
        );
        if (!matchName && !matchBarcode && !matchSupplier) return false;
      }
      return true;
    });
  }, [rows, rowFilterMode, rowSearch, supplierNameMap]);

  const allVisibleChecked =
    filteredRows.length > 0 && filteredRows.every((r) => selectedKeys.has(r.rowKey));

  const toggleAllVisible = (checked: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const r of filteredRows) {
        if (checked) next.add(r.rowKey);
        else next.delete(r.rowKey);
      }
      return next;
    });
  };

  const toggleRow = (rowKey: string, checked: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (checked) next.add(rowKey);
      else next.delete(rowKey);
      return next;
    });
  };

  const handleSortBySupplier = () => {
    setRows((prev) => {
      const sorted = [...prev].sort((a, b) => {
        const aName =
          a.supplierIds.length > 0
            ? (supplierNameMap.get(a.supplierIds[0]) || 'ZZZ').toLowerCase()
            : '~~~~';
        const bName =
          b.supplierIds.length > 0
            ? (supplierNameMap.get(b.supplierIds[0]) || 'ZZZ').toLowerCase()
            : '~~~~';
        const cmp = aName.localeCompare(bName);
        if (cmp !== 0) return cmp;
        return a.nama_barang.localeCompare(b.nama_barang);
      });
      return sorted;
    });
    toast.success('Baris diurutkan berdasarkan supplier.');
  };

  const handleFillQtyFromHistory = () => {
    let updatedCount = 0;
    setRows((prev) =>
      prev.map((row) => {
        if (row.qty_minta !== 1 || row.history.length === 0) return row;
        const primary =
          (row.supplierIds[0]
            ? row.history.find((h) => h.supplier_id === row.supplierIds[0])
            : undefined) ||
          row.history.find((h) => h.is_recommended) ||
          row.history[0];
        const lastQty = primary ? Number(primary.last_qty) : 0;
        if (lastQty > 1) {
          updatedCount += 1;
          return { ...row, qty_minta: lastQty };
        }
        return row;
      }),
    );

    if (updatedCount > 0) {
      toast.success(`Qty diisi dari riwayat terakhir untuk ${updatedCount} barang.`);
    } else {
      toast.info('Tidak ada baris dengan qty 1 yang memiliki riwayat pembelian > 1.');
    }
  };

  const handleClearDraft = () => {
    void confirm({
      title: 'Bersihkan Draft Inquiry?',
      message: (
        <>
          Seluruh <strong>{rows.length} baris barang</strong> dan catatan draft lokal yang
          dipulihkan akan dihapus permanen.
        </>
      ),
      confirmLabel: 'Ya, Bersihkan',
      danger: true,
      onConfirm: () => {
        setRows([]);
        setSelectedKeys(new Set());
        setExpandedNoteKeys(new Set());
        setCatatan('');
        setRowSearch('');
        setRowFilterMode('all');
        setRestoredFromStorage(false);
        clearStoredDraft();
        toast.success('Draft lokal dibersihkan.');
      },
    });
  };

  const markInquirySent = async (
    inq: SupplierInquiry,
    options?: { updateModalState?: boolean },
  ) => {
    const updated = await supplierInquiryApi.updateHeader(inq.id, {
      status: 'sent',
      sent_at: new Date().toISOString(),
    });
    if (updated.error) {
      toast.error(updated.error.message || 'Gagal menandai inquiry terkirim');
      return;
    }
    if (options?.updateModalState) {
      setCreatedBatch((prev) =>
        prev ? prev.map((x) => (x.id === inq.id ? { ...x, status: 'sent' } : x)) : prev,
      );
    }
    await invalidateInquiryMutation(queryClient);
    toast.success(`${inq.nomor_inquiry} ditandai Terkirim`);
  };

  const exportInquiryPdfWithSentToast = async (
    inq: SupplierInquiry,
    options?: { updateModalState?: boolean },
  ) => {
    const filename = buildInquiryPdfFilename(inq.nomor_inquiry, inq.supplier?.nama, 'supplier');
    return downloadOrShareFile(
      `/api/export/purchasing/inquiry/${inq.id}`,
      filename,
      inq.nomor_inquiry,
      'application/pdf',
      inq.status === 'draft'
        ? {
            successMessage: `PDF ${inq.nomor_inquiry} siap dikirim.`,
            duration: 15000,
            successAction: {
              label: 'Tandai Terkirim',
              onClick: () => markInquirySent(inq, options),
            },
          }
        : undefined,
    );
  };

  const copyInquiryText = async (message: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(message);
      toast.success(successMessage);
    } catch {
      toast.error('Gagal menyalin ke clipboard');
    }
  };

  const handleSave = async (exportPdfIfSingle = false) => {
    if (groups.length === 0) {
      toast.error('Tambahkan minimal 1 barang terlebih dahulu.');
      return;
    }

    let savedList: SupplierInquiry[] | null = null;

    await runWithLock(async () => {
      const res = await supplierInquiryApi.createBatchFromGroups(groups, {
        gudangId: effectiveGudangId,
        tanggal,
        catatan,
      });

      if (res.error || !res.data || res.data.length === 0) {
        toast.error(res.error?.message || 'Gagal menyimpan draft inquiry');
        return;
      }

      clearStoredDraft();
      setRestoredFromStorage(false);
      await invalidateInquiryMutation(queryClient);
      savedList = res.data;
    });

    const saved = savedList as SupplierInquiry[] | null;
    if (!saved || saved.length === 0) return;

    if (saved.length === 1 && exportPdfIfSingle && saved[0].supplier_id) {
      const single = saved[0];
      setExportingPdf(true);
      try {
        await exportInquiryPdfWithSentToast(single);
      } finally {
        setExportingPdf(false);
      }
      router.push(`/inquiry/${single.id}`);
      return;
    }

    if (saved.length === 1) {
      toast.success(`Draft ${saved[0].nomor_inquiry} berhasil disimpan.`);
      router.push(`/inquiry/${saved[0].id}`);
      return;
    }

    setCreatedBatch(saved);
    toast.success(`${saved.length} draft inquiry berhasil dibuat dalam 1 grup.`);
  };

  const gudangOptions = useMemo(
    () => gudangs.map((g) => ({ value: g.id, label: `${g.nama} (${g.kode_gudang})` })),
    [gudangs],
  );

  const handleOpenWaFromModal = (inq: SupplierInquiry) => {
    const msg = buildInquiryWhatsAppMessage(inq, inq.items || []);
    const url = buildInquiryWhatsAppUrl(inq.supplier?.kontak, msg);
    window.open(url, '_blank', 'noopener,noreferrer');
    if (inq.status === 'draft') {
      toast.info(`WhatsApp dibuka untuk ${inq.supplier?.nama || 'supplier'}.`, {
        action: {
          label: 'Tandai Terkirim',
          onClick: async () => {
            const updated = await supplierInquiryApi.updateHeader(inq.id, {
              status: 'sent',
              sent_at: new Date().toISOString(),
            });
            if (!updated.error) {
              setCreatedBatch((prev) =>
                prev ? prev.map((x) => (x.id === inq.id ? { ...x, status: 'sent' } : x)) : prev,
              );
              await invalidateInquiryMutation(queryClient);
              toast.success(`${inq.nomor_inquiry} ditandai Terkirim`);
            }
          },
        },
      });
    }
  };

  const handleBackClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (rows.length > 0 && !createdBatch) {
      e.preventDefault();
      setShowLeaveConfirm(true);
    }
  };

  const historyEligibleCount = useMemo(
    () =>
      rows.filter((r) => {
        if (r.qty_minta !== 1 || r.history.length === 0) return false;
        const primary =
          (r.supplierIds[0]
            ? r.history.find((h) => h.supplier_id === r.supplierIds[0])
            : undefined) ||
          r.history.find((h) => h.is_recommended) ||
          r.history[0];
        return Boolean(primary && Number(primary.last_qty) > 1);
      }).length,
    [rows],
  );

  return (
    <AmbientLayout>
      <div className="w-full space-y-4 pb-24 lg:pb-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/inquiry"
              onClick={handleBackClick}
              className="focus-visible:ring-brand-500 flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-600 transition-colors hover:bg-neutral-50 focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
              aria-label="Kembali ke daftar inquiry"
            >
              <IconArrowLeft size={18} aria-hidden="true" />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-neutral-900 sm:text-xl dark:text-white">
                Buat Inquiry Supplier
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                1 barang bisa dikirim ke 1 atau beberapa supplier sekaligus untuk perbandingan harga.
              </p>
            </div>
          </div>

          {restoredFromStorage && rows.length > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-accent-indigo-200 bg-accent-indigo-50/70 px-3 py-1.5 text-xs text-accent-indigo-800 dark:border-accent-indigo-800/70 dark:bg-accent-indigo-950/40 dark:text-accent-indigo-200">
              <IconRestore size={15} aria-hidden="true" />
              <span>Draft lokal dipulihkan</span>
              <button
                type="button"
                onClick={handleClearDraft}
                className="font-semibold underline hover:text-accent-indigo-950 dark:hover:text-white"
              >
                Bersihkan
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Main Workspace */}
          <div className="space-y-3 lg:col-span-8 xl:col-span-9">
            {/* Toolbar (All controls aligned to h-[42px]) */}
            <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                    Gudang Tujuan
                  </label>
                  <SelectInput
                    inputSize="sm"
                    ariaLabel="Gudang Tujuan"
                    value={effectiveGudangId || ''}
                    onChange={(val) => setGudangId(val || '')}
                    options={gudangOptions}
                    disabled={!isAdminOrFinance}
                    placeholder="Pilih cabang tujuan"
                    triggerClassName="h-[42px] min-h-[42px] py-0 px-3.5 text-sm"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label
                    htmlFor="inquiry-tanggal"
                    className="mb-1 block text-[11px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400"
                  >
                    Tanggal
                  </label>
                  <DateInput
                    id="inquiry-tanggal"
                    value={tanggal}
                    onChange={(val) => setTanggal(val)}
                    className="h-[42px] border py-0 text-sm"
                  />
                </div>
                <div className="flex gap-2 sm:col-span-5">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={loadingSource}
                    leftIcon={<IconAlertTriangle size={16} aria-hidden="true" />}
                    onClick={handleLoadLowStock}
                    className="h-[42px] min-h-[42px] flex-1 whitespace-nowrap"
                  >
                    Tarik Stok Menipis
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<IconPlus size={16} aria-hidden="true" />}
                    onClick={() => setShowNewFreeItemModal(true)}
                    className="h-[42px] min-h-[42px] whitespace-nowrap"
                  >
                    Barang Baru
                  </Button>
                </div>
              </div>

              <div className="mt-3">
                <SharedBarcodeSearch
                  onItemSelected={handleBarcodeSelect}
                  allowCreateNew
                  onCreateNew={(q) => {
                    const likelyBarcode = /^\d{6,}$/.test(q.trim());
                    setFreeBarcode(likelyBarcode ? q.trim() : '');
                    setFreeNama(likelyBarcode ? '' : q.trim());
                    setShowNewFreeItemModal(true);
                  }}
                  placeholder="Cari nama barang atau scan barcode untuk ditambahkan ke inquiry..."
                  mobileCameraScan={{ enabled: true }}
                />
              </div>
            </div>

            {/* Bulk Action Bar */}
            <InquiryBulkActionBar
              selectedCount={selectedKeys.size}
              suppliers={suppliers}
              onReplaceSupplier={(sid) => {
                setRows((prev) =>
                  prev.map((r) =>
                    selectedKeys.has(r.rowKey) ? { ...r, supplierIds: sid ? [sid] : [] } : r,
                  ),
                );
                toast.success('Supplier baris terpilih diganti.');
              }}
              onAddSupplier={(sid) => {
                setRows((prev) =>
                  prev.map((r) =>
                    selectedKeys.has(r.rowKey)
                      ? { ...r, supplierIds: Array.from(new Set([...r.supplierIds, sid])) }
                      : r,
                  ),
                );
                toast.success('Supplier pembanding ditambahkan.');
              }}
              onSetQty={(qty) => {
                setRows((prev) =>
                  prev.map((r) => (selectedKeys.has(r.rowKey) ? { ...r, qty_minta: qty } : r)),
                );
                toast.success(`Qty ${selectedKeys.size} baris diubah menjadi ${qty}.`);
              }}
              onRemoveSelected={() => {
                if (selectedKeys.size === 0) return;
                setDeleteConfirmTarget({ kind: 'bulk', count: selectedKeys.size });
              }}
              onClearSelection={() => setSelectedKeys(new Set())}
            />

            {/* Rows Table */}
            <div className="rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
              {rows.length === 0 ? (
                <div className="px-4 py-12 text-center">
                  <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
                    Daftar inquiry masih kosong
                  </p>
                  <p className="mt-1 text-xs text-neutral-500">
                    Klik <strong>Tarik Stok Menipis</strong>, cari/scan barang, atau tambah{' '}
                    <strong>Barang Baru</strong> di luar katalog.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mini Filter Bar Lokal */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-3.5 py-2.5 dark:border-neutral-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <IconSearch
                          size={14}
                          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-neutral-400"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={rowSearch}
                          onChange={(e) => setRowSearch(e.target.value)}
                          aria-label="Filter baris draft"
                          placeholder="Cari di daftar..."
                          className="h-8 w-44 rounded-lg border border-neutral-200 bg-neutral-50 pr-7 pl-8 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:bg-white focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                        />
                        {rowSearch && (
                          <button
                            type="button"
                            aria-label="Hapus filter daftar"
                            onClick={() => setRowSearch('')}
                            className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                          >
                            <IconX size={12} aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          aria-pressed={rowFilterMode === 'all'}
                          onClick={() => setRowFilterMode('all')}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            rowFilterMode === 'all'
                              ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-950/50 dark:text-brand-300'
                              : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800'
                          }`}
                        >
                          Semua ({rows.length})
                        </button>
                        <button
                          type="button"
                          aria-pressed={rowFilterMode === 'unassigned'}
                          onClick={() =>
                            setRowFilterMode((prev) =>
                              prev === 'unassigned' ? 'all' : 'unassigned',
                            )
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            rowFilterMode === 'unassigned'
                              ? 'border-accent-amber-500 bg-accent-amber-100 text-accent-amber-900 dark:border-accent-amber-400 dark:bg-accent-amber-950/50 dark:text-accent-amber-200'
                              : summary.unassignedRowCount > 0
                                ? 'border-accent-amber-300 bg-accent-amber-50/70 text-accent-amber-800 hover:bg-accent-amber-100/70 dark:border-accent-amber-800 dark:bg-accent-amber-950/30 dark:text-accent-amber-300'
                                : 'border-neutral-200 text-neutral-500 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800'
                          }`}
                        >
                          Belum Ada Supplier ({summary.unassignedRowCount})
                        </button>
                        {summary.comparedRowCount > 0 && (
                          <button
                            type="button"
                            aria-pressed={rowFilterMode === 'compared'}
                            onClick={() =>
                              setRowFilterMode((prev) =>
                                prev === 'compared' ? 'all' : 'compared',
                              )
                            }
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                              rowFilterMode === 'compared'
                                ? 'border-accent-indigo-500 bg-accent-indigo-100 text-accent-indigo-900 dark:border-accent-indigo-400 dark:bg-accent-indigo-950/50 dark:text-accent-indigo-200'
                                : 'border-accent-indigo-200 text-accent-indigo-700 hover:bg-accent-indigo-50 dark:border-accent-indigo-800 dark:text-accent-indigo-300'
                            }`}
                          >
                            Dibandingkan ({summary.comparedRowCount})
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {historyEligibleCount > 0 && (
                        <button
                          type="button"
                          onClick={handleFillQtyFromHistory}
                          className="focus-visible:ring-brand-500 inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                        >
                          <IconHistory size={13} aria-hidden="true" />
                          <span>Isi Qty Riwayat ({historyEligibleCount})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleSortBySupplier}
                        className="focus-visible:ring-brand-500 inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-700 transition-colors hover:bg-neutral-50 focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700"
                      >
                        <IconArrowsSort size={13} aria-hidden="true" />
                        <span>Urutkan Supplier</span>
                      </button>
                    </div>
                  </div>

                  {/* Column Header */}
                  <div className="hidden grid-cols-12 items-center gap-3 bg-neutral-50 px-4 py-2 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase sm:grid dark:bg-neutral-800/60">
                    <div className="col-span-5 flex items-center gap-2.5">
                      <CheckboxInput
                        aria-label="Pilih semua baris"
                        checked={allVisibleChecked}
                        onChange={(checked) => toggleAllVisible(checked)}
                      />
                      <span>Barang</span>
                    </div>
                    <div className="col-span-2">Qty Minta</div>
                    <div className="col-span-4">Supplier (Multi-Pilih)</div>
                    <div className="col-span-1 text-right">Aksi</div>
                  </div>

                  {/* Rows */}
                  {filteredRows.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-neutral-500">
                      Tidak ada baris yang cocok dengan filter lokal.{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setRowSearch('');
                          setRowFilterMode('all');
                        }}
                        className="font-semibold text-brand-600 underline dark:text-brand-400"
                      >
                        Tampilkan semua
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      {filteredRows.map((row) => {
                        const isUnassigned = row.supplierIds.length === 0;
                        const isRefStale = isDraftRowRefStale(row);
                        const noteOpen =
                          expandedNoteKeys.has(row.rowKey) || row.catatan_item.trim().length > 0;

                        return (
                          <div
                            key={row.rowKey}
                            className={`grid grid-cols-1 gap-2.5 px-4 py-2.5 transition-colors sm:grid-cols-12 sm:items-center ${
                              isUnassigned
                                ? 'border-l-2 border-l-accent-amber-400 bg-accent-amber-50/20 dark:bg-accent-amber-950/10'
                                : 'hover:bg-neutral-50/60 dark:hover:bg-neutral-800/30'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 sm:col-span-5">
                              <div className="pt-0.5">
                                <CheckboxInput
                                  aria-label={`Pilih ${row.nama_barang}`}
                                  checked={selectedKeys.has(row.rowKey)}
                                  onChange={(checked) => toggleRow(row.rowKey, checked)}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-semibold text-neutral-900 dark:text-white">
                                    {row.nama_barang}
                                  </span>
                                  {!row.inventory_id && (
                                    <Badge variant="info" size="sm">
                                      Baru
                                    </Badge>
                                  )}
                                  {row.activeRef && row.activeRef.active_count > 0 && (
                                    <Badge
                                      variant="warning"
                                      size="sm"
                                      title={`Aktif di: ${row.activeRef.nomor_inquiries.join(', ')}`}
                                    >
                                      Aktif ({row.activeRef.active_count})
                                    </Badge>
                                  )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-neutral-500">
                                  {row.stok !== null && row.stok !== undefined && (
                                    <span>
                                      Stok: <strong>{row.stok}</strong>
                                      {row.minimum_stock !== null && row.minimum_stock !== undefined
                                        ? ` / ${row.minimum_stock}`
                                        : ''}
                                    </span>
                                  )}
                                  {row.harga_referensi !== null && (
                                    <span
                                      className={
                                        isRefStale
                                          ? 'font-medium text-accent-amber-700 dark:text-accent-amber-400'
                                          : ''
                                      }
                                    >
                                      Ref: {formatCurrency(row.harga_referensi)}
                                      {isRefStale ? ' · Lama' : ''}
                                    </span>
                                  )}
                                  {row.kode_barcode && (
                                    <span className="font-mono">{row.kode_barcode}</span>
                                  )}
                                  {!noteOpen && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedNoteKeys((prev) => new Set(prev).add(row.rowKey))
                                      }
                                      className="inline-flex items-center gap-0.5 font-medium text-neutral-400 transition-colors hover:text-brand-600 dark:hover:text-brand-400"
                                    >
                                      <IconNote size={12} aria-hidden="true" />
                                      <span>+ Catatan</span>
                                    </button>
                                  )}
                                </div>

                                {noteOpen && (
                                  <input
                                    type="text"
                                    value={row.catatan_item}
                                    aria-label={`Catatan untuk ${row.nama_barang}`}
                                    onChange={(e) =>
                                      setRows((prev) =>
                                        prev.map((r) =>
                                          r.rowKey === row.rowKey
                                            ? { ...r, catatan_item: e.target.value }
                                            : r,
                                        ),
                                      )
                                    }
                                    placeholder="Catatan opsional (kemasan dus / varian)"
                                    className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs text-neutral-700 placeholder:text-neutral-400 focus:border-brand-400 focus:bg-white focus:outline-none dark:border-neutral-700 dark:bg-neutral-800/60 dark:text-neutral-200 dark:focus:bg-neutral-900"
                                  />
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 pl-7 sm:col-span-2 sm:pl-0">
                              <QtyDraftInput
                                value={row.qty_minta}
                                ariaLabel={`Qty minta untuk ${row.nama_barang}`}
                                onChange={(val) =>
                                  setRows((prev) =>
                                    prev.map((r) =>
                                      r.rowKey === row.rowKey ? { ...r, qty_minta: val } : r,
                                    ),
                                  )
                                }
                              />
                              <span className="text-xs text-neutral-500">{row.unit}</span>
                            </div>

                            <div className="pl-7 sm:col-span-4 sm:pl-0">
                              <InquirySupplierPicker
                                selectedIds={row.supplierIds}
                                history={row.history}
                                allSuppliers={suppliers}
                                onChange={(nextIds) =>
                                  setRows((prev) =>
                                    prev.map((r) =>
                                      r.rowKey === row.rowKey ? { ...r, supplierIds: nextIds } : r,
                                    ),
                                  )
                                }
                                onOpenHistory={
                                  row.inventory_id
                                    ? () =>
                                        setHistoryTarget({
                                          id: row.inventory_id!,
                                          name: row.nama_barang,
                                        })
                                    : undefined
                                }
                              />
                            </div>

                            <div className="flex items-center justify-end gap-1 sm:col-span-1">
                              {row.inventory_id && (
                                <button
                                  type="button"
                                  aria-label={`Riwayat harga ${row.nama_barang}`}
                                  onClick={() =>
                                    setHistoryTarget({ id: row.inventory_id!, name: row.nama_barang })
                                  }
                                  className="focus-visible:ring-brand-500 rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:outline-none dark:hover:bg-neutral-800 dark:hover:text-white"
                                  title="Riwayat Harga Beli"
                                >
                                  <IconHistory size={16} aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label={`Hapus ${row.nama_barang}`}
                                onClick={() =>
                                  setDeleteConfirmTarget({
                                    kind: 'single',
                                    rowKey: row.rowKey,
                                    namaBarang: row.nama_barang,
                                  })
                                }
                                className="focus-visible:ring-brand-500 rounded-lg p-1.5 text-neutral-400 hover:bg-rose-50 hover:text-rose-600 focus-visible:ring-2 focus-visible:outline-none dark:hover:bg-rose-950/40"
                                title="Hapus baris"
                              >
                                <IconTrash size={16} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Right Preview Panel */}
          <div className="lg:col-span-4 xl:col-span-3">
            <div className="sticky top-4 space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                  Preview Draft ({groups.length})
                </h2>
                <Badge variant="default" size="sm">
                  {rows.length} baris
                </Badge>
              </div>

              {(summary.comparedRowCount > 0 || summary.unassignedRowCount > 0) && (
                <div className="space-y-1.5">
                  {summary.comparedRowCount > 0 && (
                    <div className="rounded-xl bg-accent-indigo-50 px-3 py-2 text-[11px] text-accent-indigo-800 dark:bg-accent-indigo-950/40 dark:text-accent-indigo-200">
                      <strong>{summary.comparedRowCount} barang</strong> dibandingkan ke &gt;1
                      supplier (diikat dalam 1 grup perbandingan).
                    </div>
                  )}
                  {summary.unassignedRowCount > 0 && (
                    <div className="flex items-center gap-1.5 rounded-xl bg-accent-amber-50 px-3 py-2 text-[11px] text-accent-amber-800 dark:bg-accent-amber-950/40 dark:text-accent-amber-200">
                      <IconAlertTriangle size={14} className="shrink-0" aria-hidden="true" />
                      <span>
                        <strong>{summary.unassignedRowCount} barang</strong> belum dipilih supplier
                        (masuk Daftar Umum).
                      </span>
                    </div>
                  )}
                </div>
              )}

              {groups.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Belum ada grup draft. Tambahkan barang untuk melihat pembagian per supplier.
                </p>
              ) : (
                <div className="max-h-[42vh] space-y-1.5 overflow-y-auto pr-0.5">
                  {groups.map((g) => {
                    const key = g.supplierId ?? '__UMUM__';
                    const isUmum = g.supplierId === null;
                    const label = isUmum
                      ? 'Daftar Umum'
                      : supplierNameMap.get(g.supplierId!) || 'Supplier';
                    const groupEstimate = summary.estimatedTotalByKey[key] ?? 0;

                    return (
                      <div
                        key={key}
                        className={`rounded-xl border px-3 py-2 text-xs ${
                          isUmum
                            ? 'border-accent-amber-200 bg-accent-amber-50/60 dark:border-accent-amber-800/60 dark:bg-accent-amber-950/30'
                            : 'border-neutral-100 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-800/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`truncate font-semibold ${
                              isUmum
                                ? 'text-accent-amber-900 dark:text-accent-amber-200'
                                : 'text-neutral-800 dark:text-neutral-200'
                            }`}
                          >
                            {label}
                          </span>
                          <Badge variant={isUmum ? 'warning' : 'info'} size="sm">
                            {g.items.length} item
                          </Badge>
                        </div>
                        {groupEstimate > 0 && (
                          <div className="mt-1 text-[11px] font-medium tabular-nums text-neutral-500 dark:text-neutral-400">
                            Est. {formatCurrency(groupEstimate)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {rows.length > 0 && (
                <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-800/40">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-neutral-600 dark:text-neutral-400">Estimasi Total</span>
                    <span className="font-bold tabular-nums text-neutral-900 dark:text-white">
                      {formatCurrency(summary.grandEstimatedTotal)}
                    </span>
                  </div>
                  {summary.itemsWithoutRefCount > 0 && (
                    <div className="mt-0.5 text-[10px] text-neutral-500">
                      {summary.itemsWithoutRefCount} barang belum memiliki harga referensi
                    </div>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="catatan-umum-inquiry"
                  className="mb-1 block text-[11px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400"
                >
                  Catatan Umum (opsional)
                </label>
                <textarea
                  id="catatan-umum-inquiry"
                  rows={2}
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  placeholder="Mis. kirim sebelum Jumat, include ongkir..."
                  className="w-full resize-none rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/20 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:focus:bg-neutral-900"
                />
              </div>

              <div className="space-y-2 pt-1">
                <Button
                  className="w-full"
                  variant="primary"
                  leftIcon={<IconDeviceFloppy size={17} aria-hidden="true" />}
                  loading={submitting}
                  disabled={groups.length === 0 || exportingPdf}
                  onClick={() => handleSave(false)}
                >
                  {groups.length > 1 ? `Simpan Semua Draft (${groups.length})` : 'Simpan Draft'}
                </Button>
                {isSingleNamedSupplier && (
                  <Button
                    className="w-full"
                    variant="secondary"
                    leftIcon={<IconFileTypePdf size={17} aria-hidden="true" />}
                    loading={exportingPdf}
                    disabled={groups.length === 0 || submitting}
                    onClick={() => handleSave(true)}
                  >
                    Simpan &amp; Export PDF
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Free / New Item Modal */}
      <Modal
        isOpen={showNewFreeItemModal}
        onClose={() => setShowNewFreeItemModal(false)}
        title="Tambah Barang Baru (Luar Katalog)"
        size="md"
        isBottomSheetOnMobile
      >
        <div className="space-y-3">
          <div className="rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
            Barang ini <strong>belum masuk ke master inventory</strong>. Anda baru perlu
            mendaftarkannya saat deal dibeli agar tidak ada SKU sampah jika stok kosong.
          </div>
          <TextInput
            label="Nama Barang"
            value={freeNama}
            onChange={(e) => setFreeNama(e.target.value)}
            placeholder="Contoh: Snack Viral Rasa Matcha 100g"
            autoFocus
          />
          <div className="grid grid-cols-3 gap-2.5">
            <TextInput
              label="Qty Minta"
              type="number"
              min={1}
              value={String(freeQty)}
              onChange={(e) => setFreeQty(Math.max(1, Number(e.target.value) || 1))}
            />
            <TextInput
              label="Satuan"
              value={freeUnit}
              onChange={(e) => setFreeUnit(e.target.value)}
              placeholder="pcs / dus"
            />
            <TextInput
              label="Barcode (ops.)"
              value={freeBarcode}
              onChange={(e) => setFreeBarcode(e.target.value)}
            />
          </div>
          <TextInput
            label="Catatan Item (opsional)"
            value={freeNote}
            onChange={(e) => setFreeNote(e.target.value)}
            placeholder="Ukuran / rasa / kemasan"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setShowNewFreeItemModal(false)}>
              Batal
            </Button>
            <Button leftIcon={<IconPlus size={16} aria-hidden="true" />} onClick={handleAddFreeItem}>
              Tambahkan
            </Button>
          </div>
        </div>
      </Modal>

      {/* Post-save panel for >1 drafts */}
      <Modal
        isOpen={Boolean(createdBatch)}
        onClose={() => {
          if (createdBatch?.[0]) router.push(`/inquiry/${createdBatch[0].id}`);
        }}
        title={`${createdBatch?.length || 0} Draft Inquiry Siap Dikirim`}
        size="lg"
        isBottomSheetOnMobile
      >
        <div className="space-y-3">
          <p className="text-xs text-neutral-600 dark:text-neutral-300">
            Seluruh draft sudah terikat dalam 1 grup perbandingan. Kirim sekarang langsung dari sini:
          </p>
          <div className="space-y-2">
            {(createdBatch || []).map((inq) => (
              <div
                key={inq.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 p-3 dark:border-neutral-700"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-neutral-900 dark:text-white">
                      {inq.supplier?.nama || 'Daftar Umum'}
                    </span>
                    <Badge variant={inq.status === 'sent' ? 'info' : 'default'} size="sm">
                      {inq.status === 'sent' ? 'Terkirim' : 'Draft'}
                    </Badge>
                  </div>
                  <div className="text-xs text-neutral-500">
                    {inq.nomor_inquiry} • {inq.items?.length || 0} item
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {inq.supplier_id ? (
                    <>
                      <Button
                        size="sm"
                        variant="primary"
                        leftIcon={<IconFileTypePdf size={14} aria-hidden="true" />}
                        onClick={() =>
                          void exportInquiryPdfWithSentToast(inq, { updateModalState: true })
                        }
                      >
                        PDF
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<IconBrandWhatsapp size={14} aria-hidden="true" />}
                        onClick={() => handleOpenWaFromModal(inq)}
                      >
                        WA
                      </Button>
                      <DropdownMenu
                        align="right"
                        items={[
                          {
                            label: 'Pengantar PDF',
                            value: 'pdf-intro',
                            icon: <IconCopy size={14} aria-hidden="true" />,
                          },
                          {
                            label: 'Teks Lengkap',
                            value: 'full-wa',
                            icon: <IconCopy size={14} aria-hidden="true" />,
                          },
                        ]}
                        onSelect={(val) => {
                          if (val === 'pdf-intro') {
                            void copyInquiryText(
                              buildInquiryPdfIntroMessage(inq, inq.items || []),
                              'Pengantar PDF disalin',
                            );
                          } else {
                            void copyInquiryText(
                              buildInquiryWhatsAppMessage(inq, inq.items || []),
                              'Teks WA disalin',
                            );
                          }
                        }}
                        trigger={
                          <span className="inline-flex h-8 items-center gap-1 rounded-xl border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700">
                            <IconCopy size={14} aria-hidden="true" />
                            Salin
                            <IconChevronDown size={13} aria-hidden="true" />
                          </span>
                        }
                      />
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => router.push(`/inquiry/${inq.id}`)}
                    >
                      Pilih Supplier
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => router.push('/inquiry')}>
              Ke Daftar Inquiry
            </Button>
            <Button
              leftIcon={<IconCheck size={16} aria-hidden="true" />}
              onClick={() => {
                if (createdBatch?.[0]) router.push(`/inquiry/${createdBatch[0].id}`);
              }}
            >
              Buka Matriks Perbandingan
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete inline / bulk row confirmation */}
      <ConfirmDialog
        isOpen={Boolean(deleteConfirmTarget)}
        onCancel={() => setDeleteConfirmTarget(null)}
        onConfirm={() => {
          if (!deleteConfirmTarget) return;
          if (deleteConfirmTarget.kind === 'single') {
            const { rowKey, namaBarang } = deleteConfirmTarget;
            setRows((prev) => prev.filter((r) => r.rowKey !== rowKey));
            setSelectedKeys((prev) => {
              const next = new Set(prev);
              next.delete(rowKey);
              return next;
            });
            setExpandedNoteKeys((prev) => {
              const next = new Set(prev);
              next.delete(rowKey);
              return next;
            });
            toast.success(`"${namaBarang}" dihapus dari draft.`);
          } else {
            const removedKeys = new Set(selectedKeys);
            const removedCount = removedKeys.size;
            setRows((prev) => prev.filter((r) => !removedKeys.has(r.rowKey)));
            setExpandedNoteKeys((prev) => {
              const next = new Set(prev);
              for (const k of removedKeys) next.delete(k);
              return next;
            });
            setSelectedKeys(new Set());
            toast.success(`${removedCount} baris dihapus dari draft.`);
          }
          setDeleteConfirmTarget(null);
        }}
        title={
          deleteConfirmTarget?.kind === 'bulk'
            ? `Hapus ${deleteConfirmTarget.count} Baris Terpilih?`
            : 'Hapus Baris Barang?'
        }
        message={
          deleteConfirmTarget?.kind === 'bulk'
            ? `${deleteConfirmTarget.count} barang yang dipilih akan dihapus dari draft inquiry ini.`
            : `Barang "${deleteConfirmTarget?.namaBarang || ''}" akan dihapus dari draft inquiry ini.`
        }
        confirmLabel={
          deleteConfirmTarget?.kind === 'bulk' ? `Hapus (${deleteConfirmTarget.count})` : 'Hapus'
        }
        cancelLabel="Batal"
        danger
      />

      {/* Unsaved changes confirmation when leaving page */}
      <ConfirmDialog
        isOpen={showLeaveConfirm}
        onCancel={() => setShowLeaveConfirm(false)}
        onConfirm={() => {
          setShowLeaveConfirm(false);
          router.push('/inquiry');
        }}
        title="Tinggalkan halaman?"
        message={`Anda memiliki ${rows.length} baris draft yang belum disimpan. Draft akan dicadangkan sementara di tab ini.`}
        confirmLabel="Tetap Keluar"
        cancelLabel="Batal"
      />

      {/* Existing PurchaseHistoryModal */}
      <PurchaseHistoryModal
        isOpen={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        inventoryId={historyTarget?.id ?? null}
        itemName={historyTarget?.name}
        nested
        queueItems={Array.from(
          rows
            .reduce((map, row) => {
              if (row.inventory_id && !map.has(row.inventory_id)) {
                map.set(row.inventory_id, { id: row.inventory_id, name: row.nama_barang });
              }
              return map;
            }, new Map<string, { id: string; name: string }>())
            .values(),
        )}
        onSelectQueueItem={setHistoryTarget}
      />
    </AmbientLayout>
  );
}

export default function InquiryNewPage() {
  return (
    <RoleGuard roles={['kepala_gudang', 'kepala_cabang', 'finance']}>
      <Suspense fallback={<PageLoadingSpinner message="Menyiapkan workspace inquiry..." />}>
        <InquiryNewContent />
      </Suspense>
    </RoleGuard>
  );
}
