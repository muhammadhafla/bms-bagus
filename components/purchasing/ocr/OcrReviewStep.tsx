'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  IconAlertTriangle,
  IconCheck,
  IconHighlight,
  IconTrash,
  IconRefresh,
  IconChevronDown,
  IconEye,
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
import { PercentInput } from '@/components/purchasing/PercentInput';
import { OCR_FILE_INPUT_ACCEPT } from '@/lib/utils/ocr-image';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { OcrFileSource, OcrPhotoEntry } from './OcrUploadStep';
import { DecimalQtyInput } from './DecimalQtyInput';
import { OcrImagePreview } from './OcrImagePreview';
import { OcrMobileLightbox } from './OcrMobileLightbox';
import {
  OcrCatalogMatchingSection,
  OcrCompactRow,
  OcrCustomNotePanel,
  OcrHeaderSummaryEditor,
  OcrHighlightBar,
  OcrMobileFocusNavBar,
  OcrMobileStickyStrip,
  OcrReviewErrorRetry,
  OcrReviewFilterToolbar,
  OcrReviewSkeleton,
} from './OcrReviewSubcomponents';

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
      <OcrMobileStickyStrip
        photos={photos}
        safePage={safePage}
        currentPhoto={currentPhoto}
        canAddMore={canAddMore}
        isScanning={isScanning}
        isProcessingImages={isProcessingImages}
        rowsLength={rows.length}
        showCustomNotePanel={showCustomNotePanel}
        customNote={customNote}
        hasCustomNoteHandler={Boolean(onCustomNoteChange)}
        onSelectPhoto={(idx) => {
          onActivePageChange(idx);
          setLightboxOpen(true);
        }}
        onAddPageClick={() => addFileInputRef.current?.click()}
        onOpenLightbox={() => setLightboxOpen(true)}
        onBackToUpload={onBackToUpload}
        onToggleCustomNote={() => setShowCustomNotePanel((v) => !v)}
        onRescanAccurate={() =>
          photos.length > 1 && onRescanPage
            ? onRescanPage(safePage, 'accurate')
            : onRescan('accurate')
        }
        onRescanAll={() => onRescan()}
      />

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
            <OcrReviewSkeleton photosCount={photos.length} />
          ) : !isScanning && rows.length === 0 && scanError ? (
            <OcrReviewErrorRetry
              scanError={scanError}
              onRescanDefault={() => onRescan('default')}
              onRescanAccurate={() => onRescan('accurate')}
              onBackToUpload={onBackToUpload}
            />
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
                <OcrCustomNotePanel
                  customNote={customNote}
                  onCustomNoteChange={onCustomNoteChange}
                  hasSupplierContext={hasSupplierContext}
                  rememberCustomNote={rememberCustomNote}
                  onRememberCustomNoteChange={onRememberCustomNoteChange}
                  supplierName={supplierName}
                  isScanning={isScanning}
                  onClose={() => setShowCustomNotePanel(false)}
                  onApplyAndRescan={() => {
                    setShowCustomNotePanel(false);
                    onRescan();
                  }}
                />
              )}

              {/* 1-Line Collapsible Header Summary */}
              <OcrHeaderSummaryEditor
                header={header}
                onHeaderChange={onHeaderChange}
                lockTanggal={lockTanggal}
                headerExpanded={headerExpanded}
                onHeaderExpandedChange={onHeaderExpandedChange}
                matchedSupplierLabel={matchedSupplierLabel}
                supplierOptions={supplierOptions}
                totalsAudit={totalsAudit}
              />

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
                <OcrHighlightBar
                  highlightedCount={highlightAudit.highlightedCount}
                  computedHighlightedQty={highlightAudit.computedHighlightedQty}
                  highlightedQtyWritten={highlightedQtyWritten ?? null}
                  isQtyMatch={highlightAudit.isQtyMatch}
                  bulkHighlightRp={bulkHighlightRp}
                  onBulkHighlightRpChange={setBulkHighlightRp}
                  onApplyAll={() => onApplyHighlightDiscountAll(bulkHighlightRp)}
                />
              )}

              {/* Filter Tabs + Mobile 1-per-1 / Daftar Toggle + Excluded restore chip */}
              <OcrReviewFilterToolbar
                reviewTab={reviewTab}
                includedCount={includedRows.length}
                needsCheckCount={needsCheckRows.length}
                readyCount={readyRows.length}
                rowsLength={rows.length}
                effectiveMobileView={effectiveMobileView}
                excludedRows={excludedRows}
                showExcludedMenu={showExcludedMenu}
                onTabChange={handleTabChange}
                onTabListKeyDown={handleTabListKeyDown}
                onSetMobileViewMode={setMobileViewMode}
                onToggleExcludedMenu={() => setShowExcludedMenu((v) => !v)}
                onCloseExcludedMenu={() => setShowExcludedMenu(false)}
                onRestoreRow={onRestoreRow}
                onRestoreAllExcluded={onRestoreAllExcluded}
              />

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
                      return (
                        <OcrCompactRow
                          key={row.rowId}
                          row={row}
                          originalIndex={originalIndex}
                          matchedCatalogItem={matchedCatalogItem ?? null}
                          lineSubtotal={lineSubtotal}
                          isHiddenOnMobileFocus={effectiveMobileView === 'focus'}
                          onRegisterRef={(el) => {
                            if (el) rowRefs.current.set(row.rowId, el);
                            else rowRefs.current.delete(row.rowId);
                          }}
                          onToggleExpand={() => handleToggleExpand(row.rowId, row.page_index)}
                          onExcludeRow={() => onExcludeRow(row.rowId)}
                        />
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
                          <OcrCatalogMatchingSection
                            row={row}
                            rowError={rowError}
                            catalog={catalog}
                            catalogOptions={catalogOptions}
                            categories={categories}
                            categoryOptions={categoryOptions}
                            onToggleNewItem={() => {
                              const nextRes = row.resolution === 'new' ? 'pending' : 'new';
                              if (nextRes === 'new' && reviewTab === 'needs_check') {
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
                            onResolveCatalogMatch={handleResolveCatalogMatch}
                            onUpdateRowNewDraft={onUpdateRowNewDraft}
                            onClearValidationError={onClearValidationError}
                          />
                        )}
                      </div>
                    );
                  })}

                  {/* Mobile 1-per-1 Card Navigation Bar (docked above footer via portal when host provided) */}
                  {effectiveMobileView === 'focus' && focusedRow && visibleRows.length > 0 && (
                    <OcrMobileFocusNavBar
                      safeFocusIndex={safeFocusIndex}
                      totalVisible={visibleRows.length}
                      mobileNavHost={mobileNavHost}
                      onNavigate={handleNavigateFocus}
                    />
                  )}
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
