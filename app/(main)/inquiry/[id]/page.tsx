'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  IconArrowLeft,
  IconBan,
  IconBrandWhatsapp,
  IconCheck,
  IconCopy,
  IconDeviceFloppy,
  IconDotsVertical,
  IconFileSpreadsheet,
  IconFileTypePdf,
  IconGitCompare,
  IconListDetails,
  IconPlus,
  IconShoppingCart,
  IconSparkles,
  IconTrash,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Badge,
  Button,
  CheckboxInput,
  ConfirmDialog,
  Modal,
  PageLoadingSpinner,
  SelectInput,
  Tabs,
  TextInput,
} from '@/components/ui';
import { DropdownMenu } from '@/components/ui/DropdownMenu/DropdownMenu';
import { PriceInput } from '@/components/ui/PriceInput';
import { RoleGuard } from '@/components/role';
import { SharedBarcodeSearch } from '@/components/inventory/SharedBarcodeSearch';
import { InquiryComparisonMatrix } from '@/components/purchasing/InquiryComparisonMatrix';
import { NewItemDialog } from '@/app/(main)/purchasing/NewItemDialog';
import { useIsAdmin, useHasAnyRole } from '@/lib/auth';
import { useSuppliers } from '@/lib/hooks/useSuppliers';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { usePembelianStore } from '@/lib/store';
import { inventoryApi } from '@/lib/api';
import { supplierInquiryApi } from '@/lib/api/inquiry';
import { invalidateInquiryMutation, queryKeys } from '@/lib/queryKeys';
import { downloadOrShareFile } from '@/lib/utils/file-share';
import { exportToCSV, formatCurrency, formatDateWIB } from '@/lib/utils';
import {
  buildComparisonMatrix,
  buildInquiryCsvPayload,
  buildInquiryPdfFilename,
  buildInquiryPdfIntroMessage,
  buildInquiryWhatsAppMessage,
  buildInquiryWhatsAppUrl,
  getAutoSelectedConversionIds,
  INQUIRY_ITEM_STATUS_META,
  INQUIRY_STATUS_META,
} from '@/lib/utils/inquiry';
import type { InventoryItem } from '@/types/inventory';
import type {
  InquiryItemStatus,
  SupplierInquiry,
  SupplierInquiryItem,
} from '@/types/inquiry';

type PendingAction =
  | { kind: 'wa'; inquiry: SupplierInquiry }
  | { kind: 'pdf'; inquiry: SupplierInquiry; mode: 'supplier' | 'internal' }
  | {
      kind: 'convert';
      inquiry: SupplierInquiry;
      itemIds: string[];
      pendingUpdates?: Array<{
        id: string;
        inquiry_id: string;
        harga_penawaran: number | null;
        qty_tersedia: number | null;
      }>;
    };

interface DetailReplyDraft {
  qty_minta: number;
  harga_penawaran: number | null;
  qty_tersedia: number | null;
  catatan_item: string;
  item_status: InquiryItemStatus;
}

