'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconBrandWhatsapp,
  IconCheck,
  IconCopy,
  IconDeviceFloppy,
  IconFileTypePdf,
  IconHistory,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import {
  AmbientLayout,
  Badge,
  Button,
  CheckboxInput,
  Modal,
  PageLoadingSpinner,
  SelectInput,
  TextInput,
  TextareaInput,
} from '@/components/ui';
import { RoleGuard } from '@/components/role';
import { SharedBarcodeSearch } from '@/components/inventory/SharedBarcodeSearch';
import { PurchaseHistoryModal } from '@/components/inventory/PurchaseHistoryModal';
import { InquirySupplierPicker } from '@/components/purchasing/InquirySupplierPicker';
import { InquiryBulkActionBar } from '@/components/purchasing/InquiryBulkActionBar';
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
  buildInquiryWhatsAppMessage,
  buildInquiryWhatsAppUrl,
  groupDraftRowsBySupplier,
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

function createRowKey(prefix: string) {
  return `${prefix}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
}

function InquiryNewContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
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
  const [loadingSource, setLoadingSource] = useState(false);

  const [showNewFreeItemModal, setShowNewFreeItemModal] = useState(false);
  const [freeNama, setFreeNama] = useState('');
  const [freeBarcode, setFreeBarcode] = useState('');
  const [freeUnit, setFreeUnit] = useState('pcs');
  const [freeQty, setFreeQty] = useState(1);
  const [freeNote, setFreeNote] = useState('');

  const [historyTarget, setHistoryTarget] = useState<{ id: string; name: string } | null>(null);
  const [createdBatch, setCreatedBatch] = useState<SupplierInquiry[] | null>(null);
  const { submitting, runWithLock } = useSubmitLock();
  const autoLoadDoneRef = useRef(false);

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
    async (inventoryItems: Array<Partial<InventoryItem> & { id: string; nama_barang: string }>) => {
      if (inventoryItems.length === 0) return;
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

      setRows((prev) => {
        const existingInvIds = new Set(prev.map((r) => r.inventory_id).filter(Boolean));
        const additions: InquiryDraftRow[] = [];

        for (const item of inventoryItems) {
          if (existingInvIds.has(item.id)) continue;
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

      await hydrateInventoryRows(data as any[]);
      toast.success(`${data.length} barang stok menipis dimuat.`);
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

  // Auto-load dari query params (?source=low-stock | ?addItemIds=... | ?handoff=1)
  useEffect(() => {
    if (autoLoadDoneRef.current) return;
    const source = searchParams.get('source');
    const addItemIdsParam = searchParams.get('addItemIds') || searchParams.get('addItemId');
    const handoffFlag = searchParams.get('handoff');

    if (source === 'low-stock') {
      autoLoadDoneRef.current = true;
      void handleLoadLowStock();
    } else if (handoffFlag === '1' && typeof window !== 'undefined') {
      autoLoadDoneRef.current = true;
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
      const ids = addItemIdsParam.split(',').map((s) => s.trim()).filter(Boolean);
      if (ids.length > 0) void loadSpecificItemIds(ids);
    }
  }, [searchParams, handleLoadLowStock, loadSpecificItemIds]);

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
    setRows((prev) => [
      ...prev,
      {
        rowKey: createRowKey('new'),
        inventory_id: null,
        kode_barcode: freeBarcode.trim() || null,
        nama_barang: freeNama.trim(),
        unit: freeUnit.trim() || 'pcs',
        qty_minta: Math.max(1, Number(freeQty) || 1),
        harga_referensi: null,
        catatan_item: freeNote.trim(),
        supplierIds: [],
        history: [],
        activeRef: null,
      },
    ]);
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
  const isSingleNamedSupplier = groups.length === 1 && groups[0].supplierId !== null;

  const allChecked = rows.length > 0 && selectedKeys.size === rows.length;

  const toggleAll = (checked: boolean) => {
    if (checked) {
      setSelectedKeys(new Set(rows.map((r) => r.rowKey)));
    } else {
      setSelectedKeys(new Set());
    }
  };

  const toggleRow = (rowKey: string, checked: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (checked) next.add(rowKey);
      else next.delete(rowKey);
      return next;
    });
  };

  const handleSave = async (openWaIfSingle = false) => {
    if (groups.length === 0) {
      toast.error('Tambahkan minimal 1 barang terlebih dahulu.');
      return;
    }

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

      await invalidateInquiryMutation(queryClient);
      const savedList = res.data;

      if (savedList.length === 1 && openWaIfSingle && savedList[0].supplier_id) {
        const single = savedList[0];
        const msg = buildInquiryWhatsAppMessage(single, single.items || []);
        const url = buildInquiryWhatsAppUrl(single.supplier?.kontak, msg);
        window.open(url, '_blank', 'noopener,noreferrer');
        toast.success(`Draft ${single.nomor_inquiry} disimpan & WhatsApp dibuka.`, {
          action: {
            label: 'Tandai Terkirim',
            onClick: async () => {
              await supplierInquiryApi.updateHeader(single.id, {
                status: 'sent',
                sent_at: new Date().toISOString(),
              });
              await invalidateInquiryMutation(queryClient);
              toast.success('Inquiry ditandai Terkirim');
            },
          },
        });
        router.push(`/purchasing/inquiry/${single.id}`);
        return;
      }

      if (savedList.length === 1) {
        toast.success(`Draft ${savedList[0].nomor_inquiry} berhasil disimpan.`);
        router.push(`/purchasing/inquiry/${savedList[0].id}`);
        return;
      }

      // >1 draft terbentuk: tampilkan panel "Draft Siap Dikirim" langsung di 1 layar
      setCreatedBatch(savedList);
      toast.success(`${savedList.length} draft inquiry berhasil dibuat dalam 1 grup perbandingan.`);
    });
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

  return (
    <AmbientLayout>
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-5 pb-28 sm:px-6 lg:pb-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/purchasing/inquiry"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
              aria-label="Kembali ke daftar inquiry"
            >
              <IconArrowLeft size={18} />
            </Link>
            <div>
              <h1 className="text-lg font-bold text-neutral-900 sm:text-xl dark:text-white">
                Buat Inquiry Supplier
              </h1>
              <p className="text-xs text-neutral-500">
                1 barang bisa dikirim ke 1 atau beberapa supplier sekaligus untuk perbandingan harga.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Main Workspace */}
          <div className="space-y-3 lg:col-span-8 xl:col-span-9">
            {/* Toolbar */}
            <div className="rounded-2xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <SelectInput
                    label="Gudang Tujuan"
                    value={effectiveGudangId || ''}
                    onChange={(val) => setGudangId(val || '')}
                    options={gudangOptions}
                    disabled={!isAdminOrFinance}
                    placeholder="Pilih cabang tujuan"
                  />
                </div>
                <div className="sm:col-span-3">
                  <TextInput
                    label="Tanggal"
                    type="date"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                  />
                </div>
                <div className="flex items-end gap-2 sm:col-span-5">
                  <Button
                    variant="secondary"
                    loading={loadingSource}
                    leftIcon={<IconAlertTriangle size={16} />}
                    onClick={handleLoadLowStock}
                    className="flex-1 whitespace-nowrap"
                  >
                    Tarik Stok Menipis
                  </Button>
                  <Button
                    variant="secondary"
                    leftIcon={<IconPlus size={16} />}
                    onClick={() => setShowNewFreeItemModal(true)}
                    className="whitespace-nowrap"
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
              onRemoveSelected={() => {
                setRows((prev) => prev.filter((r) => !selectedKeys.has(r.rowKey)));
                setSelectedKeys(new Set());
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
                <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  <div className="hidden grid-cols-12 items-center gap-3 bg-neutral-50 px-4 py-2.5 text-[11px] font-semibold tracking-wide text-neutral-500 uppercase sm:grid dark:bg-neutral-800/60">
                    <div className="col-span-5 flex items-center gap-2.5">
                      <CheckboxInput
                        checked={allChecked}
                        onChange={(checked) => toggleAll(checked)}
                      />
                      <span>Barang</span>
                    </div>
                    <div className="col-span-2">Qty Minta</div>
                    <div className="col-span-4">Supplier (Multi-Pilih)</div>
                    <div className="col-span-1 text-right">Aksi</div>
                  </div>

                  {rows.map((row) => (
                    <div
                      key={row.rowKey}
                      className="grid grid-cols-1 gap-3 px-4 py-3 sm:grid-cols-12 sm:items-start"
                    >
                      <div className="flex items-start gap-2.5 sm:col-span-5">
                        <div className="pt-0.5">
                          <CheckboxInput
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
                                Ada Inquiry Aktif ({row.activeRef.active_count})
                              </Badge>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[11px] text-neutral-500">
                            {row.stok !== null && row.stok !== undefined && (
                              <span>
                                Stok: <strong>{row.stok}</strong>
                                {row.minimum_stock !== null && row.minimum_stock !== undefined
                                  ? ` / ${row.minimum_stock}`
                                  : ''}
                              </span>
                            )}
                            {row.harga_referensi !== null && (
                              <span>Ref: {formatCurrency(row.harga_referensi)}</span>
                            )}
                            {row.kode_barcode && <span className="font-mono">{row.kode_barcode}</span>}
                          </div>
                          <input
                            type="text"
                            value={row.catatan_item}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.rowKey === row.rowKey
                                    ? { ...r, catatan_item: e.target.value }
                                    : r,
                                ),
                              )
                            }
                            placeholder="Catatan opsional item (mis. kemasan dus / varian)"
                            className="mt-1.5 w-full rounded-lg border border-transparent bg-neutral-50 px-2 py-1 text-xs text-neutral-700 placeholder:text-neutral-400 focus:border-brand-400 focus:bg-white focus:outline-none dark:bg-neutral-800/60 dark:text-neutral-200 dark:focus:bg-neutral-900"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 pl-7 sm:col-span-2 sm:pl-0">
                        <input
                          type="number"
                          min={1}
                          step="any"
                          value={row.qty_minta}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            setRows((prev) =>
                              prev.map((r) =>
                                r.rowKey === row.rowKey ? { ...r, qty_minta: val } : r,
                              ),
                            );
                          }}
                          className="w-20 rounded-xl border border-neutral-200 bg-white px-2.5 py-1.5 text-right text-sm font-semibold text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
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
                            onClick={() =>
                              setHistoryTarget({ id: row.inventory_id!, name: row.nama_barang })
                            }
                            className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white"
                            title="Riwayat Harga Beli"
                          >
                            <IconHistory size={16} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRows((prev) => prev.filter((r) => r.rowKey !== row.rowKey));
                            setSelectedKeys((prev) => {
                              const next = new Set(prev);
                              next.delete(row.rowKey);
                              return next;
                            });
                          }}
                          className="rounded-lg p-1.5 text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          title="Hapus baris"
                        >
                          <IconTrash size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Preview Panel */}
          <div className="lg:col-span-4 xl:col-span-3">
            <div className="sticky top-20 space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                  Preview Draft ({groups.length})
                </h2>
                <Badge variant="default" size="sm">
                  {rows.length} baris
                </Badge>
              </div>

              {groups.length > 1 && (
                <div className="rounded-xl bg-indigo-50 px-3 py-2 text-[11px] text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200">
                  Seluruh draft akan diikat dalam <strong>1 grup perbandingan</strong> agar mudah
                  dibandingkan berdampingan.
                </div>
              )}

              {groups.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Belum ada grup draft. Tambahkan barang untuk melihat pembagian per supplier.
                </p>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto">
                  {groups.map((g) => {
                    const label = g.supplierId
                      ? supplierNameMap.get(g.supplierId) || 'Supplier'
                      : 'Daftar Umum';
                    return (
                      <div
                        key={g.supplierId ?? '__UMUM__'}
                        className="flex items-center justify-between rounded-xl border border-neutral-100 bg-neutral-50 px-3 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-800/60"
                      >
                        <span className="truncate font-semibold text-neutral-800 dark:text-neutral-200">
                          {label}
                        </span>
                        <Badge variant={g.supplierId ? 'info' : 'default'} size="sm">
                          {g.items.length} item
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              )}

              <TextareaInput
                label="Catatan Umum (opsional)"
                rows={2}
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Mis. kirim sebelum Jumat, include ongkir..."
              />

              <div className="space-y-2 pt-1">
                {isSingleNamedSupplier && (
                  <Button
                    className="w-full"
                    leftIcon={<IconBrandWhatsapp size={17} />}
                    loading={submitting}
                    disabled={groups.length === 0}
                    onClick={() => handleSave(true)}
                  >
                    Simpan &amp; Buka WA
                  </Button>
                )}
                <Button
                  className="w-full"
                  variant={isSingleNamedSupplier ? 'secondary' : 'primary'}
                  leftIcon={<IconDeviceFloppy size={17} />}
                  loading={submitting}
                  disabled={groups.length === 0}
                  onClick={() => handleSave(false)}
                >
                  {groups.length > 1 ? `Simpan Semua Draft (${groups.length})` : 'Simpan Draft'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Free / New Item Modal (NO inventoryApi.create called here!) */}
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
            <Button leftIcon={<IconPlus size={16} />} onClick={handleAddFreeItem}>
              Tambahkan
            </Button>
          </div>
        </div>
      </Modal>

      {/* Post-save panel for >1 drafts so user can send WA/PDF without bouncing back to list */}
      <Modal
        isOpen={Boolean(createdBatch)}
        onClose={() => {
          if (createdBatch?.[0]) router.push(`/purchasing/inquiry/${createdBatch[0].id}`);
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
            {(createdBatch || []).map((inq) => {
              const safeNo = inq.nomor_inquiry.replace(/[/\\:*?"<>|]/g, '-');
              return (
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
                    {inq.supplier_id && (
                      <Button
                        size="sm"
                        leftIcon={<IconBrandWhatsapp size={14} />}
                        onClick={() => handleOpenWaFromModal(inq)}
                      >
                        Buka WA
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<IconFileTypePdf size={14} />}
                      onClick={() =>
                        downloadOrShareFile(
                          `/api/export/purchasing/inquiry/${inq.id}`,
                          `Inquiry_${safeNo}.pdf`,
                          inq.nomor_inquiry,
                        )
                      }
                    >
                      PDF
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<IconCopy size={14} />}
                      onClick={async () => {
                        const msg = buildInquiryWhatsAppMessage(inq, inq.items || []);
                        await navigator.clipboard.writeText(msg);
                        toast.success('Teks WA disalin');
                      }}
                    >
                      Salin
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => router.push('/purchasing/inquiry')}
            >
              Ke Daftar Inquiry
            </Button>
            <Button
              leftIcon={<IconCheck size={16} />}
              onClick={() => {
                if (createdBatch?.[0]) router.push(`/purchasing/inquiry/${createdBatch[0].id}`);
              }}
            >
              Buka Matriks Perbandingan
            </Button>
          </div>
        </div>
      </Modal>

      {/* Existing PurchaseHistoryModal reused cleanly! */}
      <PurchaseHistoryModal
        isOpen={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        inventoryId={historyTarget?.id ?? null}
        itemName={historyTarget?.name}
        nested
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
