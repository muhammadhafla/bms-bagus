'use client';

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { purchasesApi, PembelianItem } from '@/lib/api/pembelian';
import { gudangApi, transferStokApi } from '@/lib/api/warehouse';
import { inventoryApi } from '@/lib/api';
import type { PreviousPurchasePriceSummary } from '@/lib/api/inventory';
import { useBulkPrintStore } from '@/lib/store';
import { useTransferStore } from '@/lib/store/useTransferStore';
import { useAuthStore, useIsAdmin, useHasRole } from '@/lib/auth';
import type { Gudang, TransferStok } from '@/types/warehouse';
import { formatCurrency, formatDateWIB, formatDateTimeWIB } from '@/lib/utils';
import { queryKeys } from '@/lib/queryKeys';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRowPrefetch } from '@/hooks/useRowPrefetch';
import {
  IconChevronRight,
  IconPrinter,
  IconEdit,
  IconSearch,
  IconX,
  IconTruckDelivery,
  IconArrowRight,
  IconArrowUp,
  IconArrowDown,
  IconHistory,
} from '@tabler/icons-react';
import {
  Button,
  ConfirmDialog,
  RowChevronHint,
  INTERACTIVE_ROW_CLASSES,
  INTERACTIVE_CARD_CLASSES,
  INTERACTIVE_TITLE_CLASSES,
  getInteractiveRowKeyDown,
  shouldIgnoreRowActivation,
} from '@/components/ui';
import { SlideOver } from '@/components/ui/SlideOver';
import {
  PurchaseHistoryModal,
  type PurchaseHistoryQueueItem,
} from '@/components/inventory/PurchaseHistoryModal';
import { renderTransferStatusBadge } from '@/app/(main)/warehouse/transfers/_components/TransferStatusBadge';
import {
  aggregatePurchaseItems,
  buildPurchaseTransferPrefill,
  calculateRemainingTransferQty,
  canUserTransferFromWarehouse,
  formatPrefillWarningMessage,
} from '@/lib/utils/purchase-to-transfer';
import { TransactionHistoryTable } from './TransactionHistoryTable';

interface PembelianRecord {
  id: string;
  tanggal: string;
  nomor_nota: string | null;
  supplier_nama: string | null;
  total: number;
  subtotal_sebelum_diskon?: number;
  diskon_nominal?: number;
  diskon_persen?: number;
  total_diskon_item?: number;
  total_bruto?: number;
  total_diskon?: number;
  total_supplier: number;
  selisih: number;
  created_at: string;
  created_by_nama: string | null;
  note: string | null;
  gudang_id?: string | null;
  gudang?: {
    id?: string;
    nama: string;
    kode_gudang: string;
  } | null;
}

function getDiscountSourceInfo(record: {
  total_diskon_item?: number;
  diskon_nominal?: number;
}) {
  const itemDiskon = Number(record.total_diskon_item || 0);
  const globalDiskon = Number(record.diskon_nominal || 0);
  const hasItem = itemDiskon > 0;
  const hasGlobal = globalDiskon > 0;

  let label = '';
  if (hasItem && hasGlobal) label = 'Item + Global';
  else if (hasItem) label = 'Item';
  else if (hasGlobal) label = 'Global';

  const tooltipParts: string[] = [];
  if (hasItem) tooltipParts.push(`Diskon Item: ${formatCurrency(itemDiskon)}`);
  if (hasGlobal) tooltipParts.push(`Diskon Global: ${formatCurrency(globalDiskon)}`);

  return {
    totalDiskon: itemDiskon + globalDiskon,
    label,
    tooltip: tooltipParts.join(' | '),
  };
}

interface PembelianDetail extends PembelianRecord {
  items: PembelianItem[];
}

type PriceFilter = 'all' | 'up' | 'down' | 'same' | 'new';
type PriceCompareStatus = 'up' | 'down' | 'same' | 'new' | 'free' | 'unknown';
type PriceRecordBadge = 'lowest' | 'highest' | null;

interface PriceComparison {
  status: PriceCompareStatus;
  recordBadge: PriceRecordBadge;
  delta: number | null;
  deltaPct: number | null;
  prev: PreviousPurchasePriceSummary | null;
}

function comparePurchaseLinePrice(
  inventoryId: string | null | undefined,
  hargaNetto: number,
  prevMap: Record<string, PreviousPurchasePriceSummary> | undefined,
  isReady: boolean,
): PriceComparison {
  if (!inventoryId || hargaNetto <= 0) {
    return { status: 'free', recordBadge: null, delta: null, deltaPct: null, prev: null };
  }
  if (!isReady) {
    return { status: 'unknown', recordBadge: null, delta: null, deltaPct: null, prev: null };
  }
  const prev = prevMap?.[inventoryId] ?? null;
  if (!prev) {
    return { status: 'new', recordBadge: null, delta: null, deltaPct: null, prev: null };
  }

  const delta = hargaNetto - prev.last_harga_final;
  const deltaPct =
    prev.last_harga_final > 0 ? Math.round((delta / prev.last_harga_final) * 1000) / 10 : null;
  const status: PriceCompareStatus = delta > 0 ? 'up' : delta < 0 ? 'down' : 'same';

  let recordBadge: PriceRecordBadge = null;
  if (prev.purchase_count >= 2 && hargaNetto > 0) {
    if (hargaNetto <= prev.min_harga_final && hargaNetto < prev.max_harga_final) {
      recordBadge = 'lowest';
    } else if (hargaNetto >= prev.max_harga_final && hargaNetto > prev.min_harga_final) {
      recordBadge = 'highest';
    }
  }

  return { status, recordBadge, delta, deltaPct, prev };
}

interface RiwayatPembelianTabProps {
  search: string;
  startDate: string;
  endDate: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  gudangId?: string;
}

