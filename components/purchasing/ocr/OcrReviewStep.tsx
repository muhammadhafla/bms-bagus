'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  IconAlertTriangle,
  IconCheck,
  IconHighlight,
  IconPlus,
  IconTrash,
  IconRefresh,
  IconChevronLeft,
  IconChevronRight,
  IconChevronDown,
  IconEye,
  IconRestore,
  IconLayoutList,
  IconCards,
  IconSparkles,
  IconPhoto,
  IconAdjustmentsHorizontal,
} from '@tabler/icons-react';
import { formatCurrency } from '@/lib/utils';
import {
  OCR_MAX_IMAGES,
  validateOcrHighlights,
  validateOcrLineMath,
  validateOcrTotals,
  type OcrConfidence,
  type OcrItemMatchResult,
} from '@/lib/utils/ocr-invoice';
import type { DiscountMode } from '@/lib/utils/pembelian-discount';
import type { InventoryItem } from '@/types/inventory';
import { PriceInput } from '@/components/ui/PriceInput';
import DateInput from '@/components/ui/DateInput';
import SelectInput from '@/components/ui/SelectInput';
import { PercentInput } from '@/components/purchasing/PercentInput';
import { OCR_FILE_INPUT_ACCEPT } from '@/lib/utils/ocr-image';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { OcrFileSource, OcrPhotoEntry } from './OcrUploadStep';
import { DecimalQtyInput } from './DecimalQtyInput';
import { OcrImagePreview } from './OcrImagePreview';
import { OcrMobileLightbox } from './OcrMobileLightbox';

export interface OcrHeaderState {
  tanggal: string;
  applyTanggal: boolean;
  nomorNota: string;
  applyNomorNota: boolean;
  supplierId: string;
  applySupplier: boolean;
  diskonGlobalMode: DiscountMode;
  diskonGlobalValue: number;
  applyDiskonGlobal: boolean;
  totalSupplier: number;
  applyTotalSupplier: boolean;
}

export interface OcrNewItemDraft {
  nama_barang: string;
  harga_jual: number;
  barcode: string;
  kategori: string;
  id_kategori: string | null;
}

export interface OcrReviewRow {
  rowId: string;
  included: boolean;
  page_index: number;
  nama_barang: string;
  raw_text: string;
  satuan_raw: string | null;
  qty: number;
  harga_beli: number;
  is_highlighted: boolean;
  highlight_color: string | null;
  diskon_mode: DiscountMode;
  diskon_value: number;
  subtotal_nota: number | null;
  confidence: OcrConfidence;
  catatan: string | null;
  matchResult: OcrItemMatchResult;
  resolution: 'pending' | 'existing' | 'new';
  selectedInventoryId: string | null;
  wasManuallyMatched?: boolean;
  wasManuallyEdited?: boolean;
  matchedByAlias?: boolean;
  newItemDraft: OcrNewItemDraft;
}

export type OcrReviewFilterTab = 'all' | 'needs_check' | 'ready';

export type OcrValidationErrors = Record<string, { nama?: string; kategori?: string }>;

export function isRowNeedsCheck(row: OcrReviewRow): boolean {
  if (!row.included) return false;
  if (row.resolution === 'pending') return true;
  if (row.confidence === 'low') return true;
  const math = validateOcrLineMath(row);
  return math.status === 'mismatch';
}

interface OcrReviewStepProps {
  photos: OcrPhotoEntry[];
  warnings: string[];
  highlightedQtyWritten: number | null;
  highlightDiscountPerUnit: number | null;
  header: OcrHeaderState;
  onHeaderChange: (patch: Partial<OcrHeaderState>) => void;
  lockTanggal?: boolean;
  rows: OcrReviewRow[];
  onUpdateRow: (rowId: string, patch: Partial<OcrReviewRow>, isManualEdit?: boolean) => void;
  onUpdateRowNewDraft: (rowId: string, patch: Partial<OcrNewItemDraft>) => void;
  onExcludeRow: (rowId: string) => void;
  onRestoreAllExcluded: () => void;
  onApplyHighlightDiscountAll: (nominalPerUnit: number) => void;
  catalog: InventoryItem[];
  suppliers: Array<{ id: string; nama: string; kontak?: string | null }>;
  categories: Array<{ id: string; nama: string }>;
  isScanning: boolean;
  scanError: string | null;
  isProcessingImages: boolean;
  onAddFiles: (files: File[], source: OcrFileSource) => void;
  onRotatePhoto: (id: string) => void;
  onToggleContrast: (id: string) => void;
  onRescan: (targetMode?: 'default' | 'accurate') => void;
  onRescanPage?: (pageIndex: number, targetMode?: 'default' | 'accurate') => void;
  onBackToUpload: () => void;
  reviewTab: OcrReviewFilterTab;
  onReviewTabChange: (tab: OcrReviewFilterTab) => void;
  activePage: number;
  onActivePageChange: (page: number) => void;
  headerExpanded: boolean;
  onHeaderExpandedChange: (expanded: boolean) => void;
  jumpTarget: { rowId: string; seq: number } | null;
  rotatedPhotoIds?: Set<string>;
  validationErrors?: OcrValidationErrors;
  onClearValidationError?: (rowId: string, field: 'nama' | 'kategori') => void;
  onPinnedNewRowsChange?: (ids: Set<string>) => void;
  onRestoreRow?: (rowId: string) => void;
  customNote?: string;
  onCustomNoteChange?: (note: string) => void;
  rememberCustomNote?: boolean;
  onRememberCustomNoteChange?: (remember: boolean) => void;
  hasSupplierContext?: boolean;
  supplierName?: string;
  supplierAliasesCount?: number;
  mobileNavHost?: HTMLElement | null;
}

function getConfidenceLabel(confidence: OcrConfidence): string {
  if (confidence === 'high') return 'Tinggi';
  if (confidence === 'low') return 'Rendah';
  return 'Sedang';
}

function getConfidenceBadgeClass(confidence: OcrConfidence): string {
  if (confidence === 'high') {
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
  }
  if (confidence === 'low') {
    return 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
  }
  return 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
}

function computeLineSubtotal(row: OcrReviewRow): number {
  const gross = row.qty * row.harga_beli;
  if (row.diskon_value <= 0) return gross;
  if (row.diskon_mode === 'persen') {
    return Math.max(0, Math.round(gross * (1 - row.diskon_value / 100)));
  }
  return Math.max(0, Math.round(gross - row.qty * row.diskon_value));
}