function InquiryDetailContent() {
  const params = useParams<{ id: string }>();
  const inquiryId = params?.id || '';
  const router = useRouter();
  const queryClient = useQueryClient();
  const isAdmin = useIsAdmin();
  const canConvertInquiry = useHasAnyRole(['admin', 'finance', 'kepala_gudang', 'kepala_cabang']);
  const canDeleteHeader = isAdmin;
  const { submitting, runWithLock } = useSubmitLock();

  const loadFromInquiry = usePembelianStore((s) => s.loadFromInquiry);
  const currentCartItems = usePembelianStore((s) => s.items);

  const { data: suppliers = [] } = useSuppliers({ activeOnly: true });

  const { data: inquiry, isLoading } = useQuery({
    queryKey: queryKeys.inquiry.detail(inquiryId),
    queryFn: async () => {
      const res = await supplierInquiryApi.getById(inquiryId);
      if (res.error) throw new Error(res.error.message || 'Gagal memuat detail inquiry');
      return res.data;
    },
    enabled: Boolean(inquiryId),
  });

  const groupId = inquiry?.inquiry_group_id ?? null;

  const { data: groupInquiries = [] } = useQuery({
    queryKey: queryKeys.inquiry.group(groupId),
    queryFn: async () => {
      if (!groupId) return [];
      const res = await supplierInquiryApi.getGroupById(groupId);
      return res.data || [];
    },
    enabled: Boolean(groupId),
  });

  const hasComparisonGroup = groupInquiries.length > 1;
  const [activeTab, setActiveTab] = useState<'detail' | 'matrix'>('detail');
  const defaultTabInitializedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!inquiry) return;
    const key = `${inquiry.id}:${hasComparisonGroup}`;
    if (defaultTabInitializedRef.current !== key) {
      if (hasComparisonGroup) {
        setActiveTab('matrix');
        defaultTabInitializedRef.current = key;
      } else if (groupId === null) {
        setActiveTab('detail');
        defaultTabInitializedRef.current = key;
      }
    }
  }, [inquiry, groupId, hasComparisonGroup]);

  // Detail inline drafts
  const [drafts, setDrafts] = useState<Record<string, DetailReplyDraft>>({});
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const selectionInitRef = useRef<string | null>(null);

  const items = useMemo(() => inquiry?.items || [], [inquiry?.items]);
  const matrixRows = useMemo(
    () => (hasComparisonGroup ? buildComparisonMatrix(groupInquiries) : []),
    [hasComparisonGroup, groupInquiries],
  );

  // Auto-preselect best items for conversion
  useEffect(() => {
    if (!inquiry || items.length === 0) return;
    if (selectionInitRef.current === inquiry.id) return;
    selectionInitRef.current = inquiry.id;
    const autoIds = getAutoSelectedConversionIds(inquiry.id, items, matrixRows);
    setSelectedItemIds(new Set(autoIds));
  }, [inquiry, items, matrixRows]);

  // Modals for zero dead-end flow
  const [supplierPromptAction, setSupplierPromptAction] = useState<PendingAction | null>(null);
  const [pickedSupplierId, setPickedSupplierId] = useState('');
  const [newItemQueue, setNewItemQueue] = useState<{
    items: SupplierInquiryItem[];
    index: number;
    continueConvert?: { inquiry: SupplierInquiry; itemIds: string[] };
  } | null>(null);
  const [overwriteConfirmPayload, setOverwriteConfirmPayload] = useState<{
    inquiry: SupplierInquiry;
    itemIds: string[];
    inventoryMetaMap: Map<string, { harga_jual: number; unit: string; kode_barcode: string; nama_barang: string }>;
  } | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteItemTarget, setDeleteItemTarget] = useState<{
    id: string;
    nama_barang: string;
  } | null>(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);
  const [showAddFreeModal, setShowAddFreeModal] = useState(false);
  const [freeNama, setFreeNama] = useState('');
  const [freeQty, setFreeQty] = useState(1);
  const [freeUnit, setFreeUnit] = useState('pcs');

  const dirtyItemIds = Object.keys(drafts);

  const getEffectiveItem = useCallback(
    (item: SupplierInquiryItem): SupplierInquiryItem => {
      const d = drafts[item.id];
      if (!d) return item;
      return {
        ...item,
        qty_minta: d.qty_minta,
        harga_penawaran: d.harga_penawaran,
        qty_tersedia: d.qty_tersedia,
        catatan_item: d.catatan_item || null,
        item_status: d.item_status,
      };
    },
    [drafts],
  );

  const patchDraft = (item: SupplierInquiryItem, patch: Partial<DetailReplyDraft>) => {
    setDrafts((prev) => {
      const base = prev[item.id] ?? {
        qty_minta: item.qty_minta,
        harga_penawaran: item.harga_penawaran,
        qty_tersedia: item.qty_tersedia,
        catatan_item: item.catatan_item || '',
        item_status: item.item_status,
      };
      return {
        ...prev,
        [item.id]: { ...base, ...patch },
      };
    });
  };

  const refreshAll = useCallback(async () => {
    await invalidateInquiryMutation(queryClient);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.inquiry.detail(inquiryId) }),
      groupId
        ? queryClient.invalidateQueries({ queryKey: queryKeys.inquiry.group(groupId) })
        : Promise.resolve(),
    ]);
  }, [queryClient, inquiryId, groupId]);

  const handleSaveDetailDrafts = async () => {
    if (!inquiry || dirtyItemIds.length === 0) return true;
    const updates = dirtyItemIds
      .map((id) => {
        const d = drafts[id];
        if (!d) return null;
        return {
          id,
          inquiry_id: inquiry.id,
          qty_minta: d.qty_minta,
          harga_penawaran: d.harga_penawaran,
          qty_tersedia: d.qty_tersedia,
          catatan_item: d.catatan_item.trim() || null,
          item_status: d.item_status,
        };
      })
      .filter(Boolean) as Array<{
      id: string;
      inquiry_id: string;
      qty_minta: number;
      harga_penawaran: number | null;
      qty_tersedia: number | null;
      catatan_item: string | null;
      item_status: InquiryItemStatus;
    }>;

    const res = await supplierInquiryApi.updateItemReplies(updates);
    if (res.error) {
      toast.error(res.error.message || 'Gagal menyimpan balasan');
      return false;
    }
    setDrafts({});
    await refreshAll();
    toast.success('Balasan supplier disimpan.');
    return true;
  };

  const handleSaveMatrixReplies = async (
    updates: Array<{
      id: string;
      inquiry_id: string;
      harga_penawaran: number | null;
      qty_tersedia: number | null;
    }>,
  ) => {
    await runWithLock(async () => {
      const res = await supplierInquiryApi.updateItemReplies(updates);
      if (res.error) {
        toast.error(res.error.message || 'Gagal menyimpan balasan matriks');
        return;
      }
      await refreshAll();
      toast.success('Balasan matriks disimpan.');
    });
  };

  const markAsSent = useCallback(
    async (target: SupplierInquiry) => {
      const res = await supplierInquiryApi.updateHeader(target.id, {
        status: 'sent',
        sent_at: new Date().toISOString(),
      });
      if (res.error) {
        toast.error(res.error.message || 'Gagal menandai inquiry terkirim');
        return;
      }
      await refreshAll();
      toast.success(`${target.nomor_inquiry} ditandai Terkirim`);
    },
    [refreshAll],
  );

  const openWaDirect = useCallback(
    (target: SupplierInquiry) => {
      const targetItems =
        target.id === inquiry?.id ? (target.items || []).map(getEffectiveItem) : target.items || [];
      const msg = buildInquiryWhatsAppMessage(target, targetItems);
      const url = buildInquiryWhatsAppUrl(target.supplier?.kontak, msg);
      window.open(url, '_blank', 'noopener,noreferrer');

      if (target.status === 'draft') {
        toast.info(`WhatsApp dibuka untuk ${target.supplier?.nama || 'supplier'}.`, {
          duration: 15000,
          action: {
            label: 'Tandai Terkirim',
            onClick: () => markAsSent(target),
          },
        });
      }
    },
    [inquiry?.id, getEffectiveItem, markAsSent],
  );

  const downloadPdfDirect = useCallback(
    (target: SupplierInquiry, mode: 'supplier' | 'internal' = 'supplier') => {
      const filename = buildInquiryPdfFilename(
        target.nomor_inquiry,
        target.supplier?.nama,
        mode,
      );
      const qs = mode === 'internal' ? '?mode=internal' : '';
      void downloadOrShareFile(
        `/api/export/purchasing/inquiry/${target.id}${qs}`,
        filename,
        target.nomor_inquiry,
        'application/pdf',
        mode === 'supplier' && target.status === 'draft'
          ? {
              successMessage: `PDF ${target.nomor_inquiry} siap dikirim.`,
              duration: 15000,
              successAction: {
                label: 'Tandai Terkirim',
                onClick: () => markAsSent(target),
              },
            }
          : undefined,
      );
    },
    [markAsSent],
  );

  const executeConversion = useCallback(
    async (target: SupplierInquiry, itemIds: string[]) => {
      const freshRes = await supplierInquiryApi.getById(target.id);
      const fresh = freshRes.data || target;
      const chosenItems = (fresh.items || []).filter(
        (it) =>
          itemIds.includes(it.id) &&
          (it.item_status === 'pending' || it.item_status === 'quoted'),
      );

      if (chosenItems.length === 0) {
        toast.error('Tidak ada item aktif yang dipilih untuk dikonversi.');
        return;
      }

      // Check for new items not yet registered in master inventory
      const missingMaster = chosenItems.filter((it) => !it.inventory_id);
      if (missingMaster.length > 0) {
        setNewItemQueue({
          items: missingMaster,
          index: 0,
          continueConvert: { inquiry: fresh, itemIds },
        });
        toast.info(
          `${missingMaster.length} barang baru perlu didaftarkan ke master sebelum lanjut ke Pembelian.`,
        );
        return;
      }

      // Fetch current inventory metadata (harga_jual / unit / kode_barcode)
      const invIds = Array.from(new Set(chosenItems.map((it) => it.inventory_id!).filter(Boolean)));
      const { data: invRows } = await (await import('@/lib/api/client')).supabase
        .from('inventory')
        .select('id, kode_barcode, nama_barang, unit, harga_jual')
        .in('id', invIds);

      const metaMap = new Map<
        string,
        { harga_jual: number; unit: string; kode_barcode: string; nama_barang: string }
      >();
      for (const r of invRows || []) {
        metaMap.set(r.id, {
          harga_jual: Number(r.harga_jual ?? 0),
          unit: r.unit || 'pcs',
          kode_barcode: r.kode_barcode || '',
          nama_barang: r.nama_barang,
        });
      }

      if (currentCartItems.length > 0) {
        setOverwriteConfirmPayload({
          inquiry: fresh,
          itemIds: chosenItems.map((it) => it.id),
          inventoryMetaMap: metaMap,
        });
        return;
      }

      loadFromInquiry({
        inquiryId: fresh.id,
        nomorInquiry: fresh.nomor_inquiry,
        supplierId: fresh.supplier_id!,
        gudangId: fresh.gudang_id,
        inquiryItemIds: chosenItems.map((it) => it.id),
        items: chosenItems.map((it) => {
          const meta = metaMap.get(it.inventory_id!);
          return {
            inventory_id: it.inventory_id!,
            kode_barcode: meta?.kode_barcode || it.kode_barcode || '',
            nama_barang: meta?.nama_barang || it.nama_barang,
            unit: meta?.unit || it.unit || 'pcs',
            qty: Math.max(1, Math.round(Number(it.qty_tersedia ?? it.qty_minta))),
            harga_beli: Number(it.harga_penawaran ?? it.harga_referensi ?? 0),
            harga_jual: meta?.harga_jual ?? 0,
          };
        }),
      });
      toast.success(`Keranjang pembelian diisi dari ${fresh.nomor_inquiry}.`);
      router.push('/purchasing');
    },
    [currentCartItems.length, loadFromInquiry, router],
  );

  const requestActionWithSupplier = async (action: PendingAction) => {
    const target = action.inquiry;

    // Save pending edits before conversion
    if (action.kind === 'convert') {
      if (action.pendingUpdates && action.pendingUpdates.length > 0) {
        const saved = await supplierInquiryApi.updateItemReplies(action.pendingUpdates);
        if (saved.error) {
          toast.error(saved.error.message || 'Gagal menyimpan balasan sebelum konversi');
          return;
        }
        await refreshAll();
      } else if (target.id === inquiry?.id && dirtyItemIds.length > 0) {
        const ok = await handleSaveDetailDrafts();
        if (!ok) return;
      }
    }

    if (!target.supplier_id) {
      setPickedSupplierId('');
      setSupplierPromptAction(action);
      return;
    }

    if (action.kind === 'wa') {
      openWaDirect(target);
    } else if (action.kind === 'pdf') {
      downloadPdfDirect(target, action.mode);
    } else {
      await executeConversion(target, action.itemIds);
    }
  };

  const handleConfirmSupplierPrompt = async () => {
    if (!supplierPromptAction || !pickedSupplierId) return;
    const action = supplierPromptAction;
    await runWithLock(async () => {
      const updated = await supplierInquiryApi.updateHeader(action.inquiry.id, {
        supplier_id: pickedSupplierId,
      });
      if (updated.error || !updated.data) {
        toast.error(updated.error?.message || 'Gagal menetapkan supplier');
        return;
      }
      setSupplierPromptAction(null);
      await refreshAll();

      if (action.kind === 'wa') {
        openWaDirect(updated.data);
      } else if (action.kind === 'pdf') {
        downloadPdfDirect(updated.data, action.mode);
      } else {
        await executeConversion(updated.data, action.itemIds);
      }
    });
  };

  const handleNewMasterItemSubmit = async (data: {
    nama_barang: string;
    barcode: string;
    kategori: string;
    id_kategori?: string;
    harga_beli: number;
    harga_jual: number;
    diskon: number;
  }) => {
    if (!newItemQueue) return;
    const currentItem = newItemQueue.items[newItemQueue.index];

    const res = await inventoryApi.create({
      nama_barang: data.nama_barang,
      kode_barcode: data.barcode,
      id_kategori: data.id_kategori,
      kategori: data.kategori,
      harga_beli_terakhir: data.harga_beli,
      harga_jual: data.harga_jual,
      diskon: data.diskon,
    });

    if (res.error || !res.data) {
      toast.error(res.error?.message || 'Gagal membuat barang di master inventory');
      return;
    }

    const linkRes = await supplierInquiryApi.linkInventoryItem(currentItem.id, {
      id: res.data.id,
      kode_barcode: res.data.kode_barcode || data.barcode,
      nama_barang: res.data.nama_barang,
      unit: res.data.unit ?? undefined,
    });
    if (linkRes.error) {
      toast.error(linkRes.error.message || 'Barang dibuat, namun gagal ditautkan ke inquiry');
      return;
    }

    toast.success(`${res.data.nama_barang} terdaftar & tertaut ke inquiry.`);
    await refreshAll();

    const nextIndex = newItemQueue.index + 1;
    if (nextIndex < newItemQueue.items.length) {
      setNewItemQueue({ ...newItemQueue, index: nextIndex });
      return;
    }

    const nextConvert = newItemQueue.continueConvert;
    setNewItemQueue(null);
    if (nextConvert) {
      await executeConversion(nextConvert.inquiry, nextConvert.itemIds);
    }
  };

  const handleAddInventoryItem = async (inv: InventoryItem) => {
    if (!inquiry) return;
    if (items.some((it) => it.inventory_id === inv.id)) {
      toast.info(`${inv.nama_barang} sudah ada di inquiry ini.`);
      return;
    }
    const res = await supplierInquiryApi.addItem(inquiry.id, {
      inventory_id: inv.id,
      kode_barcode: inv.kode_barcode,
      nama_barang: inv.nama_barang,
      unit: inv.unit || 'pcs',
      qty_minta: 1,
      harga_referensi: inv.harga_beli_terakhir ?? null,
    });
    if (res.error) {
      toast.error(res.error.message || 'Gagal menambah barang');
      return;
    }
    await refreshAll();
    toast.success(`${inv.nama_barang} ditambahkan.`);
  };

  const handleAddFreeItem = async () => {
    if (!inquiry || !freeNama.trim()) {
      toast.error('Nama barang wajib diisi');
      return;
    }
    const res = await supplierInquiryApi.addItem(inquiry.id, {
      inventory_id: null,
      nama_barang: freeNama.trim(),
      unit: freeUnit.trim() || 'pcs',
      qty_minta: Math.max(1, Number(freeQty) || 1),
    });
    if (res.error) {
      toast.error(res.error.message || 'Gagal menambah barang');
      return;
    }
    setFreeNama('');
    setFreeQty(1);
    setFreeUnit('pcs');
    setShowAddFreeModal(false);
    await refreshAll();
    toast.success('Barang baru ditambahkan ke inquiry.');
  };

  if (isLoading || !inquiry) {
    return (
      <AmbientLayout>
        <PageLoadingSpinner message="Memuat detail inquiry..." />
      </AmbientLayout>
    );
  }

  const statusMeta = INQUIRY_STATUS_META[inquiry.status];
  const isEditableHeader = inquiry.status !== 'converted' && inquiry.status !== 'cancelled';
  const activeConvertibleItems = items.filter(
    (it) => it.item_status === 'pending' || it.item_status === 'quoted',
  );
  const selectedConvertibleIds = Array.from(selectedItemIds).filter((id) =>
    activeConvertibleItems.some((it) => it.id === id),
  );
  const canDeleteDraft =
    canDeleteHeader && (inquiry.status === 'draft' || inquiry.status === 'cancelled');

  const currentQueueItem = newItemQueue ? newItemQueue.items[newItemQueue.index] : null;
  const secondaryMenuItems = [
    ...(inquiry.status === 'draft' && inquiry.supplier_id
      ? [
          {
            label: 'Tandai Terkirim',
            value: 'mark-sent',
            icon: <IconCheck size={15} />,
          },
        ]
      : []),
    {
      label: 'PDF Arsip Internal',
      value: 'pdf-internal',
      icon: <IconFileTypePdf size={15} />,
    },
    {
      label: 'Salin Pengantar PDF',
      value: 'copy-pdf-intro',
      icon: <IconCopy size={15} />,
    },
    {
      label: 'Salin Teks WA',
      value: 'copy-wa',
      icon: <IconCopy size={15} />,
    },
    {
      label: 'Export CSV',
      value: 'csv',
      icon: <IconFileSpreadsheet size={15} />,
    },
    ...(isEditableHeader && inquiry.status !== 'partial'
      ? [
          {
            label: 'Batalkan Inquiry',
            value: 'cancel',
            icon: <IconBan size={15} />,
          },
        ]
      : []),
    ...(canDeleteDraft
      ? [
          {
            label: 'Hapus Permanen',
            value: 'delete',
            icon: <IconTrash size={15} />,
          },
        ]
      : []),
  ];

  const handleSecondaryMenu = async (val: string) => {
    if (val === 'mark-sent') {
      await markAsSent(inquiry);
    } else if (val === 'pdf-internal') {
      downloadPdfDirect(inquiry, 'internal');
    } else if (val === 'copy-pdf-intro') {
      try {
        const msg = buildInquiryPdfIntroMessage(inquiry, items.map(getEffectiveItem));
        await navigator.clipboard.writeText(msg);
        toast.success('Pengantar PDF berhasil disalin.');
      } catch {
        toast.error('Gagal menyalin pengantar PDF.');
      }
    } else if (val === 'copy-wa') {
      try {
        const msg = buildInquiryWhatsAppMessage(inquiry, items.map(getEffectiveItem));
        await navigator.clipboard.writeText(msg);
        toast.success('Teks WA berhasil disalin.');
      } catch {
        toast.error('Gagal menyalin teks WA.');
      }
    } else if (val === 'csv') {
      const payload = buildInquiryCsvPayload(inquiry, items.map(getEffectiveItem));
      exportToCSV(payload.rows, payload.headers, payload.filename);
      toast.success('File CSV diunduh.');
    } else if (val === 'cancel') {
      setShowCancelConfirm(true);
    } else if (val === 'delete') {
      setShowDeleteConfirm(true);
    }
  };

  const canConvertNow =
    isEditableHeader && activeConvertibleItems.length > 0 && canConvertInquiry;

  return (
    <AmbientLayout>
      <div className="w-full space-y-4">
        {/* Header */}
        <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-start gap-3">
            <Link
              href="/inquiry"
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
              aria-label="Kembali ke daftar inquiry"
            >
              <IconArrowLeft size={18} />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-mono text-lg font-bold text-neutral-900 sm:text-xl dark:text-white">
                  {inquiry.nomor_inquiry}
                </h1>
                <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                {!inquiry.supplier_id && (
                  <Badge variant="default" size="sm">
                    Daftar Umum
                  </Badge>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-neutral-500">
                <span className="font-semibold text-neutral-700 dark:text-neutral-200">
                  {inquiry.supplier?.nama || 'Supplier belum ditentukan'}
                </span>
                {inquiry.supplier?.kontak && <span>{inquiry.supplier.kontak}</span>}
                <span>
                  {formatDateWIB(inquiry.tanggal, {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                {inquiry.gudang?.nama && <span>Tujuan: {inquiry.gudang.nama}</span>}
              </div>
            </div>
          </div>

          {/* Primary Actions + Overflow Menu */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<IconBrandWhatsapp size={16} />}
              onClick={() => requestActionWithSupplier({ kind: 'wa', inquiry })}
            >
              Buka WA
            </Button>
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<IconFileTypePdf size={16} />}
              onClick={() => requestActionWithSupplier({ kind: 'pdf', inquiry, mode: 'supplier' })}
            >
              Unduh PDF
            </Button>
            {canConvertNow && (
              <Button
                size="sm"
                leftIcon={<IconShoppingCart size={16} />}
                disabled={selectedConvertibleIds.length === 0}
                loading={submitting}
                onClick={() =>
                  requestActionWithSupplier({
                    kind: 'convert',
                    inquiry,
                    itemIds: selectedConvertibleIds,
                  })
                }
              >
                {dirtyItemIds.length > 0 ? 'Simpan & ' : ''}Jadikan Pembelian (
                {selectedConvertibleIds.length})
              </Button>
            )}
            <DropdownMenu
              align="right"
              items={secondaryMenuItems}
              onSelect={handleSecondaryMenu}
              trigger={
                <span
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                  aria-label="Aksi lainnya"
                >
                  <IconDotsVertical size={16} />
                </span>
              }
            />
          </div>
        </div>

        {/* Sibling Pills for comparison group */}
        {hasComparisonGroup && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-neutral-500">Grup Perbandingan:</span>
            {groupInquiries.map((sib) => {
              const active = sib.id === inquiry.id;
              return (
                <button
                  key={sib.id}
                  type="button"
                  onClick={() => router.push(`/inquiry/${sib.id}`)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-brand-600 text-white shadow-xs'
                      : 'border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200'
                  }`}
                >
                  {sib.supplier?.nama || 'Daftar Umum'}
                  <span className={`text-[10px] ${active ? 'opacity-85' : 'text-neutral-400'}`}>
                    {INQUIRY_STATUS_META[sib.status].label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Tabs */}
        {hasComparisonGroup && (
          <Tabs
            activeId={activeTab}
            onChange={(id) => setActiveTab(id as 'detail' | 'matrix')}
            items={[
              {
                id: 'matrix',
                label: 'Bandingkan Supplier',
                icon: <IconGitCompare size={16} />,
              },
              {
                id: 'detail',
                label: 'Detail Inquiry',
                icon: <IconListDetails size={16} />,
              },
            ]}
          />
        )}

        {/* Matrix View (default for >1 supplier groups) */}
        {hasComparisonGroup && activeTab === 'matrix' ? (
          <InquiryComparisonMatrix
            inquiries={groupInquiries}
            isSaving={submitting}
            onSaveReplies={handleSaveMatrixReplies}
            onOpenWhatsApp={(inq) => requestActionWithSupplier({ kind: 'wa', inquiry: inq })}
            onDownloadPdf={(inq) =>
              requestActionWithSupplier({ kind: 'pdf', inquiry: inq, mode: 'supplier' })
            }
            onConvertSupplier={(inq, itemIds, pendingUpdates) =>
              requestActionWithSupplier({
                kind: 'convert',
                inquiry: inq,
                itemIds,
                pendingUpdates,
              })
            }
          />
        ) : (
          <div className="space-y-3">
            {/* Unsaved replies bar */}
            {dirtyItemIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 dark:border-amber-900/50 dark:bg-amber-950/30">
                <span className="text-xs font-medium text-amber-800 sm:text-sm dark:text-amber-200">
                  {dirtyItemIds.length} baris balasan belum disimpan (otomatis menjadi{' '}
                  <strong>Dibalas</strong> saat disimpan).
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDrafts({})}
                    disabled={submitting}
                  >
                    Batal
                  </Button>
                  <Button
                    size="sm"
                    leftIcon={<IconDeviceFloppy size={15} />}
                    loading={submitting}
                    onClick={() => runWithLock(async () => { await handleSaveDetailDrafts(); })}
                  >
                    Simpan Balasan
                  </Button>
                </div>
              </div>
            )}

            {/* Quick add item bar while inquiry editable */}
            {isEditableHeader && (
              <div className="flex flex-col gap-2 rounded-2xl border border-neutral-200 bg-white p-3 sm:flex-row sm:items-center dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex-1">
                  <SharedBarcodeSearch
                    onItemSelected={handleAddInventoryItem}
                    placeholder="Tambah barang lagi ke inquiry ini..."
                  />
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<IconPlus size={15} />}
                  onClick={() => setShowAddFreeModal(true)}
                  className="whitespace-nowrap"
                >
                  Barang Baru
                </Button>
              </div>
            )}

            {/* Items Table */}
            <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase dark:border-neutral-800 dark:bg-neutral-800/60">
                    <th className="w-10 px-3 py-3 text-center">
                      <CheckboxInput
                        checked={
                          activeConvertibleItems.length > 0 &&
                          selectedConvertibleIds.length === activeConvertibleItems.length
                        }
                        onChange={(checked) => {
                          if (checked) {
                            setSelectedItemIds(new Set(activeConvertibleItems.map((i) => i.id)));
                          } else {
                            setSelectedItemIds(new Set());
                          }
                        }}
                      />
                    </th>
                    <th className="px-3 py-3">Barang</th>
                    <th className="w-28 px-3 py-3">Qty Minta</th>
                    <th className="w-32 px-3 py-3">Ref. Internal</th>
                    <th className="w-36 px-3 py-3">Harga Tawar</th>
                    <th className="w-24 px-3 py-3">Qty Ada</th>
                    <th className="w-32 px-3 py-3">Status</th>
                    <th className="w-24 px-3 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {items.map((rawItem) => {
                    const item = getEffectiveItem(rawItem);
                    const statusMetaItem = INQUIRY_ITEM_STATUS_META[item.item_status];
                    const isLocked =
                      item.item_status === 'converted' ||
                      item.item_status === 'skipped' ||
                      !isEditableHeader;
                    const diffPct =
                      item.harga_referensi && item.harga_penawaran
                        ? ((item.harga_penawaran - item.harga_referensi) / item.harga_referensi) *
                          100
                        : null;
                    const highlightRegister =
                      !item.inventory_id &&
                      !isLocked &&
                      (item.qty_tersedia === null ? item.item_status === 'quoted' : item.qty_tersedia > 0);

                    return (
                      <tr key={item.id} className="align-top">
                        <td className="px-3 py-3 text-center">
                          <CheckboxInput
                            disabled={isLocked}
                            checked={selectedItemIds.has(item.id)}
                            onChange={(checked) => {
                              setSelectedItemIds((prev) => {
                                const next = new Set(prev);
                                if (checked) next.add(item.id);
                                else next.delete(item.id);
                                return next;
                              });
                            }}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-neutral-900 dark:text-white">
                              {item.nama_barang}
                            </span>
                            {!item.inventory_id && (
                              <Badge variant="info" size="sm">
                                Baru
                              </Badge>
                            )}
                          </div>
                          {item.kode_barcode && (
                            <div className="font-mono text-[11px] text-neutral-400">
                              {item.kode_barcode}
                            </div>
                          )}
                          {!item.inventory_id && !isLocked && (
                            <button
                              type="button"
                              onClick={() => setNewItemQueue({ items: [item], index: 0 })}
                              className={`mt-1.5 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                                highlightRegister
                                  ? 'bg-brand-600 text-white hover:bg-brand-700'
                                  : 'bg-brand-50 text-brand-700 hover:bg-brand-100 dark:bg-brand-950/50 dark:text-brand-300'
                              }`}
                            >
                              <IconSparkles size={12} /> Daftarkan ke Master
                            </button>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {isLocked ? (
                            <span className="font-medium">
                              {item.qty_minta} {item.unit || 'pcs'}
                            </span>
                          ) : (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                step="any"
                                value={item.qty_minta}
                                onChange={(e) =>
                                  patchDraft(rawItem, {
                                    qty_minta: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                                className="w-16 rounded-lg border border-neutral-200 px-2 py-1 text-right text-xs dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                              />
                              <span className="text-[11px] text-neutral-500">
                                {item.unit || 'pcs'}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs text-neutral-500">
                          {item.harga_referensi !== null
                            ? formatCurrency(item.harga_referensi)
                            : '—'}
                        </td>
                        <td className="px-3 py-3">
                          {isLocked ? (
                            <span className="font-semibold">
                              {item.harga_penawaran !== null
                                ? formatCurrency(item.harga_penawaran)
                                : '—'}
                            </span>
                          ) : (
                            <div>
                              <PriceInput
                                value={item.harga_penawaran ?? 0}
                                onChange={(val) =>
                                  patchDraft(rawItem, {
                                    harga_penawaran: val > 0 ? val : null,
                                  })
                                }
                                placeholder="Harga tawar"
                              />
                              {diffPct !== null && (
                                <div
                                  className={`mt-0.5 text-[10px] font-medium ${
                                    diffPct <= 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {diffPct > 0 ? '+' : ''}
                                  {diffPct.toFixed(1)}% vs ref
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {isLocked ? (
                            <span>{item.qty_tersedia ?? '—'}</span>
                          ) : (
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={item.qty_tersedia ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                patchDraft(rawItem, {
                                  qty_tersedia: raw === '' ? null : Math.max(0, Number(raw)),
                                });
                              }}
                              placeholder="Qty"
                              className="w-20 rounded-lg border border-neutral-200 px-2 py-1 text-right text-xs dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                            />
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {isLocked ? (
                            <Badge variant={statusMetaItem.variant} size="sm">
                              {statusMetaItem.label}
                            </Badge>
                          ) : (
                            <select
                              value={item.item_status}
                              onChange={(e) =>
                                patchDraft(rawItem, {
                                  item_status: e.target.value as InquiryItemStatus,
                                })
                              }
                              className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
                            >
                              <option value="pending">Menunggu</option>
                              <option value="quoted">Dibalas</option>
                              <option value="unavailable">Kosong</option>
                            </select>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right">
                          {!isLocked && (
                            <button
                              type="button"
                              aria-label={`Hapus ${item.nama_barang}`}
                              onClick={() =>
                                setDeleteItemTarget({
                                  id: item.id,
                                  nama_barang: item.nama_barang,
                                })
                              }
                              className="focus-visible:ring-brand-500 rounded-lg p-1.5 text-neutral-400 hover:bg-rose-50 hover:text-rose-600 focus-visible:ring-2 focus-visible:outline-none dark:hover:bg-rose-950/40"
                              title="Hapus baris"
                            >
                              <IconTrash size={15} aria-hidden="true" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Inline Supplier Picker Modal (eliminates Daftar Umum dead-end) */}
      <Modal
        isOpen={Boolean(supplierPromptAction)}
        onClose={() => setSupplierPromptAction(null)}
        title="Pilih Supplier Terlebih Dahulu"
        size="sm"
      >
        <div className="space-y-3">
          <p className="text-xs text-neutral-600 dark:text-neutral-300">
            Inquiry ini masih berstatus <strong>Daftar Umum</strong>. Pilih supplier di bawah dan
            aksi akan langsung dilanjutkan.
          </p>
          <SelectInput
            label="Supplier"
            value={pickedSupplierId}
            onChange={(val) => setPickedSupplierId(val || '')}
            options={suppliers.map((s) => ({ value: s.id, label: s.nama }))}
            placeholder="Pilih supplier..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setSupplierPromptAction(null)}>
              Batal
            </Button>
            <Button
              disabled={!pickedSupplierId}
              loading={submitting}
              onClick={handleConfirmSupplierPrompt}
            >
              Simpan &amp; Lanjutkan
            </Button>
          </div>
        </div>
      </Modal>

      {/* Auto-opened NewItemDialog for unregistered items (reuses inventoryApi.create, no new RPC!) */}
      <NewItemDialog
        open={Boolean(currentQueueItem)}
        initialBarcode={currentQueueItem?.kode_barcode || undefined}
        initialName={currentQueueItem?.nama_barang || ''}
        initialHargaBeli={currentQueueItem?.harga_penawaran ?? undefined}
        onClose={() => setNewItemQueue(null)}
        onSubmit={handleNewMasterItemSubmit}
      />

      {/* Add free new item modal */}
      <Modal
        isOpen={showAddFreeModal}
        onClose={() => setShowAddFreeModal(false)}
        title="Tambah Barang Baru ke Inquiry"
        size="sm"
      >
        <div className="space-y-3">
          <TextInput
            label="Nama Barang"
            value={freeNama}
            onChange={(e) => setFreeNama(e.target.value)}
            placeholder="Nama barang baru"
            autoFocus
          />
          <div className="grid grid-cols-2 gap-2">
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
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setShowAddFreeModal(false)}>
              Batal
            </Button>
            <Button onClick={handleAddFreeItem}>Tambahkan</Button>
          </div>
        </div>
      </Modal>

      {/* Anti-overwrite ConfirmDialog before replacing /purchasing cart */}
      <ConfirmDialog
        isOpen={Boolean(overwriteConfirmPayload)}
        onCancel={() => setOverwriteConfirmPayload(null)}
        onConfirm={() => {
          if (!overwriteConfirmPayload) return;
          const { inquiry: target, itemIds, inventoryMetaMap } = overwriteConfirmPayload;
          const chosenItems = (target.items || []).filter((it) => itemIds.includes(it.id));
          loadFromInquiry({
            inquiryId: target.id,
            nomorInquiry: target.nomor_inquiry,
            supplierId: target.supplier_id!,
            gudangId: target.gudang_id,
            inquiryItemIds: itemIds,
            items: chosenItems.map((it) => {
              const meta = inventoryMetaMap.get(it.inventory_id!);
              return {
                inventory_id: it.inventory_id!,
                kode_barcode: meta?.kode_barcode || it.kode_barcode || '',
                nama_barang: meta?.nama_barang || it.nama_barang,
                unit: meta?.unit || it.unit || 'pcs',
                qty: Math.max(1, Math.round(Number(it.qty_tersedia ?? it.qty_minta))),
                harga_beli: Number(it.harga_penawaran ?? it.harga_referensi ?? 0),
                harga_jual: meta?.harga_jual ?? 0,
              };
            }),
          });
          setOverwriteConfirmPayload(null);
          router.push('/purchasing');
        }}
        title="Ganti Isi Keranjang Pembelian?"
        message={`Saat ini masih ada ${currentCartItems.length} barang di keranjang Pembelian Stok. Mengonversi ${overwriteConfirmPayload?.inquiry.nomor_inquiry || ''} akan mengganti isi keranjang tersebut.`}
        confirmLabel="Ya, Ganti Keranjang"
      />

      {/* Delete single item confirmation */}
      <ConfirmDialog
        isOpen={Boolean(deleteItemTarget)}
        isLoading={isDeletingItem}
        onCancel={() => {
          if (!isDeletingItem) setDeleteItemTarget(null);
        }}
        onConfirm={async () => {
          if (!deleteItemTarget || isDeletingItem) return;
          setIsDeletingItem(true);
          try {
            const res = await supplierInquiryApi.deleteItem(deleteItemTarget.id);
            if (res.error) {
              toast.error(res.error.message || 'Gagal menghapus item');
              return;
            }
            const removedId = deleteItemTarget.id;
            setSelectedItemIds((prev) => {
              const next = new Set(prev);
              next.delete(removedId);
              return next;
            });
            setDrafts((prev) => {
              if (!(removedId in prev)) return prev;
              const next = { ...prev };
              delete next[removedId];
              return next;
            });
            setDeleteItemTarget(null);
            await refreshAll();
            toast.success('Baris dihapus.');
          } finally {
            setIsDeletingItem(false);
          }
        }}
        title="Hapus Baris Barang?"
        message={`Barang "${deleteItemTarget?.nama_barang || ''}" akan dihapus dari inquiry ${inquiry.nomor_inquiry}. Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Hapus Baris"
        cancelLabel="Batal"
        danger
      />

      {/* Cancel confirmation */}
      <ConfirmDialog
        isOpen={showCancelConfirm}
        onCancel={() => setShowCancelConfirm(false)}
        onConfirm={async () => {
          const res = await supplierInquiryApi.updateHeader(inquiry.id, { status: 'cancelled' });
          setShowCancelConfirm(false);
          if (res.error) {
            toast.error(res.error.message || 'Gagal membatalkan inquiry');
            return;
          }
          await refreshAll();
          toast.success('Inquiry dibatalkan.');
        }}
        title="Batalkan Inquiry?"
        message={`Inquiry ${inquiry.nomor_inquiry} akan ditandai Batal dan tidak lagi muncul sebagai inquiry aktif.`}
        confirmLabel="Ya, Batalkan"
        danger
      />

      {/* Delete confirmation (admin only) */}
      <ConfirmDialog
        isOpen={showDeleteConfirm}
        onCancel={() => setShowDeleteConfirm(false)}
        onConfirm={async () => {
          const res = await supplierInquiryApi.deleteInquiry(inquiry.id);
          setShowDeleteConfirm(false);
          if (res.error) {
            toast.error(res.error.message || 'Gagal menghapus inquiry');
            return;
          }
          await invalidateInquiryMutation(queryClient);
          toast.success('Inquiry dihapus.');
          router.push('/inquiry');
        }}
        title="Hapus Permanen Inquiry?"
        message={`Tindakan ini akan menghapus ${inquiry.nomor_inquiry} beserta seluruh barisnya secara permanen.`}
        confirmLabel="Hapus Permanen"
        danger
      />
    </AmbientLayout>
  );
}

export default function InquiryDetailPage() {
  return (
    <RoleGuard
      mode="page"
      roles={['kepala_gudang', 'kepala_cabang', 'finance']}
      description="Halaman detail Inquiry Supplier hanya dapat diakses oleh Administrator, Kepala Cabang, Kepala Gudang, atau Finance."
    >
      <Suspense fallback={<PageLoadingSpinner message="Memuat detail inquiry..." />}>
        <InquiryDetailContent />
      </Suspense>
    </RoleGuard>
  );
}
