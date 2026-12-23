'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconZoomIn,
  IconZoomOut,
  IconRotateClockwise2,
  IconSparkles,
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
  IconX,
  IconInfoCircle,
  IconRestore,
  IconLayoutList,
  IconCards,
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
import type { OcrFileSource, OcrPhotoEntry } from './OcrUploadStep';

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
  matchedByAlias?: boolean;
  newItemDraft: OcrNewItemDraft;
}

export type OcrReviewFilterTab = 'all' | 'needs_check' | 'ready';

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
}: OcrReviewStepProps) {
  const addFileInputRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [zoom, setZoom] = useState(1);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [manualExpandedIds, setManualExpandedIds] = useState<Set<string>>(() => new Set());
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

  // Handle Escape inside lightbox before modal sees it
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [lightboxOpen]);

  // Handle DOM scroll & focus side-effect for Smart Footer CTA jump-to-pending
  useEffect(() => {
    if (!jumpTarget) return;
    const targetRowId = jumpTarget.rowId;
    const timer = window.setTimeout(() => {
      const targetIdx = visibleRows.findIndex((r) => r.rowId === targetRowId);
      if (targetIdx >= 0) {
        setFocusIndex(targetIdx);
      }
      const el = rowRefs.current.get(targetRowId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const selectTrigger = document.getElementById(`ocr-select-${targetRowId}`);
      if (selectTrigger instanceof HTMLElement) {
        selectTrigger.focus();
      } else {
        const qtyInput = document.getElementById(`ocr-qty-${targetRowId}`);
        if (qtyInput instanceof HTMLElement) {
          qtyInput.focus();
        }
      }
    }, 60);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTarget]);

  const includedRows = useMemo(() => rows.filter((r) => r.included), [rows]);
  const excludedCount = rows.length - includedRows.length;

  const needsCheckRows = useMemo(
    () => includedRows.filter((r) => isRowNeedsCheck(r)),
    [includedRows],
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

  const effectiveMobileView: 'focus' | 'list' =
    mobileViewMode ?? (needsCheckRows.length > 0 ? 'focus' : 'list');
  const safeFocusIndex =
    visibleRows.length === 0 ? 0 : Math.min(focusIndex, visibleRows.length - 1);
  const focusedRow = visibleRows[safeFocusIndex] ?? null;
  const readyProgressPct =
    includedRows.length > 0 ? Math.round((readyRows.length / includedRows.length) * 100) : 0;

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

  const handleToggleExpand = (rowId: string, pageIndex: number) => {
    if (pageIndex >= 0 && pageIndex < photos.length) {
      onActivePageChange(pageIndex);
    }
    setManualExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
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
        accept="image/jpeg,image/png,image/webp"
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
                  setZoom(1);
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
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-50 px-2.5 text-[11px] font-semibold text-neutral-700 active:scale-[0.98] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
          >
            <IconEye size={15} />
            Perbesar
          </button>
        </div>

        {rows.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-t border-neutral-100 px-3 py-1.5 sm:px-5 dark:border-neutral-800/80">
            <span className="truncate text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
              {photos.length > 1 ? `Hal. ${safePage + 1}/${photos.length}` : 'Nota 1 halaman'}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={isScanning}
                onClick={() =>
                  photos.length > 1 && onRescanPage
                    ? onRescanPage(safePage, 'accurate')
                    : onRescan('accurate')
                }
                className="btn-press inline-flex min-h-9 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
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
                  className="inline-flex min-h-9 items-center rounded-lg px-2 text-[11px] font-medium text-neutral-600 hover:bg-neutral-100 disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-neutral-800"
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
        {/* Desktop Left Panel: Tall Portrait Preview */}
        <div className="hidden flex-col gap-2.5 lg:col-span-5 lg:flex xl:col-span-4">
          <div className="sticky top-0 flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-950">
            {/* Compact Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-neutral-200 bg-white px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => onActivePageChange(Math.max(0, safePage - 1))}
                  aria-label="Halaman sebelumnya"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  <IconChevronLeft size={16} />
                </button>
                <span className="px-1 text-xs font-semibold tabular-nums text-neutral-700 dark:text-neutral-200">
                  {safePage + 1}/{Math.max(1, photos.length)}
                </span>
                <button
                  type="button"
                  disabled={safePage >= photos.length - 1}
                  onClick={() => onActivePageChange(Math.min(photos.length - 1, safePage + 1))}
                  aria-label="Halaman berikutnya"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 disabled:opacity-30 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  <IconChevronRight size={16} />
                </button>
              </div>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                  aria-label="Perkecil preview"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  <IconZoomOut size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="rounded-lg px-1.5 py-1 text-[11px] font-semibold tabular-nums text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  aria-label="Perbesar preview"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  <IconZoomIn size={15} />
                </button>
                {currentPhoto && (
                  <>
                    <button
                      type="button"
                      disabled={isScanning || isProcessingImages}
                      onClick={() => onRotatePhoto(currentPhoto.id)}
                      title="Putar foto 90°"
                      aria-label={`Putar halaman ${safePage + 1} 90 derajat`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      <IconRotateClockwise2 size={15} />
                    </button>
                    <button
                      type="button"
                      disabled={isScanning || isProcessingImages}
                      onClick={() => onToggleContrast(currentPhoto.id)}
                      aria-pressed={currentPhoto.highContrast}
                      title="Boost Kontras (B/W)"
                      className={`inline-flex h-7 items-center rounded-lg px-1.5 text-[10px] font-bold transition-colors disabled:opacity-40 ${
                        currentPhoto.highContrast
                          ? 'bg-neutral-900 text-amber-300 dark:bg-amber-500 dark:text-neutral-950'
                          : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300'
                      }`}
                    >
                      B/W
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Conditional B/W warning */}
            {currentPhoto?.highContrast && (
              <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                <span className="flex items-center gap-1">
                  <IconInfoCircle size={13} className="shrink-0" />
                  B/W dapat menyamarkan stabilo.
                </span>
                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => (onRescanPage ? onRescanPage(safePage) : onRescan())}
                  className="shrink-0 font-bold underline hover:text-amber-950 disabled:opacity-50"
                >
                  {photos.length > 1 ? `Scan Hal. ${safePage + 1}` : 'Scan Ulang'}
                </button>
              </div>
            )}

            {/* Tall Portrait Canvas */}
            <div className="custom-scrollbar relative flex h-[54vh] min-h-[340px] items-center justify-center overflow-auto p-2.5">
              {currentPhoto ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={currentPhoto.prepared.dataUrl}
                  alt={`Preview nota halaman ${safePage + 1}`}
                  style={{
                    transform: `scale(${zoom})`,
                    transformOrigin: 'top center',
                  }}
                  className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-150"
                />
              ) : (
                <span className="text-xs text-neutral-400">Tidak ada preview foto</span>
              )}
              {isScanning && (
                <div className="pointer-events-none absolute inset-0 bg-white/35 backdrop-blur-[1px] dark:bg-neutral-950/40">
                  <div className="animate-pulse h-full w-full bg-gradient-to-b from-brand-500/10 via-transparent to-brand-500/10" />
                </div>
              )}
            </div>

            {/* Thumbnail strip + Add Page */}
            <div className="flex items-center gap-2 border-t border-neutral-200 bg-white px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex flex-1 items-center gap-1.5 overflow-x-auto">
                {photos.map((photo, idx) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => {
                      onActivePageChange(idx);
                      setZoom(1);
                    }}
                    aria-label={`Pilih halaman ${idx + 1}`}
                    className={`relative h-12 w-9 shrink-0 overflow-hidden rounded-lg border transition-all ${
                      idx === safePage
                        ? 'border-brand-500 ring-2 ring-brand-500/35'
                        : 'border-neutral-200 opacity-75 hover:opacity-100 dark:border-neutral-700'
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.prepared.dataUrl}
                      alt={`Miniatur halaman ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute right-0 bottom-0 left-0 bg-neutral-900/75 text-center text-[9px] font-bold text-white">
                      {idx + 1}
                    </span>
                  </button>
                ))}
              </div>
              {canAddMore && (
                <button
                  type="button"
                  disabled={isScanning || isProcessingImages}
                  onClick={() => addFileInputRef.current?.click()}
                  className="inline-flex h-12 shrink-0 items-center gap-1 rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-2.5 text-[11px] font-semibold text-neutral-600 transition-colors hover:border-brand-400 hover:text-brand-600 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800/50 dark:text-neutral-300"
                >
                  <IconPlus size={14} />
                  Hal.
                </button>
              )}
            </div>
          </div>

          {warnings.length > 0 && !isScanning && (
            <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-bold">Catatan Pembacaan AI:</p>
              <ul className="list-disc space-y-0.5 pl-4">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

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
            <div className="space-y-3 rounded-2xl border border-dashed border-rose-300 bg-rose-50/40 p-5 text-center dark:border-rose-900/60 dark:bg-rose-950/20">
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
              {/* 1-Line Collapsible Header Summary */}
              <div className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50/70 dark:border-neutral-800 dark:bg-neutral-800/30">
                <button
                  type="button"
                  onClick={() => onHeaderExpandedChange(!headerExpanded)}
                  aria-expanded={headerExpanded}
                  className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-neutral-100/70 dark:hover:bg-neutral-800/60"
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
                          className="flex items-center gap-1.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300"
                        >
                          <input
                            id="ocr-header-apply-tanggal"
                            type="checkbox"
                            checked={header.applyTanggal}
                            onChange={(e) => onHeaderChange({ applyTanggal: e.target.checked })}
                            className="h-3.5 w-3.5 rounded accent-brand-600"
                          />
                          Timpa Tanggal
                        </label>
                        <DateInput
                          value={header.tanggal}
                          onChange={(val) => onHeaderChange({ tanggal: val })}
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
                          onChange={(e) => onHeaderChange({ nomorNota: e.target.value })}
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
                          value={header.supplierId}
                          onChange={(val) => onHeaderChange({ supplierId: val })}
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
                          value={header.totalSupplier}
                          onChange={(val) => onHeaderChange({ totalSupplier: val })}
                          className="w-full rounded-xl border border-neutral-300 bg-white py-1.5 pr-3 text-base sm:text-sm dark:border-neutral-700 dark:bg-neutral-950"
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
                              onClick={() => onHeaderChange({ diskonGlobalMode: 'rp' })}
                              className={`min-h-8 px-2.5 text-xs font-semibold ${
                                header.diskonGlobalMode === 'rp'
                                  ? 'bg-brand-600 text-white'
                                  : 'bg-white text-neutral-600 dark:bg-neutral-950 dark:text-neutral-300'
                              }`}
                            >
                              Rp
                            </button>
                            <button
                              type="button"
                              onClick={() => onHeaderChange({ diskonGlobalMode: 'persen' })}
                              className={`min-h-8 px-2.5 text-xs font-semibold ${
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
                                onChange={(val) => onHeaderChange({ diskonGlobalValue: val })}
                              />
                            ) : (
                              <PriceInput
                                id="ocr-header-diskon"
                                value={header.diskonGlobalValue}
                                onChange={(val) => onHeaderChange({ diskonGlobalValue: val })}
                                className="w-full rounded-xl border border-neutral-300 bg-white py-1.5 pr-3 text-base sm:text-sm dark:border-neutral-700 dark:bg-neutral-950"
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
                    <div className="w-28 sm:w-24">
                      <PriceInput
                        value={bulkHighlightRp}
                        onChange={setBulkHighlightRp}
                        prefix="Rp"
                        className="rounded-lg border border-emerald-300 bg-white py-1 pr-2 text-base sm:text-xs dark:border-emerald-700 dark:bg-neutral-900"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={highlightAudit.highlightedCount === 0 || bulkHighlightRp <= 0}
                      onClick={() => onApplyHighlightDiscountAll(bulkHighlightRp)}
                      className="btn-press min-h-10 rounded-lg bg-emerald-600 px-3 text-xs font-semibold whitespace-nowrap text-white hover:bg-emerald-700 disabled:opacity-50 sm:min-h-8 sm:px-2.5 sm:text-[11px]"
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
                  className="grid w-full grid-cols-3 rounded-xl border border-neutral-200 bg-neutral-100/80 p-0.5 text-xs sm:inline-flex sm:w-auto dark:border-neutral-800 dark:bg-neutral-800/60"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reviewTab === 'all'}
                    onClick={() => {
                      setFocusIndex(0);
                      onReviewTabChange('all');
                    }}
                    className={`min-h-10 rounded-lg px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors sm:min-h-8 sm:px-2.5 sm:text-xs ${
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
                    aria-selected={reviewTab === 'needs_check'}
                    onClick={() => {
                      setFocusIndex(0);
                      onReviewTabChange('needs_check');
                    }}
                    className={`inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors sm:min-h-8 sm:px-2.5 sm:text-xs ${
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
                    aria-selected={reviewTab === 'ready'}
                    onClick={() => {
                      setFocusIndex(0);
                      onReviewTabChange('ready');
                    }}
                    className={`min-h-10 rounded-lg px-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors sm:min-h-8 sm:px-2.5 sm:text-xs ${
                      reviewTab === 'ready'
                        ? 'bg-white text-emerald-700 shadow-sm dark:bg-neutral-900 dark:text-emerald-300'
                        : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    Siap ({readyRows.length})
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 sm:justify-end">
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
                        className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 font-semibold transition-colors ${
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
                        className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 font-semibold transition-colors ${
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
                    <button
                      type="button"
                      onClick={onRestoreAllExcluded}
                      className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-neutral-100 px-2.5 text-[11px] font-semibold text-neutral-600 hover:bg-neutral-200 sm:min-h-8 dark:bg-neutral-800 dark:text-neutral-300"
                    >
                      <IconRestore size={13} />
                      Pulihkan {excludedCount}
                    </button>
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
                <div className="space-y-2">
                  {visibleRows.map((row, visibleIdx) => {
                    const originalIndex = rows.findIndex((r) => r.rowId === row.rowId);
                    const math = validateOcrLineMath(row);
                    const needsCheck = isRowNeedsCheck(row);
                    const isFocusedMobileCard =
                      effectiveMobileView === 'focus' && visibleIdx === safeFocusIndex;
                    const isExpanded =
                      needsCheck ||
                      manualExpandedIds.has(row.rowId) ||
                      jumpTarget?.rowId === row.rowId ||
                      isFocusedMobileCard;
                    const isPending = row.included && row.resolution === 'pending';
                    const lineSubtotal = computeLineSubtotal(row);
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
                          } ${
                            !row.included
                              ? 'border-neutral-200 bg-neutral-100/60 opacity-55 dark:border-neutral-800 dark:bg-neutral-900/40'
                              : 'border-neutral-200 bg-white hover:border-brand-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-brand-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={row.included}
                            onChange={(e) =>
                              onUpdateRow(row.rowId, { included: e.target.checked }, true)
                            }
                            aria-label={`Sertakan baris ${originalIndex + 1}`}
                            className="h-4 w-4 shrink-0 rounded accent-brand-600"
                          />

                          <button
                            type="button"
                            onClick={() => handleToggleExpand(row.rowId, row.page_index)}
                            className="grid min-w-0 flex-1 grid-cols-1 gap-0.5 text-left sm:grid-cols-12 sm:items-center sm:gap-2"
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
                                <span title="Bertanda stabilo" className="shrink-0">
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
                              ) : row.included ? (
                                <span className="shrink-0 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                  <IconCheck size={10} className="inline" />
                                </span>
                              ) : null}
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
                            onClick={() => handleToggleExpand(row.rowId, row.page_index)}
                            aria-label={`Ubah baris ${originalIndex + 1}`}
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 sm:h-8 sm:w-8 dark:hover:bg-neutral-800"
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
                            <input
                              type="checkbox"
                              checked={row.included}
                              onChange={(e) =>
                                onUpdateRow(row.rowId, { included: e.target.checked }, true)
                              }
                              aria-label={`Sertakan baris ${originalIndex + 1}`}
                              className="mt-1 h-4 w-4 shrink-0 rounded accent-brand-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-neutral-500">
                                  #{originalIndex + 1}
                                </span>
                                <span className="truncate text-sm font-bold text-neutral-900 dark:text-white">
                                  {row.nama_barang}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${getConfidenceBadgeClass(row.confidence)}`}
                                >
                                  {row.confidence}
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
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-brand-600 lg:hidden dark:hover:bg-neutral-800"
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
                              className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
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
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-950/40"
                            >
                              <IconTrash size={15} />
                            </button>
                            {!needsCheck && (
                              <button
                                type="button"
                                title="Ringkas baris"
                                aria-label={`Ringkas baris ${originalIndex + 1}`}
                                onClick={() => handleToggleExpand(row.rowId, row.page_index)}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800"
                              >
                                <IconChevronDown size={15} className="rotate-180" />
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
                            <input
                              id={`ocr-qty-${row.rowId}`}
                              type="number"
                              inputMode="decimal"
                              min={0}
                              step="any"
                              value={row.qty}
                              onChange={(e) =>
                                onUpdateRow(
                                  row.rowId,
                                  { qty: Math.max(0, Number(e.target.value) || 0) },
                                  true,
                                )
                              }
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
                              value={row.harga_beli}
                              onChange={(val) =>
                                onUpdateRow(row.rowId, { harga_beli: val }, true)
                              }
                              className="min-h-10 w-full rounded-lg border border-neutral-300 bg-white py-1.5 pr-2 text-base sm:min-h-0 sm:text-xs dark:border-neutral-700 dark:bg-neutral-950"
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
                                className="min-h-10 shrink-0 rounded-lg border border-neutral-300 bg-neutral-50 px-2.5 text-xs font-bold text-neutral-600 active:scale-95 sm:min-h-8 sm:px-2 sm:text-[10px] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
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
                                    value={row.diskon_value}
                                    onChange={(val) =>
                                      onUpdateRow(row.rowId, { diskon_value: val }, true)
                                    }
                                    prefix=""
                                    className="min-h-10 w-full rounded-lg border border-neutral-300 bg-white py-1.5 pr-2 pl-2 text-base sm:min-h-0 sm:text-xs dark:border-neutral-700 dark:bg-neutral-950"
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
                                onClick={() =>
                                  onUpdateRow(
                                    row.rowId,
                                    {
                                      resolution: row.resolution === 'new' ? 'pending' : 'new',
                                      selectedInventoryId: null,
                                    },
                                    true,
                                  )
                                }
                                className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-3 text-xs font-semibold transition-colors active:scale-[0.98] sm:min-h-8 sm:px-2.5 sm:text-[11px] ${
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
                                  onChange={(val) =>
                                    onUpdateRow(
                                      row.rowId,
                                      {
                                        selectedInventoryId: val || null,
                                        resolution: val ? 'existing' : 'pending',
                                        wasManuallyMatched: Boolean(val),
                                        matchedByAlias: false,
                                      },
                                      true,
                                    )
                                  }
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
                                              onUpdateRow(
                                                row.rowId,
                                                {
                                                  selectedInventoryId: cand.item.id,
                                                  resolution: 'existing',
                                                  wasManuallyMatched: true,
                                                  matchedByAlias: cand.matchReasons.some((r) =>
                                                    r.toLowerCase().includes('alias'),
                                                  ),
                                                },
                                                true,
                                              )
                                            }
                                            className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all active:scale-[0.98] lg:min-h-10 lg:w-auto lg:rounded-lg lg:px-2.5 lg:py-1.5 ${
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
                                      value={row.newItemDraft.nama_barang}
                                      onChange={(e) =>
                                        onUpdateRowNewDraft(row.rowId, {
                                          nama_barang: e.target.value,
                                        })
                                      }
                                      className="min-h-10 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-base focus:border-brand-500 focus:outline-none sm:min-h-0 sm:text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                                    />
                                  </div>
                                  <div>
                                    <span className="mb-0.5 block text-[10px] font-semibold text-neutral-500">
                                      Kategori *
                                    </span>
                                    <SelectInput
                                      ariaLabel={`Kategori barang baru ${row.newItemDraft.nama_barang}`}
                                      value={row.newItemDraft.id_kategori || ''}
                                      onChange={(val) => {
                                        const cat = categories.find((c) => c.id === val);
                                        onUpdateRowNewDraft(row.rowId, {
                                          id_kategori: cat?.id || null,
                                          kategori: cat?.nama || 'Umum',
                                        });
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
                                      value={row.newItemDraft.harga_jual}
                                      onChange={(val) =>
                                        onUpdateRowNewDraft(row.rowId, { harga_jual: val })
                                      }
                                      className="min-h-10 w-full rounded-lg border border-neutral-300 bg-white py-1.5 pr-2 text-base sm:min-h-0 sm:text-xs dark:border-neutral-700 dark:bg-neutral-900"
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

                  {/* Mobile 1-per-1 Card Navigation Bar */}
                  {effectiveMobileView === 'focus' && focusedRow && visibleRows.length > 0 && (
                    <div className="flex items-center justify-between gap-2 pt-1 lg:hidden">
                      <button
                        type="button"
                        disabled={safeFocusIndex === 0}
                        onClick={() => handleNavigateFocus(safeFocusIndex - 1)}
                        className="btn-press inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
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
                        className="btn-press inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-brand-600 px-3 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-40"
                      >
                        Berikutnya
                        <IconChevronRight size={16} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Fullscreen Lightbox Overlay */}
      {lightboxOpen && currentPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview nota halaman ${safePage + 1}`}
          className="fixed inset-0 z-[135] flex flex-col overscroll-contain bg-neutral-950/95 lg:hidden"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 pt-[calc(env(safe-area-inset-top)+0.625rem)] pb-2.5 text-white">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => {
                  onActivePageChange(Math.max(0, safePage - 1));
                  setZoom(1);
                }}
                aria-label="Halaman sebelumnya"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10 disabled:opacity-30"
              >
                <IconChevronLeft size={20} />
              </button>
              <span className="min-w-[3.5rem] text-center text-sm font-bold tabular-nums">
                {safePage + 1} / {photos.length}
              </span>
              <button
                type="button"
                disabled={safePage >= photos.length - 1}
                onClick={() => {
                  onActivePageChange(Math.min(photos.length - 1, safePage + 1));
                  setZoom(1);
                }}
                aria-label="Halaman berikutnya"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10 disabled:opacity-30"
              >
                <IconChevronRight size={20} />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isScanning || isProcessingImages}
                onClick={() => onRotatePhoto(currentPhoto.id)}
                aria-label="Putar foto 90 derajat"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10 disabled:opacity-40"
              >
                <IconRotateClockwise2 size={18} />
              </button>
              <button
                type="button"
                disabled={isScanning || isProcessingImages}
                onClick={() => onToggleContrast(currentPhoto.id)}
                aria-pressed={currentPhoto.highContrast}
                className={`inline-flex h-9 items-center rounded-xl px-2.5 text-xs font-bold ${
                  currentPhoto.highContrast
                    ? 'bg-amber-400 text-neutral-950'
                    : 'bg-white/10 text-white'
                }`}
              >
                B/W
              </button>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Tutup preview foto"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
              >
                <IconX size={20} />
              </button>
            </div>
          </div>

          {currentPhoto.highContrast && (
            <div className="flex items-center justify-between gap-2 bg-amber-500/20 px-3 py-1.5 text-[11px] text-amber-200">
              <span>Mode B/W dapat menyamarkan tanda stabilo diskon.</span>
              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(false);
                  if (onRescanPage) onRescanPage(safePage);
                  else onRescan();
                }}
                className="shrink-0 font-bold underline"
              >
                {photos.length > 1 ? `Scan Hal. ${safePage + 1}` : 'Scan Ulang'}
              </button>
            </div>
          )}

          <div
            className="flex flex-1 items-center justify-center overflow-auto p-3"
            style={{ touchAction: 'pinch-zoom pan-x pan-y' }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={currentPhoto.prepared.dataUrl}
              alt={`Preview fullscreen nota halaman ${safePage + 1}`}
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
              className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-150"
            />
          </div>

          <div className="flex items-center justify-center gap-3 border-t border-white/10 px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] text-white">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
              aria-label="Perkecil"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
            >
              <IconZoomOut size={20} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="min-w-[4rem] text-center text-xs font-bold tabular-nums"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(2))))}
              aria-label="Perbesar"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
            >
              <IconZoomIn size={20} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