export function OcrReviewStep({
  photos,
  warnings,
  highlightedQtyWritten,
  highlightDiscountPerUnit,
  header,
  onHeaderChange,
  lockTanggal = false,
  rows,
  onUpdateRow,
  onUpdateRowNewDraft,
  onExcludeRow,
  onRestoreAllExcluded,
  onApplyHighlightDiscountAll,
  catalog,
  suppliers,
  categories,
  isScanning,
  scanError,
  isProcessingImages,
  onAddFiles,
  onRotatePhoto,
  onToggleContrast,
  onRescan,
  onRescanPage,
  onBackToUpload,
  reviewTab,
  onReviewTabChange,
  activePage,
  onActivePageChange,
  headerExpanded,
  onHeaderExpandedChange,
  jumpTarget,
  rotatedPhotoIds,
  validationErrors,
  onClearValidationError,
  onPinnedNewRowsChange,
  onRestoreRow,
  customNote = '',
  onCustomNoteChange,
  rememberCustomNote = true,
  onRememberCustomNoteChange,
  hasSupplierContext = false,
  supplierName = '',
  supplierAliasesCount = 0,
  mobileNavHost = null,
}: OcrReviewStepProps) {
  const isDesktopLg = useMediaQuery('(min-width: 1024px)');
  const addFileInputRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const handledJumpSeqRef = useRef<number>(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const handleCloseLightbox = useCallback(() => setLightboxOpen(false), []);
  const [manualExpandedIds, setManualExpandedIds] = useState<Set<string>>(() => new Set());
  const [pinnedInCheckIds, setPinnedInCheckIds] = useState<Set<string>>(() => new Set());
  const [showCustomNotePanel, setShowCustomNotePanel] = useState(false);
  const [showExcludedMenu, setShowExcludedMenu] = useState(false);
  const [mobileViewMode, setMobileViewMode] = useState<'focus' | 'list' | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const [bulkHighlightOverride, setBulkHighlightOverride] = useState<{
    source: number | null;
    value: number;
  } | null>(null);

  const bulkHighlightRp =
    bulkHighlightOverride && bulkHighlightOverride.source === highlightDiscountPerUnit
      ? bulkHighlightOverride.value
      : highlightDiscountPerUnit && highlightDiscountPerUnit > 0
        ? highlightDiscountPerUnit
        : 500;

  const setBulkHighlightRp = (val: number) => {
    setBulkHighlightOverride({ source: highlightDiscountPerUnit, value: val });
  };

  const safePage = Math.min(activePage, Math.max(0, photos.length - 1));
  const currentPhoto = photos[safePage];
  const canAddMore = photos.length < OCR_MAX_IMAGES;
  const isCurrentPhotoRotated = Boolean(currentPhoto && rotatedPhotoIds?.has(currentPhoto.id));

  const includedRows = useMemo(() => rows.filter((r) => r.included), [rows]);
  const excludedRows = useMemo(() => rows.filter((r) => !r.included), [rows]);
  const excludedCount = excludedRows.length;

  const needsCheckRows = useMemo(
    () => includedRows.filter((r) => isRowNeedsCheck(r) || pinnedInCheckIds.has(r.rowId)),
    [includedRows, pinnedInCheckIds],
  );
  const readyRows = useMemo(
    () => includedRows.filter((r) => !isRowNeedsCheck(r)),
    [includedRows],
  );

  const visibleRows = useMemo(() => {
    if (reviewTab === 'needs_check') return needsCheckRows;
    if (reviewTab === 'ready') return readyRows;
    return includedRows;
  }, [reviewTab, needsCheckRows, readyRows, includedRows]);

  // Report pinned "new" rows upward so modal footer blocks premature submit
  useEffect(() => {
    if (!onPinnedNewRowsChange) return;
    const pinnedNew = new Set<string>();
    for (const row of includedRows) {
      if (row.resolution === 'new' && pinnedInCheckIds.has(row.rowId)) {
        pinnedNew.add(row.rowId);
      }
    }
    onPinnedNewRowsChange(pinnedNew);
  }, [includedRows, pinnedInCheckIds, onPinnedNewRowsChange]);

  const effectiveMobileView: 'focus' | 'list' =
    mobileViewMode ?? (needsCheckRows.length > 0 ? 'focus' : 'list');
  const isMobileFocusActive = !isDesktopLg && effectiveMobileView === 'focus';
  const safeFocusIndex =
    visibleRows.length === 0 ? 0 : Math.min(focusIndex, visibleRows.length - 1);
  const focusedRow = visibleRows[safeFocusIndex] ?? null;
  const readyProgressPct =
    includedRows.length > 0 ? Math.round((readyRows.length / includedRows.length) * 100) : 0;

  // Handle DOM scroll & focus side-effect for Smart Footer CTA jump-to-pending
  // Depends on [jumpTarget, visibleRows] to avoid stale closures after tab switches
  useEffect(() => {
    if (!jumpTarget || handledJumpSeqRef.current === jumpTarget.seq) return;
    const targetRowId = jumpTarget.rowId;
    const targetIdx = visibleRows.findIndex((r) => r.rowId === targetRowId);
    if (targetIdx < 0) return;

    handledJumpSeqRef.current = jumpTarget.seq;
    const timer = window.setTimeout(() => {
      setFocusIndex(targetIdx);
      const el = rowRefs.current.get(targetRowId);
      if (typeof el?.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      const newNameInput = document.getElementById(`ocr-new-name-${targetRowId}`);
      const newCatTrigger = document.getElementById(`ocr-new-cat-${targetRowId}`);
      const selectTrigger = document.getElementById(`ocr-select-${targetRowId}`);
      const qtyInput = document.getElementById(`ocr-qty-${targetRowId}`);
      const err = validationErrors?.[targetRowId];
      const focusTarget =
        err?.nama && newNameInput
          ? newNameInput
          : err?.kategori && newCatTrigger
            ? newCatTrigger
            : selectTrigger || newNameInput || qtyInput;
      if (focusTarget instanceof HTMLElement) {
        focusTarget.focus();
      }
    }, 30);

    return () => window.clearTimeout(timer);
  }, [jumpTarget, visibleRows, validationErrors]);

  // Desktop keyboard navigation: Alt+J / Alt+K to step rows, Alt+Enter to pick top candidate
  useEffect(() => {
    if (!isDesktopLg || visibleRows.length === 0 || isScanning) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (document.querySelector('[role="listbox"], [data-ocr-lightbox="true"]')) return;

      const key = e.key.toLowerCase();
      if (key === 'j' || key === 'k') {
        e.preventDefault();
        const activeEl = document.activeElement as HTMLElement | null;
        const currentIdx = activeEl
          ? visibleRows.findIndex((r) => {
              const card = rowRefs.current.get(r.rowId);
              return card ? card.contains(activeEl) : false;
            })
          : -1;
        const baseIdx = currentIdx >= 0 ? currentIdx : safeFocusIndex;
        const nextIdx =
          key === 'j'
            ? Math.min(visibleRows.length - 1, currentIdx < 0 ? 0 : baseIdx + 1)
            : Math.max(0, currentIdx < 0 ? 0 : baseIdx - 1);
        const target = visibleRows[nextIdx];
        if (!target) return;
        setFocusIndex(nextIdx);
        setManualExpandedIds((prev) => new Set(prev).add(target.rowId));
        if (target.page_index >= 0 && target.page_index < photos.length) {
          onActivePageChange(target.page_index);
        }
        window.setTimeout(() => {
          const card = rowRefs.current.get(target.rowId);
          if (typeof card?.scrollIntoView === 'function') {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          const selectTrigger = document.getElementById(`ocr-select-${target.rowId}`);
          const qtyInput = document.getElementById(`ocr-qty-${target.rowId}`);
          const targetInput = selectTrigger || qtyInput;
          if (targetInput instanceof HTMLElement) targetInput.focus();
        }, 20);
        return;
      }

      if (e.key === 'Enter') {
        const activeEl = document.activeElement as HTMLElement | null;
        if (!activeEl) return;
        const row = visibleRows.find((r) => {
          const card = rowRefs.current.get(r.rowId);
          return card ? card.contains(activeEl) : false;
        });
        if (!row || row.resolution !== 'pending' || row.matchResult.candidates.length === 0) return;
        e.preventDefault();
        const cand = row.matchResult.candidates[0];
        if (reviewTab === 'needs_check') {
          setPinnedInCheckIds((prev) => new Set(prev).add(row.rowId));
        }
        onUpdateRow(
          row.rowId,
          {
            selectedInventoryId: cand.item.id,
            resolution: 'existing',
            wasManuallyMatched: true,
            matchedByAlias: cand.matchReasons.some((r) => r.toLowerCase().includes('alias')),
          },
          true,
        );
        toast.success(`Dipilih: ${cand.item.nama_barang}`);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isDesktopLg,
    visibleRows,
    safeFocusIndex,
    isScanning,
    photos.length,
    reviewTab,
    onActivePageChange,
    onUpdateRow,
  ]);

  const handleNavigateFocus = (nextIdx: number) => {
    if (visibleRows.length === 0) return;
    const clamped = Math.max(0, Math.min(nextIdx, visibleRows.length - 1));
    setFocusIndex(clamped);
    const target = visibleRows[clamped];
    if (target && target.page_index >= 0 && target.page_index < photos.length) {
      onActivePageChange(target.page_index);
    }
  };

  const totalsAudit = useMemo(
    () =>
      validateOcrTotals(
        includedRows,
        header.diskonGlobalMode,
        header.diskonGlobalValue,
        header.totalSupplier > 0 ? header.totalSupplier : null,
      ),
    [includedRows, header.diskonGlobalMode, header.diskonGlobalValue, header.totalSupplier],
  );

  const highlightAudit = useMemo(
    () => validateOcrHighlights(includedRows, highlightedQtyWritten, bulkHighlightRp),
    [includedRows, highlightedQtyWritten, bulkHighlightRp],
  );

  const matchedSupplierLabel = useMemo(() => {
    if (!header.supplierId) return 'Supplier belum cocok';
    return suppliers.find((s) => s.id === header.supplierId)?.nama || 'Supplier terpilih';
  }, [header.supplierId, suppliers]);

  const catalogOptions = useMemo(
    () =>
      catalog.map((item) => ({
        value: item.id,
        label: item.nama_barang,
        sublabel: `${item.kode_barcode || 'Tanpa barcode'} · HPP ${formatCurrency(
          Number(item.harga_beli_terakhir || 0),
        )}`,
        badge: item.is_discontinued ? 'Discontinued' : undefined,
      })),
    [catalog],
  );

  const supplierOptions = useMemo(
    () =>
      suppliers.map((s) => ({
        value: s.id,
        label: s.nama + (s.kontak ? ` (${s.kontak})` : ''),
      })),
    [suppliers],
  );

  const categoryOptions = useMemo(
    () => categories.map((c) => ({ value: c.id, label: c.nama })),
    [categories],
  );

  const clearPins = () => {
    setPinnedInCheckIds(new Set());
  };

  const handleTabChange = (nextTab: OcrReviewFilterTab) => {
    setFocusIndex(0);
    clearPins();
    setShowExcludedMenu(false);
    onReviewTabChange(nextTab);
  };

  const handleTabListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const order: OcrReviewFilterTab[] = ['all', 'needs_check', 'ready'];
    const idx = order.indexOf(reviewTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleTabChange(order[(idx + 1) % order.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleTabChange(order[(idx - 1 + order.length) % order.length]);
    }
  };

  const handleToggleExpand = (rowId: string, pageIndex: number) => {
    if (pageIndex >= 0 && pageIndex < photos.length) {
      onActivePageChange(pageIndex);
    }
    setPinnedInCheckIds((prev) => {
      if (!prev.has(rowId)) return prev;
      const next = new Set(prev);
      next.delete(rowId);
      return next;
    });
    setManualExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  };

  const handleResolveCatalogMatch = (
    row: OcrReviewRow,
    inventoryId: string | null,
    itemLabel: string,
    matchedByAlias: boolean,
  ) => {
    const nextResolution = inventoryId ? 'existing' : 'pending';
    const prevSnapshot = {
      selectedInventoryId: row.selectedInventoryId,
      resolution: row.resolution,
      wasManuallyMatched: row.wasManuallyMatched,
      matchedByAlias: row.matchedByAlias,
    };

    if (inventoryId && reviewTab === 'needs_check' && isMobileFocusActive) {
      // Auto-advance immediately on mobile 1-per-1 (even for low-confidence rows!) with Undo toast
      const staysInTab = isRowNeedsCheck({
        ...row,
        resolution: nextResolution,
        selectedInventoryId: inventoryId,
      });
      if (staysInTab && safeFocusIndex < visibleRows.length - 1) {
        handleNavigateFocus(safeFocusIndex + 1);
      }
      onUpdateRow(
        row.rowId,
        {
          selectedInventoryId: inventoryId,
          resolution: nextResolution,
          wasManuallyMatched: true,
          matchedByAlias,
        },
        true,
      );
      toast(`Cocok: ${itemLabel}`, {
        action: {
          label: 'Urungkan',
          onClick: () => {
            onUpdateRow(row.rowId, prevSnapshot, true);
            setFocusIndex(safeFocusIndex);
          },
        },
      });
      return;
    }

    // Desktop / List mode: pin briefly inside "Perlu Dicek" so user can verify qty/price
    if (inventoryId && reviewTab === 'needs_check') {
      setPinnedInCheckIds((prev) => new Set(prev).add(row.rowId));
    }

    onUpdateRow(
      row.rowId,
      {
        selectedInventoryId: inventoryId,
        resolution: nextResolution,
        wasManuallyMatched: Boolean(inventoryId),
        matchedByAlias,
      },
      true,
    );
  };

  const handleAddInputFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length > 0) {
      onAddFiles(files, 'picker');
    }
  };

  const handleOpenPhotoForRow = (pageIndex: number) => {
    if (pageIndex >= 0 && pageIndex < photos.length) {
      onActivePageChange(pageIndex);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setLightboxOpen(true);
    }
  };

  return (
    <div className="animate-fade-in">
      <input
        ref={addFileInputRef}
        type="file"
        accept={OCR_FILE_INPUT_ACCEPT}
        multiple
        className="hidden"
        aria-label="Tambah halaman foto nota"
        onChange={handleAddInputFiles}
      />

      {/* Mobile Sticky Thumbnail Strip (< lg) — 2 thin rows so thumbnails never get crushed */}
      <div className="sticky top-0 z-20 -mx-3 -mt-3 mb-3 flex flex-col border-b border-neutral-200 bg-white/95 backdrop-blur-sm sm:-mx-5 sm:-mt-5 lg:hidden dark:border-neutral-800 dark:bg-neutral-900/95">
        <div className="flex items-center gap-2 px-3 py-2 sm:px-5">
          <div className="flex flex-1 items-center gap-2 overflow-x-auto py-0.5">
            {photos.map((photo, idx) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => {
                  onActivePageChange(idx);
                  setLightboxOpen(true);
                }}
                aria-label={`Perbesar foto halaman ${idx + 1}`}
                className={`relative h-12 w-9 shrink-0 overflow-hidden rounded-lg border bg-neutral-100 transition-all dark:bg-neutral-800 ${
                  idx === safePage
                    ? 'border-brand-500 ring-2 ring-brand-500/40'
                    : 'border-neutral-300 dark:border-neutral-700'
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.prepared.dataUrl}
                  alt={`Thumbnail halaman ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
                <span className="absolute right-0 bottom-0 left-0 bg-neutral-900/75 text-center text-[9px] font-bold text-white">
                  {idx + 1}
                </span>
              </button>
            ))}

            {canAddMore && (
              <button
                type="button"
                disabled={isScanning || isProcessingImages}
                onClick={() => addFileInputRef.current?.click()}
                aria-label="Tambah halaman nota"
                className="flex h-12 w-10 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-neutral-50 text-neutral-600 transition-colors hover:border-brand-400 hover:text-brand-600 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800/50 dark:text-neutral-300"
              >
                <IconPlus size={16} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            disabled={!currentPhoto}
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 text-[11px] font-semibold text-neutral-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
          >
            <IconEye size={15} />
            Perbesar
          </button>
        </div>

        {rows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-neutral-100 px-3 py-1.5 sm:px-5 dark:border-neutral-800/80">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isScanning}
                onClick={onBackToUpload}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
              >
                <IconPhoto size={13} />
                Kelola Foto
              </button>
              {onCustomNoteChange && (
                <button
                  type="button"
                  aria-expanded={showCustomNotePanel}
                  onClick={() => setShowCustomNotePanel((v) => !v)}
                  className={`inline-flex min-h-10 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                    customNote.trim()
                      ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-700 dark:bg-brand-950/50 dark:text-brand-300'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
                  }`}
                >
                  <IconAdjustmentsHorizontal size={13} />
                  Aturan
                </button>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={isScanning}
                onClick={() =>
                  photos.length > 1 && onRescanPage
                    ? onRescanPage(safePage, 'accurate')
                    : onRescan('accurate')
                }
                className="btn-press inline-flex min-h-10 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
              >
                {isScanning ? (
                  <IconRefresh size={13} className="animate-spin" />
                ) : (
                  <IconSparkles size={13} />
                )}
                {photos.length > 1 ? `Scan Teliti Hal. ${safePage + 1}` : 'Scan Teliti'}
              </button>
              {photos.length > 1 && (
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => onRescan()}
                  className="inline-flex min-h-10 items-center rounded-lg px-2.5 text-[11px] font-medium text-neutral-600 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  Scan Semua
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Split-View Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Desktop Left Panel: Extracted OcrImagePreview */}
        <OcrImagePreview
          photos={photos}
          safePage={safePage}
          currentPhoto={currentPhoto}
          warnings={warnings}
          canAddMore={canAddMore}
          isScanning={isScanning}
          isProcessingImages={isProcessingImages}
          isRotated={isCurrentPhotoRotated}
          onActivePageChange={onActivePageChange}
          onRotatePhoto={onRotatePhoto}
          onToggleContrast={onToggleContrast}
          onRescanPage={onRescanPage ? (p) => onRescanPage(p) : undefined}
          onRescan={() => onRescan()}
          onAddPageClick={() => addFileInputRef.current?.click()}
        />

        {/* Right Panel: Skeleton | Error Retry | Compact Review */}
        <div className="space-y-3 lg:col-span-7 xl:col-span-8">
          {isScanning && rows.length === 0 ? (
            <div className="space-y-3" aria-live="polite">
              <div className="flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/70 px-3.5 py-2.5 text-xs font-semibold text-brand-700 dark:border-brand-900/60 dark:bg-brand-950/40 dark:text-brand-300">
                <IconRefresh size={16} className="animate-spin shrink-0" />
                <span>Membaca {photos.length} halaman nota dengan AI...</span>
              </div>
              <div className="h-12 animate-pulse rounded-xl bg-neutral-200/70 dark:bg-neutral-800" />
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-14 animate-pulse rounded-xl bg-neutral-200/60 dark:bg-neutral-800/80"
                  />
                ))}
              </div>
            </div>
          ) : !isScanning && rows.length === 0 && scanError ? (
            <div
              role="alert"
              className="space-y-3 rounded-2xl border border-dashed border-rose-300 bg-rose-50/40 p-5 text-center dark:border-rose-900/60 dark:bg-rose-950/20"
            >
              <p className="text-sm font-bold text-rose-700 dark:text-rose-300">
                Scan belum berhasil
              </p>
              <p className="mx-auto max-w-md text-xs text-neutral-600 dark:text-neutral-300">
                {scanError}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onRescan('default')}
                  className="btn-press inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <IconRefresh size={15} />
                  Coba Lagi
                </button>
                <button
                  type="button"
                  onClick={() => onRescan('accurate')}
                  className="btn-press inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                >
                  <IconSparkles size={15} />
                  Scan Ulang (Teliti)
                </button>
                <button
                  type="button"
                  onClick={onBackToUpload}
                  className="btn-press inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                >
                  Ubah Foto
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Sticky Rescan / Append Loading Banner (visible on BOTH mobile & desktop) */}
              {isScanning && rows.length > 0 && (
                <div
                  role="status"
                  aria-live="polite"
                  className="sticky top-0 z-20 flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50/95 px-3.5 py-2 text-xs font-semibold text-brand-700 shadow-sm backdrop-blur-sm dark:border-brand-900/60 dark:bg-brand-950/90 dark:text-brand-300"
                >
                  <IconRefresh size={15} className="shrink-0 animate-spin" />
                  <span>Memperbarui hasil scan halaman dengan AI...</span>
                </div>
              )}

              {/* Desktop Review Utility Bar: Kelola Foto & Aturan Khusus */}
              <div className="hidden flex-wrap items-center justify-between gap-2 lg:flex">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={onBackToUpload}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 text-[11px] font-semibold text-neutral-700 transition-colors hover:border-brand-300 hover:text-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                  >
                    <IconPhoto size={14} />
                    Kelola Foto
                  </button>
                  {onCustomNoteChange && (
                    <button
                      type="button"
                      aria-expanded={showCustomNotePanel}
                      onClick={() => setShowCustomNotePanel((v) => !v)}
                      className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                        customNote.trim()
                          ? 'border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-700 dark:bg-brand-950/50 dark:text-brand-300'
                          : 'border-neutral-200 bg-white text-neutral-700 hover:border-brand-300 hover:text-brand-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200'
                      }`}
                    >
                      <IconAdjustmentsHorizontal size={14} />
                      Aturan Khusus
                      {customNote.trim() ? ' (Aktif)' : ''}
                    </button>
                  )}
                </div>
                {supplierAliasesCount > 0 && (
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    {supplierAliasesCount} alias supplier aktif
                  </span>
                )}
              </div>

              {/* Inline Aturan Khusus Popover Panel */}
              {showCustomNotePanel && onCustomNoteChange && (
                <div className="space-y-2 rounded-xl border border-brand-200 bg-brand-50/40 p-3 dark:border-brand-900/60 dark:bg-brand-950/25">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="ocr-review-custom-note"
                      className="text-[11px] font-bold tracking-wide text-brand-900 uppercase dark:text-brand-200"
                    >
                      Aturan Khusus Nota
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowCustomNotePanel(false)}
                      className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-800 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:hover:bg-neutral-800"
                    >
                      Tutup
                    </button>
                  </div>
                  <textarea
                    id="ocr-review-custom-note"
                    rows={2}
                    maxLength={500}
                    value={customNote}
                    onChange={(e) => onCustomNoteChange(e.target.value)}
                    placeholder="Contoh: Qty stabilo hijau = diskon Rp 500/pcs"
                    className="w-full resize-none rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:outline-none sm:text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {hasSupplierContext && onRememberCustomNoteChange ? (
                      <label
                        htmlFor="ocr-review-remember-note"
                        className="flex cursor-pointer items-center gap-1.5 text-[11px] text-neutral-600 dark:text-neutral-400"
                      >
                        <input
                          id="ocr-review-remember-note"
                          type="checkbox"
                          checked={rememberCustomNote}
                          onChange={(e) => onRememberCustomNoteChange(e.target.checked)}
                          className="h-3.5 w-3.5 rounded accent-brand-600"
                        />
                        <span>Ingat untuk {supplierName || 'supplier ini'}</span>
                      </label>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => {
                        setShowCustomNotePanel(false);
                        onRescan();
                      }}
                      className="btn-press inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand-600 px-3 text-[11px] font-semibold text-white hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-50"
                    >
                      <IconRefresh size={13} />
                      Terapkan &amp; Scan Ulang
                    </button>
                  </div>
                </div>
              )}

              {/* 1-Line Collapsible Header Summary */}
              <div className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50/70 dark:border-neutral-800 dark:bg-neutral-800/30">
                <button
                  type="button"
                  onClick={() => onHeaderExpandedChange(!headerExpanded)}
                  aria-expanded={headerExpanded}
                  className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-neutral-100/70 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-inset focus-visible:outline-none dark:hover:bg-neutral-800/60"
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                    <span
                      className={`truncate font-bold ${
                        header.supplierId
                          ? 'text-neutral-900 dark:text-white'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {matchedSupplierLabel}
                    </span>
                    {header.nomorNota && (
                      <span className="text-neutral-500 dark:text-neutral-400">
                        · {header.nomorNota}
                      </span>
                    )}
                    {header.tanggal && (
                      <span className="text-neutral-500 dark:text-neutral-400">
                        · {header.tanggal}
                      </span>
                    )}
                    <span className="font-bold tabular-nums text-brand-700 dark:text-brand-400">
                      · {formatCurrency(totalsAudit.totalSistem)}
                    </span>
                    {totalsAudit.isMatch === true && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <IconCheck size={11} /> Cocok
                      </span>
                    )}
                    {totalsAudit.isMatch === false && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                        <IconAlertTriangle size={11} /> Selisih {formatCurrency(totalsAudit.selisih)}
                      </span>
                    )}
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                    Ubah Header
                    <IconChevronDown
                      size={14}
                      className={`transition-transform duration-150 ${
                        headerExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {headerExpanded && (
                  <div className="space-y-3 border-t border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label
                          htmlFor="ocr-header-apply-tanggal"
                          className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                            lockTanggal
                              ? 'cursor-not-allowed text-neutral-400 dark:text-neutral-500'
                              : 'text-neutral-600 dark:text-neutral-300'
                          }`}
                        >
                          <input
                            id="ocr-header-apply-tanggal"
                            type="checkbox"
                            disabled={lockTanggal}
                            checked={lockTanggal ? false : header.applyTanggal}
                            onChange={(e) => {
                              if (lockTanggal) return;
                              onHeaderChange({ applyTanggal: e.target.checked });
                            }}
                            className="h-3.5 w-3.5 rounded accent-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
                          />
                          Timpa Tanggal
                          {lockTanggal && (
                            <span className="font-normal text-neutral-400 dark:text-neutral-500">
                              (Terkunci saat revisi)
                            </span>
                          )}
                        </label>
                        <label htmlFor="ocr-header-tanggal" className="sr-only">
                          Tanggal Nota
                        </label>
                        <DateInput
                          id="ocr-header-tanggal"
                          value={header.tanggal}
                          disabled={lockTanggal}
                          onChange={(val) => {
                            if (lockTanggal) return;
                            onHeaderChange({
                              tanggal: val,
                              ...(val ? { applyTanggal: true } : {}),
                            });
                          }}
                          inputSize="sm"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                          <input
                            id="ocr-header-apply-nomor"
                            type="checkbox"
                            checked={header.applyNomorNota}
                            onChange={(e) => onHeaderChange({ applyNomorNota: e.target.checked })}
                            className="h-3.5 w-3.5 rounded accent-brand-600"
                          />
                          <label htmlFor="ocr-header-nomor">Timpa No. Nota</label>
                        </div>
                        <input
                          id="ocr-header-nomor"
                          type="text"
                          value={header.nomorNota}
                          onChange={(e) =>
                            onHeaderChange({
                              nomorNota: e.target.value,
                              ...(e.target.value.trim() ? { applyNomorNota: true } : {}),
                            })
                          }
                          placeholder="Nomor nota..."
                          className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-base text-neutral-900 focus:border-brand-500 focus:outline-none sm:text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="ocr-header-apply-supplier"
                          className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300"
                        >
                          <input
                            id="ocr-header-apply-supplier"
                            type="checkbox"
                            checked={header.applySupplier}
                            onChange={(e) => onHeaderChange({ applySupplier: e.target.checked })}
                            className="h-3.5 w-3.5 rounded accent-brand-600"
                          />
                          Timpa Supplier
                        </label>
                        <SelectInput
                          ariaLabel="Pilih supplier nota"
                          value={header.supplierId}
                          onChange={(val) =>
                            onHeaderChange({
                              supplierId: val,
                              applySupplier: Boolean(val),
                            })
                          }
                          options={supplierOptions}
                          placeholder="-- Pilih Supplier --"
                          inputSize="sm"
                          searchable
                          clearable
                          usePortal
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                          <input
                            id="ocr-header-apply-total"
                            type="checkbox"
                            checked={header.applyTotalSupplier}
                            onChange={(e) =>
                              onHeaderChange({ applyTotalSupplier: e.target.checked })
                            }
                            className="h-3.5 w-3.5 rounded accent-brand-600"
                          />
                          <label htmlFor="ocr-header-total">Timpa Total Tagihan Nota</label>
                        </div>
                        <PriceInput
                          id="ocr-header-total"
                          inputSize="sm"
                          value={header.totalSupplier}
                          onChange={(val) =>
                            onHeaderChange({
                              totalSupplier: val,
                              ...(val > 0 ? { applyTotalSupplier: true } : {}),
                            })
                          }
                          className="bg-white dark:bg-neutral-950"
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                          <input
                            id="ocr-header-apply-diskon"
                            type="checkbox"
                            checked={header.applyDiskonGlobal}
                            onChange={(e) =>
                              onHeaderChange({ applyDiskonGlobal: e.target.checked })
                            }
                            className="h-3.5 w-3.5 rounded accent-brand-600"
                          />
                          <label htmlFor="ocr-header-diskon">Timpa Diskon Global Nota</label>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-neutral-300 dark:border-neutral-700">
                            <button
                              type="button"
                              aria-pressed={header.diskonGlobalMode === 'rp'}
                              aria-label="Diskon global dalam rupiah"
                              onClick={() => onHeaderChange({ diskonGlobalMode: 'rp' })}
                              className={`min-h-8 px-2.5 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-inset focus-visible:outline-none ${
                                header.diskonGlobalMode === 'rp'
                                  ? 'bg-brand-600 text-white'
                                  : 'bg-white text-neutral-600 dark:bg-neutral-950 dark:text-neutral-300'
                              }`}
                            >
                              Rp
                            </button>
                            <button
                              type="button"
                              aria-pressed={header.diskonGlobalMode === 'persen'}
                              aria-label="Diskon global dalam persen"
                              onClick={() => onHeaderChange({ diskonGlobalMode: 'persen' })}
                              className={`min-h-8 px-2.5 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-inset focus-visible:outline-none ${
                                header.diskonGlobalMode === 'persen'
                                  ? 'bg-brand-600 text-white'
                                  : 'bg-white text-neutral-600 dark:bg-neutral-950 dark:text-neutral-300'
                              }`}
                            >
                              %
                            </button>
                          </div>
                          <div className="flex-1">
                            {header.diskonGlobalMode === 'persen' ? (
                              <PercentInput
                                id="ocr-header-diskon"
                                value={header.diskonGlobalValue}
                                onChange={(val) =>
                                  onHeaderChange({
                                    diskonGlobalValue: val,
                                    ...(val > 0 ? { applyDiskonGlobal: true } : {}),
                                  })
                                }
                              />
                            ) : (
                              <PriceInput
                                id="ocr-header-diskon"
                                inputSize="sm"
                                value={header.diskonGlobalValue}
                                onChange={(val) =>
                                  onHeaderChange({
                                    diskonGlobalValue: val,
                                    ...(val > 0 ? { applyDiskonGlobal: true } : {}),
                                  })
                                }
                                className="bg-white dark:bg-neutral-950"
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Mini Audit Breakdown inside expanded header */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-neutral-100 pt-2 text-[11px] tabular-nums text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                      <span>
                        Bruto: <strong>{formatCurrency(totalsAudit.subtotalBruto)}</strong>
                      </span>
                      <span>
                        Diskon Item:{' '}
                        <strong className="text-emerald-600 dark:text-emerald-400">
                          -{formatCurrency(totalsAudit.totalDiskonItem)}
                        </strong>
                      </span>
                      <span>
                        Diskon Global:{' '}
                        <strong className="text-emerald-600 dark:text-emerald-400">
                          -{formatCurrency(totalsAudit.diskonGlobalNominal)}
                        </strong>
                      </span>
                      <span>
                        Total Nota:{' '}
                        <strong>
                          {totalsAudit.totalNota != null
                            ? formatCurrency(totalsAudit.totalNota)
                            : '-'}
                        </strong>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile AI Warnings */}
              {warnings.length > 0 && (
                <div className="space-y-0.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900 lg:hidden dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                  <p className="font-bold">Catatan AI:</p>
                  <ul className="list-disc pl-4">
                    {warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Compact Highlight (Stabilo) Audit Bar */}
              {(highlightAudit.highlightedCount > 0 || highlightedQtyWritten != null) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
                    <IconHighlight size={14} className="text-emerald-600 dark:text-emerald-400" />
                    <span>
                      Stabilo: {highlightAudit.computedHighlightedQty}
                      {highlightedQtyWritten != null ? `/${highlightedQtyWritten}` : ''} qty
                    </span>
                    {highlightAudit.isQtyMatch === false && (
                      <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                        Cek Qty
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-32 sm:w-28">
                      <PriceInput
                        inputSize="sm"
                        ariaLabel="Nominal diskon per unit untuk item stabilo"
                        value={bulkHighlightRp}
                        onChange={setBulkHighlightRp}
                        prefix="Rp"
                        className="border-emerald-300 bg-white dark:border-emerald-700 dark:bg-neutral-900"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={highlightAudit.highlightedCount === 0 || bulkHighlightRp <= 0}
                      onClick={() => onApplyHighlightDiscountAll(bulkHighlightRp)}
                      className="btn-press min-h-10 rounded-lg bg-emerald-600 px-3 text-xs font-semibold whitespace-nowrap text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none disabled:opacity-50 sm:min-h-8 sm:px-2.5 sm:text-[11px]"
                    >
                      Terapkan
                    </button>
                  </div>
                </div>
              )}

              {/* Filter Tabs + Mobile 1-per-1 / Daftar Toggle + Excluded restore chip */}
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div
                  role="tablist"
                  aria-label="Filter daftar barang OCR"
                  onKeyDown={handleTabListKeyDown}
                  className="grid w-full grid-cols-3 rounded-xl border border-neutral-200 bg-neutral-100/80 p-0.5 text-xs sm:inline-flex sm:w-auto dark:border-neutral-800 dark:bg-neutral-800/60"
                >
                  <button
                    type="button"
                    role="tab"
                    tabIndex={reviewTab === 'all' ? 0 : -1}
                    aria-selected={reviewTab === 'all'}
                    onClick={() => handleTabChange('all')}
                    className={`min-h-10 rounded-lg px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:min-h-8 sm:px-2.5 sm:text-xs ${
                      reviewTab === 'all'
                        ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-white'
                        : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    Semua ({includedRows.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    tabIndex={reviewTab === 'needs_check' ? 0 : -1}
                    aria-selected={reviewTab === 'needs_check'}
                    onClick={() => handleTabChange('needs_check')}
                    className={`inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:min-h-8 sm:px-2.5 sm:text-xs ${
                      reviewTab === 'needs_check'
                        ? 'bg-white text-amber-700 shadow-sm dark:bg-neutral-900 dark:text-amber-300'
                        : needsCheckRows.length > 0
                          ? 'text-amber-700 hover:text-amber-800 dark:text-amber-400'
                          : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400'
                    }`}
                  >
                    Perlu Dicek ({needsCheckRows.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    tabIndex={reviewTab === 'ready' ? 0 : -1}
                    aria-selected={reviewTab === 'ready'}
                    onClick={() => handleTabChange('ready')}
                    className={`min-h-10 rounded-lg px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:min-h-8 sm:px-2.5 sm:text-xs ${
                      reviewTab === 'ready'
                        ? 'bg-white text-emerald-700 shadow-sm dark:bg-neutral-900 dark:text-emerald-300'
                        : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    Siap ({readyRows.length})
                  </button>
                </div>

                <div className="relative flex items-center justify-between gap-2 sm:justify-end">
                  {/* Mobile View Mode Toggle: 1-per-1 vs Daftar */}
                  {rows.length > 0 && (
                    <div
                      role="group"
                      aria-label="Mode tampilan review mobile"
                      className="inline-flex rounded-xl border border-neutral-200 bg-neutral-100/80 p-0.5 text-[11px] lg:hidden dark:border-neutral-800 dark:bg-neutral-800/60"
                    >
                      <button
                        type="button"
                        aria-pressed={effectiveMobileView === 'focus'}
                        onClick={() => setMobileViewMode('focus')}
                        className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                          effectiveMobileView === 'focus'
                            ? 'bg-white text-brand-700 shadow-sm dark:bg-neutral-900 dark:text-brand-300'
                            : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400'
                        }`}
                      >
                        <IconCards size={14} />
                        1-per-1
                      </button>
                      <button
                        type="button"
                        aria-pressed={effectiveMobileView === 'list'}
                        onClick={() => setMobileViewMode('list')}
                        className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                          effectiveMobileView === 'list'
                            ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-white'
                            : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400'
                        }`}
                      >
                        <IconLayoutList size={14} />
                        Daftar
                      </button>
                    </div>
                  )}

                  {excludedCount > 0 && (
                    <div className="relative">
                      <button
                        type="button"
                        aria-expanded={showExcludedMenu}
                        onClick={() => {
                          if (excludedCount === 1 || !onRestoreRow) {
                            onRestoreAllExcluded();
                          } else {
                            setShowExcludedMenu((v) => !v);
                          }
                        }}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-neutral-100 px-2.5 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-200 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:min-h-8 dark:bg-neutral-800 dark:text-neutral-200"
                      >
                        <IconRestore size={13} />
                        Pulihkan {excludedCount}
                      </button>
                      {showExcludedMenu && excludedCount > 1 && onRestoreRow && (
                        <div className="absolute right-0 z-30 mt-1.5 w-64 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
                          <div className="max-h-48 space-y-0.5 overflow-y-auto">
                            {excludedRows.map((er) => (
                              <button
                                key={er.rowId}
                                type="button"
                                onClick={() => {
                                  onRestoreRow(er.rowId);
                                  if (excludedRows.length <= 2) setShowExcludedMenu(false);
                                }}
                                className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-neutral-700 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-200 dark:hover:bg-neutral-800"
                              >
                                <span className="truncate font-medium">{er.nama_barang}</span>
                                <span className="shrink-0 font-semibold text-brand-600 dark:text-brand-400">
                                  Pulihkan
                                </span>
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setShowExcludedMenu(false);
                              onRestoreAllExcluded();
                            }}
                            className="mt-1 flex w-full items-center justify-center rounded-lg border-t border-neutral-100 pt-1.5 pb-0.5 text-[11px] font-bold text-brand-700 hover:bg-brand-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:border-neutral-800 dark:text-brand-400"
                          >
                            Pulihkan Semua ({excludedCount})
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Hybrid Compact Rows */}
              {rows.length === 0 ? (
                <div className="space-y-2 rounded-2xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500 dark:border-neutral-700">
                  <p>Tidak ada baris barang yang terdeteksi.</p>
                  <button
                    type="button"
                    onClick={() => onRescan('accurate')}
                    className="btn-press inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                  >
                    <IconSparkles size={14} />
                    Scan Ulang (Mode Teliti)
                  </button>
                </div>
              ) : visibleRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-neutral-200 p-5 text-center text-xs text-neutral-500 dark:border-neutral-700">
                  {reviewTab === 'needs_check'
                    ? 'Semua baris sudah siap dimasukkan ke keranjang.'
                    : 'Tidak ada baris di filter ini.'}
                </div>
              ) : (
                <div
                  className={`space-y-2 transition-opacity ${
                    isScanning && rows.length > 0 ? 'pointer-events-none opacity-65' : ''
                  }`}
                >
                  {visibleRows.map((row, visibleIdx) => {
                    const originalIndex = rows.findIndex((r) => r.rowId === row.rowId);
                    const math = validateOcrLineMath(row);
                    const needsCheck = isRowNeedsCheck(row);
                    const isPinned = pinnedInCheckIds.has(row.rowId);
                    const isFocusedMobileCard =
                      effectiveMobileView === 'focus' && visibleIdx === safeFocusIndex;
                    const isExpanded =
                      needsCheck ||
                      isPinned ||
                      manualExpandedIds.has(row.rowId) ||
                      jumpTarget?.rowId === row.rowId ||
                      isFocusedMobileCard;
                    const isPending = row.included && row.resolution === 'pending';
                    const lineSubtotal = computeLineSubtotal(row);
                    const rowError = validationErrors?.[row.rowId];
                    const matchedCatalogItem = row.selectedInventoryId
                      ? catalog.find((c) => c.id === row.selectedInventoryId)
                      : null;

                    const mobileVisibilityClass =
                      effectiveMobileView === 'focus'
                        ? isFocusedMobileCard
                          ? 'block'
                          : 'hidden lg:block'
                        : 'block';

                    if (!isExpanded) {
                      /* Compact 1-line row (desktop) / 2 tight sub-lines (mobile) */
                      return (
                        <div
                          key={row.rowId}
                          ref={(el) => {
                            if (el) rowRefs.current.set(row.rowId, el);
                            else rowRefs.current.delete(row.rowId);
                          }}
                          className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors ${
                            effectiveMobileView === 'focus' ? 'hidden lg:flex' : 'flex'
                          } border-neutral-200 bg-white hover:border-brand-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-brand-700`}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleExpand(row.rowId, row.page_index)}
                            className="grid min-w-0 flex-1 grid-cols-1 gap-0.5 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:grid-cols-12 sm:items-center sm:gap-2"
                          >
                            <div className="flex min-w-0 items-center gap-1.5 sm:col-span-6">
                              <span className="text-[11px] font-bold text-neutral-400">
                                #{originalIndex + 1}
                              </span>
                              <span className="truncate text-xs font-semibold text-neutral-900 dark:text-white">
                                {row.resolution === 'new'
                                  ? row.newItemDraft.nama_barang
                                  : matchedCatalogItem?.nama_barang || row.nama_barang}
                              </span>
                              {row.is_highlighted && (
                                <span
                                  role="img"
                                  aria-label="Bertanda stabilo"
                                  title="Bertanda stabilo"
                                  className="shrink-0"
                                >
                                  <IconHighlight
                                    size={13}
                                    className="text-emerald-600 dark:text-emerald-400"
                                  />
                                </span>
                              )}
                              {row.resolution === 'new' ? (
                                <span className="shrink-0 rounded bg-brand-100 px-1 py-0.5 text-[9px] font-bold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                                  Baru
                                </span>
                              ) : row.matchedByAlias ? (
                                <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  Alias
                                </span>
                              ) : (
                                <span className="shrink-0 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  <IconCheck size={10} className="inline" />
                                  <span className="sr-only">Cocok dengan katalog</span>
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-neutral-600 sm:col-span-6 sm:justify-end dark:text-neutral-300">
                              <span className="truncate">
                                {row.qty} × {formatCurrency(row.harga_beli)}
                                {row.diskon_value > 0
                                  ? ` · Disc ${
                                      row.diskon_mode === 'persen'
                                        ? `${row.diskon_value}%`
                                        : formatCurrency(row.diskon_value)
                                    }`
                                  : ''}
                              </span>
                              <span className="shrink-0 font-bold text-neutral-900 dark:text-white">
                                {formatCurrency(lineSubtotal)}
                              </span>
                            </div>
                          </button>

                          <button
                            type="button"
                            title="Lewati dari daftar"
                            aria-label={`Lewati baris ${originalIndex + 1}`}
                            onClick={() => onExcludeRow(row.rowId)}
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-500 focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:outline-none sm:h-8 sm:w-8 dark:hover:bg-rose-950/40"
                          >
                            <IconTrash size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleExpand(row.rowId, row.page_index)}
                            aria-label={`Ubah baris ${originalIndex + 1}`}
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:h-8 sm:w-8 dark:hover:bg-neutral-800"
                          >
                            <IconChevronDown size={15} />
                          </button>
                        </div>
                      );
                    }

                    /* Expanded Row (needs check, user opened, or active 1-per-1 card on mobile) */
                    return (
                      <div
                        key={row.rowId}
                        ref={(el) => {
                          if (el) rowRefs.current.set(row.rowId, el);
                          else rowRefs.current.delete(row.rowId);
                        }}
                        onFocusCapture={() => {
                          if (row.page_index >= 0 && row.page_index < photos.length) {
                            onActivePageChange(row.page_index);
                          }
                        }}
                        className={`${mobileVisibilityClass} space-y-2.5 rounded-2xl border p-3 transition-colors ${
                          !row.included
                            ? 'border-neutral-200 bg-neutral-100/60 opacity-60 dark:border-neutral-800 dark:bg-neutral-900/40'
                            : isPending
                              ? 'border-amber-300 bg-amber-50/30 dark:border-amber-700/70 dark:bg-amber-950/15'
                              : 'border-brand-200 bg-white dark:border-brand-900/60 dark:bg-neutral-900'
                        }`}
                      >
                        {/* Dual Progress & Receipt Position Indicator (Mobile 1-per-1 mode only) */}
                        {isFocusedMobileCard && (
                          <div className="space-y-1.5 border-b border-neutral-200/80 pb-2.5 lg:hidden dark:border-neutral-800">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-bold text-neutral-800 dark:text-neutral-100">
                                Baris #{originalIndex + 1} dari {rows.length} di nota
                                {photos.length > 1 ? ` · Hal. ${row.page_index + 1}` : ''}
                              </span>
                              <span className="shrink-0 font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                {readyRows.length}/{includedRows.length} siap
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                                style={{ width: `${readyProgressPct}%` }}
                              />
                            </div>
                            {reviewTab !== 'all' && (
                              <p className="text-[11px] font-medium text-neutral-500 tabular-nums dark:text-neutral-400">
                                {reviewTab === 'needs_check' ? 'Perlu dicek' : 'Siap'}{' '}
                                {safeFocusIndex + 1} dari {visibleRows.length}
                              </p>
                            )}
                          </div>
                        )}
                        {/* Row header */}
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-neutral-500">
                                  #{originalIndex + 1}
                                </span>
                                <span className="truncate text-sm font-bold text-neutral-900 dark:text-white">
                                  {row.nama_barang}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${getConfidenceBadgeClass(row.confidence)}`}
                                >
                                  {getConfidenceLabel(row.confidence)}
                                </span>
                                {row.satuan_raw && (
                                  <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                                    {row.satuan_raw}
                                  </span>
                                )}
                                {photos.length > 1 && (
                                  <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                                    Hal. {row.page_index + 1}
                                  </span>
                                )}
                                {isPending && (
                                  <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                    Perlu Dicocokkan
                                  </span>
                                )}
                                {row.matchedByAlias && row.resolution === 'existing' && (
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                    Alias supplier
                                  </span>
                                )}
                              </div>
                              {row.raw_text && (
                                <p className="mt-0.5 text-[11px] text-neutral-500 italic dark:text-neutral-400">
                                  Nota: &quot;{row.raw_text}&quot;
                                </p>
                              )}
                              {row.catatan && (
                                <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                                  {row.catatan}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="Lihat di foto nota"
                              aria-label={`Lihat foto baris ${originalIndex + 1}`}
                              onClick={() => handleOpenPhotoForRow(row.page_index)}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-brand-600 lg:hidden dark:hover:bg-neutral-800"
                            >
                              <IconEye size={16} />
                            </button>
                            <button
                              type="button"
                              title="Tandai stabilo / diskon"
                              aria-pressed={row.is_highlighted}
                              aria-label={`Toggle tanda stabilo baris ${originalIndex + 1}`}
                              onClick={() =>
                                onUpdateRow(
                                  row.rowId,
                                  { is_highlighted: !row.is_highlighted },
                                  true,
                                )
                              }
                              className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors sm:min-h-8 ${
                                row.is_highlighted
                                  ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-neutral-100 text-neutral-500 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-400'
                              }`}
                            >
                              <IconHighlight size={14} />
                              <span className="hidden sm:inline">Stabilo</span>
                            </button>
                            <button
                              type="button"
                              title="Lewati dari daftar"
                              aria-label={`Lewati baris ${originalIndex + 1}`}
                              onClick={() => onExcludeRow(row.rowId)}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-500 sm:h-8 sm:w-8 dark:hover:bg-rose-950/40"
                            >
                              <IconTrash size={15} />
                            </button>
                            {!needsCheck && (
                              <button
                                type="button"
                                title={isPinned ? 'Selesai meninjau baris' : 'Ringkas baris'}
                                aria-label={`Ringkas baris ${originalIndex + 1}`}
                                onClick={() => handleToggleExpand(row.rowId, row.page_index)}
                                className={`inline-flex h-9 items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-semibold focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                                  isPinned
                                    ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'w-9 px-0 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800'
                                }`}
                              >
                                {isPinned ? (
                                  <>
                                    <IconCheck size={14} />
                                    <span>Selesai</span>
                                  </>
                                ) : (
                                  <IconChevronDown size={15} className="rotate-180" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Editable numeric grid (2 cols mobile, 4 cols desktop) */}
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <div>
                            <label
                              htmlFor={`ocr-qty-${row.rowId}`}
                              className="mb-0.5 block text-[10px] font-semibold text-neutral-500 uppercase"
                            >
                              Qty
                            </label>
                            <DecimalQtyInput
                              id={`ocr-qty-${row.rowId}`}
                              value={row.qty}
                              enterKeyHint="next"
                              onChange={(val) => onUpdateRow(row.rowId, { qty: val }, true)}
                              className="min-h-10 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-right text-base tabular-nums focus:border-brand-500 focus:outline-none sm:min-h-0 sm:text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`ocr-harga-${row.rowId}`}
                              className="mb-0.5 block text-[10px] font-semibold text-neutral-500 uppercase"
                            >
                              Harga Beli
                            </label>
                            <PriceInput
                              id={`ocr-harga-${row.rowId}`}
                              inputSize="sm"
                              value={row.harga_beli}
                              onChange={(val) =>
                                onUpdateRow(row.rowId, { harga_beli: val }, true)
                              }
                              className="bg-white dark:bg-neutral-950"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`ocr-diskon-${row.rowId}`}
                              className="mb-0.5 block text-[10px] font-semibold text-neutral-500 uppercase"
                            >
                              Diskon ({row.diskon_mode === 'persen' ? '%' : 'Rp'})
                            </label>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={
                                  row.diskon_mode === 'persen'
                                    ? 'Ubah mode diskon ke rupiah'
                                    : 'Ubah mode diskon ke persen'
                                }
                                onClick={() =>
                                  onUpdateRow(
                                    row.rowId,
                                    {
                                      diskon_mode: row.diskon_mode === 'rp' ? 'persen' : 'rp',
                                      diskon_value: 0,
                                    },
                                    true,
                                  )
                                }
                                className="min-h-10 shrink-0 rounded-lg border border-neutral-300 bg-neutral-50 px-2.5 text-xs font-bold text-neutral-600 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-95 sm:min-h-8 sm:px-2 sm:text-[10px] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                              >
                                {row.diskon_mode === 'persen' ? '%' : 'Rp'}
                              </button>
                              <div className="min-w-0 flex-1">
                                {row.diskon_mode === 'persen' ? (
                                  <PercentInput
                                    id={`ocr-diskon-${row.rowId}`}
                                    value={row.diskon_value}
                                    onChange={(val) =>
                                      onUpdateRow(row.rowId, { diskon_value: val }, true)
                                    }
                                    className="min-h-10 text-base sm:min-h-0 sm:text-xs"
                                  />
                                ) : (
                                  <PriceInput
                                    id={`ocr-diskon-${row.rowId}`}
                                    inputSize="sm"
                                    value={row.diskon_value}
                                    onChange={(val) =>
                                      onUpdateRow(row.rowId, { diskon_value: val }, true)
                                    }
                                    prefix=""
                                    className="bg-white dark:bg-neutral-950"
                                  />
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex flex-col justify-end text-right">
                            <span className="text-[10px] font-semibold text-neutral-500 uppercase">
                              Subtotal
                            </span>
                            <span className="text-xs font-bold tabular-nums text-neutral-900 dark:text-white">
                              {formatCurrency(lineSubtotal)}
                            </span>
                            {math.status === 'ok' && (
                              <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                                Cocok nota
                              </span>
                            )}
                            {math.status === 'mismatch' && (
                              <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                                Selisih {formatCurrency(math.selisih)}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Catalog Matching */}
                        {row.included && (
                          <div className="space-y-2 rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-2.5 dark:border-neutral-800 dark:bg-neutral-950/60">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                                Pencocokan Katalog
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextRes = row.resolution === 'new' ? 'pending' : 'new';
                                  if (nextRes === 'new' && reviewTab === 'needs_check') {
                                    // Always pin "Barang Baru" so user can review Name/Category/Price/Barcode
                                    setPinnedInCheckIds((prev) => new Set(prev).add(row.rowId));
                                  } else if (nextRes === 'pending') {
                                    setPinnedInCheckIds((prev) => {
                                      if (!prev.has(row.rowId)) return prev;
                                      const next = new Set(prev);
                                      next.delete(row.rowId);
                                      return next;
                                    });
                                  }
                                  onUpdateRow(
                                    row.rowId,
                                    {
                                      resolution: nextRes,
                                      selectedInventoryId: null,
                                    },
                                    true,
                                  );
                                }}
                                className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] sm:min-h-8 sm:px-2.5 sm:text-[11px] ${
                                  row.resolution === 'new'
                                    ? 'bg-brand-600 text-white'
                                    : 'border border-neutral-300 bg-white text-neutral-700 hover:border-brand-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200'
                                }`}
                              >
                                <IconPlus size={12} /> Barang Baru
                              </button>
                            </div>

                            {row.resolution !== 'new' ? (
                              <>
                                <SelectInput
                                  triggerId={`ocr-select-${row.rowId}`}
                                  ariaLabel={`Pilih barang katalog untuk ${row.nama_barang}`}
                                  value={row.selectedInventoryId || ''}
                                  onChange={(val) => {
                                    const picked = val ? catalog.find((c) => c.id === val) : null;
                                    handleResolveCatalogMatch(
                                      row,
                                      val || null,
                                      picked?.nama_barang || row.nama_barang,
                                      false,
                                    );
                                  }}
                                  options={catalogOptions}
                                  placeholder="Cari & pilih barang katalog..."
                                  inputSize="sm"
                                  searchable
                                  clearable
                                  usePortal
                                />

                                {row.matchResult.candidates.length > 0 &&
                                  row.resolution !== 'existing' && (
                                    <div className="space-y-1.5">
                                      <p className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                                        Mungkin maksud Anda:
                                      </p>
                                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:gap-1.5">
                                        {row.matchResult.candidates.map((cand, candIdx) => (
                                          <button
                                            key={cand.item.id}
                                            type="button"
                                            onClick={() =>
                                              handleResolveCatalogMatch(
                                                row,
                                                cand.item.id,
                                                cand.item.nama_barang,
                                                cand.matchReasons.some((r) =>
                                                  r.toLowerCase().includes('alias'),
                                                ),
                                              )
                                            }
                                            className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98] lg:min-h-10 lg:w-auto lg:rounded-lg lg:px-2.5 lg:py-1.5 ${
                                              candIdx === 0
                                                ? 'border-brand-300 bg-brand-50/40 ring-1 ring-brand-200/70 hover:border-brand-500 hover:bg-brand-50 dark:border-brand-700 dark:bg-brand-950/30 dark:ring-brand-800/60'
                                                : 'border-neutral-200 bg-white hover:border-brand-400 hover:bg-brand-50/40 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:border-brand-600'
                                            }`}
                                          >
                                            <div className="min-w-0 flex-1 space-y-0.5">
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="text-sm leading-snug font-semibold text-neutral-900 lg:text-[11px] dark:text-neutral-100">
                                                  {cand.item.nama_barang}
                                                </span>
                                                {candIdx === 0 && !cand.isDiscontinued && (
                                                  <span className="rounded-md bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-700 dark:bg-brand-900/60 dark:text-brand-300">
                                                    Terbaik
                                                  </span>
                                                )}
                                                {cand.isDiscontinued && (
                                                  <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                                    Discontinued
                                                  </span>
                                                )}
                                              </div>
                                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-neutral-500 lg:text-[10px] dark:text-neutral-400">
                                                <span>
                                                  HPP{' '}
                                                  {formatCurrency(
                                                    Number(cand.item.harga_beli_terakhir || 0),
                                                  )}
                                                </span>
                                                {cand.matchReasons.map((reason, rIdx) => (
                                                  <span
                                                    key={rIdx}
                                                    className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                                                  >
                                                    {reason}
                                                  </span>
                                                ))}
                                              </div>
                                            </div>
                                            <IconChevronRight
                                              size={18}
                                              className="shrink-0 text-neutral-400 lg:hidden"
                                            />
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                              </>
                            ) : (
                              <div className="space-y-2.5">
                                {row.matchResult.candidates.length > 0 && (
                                  <p className="flex items-start gap-1.5 rounded-lg bg-amber-100/80 px-2.5 py-1.5 text-[11px] text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                                    <IconAlertTriangle size={14} className="mt-0.5 shrink-0" />
                                    <span>
                                      Peringatan duplikat: mirip dengan{' '}
                                      <strong>{row.matchResult.candidates[0].item.nama_barang}</strong>
                                      .
                                    </span>
                                  </p>
                                )}
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  <div className="sm:col-span-2">
                                    <label
                                      htmlFor={`ocr-new-name-${row.rowId}`}
                                      className="mb-0.5 block text-[10px] font-semibold text-neutral-500"
                                    >
                                      Nama Barang Baru *
                                    </label>
                                    <input
                                      id={`ocr-new-name-${row.rowId}`}
                                      type="text"
                                      aria-invalid={Boolean(rowError?.nama)}
                                      value={row.newItemDraft.nama_barang}
                                      onChange={(e) => {
                                        onUpdateRowNewDraft(row.rowId, {
                                          nama_barang: e.target.value,
                                        });
                                        if (e.target.value.trim()) {
                                          onClearValidationError?.(row.rowId, 'nama');
                                        }
                                      }}
                                      className={`min-h-10 w-full rounded-lg border bg-white px-2.5 py-1.5 text-base focus:outline-none sm:min-h-0 sm:text-xs dark:bg-neutral-900 dark:text-white ${
                                        rowError?.nama
                                          ? 'border-rose-500 focus:border-rose-600'
                                          : 'border-neutral-300 focus:border-brand-500 dark:border-neutral-700'
                                      }`}
                                    />
                                    {rowError?.nama && (
                                      <p
                                        role="alert"
                                        className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400"
                                      >
                                        {rowError.nama}
                                      </p>
                                    )}
                                  </div>
                                  <div>
                                    <label
                                      htmlFor={`ocr-new-cat-${row.rowId}`}
                                      className="mb-0.5 block text-[10px] font-semibold text-neutral-500"
                                    >
                                      Kategori *
                                    </label>
                                    <SelectInput
                                      triggerId={`ocr-new-cat-${row.rowId}`}
                                      ariaLabel={`Kategori barang baru ${row.newItemDraft.nama_barang}`}
                                      value={row.newItemDraft.id_kategori || ''}
                                      error={rowError?.kategori}
                                      onChange={(val) => {
                                        const cat = categories.find((c) => c.id === val);
                                        onUpdateRowNewDraft(row.rowId, {
                                          id_kategori: cat?.id || null,
                                          kategori: cat?.nama || 'Umum',
                                        });
                                        if (cat?.id) {
                                          onClearValidationError?.(row.rowId, 'kategori');
                                        }
                                      }}
                                      options={categoryOptions}
                                      placeholder="Pilih kategori..."
                                      inputSize="sm"
                                      searchable
                                      usePortal
                                    />
                                  </div>
                                  <div>
                                    <label
                                      htmlFor={`ocr-new-price-${row.rowId}`}
                                      className="mb-0.5 block text-[10px] font-semibold text-neutral-500"
                                    >
                                      Harga Jual (Default +20%)
                                    </label>
                                    <PriceInput
                                      id={`ocr-new-price-${row.rowId}`}
                                      inputSize="sm"
                                      value={row.newItemDraft.harga_jual}
                                      onChange={(val) =>
                                        onUpdateRowNewDraft(row.rowId, { harga_jual: val })
                                      }
                                      className="bg-white dark:bg-neutral-900"
                                    />
                                  </div>
                                  <div className="sm:col-span-2">
                                    <label
                                      htmlFor={`ocr-new-barcode-${row.rowId}`}
                                      className="mb-0.5 block text-[10px] font-semibold text-neutral-500"
                                    >
                                      Barcode (Opsional — kosongkan untuk auto-generate)
                                    </label>
                                    <input
                                      id={`ocr-new-barcode-${row.rowId}`}
                                      type="text"
                                      value={row.newItemDraft.barcode}
                                      onChange={(e) =>
                                        onUpdateRowNewDraft(row.rowId, { barcode: e.target.value })
                                      }
                                      placeholder="Auto-generate jika dikosongkan"
                                      className="min-h-10 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-base focus:border-brand-500 focus:outline-none sm:min-h-0 sm:text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Mobile 1-per-1 Card Navigation Bar (docked above footer via portal when host provided) */}
                  {effectiveMobileView === 'focus' && focusedRow && visibleRows.length > 0 && (() => {
                    const navBar = (
                      <div
                        className={`flex items-center justify-between gap-2 lg:hidden ${
                          mobileNavHost
                            ? 'border-t border-neutral-200 bg-white/95 px-4 py-2 backdrop-blur-sm dark:border-neutral-800 dark:bg-neutral-900/95'
                            : 'pt-1'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={safeFocusIndex === 0}
                          onClick={() => handleNavigateFocus(safeFocusIndex - 1)}
                          className="btn-press inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                        >
                          <IconChevronLeft size={16} />
                          Sebelumnya
                        </button>
                        <span className="shrink-0 px-1.5 text-xs font-bold tabular-nums text-neutral-600 dark:text-neutral-300">
                          {safeFocusIndex + 1} / {visibleRows.length}
                        </span>
                        <button
                          type="button"
                          disabled={safeFocusIndex >= visibleRows.length - 1}
                          onClick={() => handleNavigateFocus(safeFocusIndex + 1)}
                          className="btn-press inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-brand-600 px-3 text-xs font-semibold text-white hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40"
                        >
                          Berikutnya
                          <IconChevronRight size={16} />
                        </button>
                      </div>
                    );
                    return mobileNavHost ? createPortal(navBar, mobileNavHost) : navBar;
                  })()}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Extracted Mobile Fullscreen Lightbox Overlay */}
      <OcrMobileLightbox
        open={lightboxOpen}
        photos={photos}
        safePage={safePage}
        currentPhoto={currentPhoto}
        isScanning={isScanning}
        isProcessingImages={isProcessingImages}
        isRotated={isCurrentPhotoRotated}
        onClose={handleCloseLightbox}
        onActivePageChange={onActivePageChange}
        onRotatePhoto={onRotatePhoto}
        onToggleContrast={onToggleContrast}
        onRescanPage={onRescanPage ? (p) => onRescanPage(p) : undefined}
        onRescan={() => onRescan()}
      />
    </div>
  );
}