export function RiwayatPembelianTab({
  search,
  startDate,
  endDate,
  sortBy,
  sortDir,
  gudangId,
}: RiwayatPembelianTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<PembelianRecord | null>(null);
  const [slideOverOpen, setSlideOverOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState('');
  const [priceFilter, setPriceFilter] = useState<PriceFilter>('all');
  const [historyItem, setHistoryItem] = useState<PurchaseHistoryQueueItem | null>(null);
  const [showFullTransferConfirm, setShowFullTransferConfirm] = useState(false);
  const [showOverwriteDraftConfirm, setShowOverwriteDraftConfirm] = useState(false);
  const [pendingForceFull, setPendingForceFull] = useState(false);
  const [preparingTransfer, setPreparingTransfer] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const router = useRouter();
  const queryClient = useQueryClient();
  const isAdmin = useIsAdmin();
  const isFinance = useHasRole('finance');
  const profile = useAuthStore((s) => s.profile);
  const resetBulkPrint = useBulkPrintStore((state) => state.reset);
  const addBulkPrintItem = useBulkPrintStore((state) => state.addItem);

  const { data: gudangRes } = useQuery({
    queryKey: queryKeys.warehouse.list,
    queryFn: () => gudangApi.getAll({ activeOnly: true }),
  });
  const gudangList: Gudang[] = useMemo(() => gudangRes?.data || [], [gudangRes?.data]);
  const defaultGudang = useMemo(
    () => gudangList.find((g) => g.is_default) || gudangList[0] || null,
    [gudangList],
  );

  const { data: detail, isLoading: detailLoading, error: queryError } = useQuery({
    queryKey: queryKeys.transactions.purchaseDetail(selectedId),
    queryFn: async ({ signal }) => {
      if (!selectedId) return null;
      const res = await purchasesApi.getById(selectedId, signal);
      if (res.error) throw new Error(res.error.message);
      return res.data as PembelianDetail;
    },
    enabled: slideOverOpen && !!selectedId,
    staleTime: 2 * 60 * 1000,
  });

  const detailError = queryError ? queryError.message : null;

  const { data: linkedTransfers = [], isLoading: linkedTransfersLoading } = useQuery({
    queryKey: queryKeys.warehouseOps.transfersByPembelian(selectedId),
    queryFn: async () => {
      if (!selectedId) return [] as TransferStok[];
      const res = await transferStokApi.getByPembelianId(selectedId);
      if (res.error) throw res.error;
      return res.data || [];
    },
    enabled: slideOverOpen && !!selectedId,
    staleTime: 2 * 60 * 1000,
  });

  const prefetchPurchase = useCallback(
    (id: string) => {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.transactions.purchaseDetail(id),
        queryFn: async ({ signal }) => {
          const res = await purchasesApi.getById(id, signal);
          if (res.error) throw new Error(res.error.message);
          return res.data as PembelianDetail;
        },
        staleTime: 2 * 60 * 1000,
      });
      void queryClient.prefetchQuery({
        queryKey: queryKeys.warehouseOps.transfersByPembelian(id),
        queryFn: async () => {
          const res = await transferStokApi.getByPembelianId(id);
          if (res.error) throw res.error;
          return res.data || [];
        },
        staleTime: 2 * 60 * 1000,
      });
    },
    [queryClient],
  );
  const { getRowPrefetchProps } = useRowPrefetch(prefetchPurchase);

  const transferSummary = useMemo(
    () =>
      calculateRemainingTransferQty(
        aggregatePurchaseItems(detail?.items || []),
        linkedTransfers,
      ),
    [detail?.items, linkedTransfers],
  );

  const canTransferSelected = useMemo(() => {
    if (!detail || !detail.items || detail.items.length === 0) return false;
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
      sourceGudangId: detail.gudang_id || defaultGudang?.id || null,
      activeWarehouseCount: gudangList.length,
    });
  }, [detail, isAdmin, profile?.roles, profile?.default_gudang_id, defaultGudang?.id, gudangList.length]);

  const detailItems = detail?.items;
  const uniqueInventoryIds = useMemo(() => {
    if (!detailItems) return [];
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of detailItems) {
      const invId = item.inventory_id;
      if (invId && !seen.has(invId)) {
        seen.add(invId);
        ids.push(invId);
      }
    }
    return ids;
  }, [detailItems]);

  const {
    data: prevPricesMap,
    isLoading: prevPricesLoading,
    isError: prevPricesError,
  } = useQuery({
    queryKey: queryKeys.transactions.purchasePrevPrices(selectedId),
    queryFn: async () => {
      if (!detail?.tanggal || uniqueInventoryIds.length === 0) return {};
      const res = await inventoryApi.getPreviousPurchasePrices(uniqueInventoryIds, {
        beforeTanggal: detail.tanggal,
        beforeCreatedAt: detail.created_at ?? null,
        excludePembelianId: detail.id,
      });
      if (res.error) throw res.error;
      return res.data || {};
    },
    enabled: Boolean(slideOverOpen && selectedId && detail?.tanggal && uniqueInventoryIds.length > 0),
    staleTime: 30_000,
  });

  const prevPricesReady = Boolean(prevPricesMap && !prevPricesLoading && !prevPricesError);

  const itemComparisons = useMemo(() => {
    if (!detailItems) return [];
    return detailItems.map((item) => {
      const hargaAwal = Number(item.harga_beli || 0);
      const diskonItem = Number(item.diskon || 0);
      const hargaNetto = Number(item.harga_final ?? Math.max(0, hargaAwal - diskonItem));
      return comparePurchaseLinePrice(item.inventory_id, hargaNetto, prevPricesMap, prevPricesReady);
    });
  }, [detailItems, prevPricesMap, prevPricesReady]);

  // Stable summary counts across the entire invoice (unaffected by itemSearch text).
  const priceCounts = useMemo(() => {
    const counts = { all: 0, up: 0, down: 0, same: 0, new: 0 };
    if (!detailItems) return counts;
    counts.all = detailItems.length;
    for (const cmp of itemComparisons) {
      if (cmp.status === 'up' || cmp.status === 'down' || cmp.status === 'same' || cmp.status === 'new') {
        counts[cmp.status] += 1;
      }
    }
    return counts;
  }, [detailItems, itemComparisons]);

  const displayedEntries = useMemo(() => {
    if (!detailItems) return [];
    const query = itemSearch.toLowerCase().trim();
    const entries: Array<{
      item: PembelianItem;
      comparison: PriceComparison;
      lineNumber: number;
    }> = [];
    for (let i = 0; i < detailItems.length; i += 1) {
      const item = detailItems[i];
      const comparison = itemComparisons[i];
      if (query && !item.nama_barang?.toLowerCase().includes(query)) continue;
      if (priceFilter !== 'all' && comparison.status !== priceFilter) continue;
      entries.push({ item, comparison, lineNumber: i + 1 });
    }
    return entries;
  }, [detailItems, itemComparisons, itemSearch, priceFilter]);

  const historyQueueItems = useMemo<PurchaseHistoryQueueItem[]>(() => {
    const seen = new Set<string>();
    const list: PurchaseHistoryQueueItem[] = [];
    for (const entry of displayedEntries) {
      const id = entry.item.inventory_id;
      if (id && !seen.has(id)) {
        seen.add(id);
        list.push({ id, name: entry.item.nama_barang });
      }
    }
    return list;
  }, [displayedEntries]);

  const handleOpenQuickHistory = () => {
    if (displayedEntries.length === 0) return;
    const preferred =
      priceFilter === 'all'
        ? displayedEntries.find((e) => e.comparison.status === 'up' && e.item.inventory_id) ||
          displayedEntries.find((e) => Boolean(e.item.inventory_id))
        : displayedEntries.find((e) => Boolean(e.item.inventory_id));
    if (preferred?.item.inventory_id) {
      setHistoryItem({ id: preferred.item.inventory_id, name: preferred.item.nama_barang });
    }
  };

  const handleViewDetail = (record: PembelianRecord) => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setItemSearch('');
    setPriceFilter('all');
    setHistoryItem(null);
    setSelectedId(record.id);
    setSelectedRecord(record);
    setSlideOverOpen(true);
  };

  const handleCloseSlideOver = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
    }
    setItemSearch('');
    setPriceFilter('all');
    setHistoryItem(null);
    setSlideOverOpen(false);
    // Tunggu animasi penutupan SlideOver selesai sebelum mengosongkan state
    closeTimerRef.current = setTimeout(() => {
      setSelectedId(null);
      setSelectedRecord(null);
      closeTimerRef.current = null;
    }, 300);
  }, []);

  const executeTransferFromHistory = useCallback(
    async (forceFullFallback: boolean) => {
      if (!detail || !detail.items || detail.items.length === 0) return;
      setPreparingTransfer(true);
      try {
        const prefill = await buildPurchaseTransferPrefill({
          pembelian: {
            id: detail.id,
            nomorNota: detail.nomor_nota,
            supplierNama: detail.supplier_nama,
            tanggal: detail.tanggal,
            gudangId: detail.gudang_id,
            items: detail.items,
          },
          existingTransfers: linkedTransfers,
          fallbackGudangId: defaultGudang?.id || '',
          forceFullFallback,
          includeSupplierInLabel: isAdmin || isFinance,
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

        setShowFullTransferConfirm(false);
        setShowOverwriteDraftConfirm(false);
        handleCloseSlideOver();
        router.push('/warehouse/transfers/new');
      } catch (err: any) {
        toast.error(err?.message || 'Gagal menyiapkan data transfer stok');
      } finally {
        setPreparingTransfer(false);
      }
    },
    [detail, linkedTransfers, defaultGudang?.id, isAdmin, isFinance, router, handleCloseSlideOver],
  );

  const handleClickTransfer = useCallback(() => {
    if (!detail) return;
    if (transferSummary.isFullyTransferred) {
      setPendingForceFull(true);
      setShowFullTransferConfirm(true);
      return;
    }
    if (useTransferStore.getState().items.length > 0) {
      setPendingForceFull(false);
      setShowOverwriteDraftConfirm(true);
      return;
    }
    void executeTransferFromHistory(false);
  }, [detail, transferSummary.isFullyTransferred, executeTransferFromHistory]);

  const handleCetakLabel = async () => {
    if (!detail || !detail.items || detail.items.length === 0) return;

    const inventoryIds = Array.from(new Set(detail.items.map((item) => item.inventory_id)));

    try {
      const { data: inventoryData } = await inventoryApi.getByIds(inventoryIds);
      if (inventoryData && inventoryData.length > 0) {
        resetBulkPrint();

        detail.items.forEach((purchaseItem) => {
          const matchedInventory = inventoryData.find(
            (inv) => inv.id === purchaseItem.inventory_id,
          );
          if (matchedInventory && purchaseItem.qty > 0 && !matchedInventory.is_discontinued) {
            addBulkPrintItem(matchedInventory, purchaseItem.qty);
          }
        });

        router.push('/bulk-print');
      }
    } catch (err) {
      console.error('Error fetching inventory for bulk print:', err);
    }
  };

  const formatDate = (dateStr: string) => {
    return formatDateWIB(dateStr, { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const formatDateTime = (dateStr: string) => {
    return formatDateTimeWIB(dateStr, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const renderMobileCard = (record: PembelianRecord, _index: number) => {
    const discountInfo = getDiscountSourceInfo(record);
    const totalDiskon = record.total_diskon ?? discountInfo.totalDiskon;
    const totalBruto = record.total_bruto ?? record.total + totalDiskon;

    return (
      <div
        key={record.id}
        role="button"
        tabIndex={0}
        onClick={(e) => {
          if (shouldIgnoreRowActivation(e)) return;
          handleViewDetail(record);
        }}
        onKeyDown={getInteractiveRowKeyDown(() => handleViewDetail(record))}
        className={`rounded-2xl border border-neutral-100 bg-white p-3 shadow-sm dark:border-neutral-800 dark:bg-neutral-900 ${INTERACTIVE_CARD_CLASSES}`}
      >
        <div className="mb-3 flex items-start justify-between">
          <div>
            <p className="mb-1 text-xs text-neutral-500">{formatDateTime(record.tanggal)}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <p className={`font-mono font-medium text-neutral-900 dark:text-white ${INTERACTIVE_TITLE_CLASSES}`}>
                {record.nomor_nota || '-'}
              </p>
              <span className="bg-accent-teal-100 text-accent-teal-700 dark:bg-accent-teal-900/30 dark:text-accent-teal-400 inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold">
                Selesai
              </span>
              <span className="inline-flex items-center rounded border border-neutral-200 bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                {record.gudang?.nama || 'Gudang Pusat'}
              </span>
            </div>
          </div>
          <div className="p-1">
            <RowChevronHint showLabel={false} size={20} />
          </div>
        </div>
        <div className="mt-3 flex items-end justify-between border-t border-neutral-100 pt-3 dark:border-neutral-800">
          <div>
            <p className="text-xs text-neutral-500">Supplier</p>
            <p className="font-medium text-neutral-800 dark:text-neutral-200">
              {record.supplier_nama || '-'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-neutral-500">
              {totalDiskon > 0 ? 'Harga Netto' : 'Total'}
            </p>
            {totalDiskon > 0 && (
              <div className="mb-0.5 flex flex-col items-end gap-0.5">
                <span className="text-[11px] text-neutral-400 line-through tabular-nums">
                  {formatCurrency(totalBruto)}
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 tabular-nums dark:bg-emerald-950/50 dark:text-emerald-400">
                  -{formatCurrency(totalDiskon)} ({discountInfo.label})
                </span>
              </div>
            )}
            <p className="font-bold text-neutral-900 tabular-nums dark:text-white">
              {formatCurrency(record.total)}
            </p>
          </div>
        </div>
      </div>
    );
  };

  const renderTableHeader = () => (
    <tr>
      <th className="w-12 px-3.5 py-3.5 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        #
      </th>
      <th className="px-3.5 py-3.5 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        No. Nota & Gudang
      </th>
      <th className="px-3.5 py-3.5 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        Tanggal & Waktu
      </th>
      <th className="px-3.5 py-3.5 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        Supplier
      </th>
      <th className="px-3.5 py-3.5 text-right text-sm font-semibold whitespace-nowrap text-neutral-600 dark:text-neutral-400">
        Sebelum Diskon
      </th>
      <th className="px-3.5 py-3.5 text-right text-sm font-semibold whitespace-nowrap text-neutral-600 dark:text-neutral-400">
        Diskon
      </th>
      <th className="px-3.5 py-3.5 text-right text-sm font-semibold whitespace-nowrap text-neutral-600 dark:text-neutral-400">
        Harga Netto
      </th>
      <th className="w-36 px-3.5 py-3.5 text-center text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        Status
      </th>
    </tr>
  );

  const renderTableRow = (record: PembelianRecord, index: number, pageOffset: number) => {
    const discountInfo = getDiscountSourceInfo(record);
    const totalDiskon = record.total_diskon ?? discountInfo.totalDiskon;
    const totalBruto = record.total_bruto ?? record.total + totalDiskon;

    return (
      <tr
        key={record.id}
        tabIndex={0}
        onClick={(e) => {
          if (shouldIgnoreRowActivation(e)) return;
          handleViewDetail(record);
        }}
        onKeyDown={getInteractiveRowKeyDown(() => handleViewDetail(record))}
        {...getRowPrefetchProps(record.id)}
        className={INTERACTIVE_ROW_CLASSES}
      >
        <td className="px-3.5 py-3 text-sm text-neutral-600 dark:text-neutral-400">
          {pageOffset + index + 1}
        </td>
        <td className="px-3.5 py-3">
          <div className={`font-mono text-sm font-medium text-neutral-900 dark:text-neutral-100 ${INTERACTIVE_TITLE_CLASSES}`}>
            {record.nomor_nota || '-'}
          </div>
          <span className="mt-1 inline-flex items-center rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
            {record.gudang?.nama || 'Gudang Pusat'}
          </span>
        </td>
        <td className="px-3.5 py-3 text-sm text-neutral-600 dark:text-neutral-400">
          {formatDateTime(record.tanggal)}
        </td>
        <td className="px-3.5 py-3 text-sm font-medium text-neutral-800 dark:text-neutral-200">
          {record.supplier_nama || '-'}
        </td>
        <td className="px-3.5 py-3 text-right text-sm whitespace-nowrap tabular-nums">
          <span
            className={
              totalDiskon > 0
                ? 'text-neutral-400 line-through dark:text-neutral-500'
                : 'font-medium text-neutral-700 dark:text-neutral-300'
            }
          >
            {formatCurrency(totalBruto)}
          </span>
        </td>
        <td
          className="px-3.5 py-3 text-right text-sm whitespace-nowrap tabular-nums"
          title={discountInfo.tooltip || undefined}
        >
          {totalDiskon > 0 ? (
            <div className="inline-flex flex-col items-end">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                -{formatCurrency(totalDiskon)}
              </span>
              {discountInfo.label && (
                <span className="mt-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {discountInfo.label}
                </span>
              )}
            </div>
          ) : (
            <span className="text-neutral-400 dark:text-neutral-600">-</span>
          )}
        </td>
        <td className="px-3.5 py-3 text-right text-sm font-bold whitespace-nowrap text-neutral-900 tabular-nums dark:text-neutral-100">
          {formatCurrency(record.total)}
        </td>
        <td className="px-3.5 py-3 text-center">
          <div className="flex items-center justify-center gap-2">
            <span className="bg-accent-teal-100 text-accent-teal-700 dark:bg-accent-teal-900/30 dark:text-accent-teal-400 inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold">
              Selesai
            </span>
            <RowChevronHint label="Detail" />
          </div>
        </td>
      </tr>
    );
  };

  return (
    <>
      <TransactionHistoryTable<PembelianRecord>
        fetchFn={purchasesApi.getAll}
        queryKeyPrefix={['pembelian']}
        search={search}
        startDate={startDate}
        endDate={endDate}
        sortBy={sortBy}
        sortDir={sortDir}
        gudangId={gudangId}
        renderMobileCard={renderMobileCard}
        renderTableHeader={renderTableHeader}
        renderTableRow={renderTableRow}
      />

      {/* SlideOver Rincian Pembelian */}
      <SlideOver
        isOpen={slideOverOpen}
        onClose={handleCloseSlideOver}
        title="Detail Pembelian"
        size="xl"
        footer={
          !detailLoading && !detailError && detail ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              {canTransferSelected ? (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:contents">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full justify-center whitespace-nowrap sm:w-auto sm:justify-start"
                      onClick={() => {
                        handleCloseSlideOver();
                        router.push(`/purchasing?editId=${detail.id}`);
                      }}
                      leftIcon={<IconEdit className="h-4 w-4" />}
                    >
                      Revisi
                    </Button>
                    <div className="sm:hidden">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full justify-center whitespace-nowrap"
                        disabled={preparingTransfer || linkedTransfersLoading}
                        onClick={handleClickTransfer}
                        leftIcon={<IconTruckDelivery className="h-4 w-4" />}
                      >
                        {preparingTransfer ? 'Menyiapkan...' : 'Transfer Stok'}
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="hidden whitespace-nowrap sm:inline-flex"
                      disabled={preparingTransfer || linkedTransfersLoading}
                      onClick={handleClickTransfer}
                      leftIcon={<IconTruckDelivery className="h-4 w-4" />}
                    >
                      {preparingTransfer ? 'Menyiapkan...' : 'Transfer Stok'}
                    </Button>
                    <Button
                      onClick={handleCetakLabel}
                      variant="primary"
                      size="sm"
                      leftIcon={<IconPrinter className="h-4 w-4" />}
                      className="w-full whitespace-nowrap sm:w-auto"
                    >
                      Cetak Label
                    </Button>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between gap-2.5 sm:w-full">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="whitespace-nowrap"
                    onClick={() => {
                      handleCloseSlideOver();
                      router.push(`/purchasing?editId=${detail.id}`);
                    }}
                    leftIcon={<IconEdit className="h-4 w-4" />}
                  >
                    Revisi
                  </Button>
                  <Button
                    onClick={handleCetakLabel}
                    variant="primary"
                    size="sm"
                    leftIcon={<IconPrinter className="h-4 w-4" />}
                    className="flex-1 whitespace-nowrap sm:flex-none"
                  >
                    Cetak Label
                  </Button>
                </div>
              )}
            </div>
          ) : undefined
        }
      >
        <div>
          {(() => {
            const displayDetail = detail ?? selectedRecord;

            if (!displayDetail && detailLoading) {
              return (
                <div className="flex h-40 items-center justify-center">
                  <div className="border-brand-500 h-10 w-10 animate-spin rounded-full border-4 border-t-transparent" />
                </div>
              );
            }

            if (detailError && !displayDetail) {
              return (
                <div className="bg-accent-rose-50 dark:bg-accent-rose-900/30 text-accent-rose-600 dark:text-accent-rose-400 border-accent-rose-200 dark:border-accent-rose-800/50 rounded-xl border p-4">
                  {detailError}
                </div>
              );
            }

            if (!displayDetail) {
              return <div className="p-10 text-center text-neutral-500">Tidak ada data</div>;
            }

            return (
              <div className="animate-fade-in space-y-6">
                <div className="grid grid-cols-2 gap-4 rounded-2xl border border-neutral-200 bg-neutral-50 p-5 sm:grid-cols-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                  <div>
                    <p className="mb-1 text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      No. Nota
                    </p>
                    <p className="font-medium text-neutral-900 dark:text-white">
                      {displayDetail.nomor_nota || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Tanggal
                    </p>
                    <p className="font-medium text-neutral-900 dark:text-white">
                      {formatDate(displayDetail.tanggal)}
                    </p>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Supplier
                    </p>
                    <p className="font-medium text-neutral-900 dark:text-white">
                      {displayDetail.supplier_nama || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Kasir
                    </p>
                    <p className="font-medium text-neutral-900 dark:text-white">
                      {displayDetail.created_by_nama || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Gudang Masuk
                    </p>
                    <p className="font-medium text-neutral-900 dark:text-white">
                      {displayDetail.gudang?.nama || 'Gudang Pusat'}
                    </p>
                  </div>
                  <div className="col-span-2 mt-2 space-y-2 border-t border-neutral-200 pt-3 sm:col-span-4 dark:border-neutral-800">
                    <div className="space-y-1.5 text-sm">
                      <div className="flex items-center justify-between text-neutral-600 dark:text-neutral-400">
                        <span>Total Sebelum Diskon</span>
                        <span className="font-medium tabular-nums">
                          {formatCurrency(displayDetail.total_bruto ?? displayDetail.total ?? 0)}
                        </span>
                      </div>
                      {(displayDetail.total_diskon_item ?? 0) > 0 && (
                        <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                          <span>Diskon Item</span>
                          <span className="font-semibold tabular-nums">
                            -{formatCurrency(displayDetail.total_diskon_item || 0)}
                          </span>
                        </div>
                      )}
                      {(displayDetail.diskon_nominal ?? 0) > 0 && (
                        <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                          <span>
                            Diskon Global
                            {(displayDetail.diskon_persen ?? 0) > 0
                              ? ` (${displayDetail.diskon_persen}%)`
                              : ''}
                          </span>
                          <span className="font-semibold tabular-nums">
                            -{formatCurrency(displayDetail.diskon_nominal || 0)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between">
                      <p className="text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                        {(displayDetail.total_diskon ?? 0) > 0 ? 'Harga Netto' : 'Total Nilai'}
                      </p>
                      <p className="text-brand-600 dark:text-brand-400 text-xl font-bold tabular-nums">
                        {formatCurrency(displayDetail.total || 0)}
                      </p>
                    </div>

                    {(displayDetail.total_supplier || 0) > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200/70 pt-2 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                        <span>
                          Tagihan Supplier:{' '}
                          <strong className="text-neutral-900 tabular-nums dark:text-neutral-200">
                            {formatCurrency(displayDetail.total_supplier)}
                          </strong>
                        </span>
                        {displayDetail.selisih !== 0 && (
                          <span className="font-semibold text-amber-600 tabular-nums dark:text-amber-400">
                            Selisih: {formatCurrency(displayDetail.selisih)}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {displayDetail.note && (
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
                    <p className="mb-1 text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                      Catatan
                    </p>
                    <p className="text-sm text-neutral-800 dark:text-neutral-200">
                      {displayDetail.note}
                    </p>
                  </div>
                )}

                {/* Seksi Transfer Stok Terkait */}
                <div className="rounded-2xl border border-neutral-200 bg-neutral-50/60 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <IconTruckDelivery className="text-brand-600 dark:text-brand-400 h-4 w-4" />
                      <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                        Transfer Stok Terkait
                      </h3>
                    </div>
                    {transferSummary.totalQtyBeli > 0 && (
                      <span className="inline-flex items-center rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-neutral-700 tabular-nums dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                        {transferSummary.totalQtyTransferred} / {transferSummary.totalQtyBeli} unit ditransfer
                      </span>
                    )}
                  </div>

                  {linkedTransfersLoading ? (
                    <div
                      className="flex min-h-[64px] items-center justify-between gap-3 rounded-xl border border-neutral-200/80 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900"
                      aria-busy="true"
                      aria-label="Memuat riwayat transfer"
                    >
                      <div className="space-y-1.5">
                        <div className="skeleton-shimmer h-3.5 w-36 rounded" />
                        <div className="skeleton-shimmer h-3 w-48 rounded" />
                      </div>
                      <div className="skeleton-shimmer h-4 w-4 rounded" />
                    </div>
                  ) : linkedTransfers.length > 0 ? (
                    <div className="space-y-2">
                      {linkedTransfers.map((trf) => (
                        <button
                          key={trf.id}
                          type="button"
                          onClick={() => {
                            handleCloseSlideOver();
                            router.push(`/warehouse/transfers?detailId=${trf.id}`);
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-xl border border-neutral-200/80 bg-white p-3 text-left transition-colors hover:border-brand-400 hover:bg-brand-50/30 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-brand-700"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-neutral-900 dark:text-white">
                                {trf.nomor_transfer}
                              </span>
                              {renderTransferStatusBadge(trf.status)}
                            </div>
                            <p className="mt-1 truncate text-xs text-neutral-500 dark:text-neutral-400">
                              Tujuan: <strong className="text-neutral-700 dark:text-neutral-200">{trf.gudang_tujuan?.nama || '-'}</strong> • {trf.total_items || 0} item ({trf.total_qty_kirim || 0} pcs)
                            </p>
                          </div>
                          <IconArrowRight className="h-4 w-4 shrink-0 text-neutral-400" />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-neutral-500 italic dark:text-neutral-400">
                      Belum ada transfer stok yang ditautkan ke nota pembelian ini.
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                        Daftar Barang
                      </h3>
                      {detail?.items && detail.items.length > 0 && (
                        <span className="inline-flex items-center rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                          {itemSearch.trim() || priceFilter !== 'all'
                            ? `${displayedEntries.length} dari ${detail.items.length}`
                            : `${detail.items.length}`}
                        </span>
                      )}
                    </div>

                    {detail?.items && detail.items.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {historyQueueItems.length > 0 && (
                          <button
                            type="button"
                            onClick={handleOpenQuickHistory}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 px-3 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] dark:border-brand-800/70 dark:bg-brand-950/50 dark:text-brand-300 dark:hover:bg-brand-950"
                          >
                            <IconHistory size={14} stroke={2} aria-hidden="true" />
                            Cek Riwayat
                          </button>
                        )}
                        <div className="relative w-full sm:w-56">
                          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                          <input
                            type="text"
                            value={itemSearch}
                            onChange={(e) => setItemSearch(e.target.value)}
                            placeholder="Cari nama barang..."
                            className="w-full rounded-xl border border-neutral-200 bg-neutral-50 py-1.5 pl-9 pr-8 text-sm text-neutral-900 transition-colors placeholder:text-neutral-400 focus:border-brand-500 focus:bg-white focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-white dark:focus:bg-neutral-950"
                          />
                          {itemSearch && (
                            <button
                              type="button"
                              onClick={() => setItemSearch('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                              title="Hapus pencarian"
                            >
                              <IconX className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {detail?.items && detail.items.length > 0 && prevPricesReady && (
                    <div
                      role="group"
                      aria-label="Filter perubahan harga"
                      className="mb-3 flex flex-wrap items-center gap-1.5"
                    >
                      {(
                        [
                          { id: 'all', label: 'Semua', count: priceCounts.all, tone: 'neutral' },
                          { id: 'up', label: 'Naik', count: priceCounts.up, tone: 'rose' },
                          { id: 'down', label: 'Turun', count: priceCounts.down, tone: 'emerald' },
                          { id: 'same', label: 'Tetap', count: priceCounts.same, tone: 'neutral' },
                          { id: 'new', label: 'Baru', count: priceCounts.new, tone: 'blue' },
                        ] as const
                      )
                        .filter((pill) => pill.id === 'all' || pill.count > 0 || priceFilter === pill.id)
                        .map((pill) => {
                          const active = priceFilter === pill.id;
                          const activeClass =
                            pill.tone === 'rose'
                              ? 'border-accent-rose-300 bg-accent-rose-50 text-accent-rose-700 dark:border-accent-rose-800 dark:bg-accent-rose-950/60 dark:text-accent-rose-300'
                              : pill.tone === 'emerald'
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : pill.tone === 'blue'
                                  ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-950/60 dark:text-brand-300'
                                  : 'border-neutral-400 bg-neutral-900 text-white dark:border-neutral-500 dark:bg-neutral-100 dark:text-neutral-900';

                          return (
                            <button
                              key={pill.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setPriceFilter(pill.id)}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] ${
                                active
                                  ? activeClass
                                  : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800'
                              }`}
                            >
                              {pill.label}
                              <span className="opacity-75">({pill.count})</span>
                            </button>
                          );
                        })}
                    </div>
                  )}

                  {detailLoading && !detail ? (
                    <div
                      className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 px-3.5 dark:divide-neutral-800 dark:border-neutral-800"
                      aria-busy="true"
                      aria-label="Memuat daftar barang"
                    >
                      {[0, 1, 2, 3].map((row) => (
                        <div key={row} className="flex items-center justify-between py-3.5">
                          <div className="space-y-1.5">
                            <div className="skeleton-shimmer h-4 w-48 rounded" />
                            <div className="skeleton-shimmer h-3 w-28 rounded" />
                          </div>
                          <div className="skeleton-shimmer h-4 w-24 rounded" />
                        </div>
                      ))}
                    </div>
                  ) : detailError ? (
                    <div className="bg-accent-rose-50 dark:bg-accent-rose-900/30 text-accent-rose-600 dark:text-accent-rose-400 border-accent-rose-200 dark:border-accent-rose-800/50 rounded-xl border p-4 text-sm">
                      {detailError}
                    </div>
                  ) : detail?.items && detail.items.length > 0 ? (
                    displayedEntries.length > 0 ? (
                      <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
                        <table className="w-full text-sm">
                          <thead className="bg-neutral-50 dark:bg-neutral-900">
                            <tr>
                              <th className="w-10 px-2.5 py-3 text-left font-semibold text-neutral-600 dark:text-neutral-400">
                                #
                              </th>
                              <th className="px-3.5 py-3 text-left font-semibold text-neutral-600 dark:text-neutral-400">
                                Nama Barang
                              </th>
                              <th className="px-3.5 py-3 text-right font-semibold text-neutral-600 dark:text-neutral-400">
                                Qty
                              </th>
                              <th className="px-3.5 py-3 text-right font-semibold whitespace-nowrap text-neutral-600 dark:text-neutral-400">
                                Harga Awal
                              </th>
                              <th className="px-3.5 py-3 text-right font-semibold text-neutral-600 dark:text-neutral-400">
                                Diskon
                              </th>
                              <th className="px-3.5 py-3 text-right font-semibold whitespace-nowrap text-neutral-600 dark:text-neutral-400">
                                Harga Netto
                              </th>
                              <th className="px-3.5 py-3 text-right font-semibold text-neutral-600 dark:text-neutral-400">
                                Subtotal
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                            {displayedEntries.map(({ item, comparison, lineNumber }, idx) => {
                              const hargaAwal = Number(item.harga_beli || 0);
                              const diskonItem = Number(item.diskon || 0);
                              const diskonPersen = Number(item.diskon_persen || 0);
                              const hargaNetto = Number(item.harga_final ?? hargaAwal - diskonItem);
                              const qty = Number(item.qty || 0);
                              const subtotalBruto = hargaAwal * qty;
                              const subtotalNetto = hargaNetto * qty;

                              const prevSupplierSuffix =
                                comparison.prev?.last_supplier_nama &&
                                detail?.supplier_nama &&
                                comparison.prev.last_supplier_nama.trim().toLowerCase() !==
                                  detail.supplier_nama.trim().toLowerCase()
                                  ? ` · dari ${comparison.prev.last_supplier_nama}`
                                  : '';
                              const compareTooltip = comparison.prev
                                ? `Sebelumnya ${formatCurrency(comparison.prev.last_harga_final)} · ${formatDateWIB(comparison.prev.last_tanggal, { day: '2-digit', month: 'short', year: 'numeric' })}${prevSupplierSuffix}`
                                : undefined;

                              return (
                                <tr
                                  key={item.id || idx}
                                  className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50"
                                >
                                  <td className="px-2.5 py-3 text-left text-neutral-500 tabular-nums dark:text-neutral-400">
                                    {lineNumber}
                                  </td>
                                  <td className="px-3.5 py-3 font-medium text-neutral-900 dark:text-neutral-100">
                                    <div className="flex items-center justify-between gap-2">
                                      <span>{item.nama_barang}</span>
                                      {item.inventory_id && (
                                        <button
                                          type="button"
                                          aria-label={`Riwayat harga ${item.nama_barang}`}
                                          title="Lihat riwayat harga beli"
                                          onClick={() =>
                                            setHistoryItem({
                                              id: item.inventory_id!,
                                              name: item.nama_barang,
                                            })
                                          }
                                          className="shrink-0 rounded-lg p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-brand-600 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:hover:bg-neutral-800 dark:hover:text-brand-400"
                                        >
                                          <IconHistory size={15} stroke={1.8} aria-hidden="true" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-3.5 py-3 text-right tabular-nums">{item.qty}</td>
                                  <td className="px-3.5 py-3 text-right whitespace-nowrap tabular-nums">
                                    {formatCurrency(hargaAwal)}
                                  </td>
                                  <td className="px-3.5 py-3 text-right whitespace-nowrap tabular-nums">
                                    {diskonItem > 0 ? (
                                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                        {diskonPersen > 0
                                          ? `${diskonPersen}% (-${formatCurrency(diskonItem)})`
                                          : `-${formatCurrency(diskonItem)}`}
                                      </span>
                                    ) : (
                                      <span className="text-neutral-400">-</span>
                                    )}
                                  </td>
                                  <td className="px-3.5 py-3 text-right font-medium text-neutral-800 tabular-nums dark:text-neutral-200">
                                    <div className="whitespace-nowrap">
                                      {formatCurrency(hargaNetto)}
                                    </div>
                                    {prevPricesLoading &&
                                      item.inventory_id &&
                                      hargaNetto > 0 && (
                                        <div className="mt-1 flex justify-end">
                                          <div className="skeleton-shimmer h-4 w-20 rounded" />
                                        </div>
                                      )}
                                    {prevPricesReady && comparison.status !== 'free' && comparison.status !== 'unknown' && (
                                      <div className="mt-1 flex flex-wrap justify-end gap-1">
                                        {comparison.status === 'up' && comparison.delta !== null && (
                                          <span
                                            title={compareTooltip}
                                            className="inline-flex items-center gap-0.5 rounded bg-accent-rose-50 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-accent-rose-700 dark:bg-accent-rose-950/60 dark:text-accent-rose-300"
                                          >
                                            <IconArrowUp size={10} stroke={2.5} aria-hidden="true" />
                                            +{formatCurrency(comparison.delta)}
                                            {comparison.deltaPct !== null
                                              ? ` (+${Math.abs(comparison.deltaPct).toFixed(1).replace('.', ',')}%)`
                                              : ''}
                                          </span>
                                        )}
                                        {comparison.status === 'down' && comparison.delta !== null && (
                                          <span
                                            title={compareTooltip}
                                            className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                          >
                                            <IconArrowDown size={10} stroke={2.5} aria-hidden="true" />
                                            -{formatCurrency(Math.abs(comparison.delta))}
                                            {comparison.deltaPct !== null
                                              ? ` (-${Math.abs(comparison.deltaPct).toFixed(1).replace('.', ',')}%)`
                                              : ''}
                                          </span>
                                        )}
                                        {comparison.status === 'same' && (
                                          <span
                                            title={compareTooltip}
                                            className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"
                                          >
                                            = Sama
                                          </span>
                                        )}
                                        {comparison.status === 'new' && (
                                          <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                                            Baru
                                          </span>
                                        )}
                                        {comparison.recordBadge === 'lowest' && (
                                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                                            Termurah
                                          </span>
                                        )}
                                        {comparison.recordBadge === 'highest' && (
                                          <span className="rounded bg-accent-rose-100 px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap text-accent-rose-800 dark:bg-accent-rose-900/60 dark:text-accent-rose-200">
                                            Tertinggi
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3.5 py-3 text-right font-semibold whitespace-nowrap text-neutral-900 tabular-nums dark:text-neutral-100">
                                    {diskonItem > 0 && subtotalBruto > subtotalNetto && (
                                      <div className="text-[11px] font-medium text-neutral-400 line-through dark:text-neutral-500">
                                        {formatCurrency(subtotalBruto)}
                                      </div>
                                    )}
                                    <div>{formatCurrency(subtotalNetto)}</div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-neutral-200 p-8 text-center dark:border-neutral-800">
                        <IconSearch className="mx-auto mb-2 h-8 w-8 text-neutral-400" />
                        <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                          Tidak ada barang yang cocok
                        </p>
                        <p className="mt-1 text-xs text-neutral-500">
                          {itemSearch.trim()
                            ? `Tidak ditemukan barang dengan kata kunci "${itemSearch}"`
                            : 'Tidak ada barang pada filter perubahan harga ini.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setItemSearch('');
                            setPriceFilter('all');
                          }}
                          className="text-brand-600 hover:underline dark:text-brand-400 mt-3 text-xs font-semibold"
                        >
                          Reset Filter
                        </button>
                      </div>
                    )
                  ) : (
                    <p className="text-sm text-neutral-500 italic">Tidak ada rincian barang</p>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </SlideOver>

      <ConfirmDialog
        isOpen={showFullTransferConfirm}
        title="Nota Sudah Ditransfer 100%"
        message="Seluruh kuantitas barang pada nota pembelian ini sudah ditransfer melalui dokumen transfer aktif sebelumnya. Tetap buat transfer baru berdasarkan stok gudang saat ini?"
        confirmLabel="Ya, Buat Transfer"
        cancelLabel="Batal"
        isLoading={preparingTransfer}
        onConfirm={() => {
          setShowFullTransferConfirm(false);
          if (useTransferStore.getState().items.length > 0) {
            setPendingForceFull(true);
            setShowOverwriteDraftConfirm(true);
            return;
          }
          void executeTransferFromHistory(true);
        }}
        onCancel={() => {
          setShowFullTransferConfirm(false);
          setPendingForceFull(false);
        }}
      />

      <ConfirmDialog
        isOpen={showOverwriteDraftConfirm}
        title="Timpa Draft Transfer?"
        message={`Keranjang transfer stok saat ini masih berisi ${useTransferStore.getState().items.length} barang. Timpa daftar tersebut dengan barang dari nota pembelian ini?`}
        confirmLabel="Ya, Timpa"
        cancelLabel="Batal"
        isLoading={preparingTransfer}
        onConfirm={() => void executeTransferFromHistory(pendingForceFull)}
        onCancel={() => {
          setShowOverwriteDraftConfirm(false);
          setPendingForceFull(false);
        }}
      />

      <PurchaseHistoryModal
        nested
        isOpen={Boolean(historyItem)}
        onClose={() => setHistoryItem(null)}
        inventoryId={historyItem?.id ?? null}
        itemName={historyItem?.name}
        queueItems={historyQueueItems}
        onSelectQueueItem={setHistoryItem}
      />
    </>
  );
}
