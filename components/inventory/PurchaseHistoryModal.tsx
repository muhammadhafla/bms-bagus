'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/ui/Modal';
import { ModernPagination } from '@/components/ui';
import { SelectInput } from '@/components/ui/SelectInput';
import { formatCurrency, formatDateWIB } from '@/lib/utils';
import { inventoryApi } from '@/lib/api';
import type {
  PurchaseHistoryEntry,
  PurchaseHistoryRange,
  PurchaseHistorySort,
  PurchaseHistorySummary,
} from '@/lib/api/inventory';
import { PurchaseHistoryTrendChart } from './PurchaseHistoryTrendChart';
import {
  IconHistory,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconArrowUp,
  IconArrowDown,
  IconRefresh,
  IconAlertCircle,
  IconAlertTriangle,
  IconTrendingUp,
  IconFilterOff,
} from '@tabler/icons-react';

export interface PurchaseHistoryQueueItem {
  id: string;
  name: string;
}

interface PurchaseHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  inventoryId: string | null;
  itemName?: string;
  nested?: boolean;
  /** Opsional: daftar barang untuk navigasi berurutan di dalam modal */
  queueItems?: PurchaseHistoryQueueItem[];
  onSelectQueueItem?: (item: PurchaseHistoryQueueItem) => void;
}

const PURCHASE_HISTORY_STALE_TIME = 30_000;

const SORT_OPTIONS: { value: PurchaseHistorySort; label: string }[] = [
  { value: 'newest', label: 'Terbaru' },
  { value: 'oldest', label: 'Terlama' },
  { value: 'cheapest', label: 'Termurah' },
];

const RANGE_OPTIONS: { value: PurchaseHistoryRange; label: string }[] = [
  { value: '30d', label: '30H' },
  { value: '90d', label: '90H' },
  { value: 'all', label: 'Semua' },
];

interface ModalViewState {
  scopeKey: string;
  page: number;
  sort: PurchaseHistorySort;
  supplier: string;
  range: PurchaseHistoryRange;
  collapsedMonths: Record<string, boolean>;
}

function createInitialViewState(scopeKey: string): ModalViewState {
  return {
    scopeKey,
    page: 1,
    sort: 'newest',
    supplier: 'all',
    range: 'all',
    collapsedMonths: {},
  };
}

function PriceDeltaBadge({
  entry,
  compact = false,
}: {
  entry: PurchaseHistoryEntry;
  compact?: boolean;
}) {
  if (entry.price_delta === null || entry.prev_harga_final === null) {
    return (
      <span className="text-[11px] text-neutral-400 dark:text-neutral-500" title="Pembelian awal">
        -
      </span>
    );
  }

  if (entry.price_delta === 0) {
    return (
      <span
        className="inline-flex items-center rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 tabular-nums dark:bg-neutral-800 dark:text-neutral-400"
        title="Sama dengan pembelian sebelumnya"
      >
        = Tetap
      </span>
    );
  }

  const isUp = entry.price_delta > 0;
  const absDelta = Math.abs(entry.price_delta);
  const absPct = entry.price_delta_pct !== null ? Math.abs(entry.price_delta_pct) : null;
  const pctText = absPct !== null ? `${absPct.toFixed(1).replace('.', ',')}%` : null;

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
        isUp
          ? 'bg-accent-rose-50 text-accent-rose-700 dark:bg-accent-rose-950/50 dark:text-accent-rose-400'
          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
      }`}
      title={`${isUp ? 'Naik' : 'Turun'} ${formatCurrency(absDelta)} dari pembelian sebelumnya (${formatCurrency(entry.prev_harga_final)})`}
    >
      {isUp ? (
        <IconArrowUp size={11} stroke={2.4} aria-hidden="true" />
      ) : (
        <IconArrowDown size={11} stroke={2.4} aria-hidden="true" />
      )}
      <span>
        {isUp ? '+' : '-'}
        {formatCurrency(absDelta)}
      </span>
      {pctText && !compact && <span className="opacity-80">({pctText})</span>}
      {pctText && compact && <span className="opacity-80">{pctText}</span>}
    </span>
  );
}

function MarginKpiCard({ summary }: { summary: PurchaseHistorySummary }) {
  const { selling_price: sellingPrice, margin_amount: marginAmount, margin_pct: marginPct } =
    summary;

  if (sellingPrice === null || marginPct === null || marginAmount === null) {
    return (
      <div className="rounded-xl border border-neutral-200/70 bg-neutral-50/70 px-2.5 py-2 sm:px-3 sm:py-2.5 dark:border-neutral-800/70 dark:bg-neutral-900/50">
        <p className="text-[10px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
          Margin Kotor
        </p>
        <p className="mt-0.5 truncate text-xs font-bold text-neutral-500 tabular-nums sm:text-sm dark:text-neutral-400">
          -
        </p>
        <p className="truncate text-[10px] text-neutral-500 dark:text-neutral-400">
          {sellingPrice === null ? 'Harga jual belum diatur' : 'Belum ada data beli'}
        </p>
      </div>
    );
  }

  const isLoss = marginPct < 0;
  const isThin = marginPct >= 0 && marginPct < 10;

  const containerClass = isLoss
    ? 'border-accent-rose-200/80 bg-accent-rose-50/60 dark:border-accent-rose-900/60 dark:bg-accent-rose-950/25'
    : isThin
      ? 'border-amber-200/80 bg-amber-50/60 dark:border-amber-900/60 dark:bg-amber-950/25'
      : 'border-emerald-200/70 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/25';

  const labelClass = isLoss
    ? 'text-accent-rose-700 dark:text-accent-rose-400'
    : isThin
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-emerald-700 dark:text-emerald-400';

  const valueClass = isLoss
    ? 'text-accent-rose-700 dark:text-accent-rose-300'
    : isThin
      ? 'text-amber-700 dark:text-amber-300'
      : 'text-emerald-700 dark:text-emerald-300';

  const statusLabel = isLoss ? 'Rugi' : isThin ? 'Tipis' : 'Sehat';

  return (
    <div className={`flex flex-col justify-between rounded-xl border px-2.5 py-2 sm:px-3 sm:py-2.5 ${containerClass}`}>
      <div className="flex items-center justify-between gap-1">
        <p className={`text-[10px] font-semibold tracking-wide whitespace-nowrap uppercase ${labelClass}`}>
          Margin Kotor
        </p>
        <span className={`inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold whitespace-nowrap ${labelClass}`}>
          {isLoss || isThin ? (
            <IconAlertTriangle size={11} stroke={2.2} aria-hidden="true" />
          ) : (
            <IconTrendingUp size={11} stroke={2.2} aria-hidden="true" />
          )}
          {statusLabel}
        </span>
      </div>
      <p className={`mt-0.5 truncate text-xs font-bold tabular-nums sm:text-sm ${valueClass}`}>
        {marginPct.toFixed(1).replace('.', ',')}%
      </p>
      <p
        className={`truncate text-[10px] tabular-nums opacity-85 ${labelClass}`}
        title={`Selisih ${marginAmount >= 0 ? '+' : '-'}${formatCurrency(Math.abs(marginAmount))} · Harga jual saat ini: ${formatCurrency(sellingPrice)}`}
      >
        {marginAmount >= 0 ? '+' : '-'}
        {formatCurrency(Math.abs(marginAmount))} · Jual {formatCurrency(sellingPrice)}
      </p>
    </div>
  );
}

export function PurchaseHistoryModal({
  isOpen,
  onClose,
  inventoryId,
  itemName,
  nested = false,
  queueItems,
  onSelectQueueItem,
}: PurchaseHistoryModalProps) {
  const queryClient = useQueryClient();
  const scopeKey = `${isOpen ? '1' : '0'}:${inventoryId ?? ''}`;
  const [viewState, setViewState] = useState<ModalViewState>(() => createInitialViewState(scopeKey));

  const isSameScope = viewState.scopeKey === scopeKey;
  const page = isSameScope ? viewState.page : 1;
  const sort: PurchaseHistorySort = isSameScope ? viewState.sort : 'newest';
  const supplier = isSameScope ? viewState.supplier : 'all';
  const range: PurchaseHistoryRange = isSameScope ? viewState.range : 'all';
  const collapsedMonths = useMemo(
    () => (isSameScope ? viewState.collapsedMonths : {}),
    [isSameScope, viewState.collapsedMonths],
  );
  const limit = 10;

  const hasQueue = Boolean(queueItems && queueItems.length > 1 && onSelectQueueItem);
  const currentQueueIndex = useMemo(() => {
    if (!hasQueue || !queueItems || !inventoryId) return -1;
    return queueItems.findIndex((item) => item.id === inventoryId);
  }, [hasQueue, queueItems, inventoryId]);

  const queueSelectOptions = useMemo(() => {
    if (!hasQueue || !queueItems) return [];
    const total = queueItems.length;
    return queueItems.map((item, idx) => ({
      value: item.id,
      label: `${idx + 1} / ${total} · ${item.name}`,
    }));
  }, [hasQueue, queueItems]);

  const navigateQueueBy = useCallback(
    (delta: -1 | 1) => {
      if (!hasQueue || !queueItems || !onSelectQueueItem || currentQueueIndex < 0) return;
      const target = queueItems[currentQueueIndex + delta];
      if (target) onSelectQueueItem(target);
    },
    [hasQueue, queueItems, onSelectQueueItem, currentQueueIndex],
  );

  // Prefetch adjacent queue items so stepping through invoices feels instant.
  useEffect(() => {
    if (!isOpen || !hasQueue || !queueItems || currentQueueIndex < 0) return;
    const neighborIndices = [currentQueueIndex + 1, currentQueueIndex - 1];
    for (const idx of neighborIndices) {
      const target = queueItems[idx];
      if (!target) continue;
      void queryClient.prefetchQuery({
        queryKey: ['purchaseHistory', target.id, 1, 'newest', 'all', 'all'],
        queryFn: () =>
          inventoryApi.getPurchaseHistory(target.id, {
            page: 1,
            limit,
            sort: 'newest',
            supplier: undefined,
            range: 'all',
          }),
        staleTime: PURCHASE_HISTORY_STALE_TIME,
      });
    }
  }, [isOpen, hasQueue, queueItems, currentQueueIndex, queryClient, limit]);

  // Safe `[` / `]` keyboard shortcuts (avoids colliding with browser Alt+Arrow Back/Forward).
  useEffect(() => {
    if (!isOpen || !hasQueue || currentQueueIndex < 0) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== '[' && e.key !== ']') return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }
      if (document.querySelector('[role="listbox"]')) return;
      if (e.key === '[') {
        e.preventDefault();
        navigateQueueBy(-1);
      } else {
        e.preventDefault();
        navigateQueueBy(1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, hasQueue, currentQueueIndex, navigateQueueBy]);

  const updateViewState = (updater: (base: ModalViewState) => ModalViewState) => {
    setViewState((prev) => {
      const base = prev.scopeKey === scopeKey ? prev : createInitialViewState(scopeKey);
      return updater(base);
    });
  };

  const setPage = (nextPage: number) => {
    updateViewState((base) => ({ ...base, page: nextPage }));
  };

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['purchaseHistory', inventoryId, page, sort, supplier, range],
    queryFn: () => {
      if (!inventoryId) return Promise.reject(new Error('No ID'));
      return inventoryApi.getPurchaseHistory(inventoryId, {
        page,
        limit,
        sort,
        supplier: supplier === 'all' ? undefined : supplier,
        range,
      });
    },
    enabled: !!inventoryId && isOpen,
    staleTime: PURCHASE_HISTORY_STALE_TIME,
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === inventoryId ? previousData : undefined,
  });

  const payload = data?.data;
  const queryError = error || data?.error || null;
  const historyData = useMemo(() => payload?.data || [], [payload?.data]);
  const chartPoints = useMemo(() => payload?.chartPoints || [], [payload?.chartPoints]);
  const totalCount = payload?.count || 0;
  const totalPages = payload?.totalPages || 1;
  const summary = payload?.summary;

  const hasActiveFilter = supplier !== 'all' || range !== 'all';
  const showSupplierFilter = (summary?.available_suppliers?.length || 0) > 1;
  const supplierOptions = useMemo(
    () => [
      { value: 'all', label: `Semua supplier (${summary?.available_suppliers?.length || 0})` },
      ...(summary?.available_suppliers || []).map((sup) => ({ value: sup, label: sup })),
    ],
    [summary?.available_suppliers],
  );

  const formatDate = (dateString: string) =>
    formatDateWIB(dateString, { day: '2-digit', month: 'short', year: 'numeric' });

  const handleSortChange = (nextSort: PurchaseHistorySort) => {
    if (nextSort === sort) return;
    updateViewState((base) => ({ ...base, sort: nextSort, page: 1, collapsedMonths: {} }));
  };

  const handleRangeChange = (nextRange: PurchaseHistoryRange) => {
    if (nextRange === range) return;
    updateViewState((base) => ({ ...base, range: nextRange, page: 1, collapsedMonths: {} }));
  };

  const handleSupplierChange = (nextSupplier: string) => {
    if (nextSupplier === supplier) return;
    updateViewState((base) => ({ ...base, supplier: nextSupplier, page: 1, collapsedMonths: {} }));
  };

  const handleResetFilters = () => {
    updateViewState((base) => ({
      ...base,
      supplier: 'all',
      range: 'all',
      page: 1,
      collapsedMonths: {},
    }));
  };

  const groupedHistory = useMemo(() => {
    const groups: { monthKey: string; items: PurchaseHistoryEntry[] }[] = [];
    const map = new Map<string, PurchaseHistoryEntry[]>();

    historyData.forEach((item) => {
      const monthKey = formatDateWIB(item.tanggal, { month: 'long', year: 'numeric' });
      if (!map.has(monthKey)) {
        map.set(monthKey, []);
        groups.push({ monthKey, items: map.get(monthKey)! });
      }
      map.get(monthKey)!.push(item);
    });

    return groups;
  }, [historyData]);

  const isMonthExpanded = (monthKey: string, index: number) => {
    if (collapsedMonths[monthKey] !== undefined) {
      return !collapsedMonths[monthKey];
    }
    return index === 0;
  };

  const toggleMonth = (monthKey: string, index: number) => {
    const currentlyOpen = isMonthExpanded(monthKey, index);
    updateViewState((base) => ({
      ...base,
      collapsedMonths: {
        ...base.collapsedMonths,
        [monthKey]: currentlyOpen,
      },
    }));
  };

  const isCheapestItem = (entry: PurchaseHistoryEntry) =>
    Boolean(
      summary?.has_price_variation &&
        summary.min_price !== null &&
        entry.harga_final === summary.min_price,
    );

  const renderMobileItemRow = (item: PurchaseHistoryEntry, showFullDate: boolean) => {
    const cheapest = isCheapestItem(item);
    return (
      <div key={item.id} className="relative flex items-start justify-between gap-2 pl-5">
        <div
          className={`absolute left-[3px] top-1.5 h-2 w-2 rounded-full ring-2 ring-neutral-50 dark:ring-neutral-900 ${
            cheapest ? 'bg-emerald-500' : 'bg-brand-500'
          }`}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-neutral-900 tabular-nums dark:text-neutral-100">
              {showFullDate
                ? formatDate(item.tanggal)
                : formatDateWIB(item.tanggal, { day: '2-digit', month: 'short' })}
            </span>
            {item.nomor_nota && (
              <span className="rounded bg-neutral-200/70 px-1 py-0.5 text-[10px] font-medium text-neutral-600 tabular-nums dark:bg-neutral-800 dark:text-neutral-400">
                #{item.nomor_nota}
              </span>
            )}
          </div>
          <span
            className="truncate text-[11px] text-neutral-500 dark:text-neutral-400"
            title={item.supplier_nama || 'Tanpa Supplier'}
          >
            {item.supplier_nama || 'Tanpa Supplier'}
          </span>
        </div>

        <div className="flex shrink-0 flex-col items-end">
          <div className="flex items-center gap-1">
            {cheapest && (
              <span className="rounded bg-emerald-50 px-1 py-0.5 text-[9px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                Termurah
              </span>
            )}
            <span className="text-xs font-bold text-brand-600 tabular-nums dark:text-brand-400">
              {formatCurrency(item.harga_final)}
              {item.is_legacy_normalized && (
                <span
                  className="ml-0.5 cursor-help text-amber-600 dark:text-amber-400"
                  title={`Disesuaikan dari subtotal data lama (${formatCurrency(item.raw_harga_final)})`}
                >
                  *
                </span>
              )}
            </span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center justify-end gap-1">
            {item.price_delta !== null && <PriceDeltaBadge entry={item} compact />}
            <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 tabular-nums dark:bg-neutral-800 dark:text-neutral-400">
              Qty: {item.qty}
            </span>
          </div>
          {item.diskon > 0 && (
            <div className="mt-0.5 flex items-center gap-1 text-[10px]">
              <span className="text-neutral-400 line-through tabular-nums">
                {formatCurrency(item.harga_beli)}
              </span>
              <span className="rounded bg-emerald-50 px-1 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                {item.diskon_persen > 0
                  ? `-${item.diskon_persen}%`
                  : `-${formatCurrency(item.diskon)}`}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={itemName ? `Riwayat Harga: ${itemName}` : 'Riwayat Harga Beli'}
      size="xl"
      isBottomSheetOnMobile
      nested={nested}
    >
      <div className="space-y-3">
        {hasQueue && queueItems && onSelectQueueItem && currentQueueIndex >= 0 && (
          <div
            role="navigation"
            aria-label="Navigasi antar barang"
            className="flex items-center gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50/80 p-1.5 dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            <button
              type="button"
              onClick={() => navigateQueueBy(-1)}
              disabled={currentQueueIndex <= 0}
              aria-label="Barang sebelumnya"
              title="Barang sebelumnya ([)"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-semibold text-neutral-700 shadow-2xs transition-all hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <IconChevronLeft size={14} stroke={2} aria-hidden="true" />
              <span className="hidden sm:inline">Sebelumnya</span>
            </button>

            <div className="min-w-0 flex-1">
              <SelectInput
                inputSize="sm"
                ariaLabel="Pilih barang dari daftar"
                value={inventoryId || ''}
                onChange={(nextId) => {
                  const found = queueItems.find((item) => item.id === nextId);
                  if (found) onSelectQueueItem(found);
                }}
                options={queueSelectOptions}
                searchable={queueItems.length > 6}
                clearable={false}
                usePortal={false}
                triggerClassName="!min-h-[32px] !py-1 bg-white dark:bg-neutral-900"
              />
            </div>

            <button
              type="button"
              onClick={() => navigateQueueBy(1)}
              disabled={currentQueueIndex >= queueItems.length - 1}
              aria-label="Barang berikutnya"
              title="Barang berikutnya (])"
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-semibold text-neutral-700 shadow-2xs transition-all hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <span className="hidden sm:inline">Berikutnya</span>
              <IconChevronRight size={14} stroke={2} aria-hidden="true" />
            </button>
          </div>
        )}

        {isLoading ? (
          <div
            className="min-h-[380px] space-y-3"
            aria-busy="true"
            aria-label="Memuat riwayat harga beli"
          >
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4">
              {[0, 1, 2, 3].map((card) => (
                <div
                  key={card}
                  className="rounded-xl border border-neutral-200/60 bg-neutral-50/70 p-2.5 sm:p-3 dark:border-neutral-800/60 dark:bg-neutral-900/40"
                >
                  <div className="skeleton-shimmer mb-1.5 h-3 w-16 rounded" />
                  <div className="skeleton-shimmer mb-1 h-4 w-24 rounded" />
                  <div className="skeleton-shimmer h-2.5 w-20 rounded" />
                </div>
              ))}
            </div>
            <div className="skeleton-shimmer h-[142px] w-full rounded-2xl" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="skeleton-shimmer h-8 w-40 rounded-xl" />
              <div className="skeleton-shimmer h-8 w-52 rounded-xl" />
            </div>
            <div className="hidden overflow-hidden rounded-2xl border border-neutral-200/60 bg-white/50 md:block dark:border-neutral-800/60 dark:bg-neutral-900/50">
              <div className="grid grid-cols-5 gap-4 bg-neutral-50 px-4 py-2.5 dark:bg-neutral-950/50">
                {[0, 1, 2, 3, 4].map((col) => (
                  <div key={col} className="skeleton-shimmer h-3.5 w-16 rounded" />
                ))}
              </div>
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
                {[0, 1, 2, 3, 4].map((row) => (
                  <div key={row} className="grid grid-cols-5 items-center gap-4 px-4 py-2.5">
                    <div className="skeleton-shimmer h-4 w-24 rounded" />
                    <div className="skeleton-shimmer h-4 w-28 rounded" />
                    <div className="skeleton-shimmer ml-auto h-4 w-10 rounded" />
                    <div className="skeleton-shimmer ml-auto h-4 w-20 rounded" />
                    <div className="skeleton-shimmer ml-auto h-4 w-24 rounded" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : queryError ? (
          <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 py-8 text-center">
            <IconAlertCircle
              size={40}
              stroke={1.5}
              className="text-accent-rose-500"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-accent-rose-600 dark:text-accent-rose-400">
              Gagal memuat data riwayat harga beli.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 shadow-xs transition-all hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <IconRefresh size={14} stroke={2} aria-hidden="true" />
              Coba Lagi
            </button>
          </div>
        ) : !summary || summary.total_count === 0 ? (
          <div className="flex min-h-[300px] flex-col items-center justify-center py-12 text-center text-neutral-500 dark:text-neutral-400">
            <IconHistory size={48} stroke={1.5} className="mb-3 opacity-25" aria-hidden="true" />
            <p className="text-sm">Belum ada riwayat pembelian untuk barang ini.</p>
          </div>
        ) : (
          <>
            {/* 4 KPI Strip */}
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-4">
              <div className="rounded-xl border border-neutral-200/70 bg-neutral-50/70 px-2.5 py-2 sm:px-3 sm:py-2.5 dark:border-neutral-800/70 dark:bg-neutral-900/50">
                <p className="text-[10px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                  Terakhir
                </p>
                <p className="mt-0.5 truncate text-xs font-bold text-neutral-900 tabular-nums sm:text-sm dark:text-neutral-100">
                  {summary.latest_price !== null ? formatCurrency(summary.latest_price) : '-'}
                </p>
                <p className="truncate text-[10px] text-neutral-500 tabular-nums dark:text-neutral-400">
                  {summary.latest_tanggal ? formatDate(summary.latest_tanggal) : '-'}
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-2.5 py-2 sm:px-3 sm:py-2.5 dark:border-emerald-900/50 dark:bg-emerald-950/25">
                <p className="text-[10px] font-semibold tracking-wide text-emerald-700 uppercase dark:text-emerald-400">
                  Termurah
                </p>
                <p className="mt-0.5 truncate text-xs font-bold text-emerald-700 tabular-nums sm:text-sm dark:text-emerald-300">
                  {summary.min_price !== null ? formatCurrency(summary.min_price) : '-'}
                </p>
                <p
                  className="truncate text-[10px] text-emerald-700/80 dark:text-emerald-400/80"
                  title={summary.min_supplier || '-'}
                >
                  {summary.min_supplier || '-'}
                </p>
              </div>

              <div
                className="rounded-xl border border-neutral-200/70 bg-neutral-50/70 px-2.5 py-2 sm:px-3 sm:py-2.5 dark:border-neutral-800/70 dark:bg-neutral-900/50"
                title="Rata-rata tertimbang berdasarkan qty"
              >
                <p className="text-[10px] font-semibold tracking-wide text-neutral-500 uppercase dark:text-neutral-400">
                  Rata-rata
                </p>
                <p className="mt-0.5 truncate text-xs font-bold text-neutral-900 tabular-nums sm:text-sm dark:text-neutral-100">
                  {summary.weighted_avg_price !== null
                    ? formatCurrency(summary.weighted_avg_price)
                    : '-'}
                </p>
                <p className="truncate text-[10px] text-neutral-500 tabular-nums dark:text-neutral-400">
                  {summary.filtered_count} transaksi
                </p>
              </div>

              <MarginKpiCard summary={summary} />
            </div>

            {/* Compact Area Trend Chart */}
            <PurchaseHistoryTrendChart
              points={chartPoints}
              minPrice={summary.has_price_variation ? summary.min_price : null}
            />

            {/* Filter & Sort Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {showSupplierFilter && (
                  <div className="min-w-[185px] sm:min-w-[215px]">
                    <SelectInput
                      inputSize="sm"
                      ariaLabel="Filter supplier"
                      value={supplier}
                      onChange={handleSupplierChange}
                      options={supplierOptions}
                      searchable={supplierOptions.length > 6}
                      clearable={false}
                      usePortal={false}
                      triggerClassName="!min-h-[34px] !py-1 bg-white dark:bg-neutral-900"
                    />
                  </div>
                )}

                <div
                  role="group"
                  aria-label="Rentang waktu riwayat"
                  className="inline-flex rounded-xl border border-neutral-200/80 bg-neutral-100/70 p-0.5 dark:border-neutral-800 dark:bg-neutral-900"
                >
                  {RANGE_OPTIONS.map((option) => {
                    const active = range === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleRangeChange(option.value)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] ${
                          active
                            ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                            : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                role="group"
                aria-label="Urutkan riwayat harga"
                className="inline-flex rounded-xl border border-neutral-200/80 bg-neutral-100/70 p-0.5 dark:border-neutral-800 dark:bg-neutral-900"
              >
                {SORT_OPTIONS.map((option) => {
                  const active = sort === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSortChange(option.value)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] ${
                        active
                          ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                          : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {historyData.length === 0 && hasActiveFilter ? (
              <div className="flex min-h-[180px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-neutral-200 bg-neutral-50/50 py-8 text-center dark:border-neutral-800 dark:bg-neutral-900/30">
                <IconFilterOff
                  size={32}
                  stroke={1.5}
                  className="text-neutral-400"
                  aria-hidden="true"
                />
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  Tidak ada transaksi pada filter ini.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="rounded-xl border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700 shadow-2xs transition-all hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  Reset Filter
                </button>
              </div>
            ) : (
              <>
                {/* Desktop 5-Column Table */}
                <div
                  className={`hidden overflow-hidden rounded-2xl border border-neutral-200/60 bg-white/60 md:block dark:border-neutral-800/60 dark:bg-neutral-900/50 ${
                    isFetching ? 'opacity-70 transition-opacity' : ''
                  }`}
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-neutral-50 text-xs text-neutral-600 uppercase dark:bg-neutral-950/50 dark:text-neutral-400">
                        <tr>
                          <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Tanggal</th>
                          <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Supplier</th>
                          <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">
                            Qty
                          </th>
                          <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">
                            Harga Beli Real
                          </th>
                          <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">
                            Perubahan
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
                        {historyData.map((item) => {
                          const cheapest = isCheapestItem(item);
                          return (
                            <tr
                              key={item.id}
                              className="transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/40"
                            >
                              <td className="px-4 py-2 whitespace-nowrap text-neutral-900 tabular-nums dark:text-neutral-100">
                                <div className="font-medium">{formatDate(item.tanggal)}</div>
                                {item.nomor_nota && (
                                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                                    Nota #{item.nomor_nota}
                                  </div>
                                )}
                              </td>
                              <td
                                className="max-w-[200px] truncate px-4 py-2 text-neutral-900 dark:text-neutral-100"
                                title={item.supplier_nama || '-'}
                              >
                                {item.supplier_nama || '-'}
                              </td>
                              <td className="px-4 py-2 text-right font-medium whitespace-nowrap text-neutral-900 tabular-nums dark:text-neutral-100">
                                {item.qty}
                              </td>
                              <td className="px-4 py-2 text-right whitespace-nowrap tabular-nums">
                                <div className="flex items-center justify-end gap-1.5">
                                  {cheapest && (
                                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                                      Termurah
                                    </span>
                                  )}
                                  <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                                    {formatCurrency(item.harga_final)}
                                  </span>
                                  {item.is_legacy_normalized && (
                                    <span
                                      className="cursor-help text-xs font-bold text-amber-600 dark:text-amber-400"
                                      title={`Disesuaikan dari subtotal data lama (${formatCurrency(item.raw_harga_final)})`}
                                    >
                                      *
                                    </span>
                                  )}
                                </div>
                                {item.diskon > 0 && (
                                  <div className="mt-0.5 flex items-center justify-end gap-1.5 text-xs">
                                    <span className="text-neutral-400 line-through">
                                      {formatCurrency(item.harga_beli)}
                                    </span>
                                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                                      {item.diskon_persen > 0
                                        ? `-${item.diskon_persen}%`
                                        : `-${formatCurrency(item.diskon)}`}
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-2 text-right whitespace-nowrap">
                                <PriceDeltaBadge entry={item} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {totalPages > 1 && (
                    <ModernPagination
                      page={page}
                      totalPages={totalPages}
                      total={totalCount}
                      limit={limit}
                      onPageChange={setPage}
                    />
                  )}
                </div>

                {/* Mobile View */}
                <div
                  className={`block space-y-2.5 md:hidden ${
                    isFetching ? 'opacity-70 transition-opacity' : ''
                  }`}
                >
                  {sort === 'cheapest' ? (
                    <div className="relative overflow-hidden rounded-xl border border-neutral-100 bg-neutral-50/50 px-3 py-2.5 before:absolute before:bottom-3 before:left-[19px] before:top-3 before:w-px before:bg-neutral-200 dark:border-neutral-800/60 dark:bg-neutral-900/40 dark:before:bg-neutral-800">
                      <div className="space-y-3">
                        {historyData.map((item) => renderMobileItemRow(item, true))}
                      </div>
                    </div>
                  ) : (
                    groupedHistory.map((group, groupIdx) => {
                      const expanded = isMonthExpanded(group.monthKey, groupIdx);
                      return (
                        <div
                          key={group.monthKey}
                          className="overflow-hidden rounded-xl border border-neutral-100 bg-neutral-50/50 dark:border-neutral-800/60 dark:bg-neutral-900/40"
                        >
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() => toggleMonth(group.monthKey, groupIdx)}
                            className="flex w-full items-center justify-between px-3 py-2 text-left transition-colors hover:bg-neutral-100/70 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none focus-visible:ring-inset active:bg-neutral-200/60 dark:hover:bg-neutral-800/60 dark:active:bg-neutral-800"
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                                {group.monthKey}
                              </span>
                              <span className="rounded-full bg-neutral-200/70 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 tabular-nums dark:bg-neutral-800 dark:text-neutral-400">
                                {group.items.length} transaksi
                              </span>
                            </div>
                            <IconChevronDown
                              size={16}
                              aria-hidden="true"
                              className={`text-neutral-400 transition-transform duration-200 ${
                                expanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {expanded && (
                            <div className="relative border-t border-neutral-100/80 px-3 py-2.5 before:absolute before:bottom-3 before:left-[19px] before:top-3 before:w-px before:bg-neutral-200 dark:border-neutral-800/60 dark:before:bg-neutral-800">
                              <div className="space-y-3">
                                {group.items.map((item) => renderMobileItemRow(item, false))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}

                  {totalPages > 1 && (
                    <div className="overflow-hidden rounded-xl border border-neutral-200/60 dark:border-neutral-800/60">
                      <ModernPagination
                        page={page}
                        totalPages={totalPages}
                        total={totalCount}
                        limit={limit}
                        onPageChange={setPage}
                        className="border-t-0"
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              {summary.legacy_normalized_count > 0 ? (
                <p className="text-amber-700 dark:text-amber-400">
                  * {summary.legacy_normalized_count} riwayat lama otomatis disesuaikan ke harga
                  satuan (sebelumnya tersimpan sebagai subtotal).
                </p>
              ) : (
                <span />
              )}
              {summary.truncated && (
                <p className="text-neutral-500 dark:text-neutral-400">
                  Menampilkan 1.000 nota terbaru.
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
