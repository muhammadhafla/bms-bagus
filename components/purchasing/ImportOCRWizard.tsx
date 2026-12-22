'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  IconCamera,
  IconX,
  IconAlertCircle,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconRefresh,
  IconSparkles,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui';
import { Portal } from '@/components/ui/Portal';
import { inventoryApi, kategoriApi, purchasesApi } from '@/lib/api';
import { fetchApi } from '@/lib/fetchApi';
import { useAuthStore } from '@/lib/auth';
import {
  matchOcrItemsWithCatalog,
  matchOcrSupplier,
  OCR_MAX_IMAGES,
  type OcrInvoiceResult,
  type OcrMode,
} from '@/lib/utils/ocr-invoice';
import { isSupportedOcrImageFile, prepareOcrImage } from '@/lib/utils/ocr-image';
import type { DiscountMode } from '@/lib/utils/pembelian-discount';
import type { InventoryItem } from '@/types/inventory';
import { OcrUploadStep, type OcrPhotoEntry } from './ocr/OcrUploadStep';
import {
  OcrReviewStep,
  isRowNeedsCheck,
  type OcrHeaderState,
  type OcrReviewFilterTab,
  type OcrReviewRow,
} from './ocr/OcrReviewStep';

export interface OcrHeaderUpdates {
  tanggal?: string;
  nomorNota?: string;
  supplierId?: string;
  supplierNama?: string;
  diskonGlobalMode?: DiscountMode;
  diskonGlobalValue?: number;
  totalSupplier?: number;
}

export interface OcrImportedItem {
  item: InventoryItem;
  qty: number;
  harga_beli: number;
  diskon_mode: DiscountMode;
  diskon_value: number;
}

export interface ImportOCRWizardProps {
  open: boolean;
  initialFiles?: File[];
  currentHeader: {
    tanggal: string;
    nomorNota: string;
    supplierId: string | null;
    diskonGlobalMode: DiscountMode;
    diskonGlobalValue: number;
    totalSupplier: number;
  };
  suppliers: Array<{ id: string; nama: string; kontak?: string | null }>;
  onClose: () => void;
  onComplete: (payload: { items: OcrImportedItem[]; headerUpdates: OcrHeaderUpdates }) => void;
}

const CUSTOM_NOTE_STORAGE_PREFIX = 'bms:ocr-custom-note:';

function getMaxDimensionForMode(mode: OcrMode): number {
  return mode === 'accurate' ? 2048 : 1800;
}

function getQualityForMode(mode: OcrMode): number {
  return mode === 'accurate' ? 0.86 : 0.82;
}

function getStorageKey(supplierId: string): string {
  return `${CUSTOM_NOTE_STORAGE_PREFIX}${supplierId}`;
}

function extractImageFilesFromClipboard(e: ClipboardEvent): File[] {
  const items = Array.from(e.clipboardData?.items ?? []);
  const files: File[] = [];
  for (const item of items) {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) continue;
    const raw = item.getAsFile();
    if (!raw) continue;
    const ext = raw.type.includes('png') ? 'png' : raw.type.includes('webp') ? 'webp' : 'jpg';
    const namedFile =
      raw.name && raw.name.trim().length > 0
        ? raw
        : new File([raw], `paste-nota-${Date.now()}-${files.length + 1}.${ext}`, {
            type: raw.type || `image/${ext}`,
          });
    if (isSupportedOcrImageFile(namedFile)) {
      files.push(namedFile);
    }
  }
  return files;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0,
  );
}

export default function ImportOCRWizard({
  open,
  initialFiles,
  currentHeader,
  suppliers,
  onClose,
  onComplete,
}: ImportOCRWizardProps) {
  const isAdmin = useAuthStore((state) => state.isAdmin());

  const [photos, setPhotos] = useState<OcrPhotoEntry[]>([]);
  const [mode, setMode] = useState<OcrMode>('default');
  const [deferAutoScan, setDeferAutoScan] = useState(false);
  const [hasEnteredReview, setHasEnteredReview] = useState(false);
  const [hasManualEdits, setHasManualEdits] = useState(false);
  const [reviewTab, setReviewTab] = useState<OcrReviewFilterTab>('all');
  const [activePreviewPage, setActivePreviewPage] = useState(0);
  const [headerExpanded, setHeaderExpanded] = useState(false);
  const [jumpTarget, setJumpTarget] = useState<{ rowId: string; seq: number } | null>(null);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [pendingRescanPhotos, setPendingRescanPhotos] = useState<OcrPhotoEntry[] | null>(null);

  const [customNote, setCustomNote] = useState('');
  const [rememberCustomNote, setRememberCustomNote] = useState(true);
  const [isProcessingImages, setIsProcessingImages] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isNotConfiguredError, setIsNotConfiguredError] = useState(false);

  // Reference data
  const [catalog, setCatalog] = useState<InventoryItem[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; nama: string }>>([]);
  const [itemHints, setItemHints] = useState<string[]>([]);

  // OCR result & review state
  const [ocrModels, setOcrModels] = useState<{ default: string | null; accurate: string | null }>({
    default: null,
    accurate: null,
  });
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [highlightedQtyWritten, setHighlightedQtyWritten] = useState<number | null>(null);
  const [highlightDiscountPerUnit, setHighlightDiscountPerUnit] = useState<number | null>(null);
  const [rows, setRows] = useState<OcrReviewRow[]>([]);
  const [header, setHeader] = useState<OcrHeaderState>({
    tanggal: currentHeader.tanggal,
    applyTanggal: false,
    nomorNota: '',
    applyNomorNota: false,
    supplierId: currentHeader.supplierId || '',
    applySupplier: false,
    diskonGlobalMode: 'rp',
    diskonGlobalValue: 0,
    applyDiskonGlobal: false,
    totalSupplier: 0,
    applyTotalSupplier: false,
  });

  const modalRef = useRef<HTMLDivElement>(null);
  const stayButtonRef = useRef<HTMLButtonElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);
  const initialFilesHandledRef = useRef(false);
  const photosRef = useRef<OcrPhotoEntry[]>([]);
  const catalogRef = useRef<InventoryItem[]>([]);
  const categoriesRef = useRef<Array<{ id: string; nama: string }>>([]);
  const itemHintsRef = useRef<string[]>([]);
  const referenceReadyRef = useRef<Promise<void> | null>(null);
  const jumpSeqRef = useRef(0);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => {
    catalogRef.current = catalog;
  }, [catalog]);
  useEffect(() => {
    categoriesRef.current = categories;
  }, [categories]);
  useEffect(() => {
    itemHintsRef.current = itemHints;
  }, [itemHints]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === currentHeader.supplierId) ?? null,
    [suppliers, currentHeader.supplierId],
  );

  const viewState: 'empty' | 'queued' | 'review' =
    photos.length === 0
      ? 'empty'
      : hasEnteredReview || !deferAutoScan
        ? 'review'
        : 'queued';

  // Restore focus when modal closes
  useEffect(() => {
    if (open) {
      previousActiveElementRef.current = document.activeElement as HTMLElement | null;
      return;
    }
    const prev = previousActiveElementRef.current;
    previousActiveElementRef.current = null;
    if (prev && typeof prev.focus === 'function') {
      window.setTimeout(() => prev.focus(), 0);
    }
  }, [open]);

  // Focus "Tetap di Sini" by default when close confirm opens
  useEffect(() => {
    if (showCloseConfirm) {
      window.setTimeout(() => stayButtonRef.current?.focus(), 0);
    }
  }, [showCloseConfirm]);

  // Load catalog, categories, supplier hints & saved custom note on open
  useEffect(() => {
    if (!open) {
      initialFilesHandledRef.current = false;
      referenceReadyRef.current = null;
      setPhotos([]);
      setMode('default');
      setDeferAutoScan(false);
      setHasEnteredReview(false);
      setHasManualEdits(false);
      setReviewTab('all');
      setActivePreviewPage(0);
      setHeaderExpanded(false);
      setJumpTarget(null);
      setShowCloseConfirm(false);
      setPendingRescanPhotos(null);
      setError(null);
      setIsNotConfiguredError(false);
      setRows([]);
      setWarnings([]);
      setOcrModels({ default: null, accurate: null });
      setModelUsed(null);
      setDurationMs(null);
      setHighlightedQtyWritten(null);
      setHighlightDiscountPerUnit(null);
      return;
    }

    let cancelled = false;

    if (currentHeader.supplierId) {
      try {
        const saved = localStorage.getItem(getStorageKey(currentHeader.supplierId));
        setCustomNote(saved || '');
      } catch {
        setCustomNote('');
      }
    } else {
      setCustomNote('');
    }

    const loadRefPromise = Promise.all([
      inventoryApi.getAllForMatching(),
      kategoriApi.getAll(),
      currentHeader.supplierId
        ? purchasesApi.getSupplierItemHints(currentHeader.supplierId)
        : Promise.resolve([]),
      fetchApi('/api/purchasing/ocr-invoice', { method: 'GET', cache: 'no-store' })
        .then(async (res) => {
          if (!res.ok) return null;
          const json = (await res.json().catch(() => ({}))) as {
            data?: { modelDefault?: string; modelAccurate?: string };
          };
          return json.data ?? null;
        })
        .catch(() => null),
    ])
      .then(([catalogRes, catRes, hints, modelConfig]) => {
        if (cancelled) return;
        if (catalogRes.data) {
          setCatalog(catalogRes.data);
          catalogRef.current = catalogRes.data;
        }
        if (catRes.data) {
          setCategories(catRes.data);
          categoriesRef.current = catRes.data;
        }
        setItemHints(hints);
        itemHintsRef.current = hints;
        if (modelConfig) {
          setOcrModels({
            default: modelConfig.modelDefault || null,
            accurate: modelConfig.modelAccurate || null,
          });
        }
      })
      .catch((err) => {
        console.error('[ImportOCRWizard] Gagal memuat data referensi:', err);
      });

    referenceReadyRef.current = loadRefPromise;

    return () => {
      cancelled = true;
    };
  }, [open, currentHeader.supplierId]);

  const runScan = useCallback(
    async (targetMode: OcrMode, overridePhotos?: OcrPhotoEntry[]) => {
      const activePhotos = overridePhotos ?? photosRef.current;
      if (activePhotos.length === 0) {
        setError('Tambahkan minimal 1 foto nota terlebih dahulu.');
        return;
      }

      setHasEnteredReview(true);
      setIsScanning(true);
      setError(null);
      setIsNotConfiguredError(false);
      setPendingRescanPhotos(null);

      // Persist or clear custom note in localStorage per supplierId
      if (currentHeader.supplierId) {
        try {
          if (rememberCustomNote && customNote.trim()) {
            localStorage.setItem(getStorageKey(currentHeader.supplierId), customNote.trim());
          } else if (!rememberCustomNote) {
            localStorage.removeItem(getStorageKey(currentHeader.supplierId));
          }
        } catch {
          // ignore storage quota errors
        }
      }

      try {
        // Avoid redundant double re-encoding when target dimension & quality already match
        const targetMaxDim = getMaxDimensionForMode(targetMode);
        const targetQuality = getQualityForMode(targetMode);
        let didReencode = false;
        const preparedPhotos: OcrPhotoEntry[] = [];
        for (const photo of activePhotos) {
          if (photo.encodedMaxDim === targetMaxDim && photo.encodedQuality === targetQuality) {
            preparedPhotos.push(photo);
          } else {
            didReencode = true;
            const prepared = await prepareOcrImage(photo.file, {
              maxDimension: targetMaxDim,
              quality: targetQuality,
              rotation: photo.rotation,
              highContrast: photo.highContrast,
            });
            preparedPhotos.push({
              ...photo,
              prepared,
              encodedMaxDim: targetMaxDim,
              encodedQuality: targetQuality,
            });
          }
        }
        if (didReencode || overridePhotos) {
          setPhotos(preparedPhotos);
          photosRef.current = preparedPhotos;
        }

        // Wait briefly for reference hints if still loading? Run OCR in parallel with catalog load!
        const resPromise = fetchApi('/api/purchasing/ocr-invoice', {
          method: 'POST',
          body: JSON.stringify({
            mode: targetMode,
            images: preparedPhotos.map((p) => ({
              mimeType: p.prepared.mimeType,
              data: p.prepared.base64,
            })),
            supplierNameHint: selectedSupplier?.nama || undefined,
            itemHints: itemHintsRef.current.length > 0 ? itemHintsRef.current : undefined,
            customNote: customNote.trim() || undefined,
          }),
        });

        const [res] = await Promise.all([
          resPromise,
          referenceReadyRef.current ?? Promise.resolve(),
        ]);

        const json = (await res.json().catch(() => ({}))) as {
          data?: OcrInvoiceResult;
          meta?: { modelUsed?: string; mode?: OcrMode; durationMs?: number };
          error?: string;
          code?: string;
        };

        if (!res.ok || !json.data) {
          if (res.status === 503 && json.code === 'OCR_NOT_CONFIGURED') {
            setIsNotConfiguredError(true);
          }
          throw new Error(json.error || `Gagal memindai nota (HTTP ${res.status}).`);
        }

        const extracted = json.data;
        const currentCatalog = catalogRef.current;
        const currentCategories = categoriesRef.current;
        const matchResults = matchOcrItemsWithCatalog(extracted.items, currentCatalog, 5);
        const defaultCat =
          currentCategories.find((c) => c.nama.toLowerCase() === 'umum') ??
          currentCategories[0] ??
          null;

        const mappedRows: OcrReviewRow[] = extracted.items.map((item, index) => {
          const matchResult = matchResults[index] ?? {
            status: 'unmatched' as const,
            bestCandidate: null,
            candidates: [],
          };
          const hargaBeli = item.harga_beli ?? 0;
          const isExactActive =
            matchResult.status === 'exact' &&
            matchResult.bestCandidate !== null &&
            !matchResult.bestCandidate.isDiscontinued;

          return {
            rowId: `ocr-${Date.now()}-${index}`,
            included: true,
            page_index: item.page_index ?? 0,
            nama_barang: item.nama_barang,
            raw_text: item.raw_text || '',
            satuan_raw: item.satuan_raw,
            qty: item.qty ?? 1,
            harga_beli: hargaBeli,
            is_highlighted: Boolean(item.is_highlighted),
            highlight_color: item.highlight_color,
            diskon_mode: item.diskon_mode || 'rp',
            diskon_value: item.diskon_value || 0,
            subtotal_nota: item.subtotal_nota,
            confidence: item.confidence || 'medium',
            catatan: item.catatan,
            matchResult,
            resolution: isExactActive ? 'existing' : 'pending',
            selectedInventoryId: isExactActive ? matchResult.bestCandidate!.item.id : null,
            newItemDraft: {
              nama_barang: item.nama_barang,
              harga_jual: Math.round(hargaBeli * 1.2),
              barcode: '',
              kategori: defaultCat?.nama || 'Umum',
              id_kategori: defaultCat?.id || null,
            },
          };
        });

        const matchedSupplier = matchOcrSupplier(extracted.supplier_nama, suppliers);
        const nextHeader: OcrHeaderState = {
          tanggal: extracted.tanggal || currentHeader.tanggal,
          applyTanggal: Boolean(extracted.tanggal && !currentHeader.tanggal),
          nomorNota: extracted.nomor_nota || '',
          applyNomorNota: Boolean(extracted.nomor_nota && !currentHeader.nomorNota.trim()),
          supplierId: matchedSupplier?.id || currentHeader.supplierId || '',
          applySupplier: Boolean(matchedSupplier && !currentHeader.supplierId),
          diskonGlobalMode: extracted.diskon_global_mode || 'rp',
          diskonGlobalValue: extracted.diskon_global_value || 0,
          applyDiskonGlobal: Boolean(
            (extracted.diskon_global_value || 0) > 0 && currentHeader.diskonGlobalValue <= 0,
          ),
          totalSupplier: extracted.total_nota ?? 0,
          applyTotalSupplier: Boolean(
            (extracted.total_nota ?? 0) > 0 && currentHeader.totalSupplier <= 0,
          ),
        };

        // Determine auto-open header & auto-selected tab
        const computedGross = mappedRows.reduce((sum, r) => sum + r.qty * r.harga_beli, 0);
        const computedItemDisc = mappedRows.reduce((sum, r) => {
          if (r.diskon_value <= 0) return sum;
          if (r.diskon_mode === 'persen') return sum + r.qty * r.harga_beli * (r.diskon_value / 100);
          return sum + r.qty * r.diskon_value;
        }, 0);
        const computedGlobalDisc =
          nextHeader.diskonGlobalValue <= 0
            ? 0
            : nextHeader.diskonGlobalMode === 'persen'
              ? Math.max(0, computedGross - computedItemDisc) * (nextHeader.diskonGlobalValue / 100)
              : nextHeader.diskonGlobalValue;
        const computedTotal = Math.round(
          Math.max(0, computedGross - computedItemDisc - computedGlobalDisc),
        );
        const hasTotalMismatch =
          nextHeader.totalSupplier > 0 && Math.abs(computedTotal - nextHeader.totalSupplier) > 100;
        const needsCheckCount = mappedRows.filter((r) => isRowNeedsCheck(r)).length;

        setHeader(nextHeader);
        setHeaderExpanded(hasTotalMismatch || !nextHeader.supplierId);
        setReviewTab(needsCheckCount > 0 ? 'needs_check' : 'all');
        setActivePreviewPage(0);
        setModelUsed(json.meta?.modelUsed || null);
        setDurationMs(json.meta?.durationMs ?? null);
        setWarnings(extracted.peringatan || []);
        setHighlightedQtyWritten(extracted.highlighted_qty_total_written ?? null);
        setHighlightDiscountPerUnit(extracted.highlight_discount_per_unit ?? null);
        setRows(mappedRows);
        setHasManualEdits(false);
        setMode(targetMode);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memproses scan nota OCR.');
      } finally {
        setIsScanning(false);
      }
    },
    [currentHeader, rememberCustomNote, customNote, selectedSupplier, suppliers],
  );

  const handleAddFiles = useCallback(
    async (files: File[], options?: { forceAutoScan?: boolean }) => {
      const validFiles: File[] = [];
      for (const file of files) {
        if (!isSupportedOcrImageFile(file)) {
          toast.error(`File "${file.name}" tidak didukung. Gunakan JPG, PNG, atau WebP.`);
          continue;
        }
        validFiles.push(file);
      }
      if (validFiles.length === 0) return;

      const currentPhotos = photosRef.current;
      const remainingSlots = Math.max(0, OCR_MAX_IMAGES - currentPhotos.length);
      if (remainingSlots === 0) {
        toast.error(`Maksimal ${OCR_MAX_IMAGES} foto nota dalam satu kali scan.`);
        return;
      }

      const toProcess = validFiles.slice(0, remainingSlots);
      if (validFiles.length > remainingSlots) {
        toast.warning(
          `Hanya ${remainingSlots} foto pertama yang ditambahkan (maks. ${OCR_MAX_IMAGES}).`,
        );
      }

      setIsProcessingImages(true);
      setError(null);
      try {
        const maxDim = getMaxDimensionForMode(mode);
        const quality = getQualityForMode(mode);
        const preparedEntries: OcrPhotoEntry[] = [];
        for (const file of toProcess) {
          const prepared = await prepareOcrImage(file, {
            maxDimension: maxDim,
            quality,
            rotation: 0,
            highContrast: false,
          });
          preparedEntries.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            rotation: 0,
            highContrast: false,
            prepared,
            encodedMaxDim: maxDim,
            encodedQuality: quality,
          });
        }

        const nextPhotos = [...photosRef.current, ...preparedEntries].slice(0, OCR_MAX_IMAGES);
        setPhotos(nextPhotos);
        photosRef.current = nextPhotos;

        const shouldAutoScan = options?.forceAutoScan ?? !deferAutoScan;
        if (shouldAutoScan) {
          if (hasEnteredReview && hasManualEdits && rows.length > 0) {
            setPendingRescanPhotos(nextPhotos);
          } else {
            void runScan(mode, nextPhotos);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memproses gambar nota.');
      } finally {
        setIsProcessingImages(false);
      }
    },
    [mode, deferAutoScan, hasEnteredReview, hasManualEdits, rows.length, runScan],
  );

  // Process initial dropped/pasted files once per open (always auto-scan!)
  useEffect(() => {
    if (!open || !initialFiles || initialFiles.length === 0 || initialFilesHandledRef.current) {
      return;
    }
    initialFilesHandledRef.current = true;
    void handleAddFiles(initialFiles, { forceAutoScan: true });
  }, [open, initialFiles, handleAddFiles]);

  // Internal clipboard paste handler while modal is open
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isScanning || isSubmitting) return;
      const imageFiles = extractImageFilesFromClipboard(e);
      if (imageFiles.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      void handleAddFiles(imageFiles);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [open, isScanning, isSubmitting, handleAddFiles]);

  const handleRotatePhoto = useCallback(
    async (id: string) => {
      const target = photosRef.current.find((p) => p.id === id);
      if (!target) return;
      const nextRotation = (target.rotation + 90) % 360;
      const maxDim = getMaxDimensionForMode(mode);
      const quality = getQualityForMode(mode);
      setIsProcessingImages(true);
      try {
        const prepared = await prepareOcrImage(target.file, {
          maxDimension: maxDim,
          quality,
          rotation: nextRotation,
          highContrast: target.highContrast,
        });
        setPhotos((prev) =>
          prev.map((p) =>
            p.id === id
              ? {
                  ...p,
                  rotation: nextRotation,
                  prepared,
                  encodedMaxDim: maxDim,
                  encodedQuality: quality,
                }
              : p,
          ),
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Gagal memutar foto');
      } finally {
        setIsProcessingImages(false);
      }
    },
    [mode],
  );

  const handleToggleContrast = useCallback(
    async (id: string) => {
      const target = photosRef.current.find((p) => p.id === id);
      if (!target) return;
      const nextContrast = !target.highContrast;
      const maxDim = getMaxDimensionForMode(mode);
      const quality = getQualityForMode(mode);
      setIsProcessingImages(true);
      try {
        const prepared = await prepareOcrImage(target.file, {
          maxDimension: maxDim,
          quality,
          rotation: target.rotation,
          highContrast: nextContrast,
        });
        setPhotos((prev) =>
          prev.map((p) =>
            p.id === id
              ? {
                  ...p,
                  highContrast: nextContrast,
                  prepared,
                  encodedMaxDim: maxDim,
                  encodedQuality: quality,
                }
              : p,
          ),
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Gagal memproses kontras foto');
      } finally {
        setIsProcessingImages(false);
      }
    },
    [mode],
  );

  const handleMovePhoto = useCallback((id: string, direction: -1 | 1) => {
    setPhotos((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx < 0) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  }, []);

  const handleRemovePhoto = useCallback((id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleUpdateRow = useCallback(
    (rowId: string, patch: Partial<OcrReviewRow>, isManualEdit = true) => {
      if (isManualEdit) setHasManualEdits(true);
      setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
    },
    [],
  );

  const handleUpdateRowNewDraft = useCallback(
    (rowId: string, patch: Partial<OcrReviewRow['newItemDraft']>) => {
      setHasManualEdits(true);
      setRows((prev) =>
        prev.map((r) =>
          r.rowId === rowId ? { ...r, newItemDraft: { ...r.newItemDraft, ...patch } } : r,
        ),
      );
    },
    [],
  );

  const handleExcludeRow = useCallback((rowId: string) => {
    setHasManualEdits(true);
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, included: false } : r)));
    toast('Baris dilewati dari daftar impor.', {
      action: {
        label: 'Urungkan',
        onClick: () => {
          setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, included: true } : r)));
        },
      },
    });
  }, []);

  const handleRestoreAllExcluded = useCallback(() => {
    setHasManualEdits(true);
    setRows((prev) => prev.map((r) => ({ ...r, included: true })));
  }, []);

  const handleApplyHighlightDiscountAll = useCallback((nominalPerUnit: number) => {
    const cleanNominal = Math.max(0, Math.round(nominalPerUnit));
    setHasManualEdits(true);
    setRows((prev) =>
      prev.map((r) =>
        r.is_highlighted ? { ...r, diskon_mode: 'rp', diskon_value: cleanNominal } : r,
      ),
    );
    toast.success(
      `Diskon Rp ${cleanNominal.toLocaleString('id-ID')}/pcs diterapkan ke semua item bertanda stabilo.`,
    );
  }, []);

  const includedRows = useMemo(() => rows.filter((r) => r.included), [rows]);
  const pendingRows = useMemo(
    () => includedRows.filter((r) => r.resolution === 'pending'),
    [includedRows],
  );
  const pendingRowsCount = pendingRows.length;

  const handleJumpToNextPending = useCallback(() => {
    const firstPending = pendingRows[0];
    if (!firstPending) return;
    if (reviewTab === 'ready') {
      setReviewTab('needs_check');
    }
    if (firstPending.page_index >= 0 && firstPending.page_index < photosRef.current.length) {
      setActivePreviewPage(firstPending.page_index);
    }
    jumpSeqRef.current += 1;
    setJumpTarget({ rowId: firstPending.rowId, seq: jumpSeqRef.current });
  }, [pendingRows, reviewTab]);

  const handleRequestClose = useCallback(() => {
    if (isScanning || isSubmitting) return;
    if (rows.length > 0 && !showCloseConfirm) {
      setShowCloseConfirm(true);
      return;
    }
    setShowCloseConfirm(false);
    onClose();
  }, [isScanning, isSubmitting, rows.length, showCloseConfirm, onClose]);

  const handleConfirmImport = useCallback(async () => {
    if (includedRows.length === 0) {
      toast.error('Tidak ada baris aktif untuk dimasukkan ke keranjang.');
      return;
    }
    if (pendingRowsCount > 0) {
      handleJumpToNextPending();
      return;
    }

    const newRows = includedRows.filter((r) => r.resolution === 'new');
    for (const row of newRows) {
      if (!row.newItemDraft.nama_barang.trim()) {
        toast.error('Nama barang baru tidak boleh kosong.');
        return;
      }
      if (!row.newItemDraft.id_kategori) {
        toast.error(`Pilih kategori untuk barang baru "${row.newItemDraft.nama_barang}".`);
        return;
      }
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const createdByRowId = new Map<string, InventoryItem>();

      if (newRows.length > 0) {
        const createRes = await inventoryApi.createBatch(
          newRows.map((row) => ({
            nama_barang: row.newItemDraft.nama_barang.trim(),
            kode_barcode: row.newItemDraft.barcode.trim() || undefined,
            id_kategori: row.newItemDraft.id_kategori || undefined,
            kategori: row.newItemDraft.kategori || undefined,
            harga_jual: row.newItemDraft.harga_jual,
            harga_beli: row.harga_beli,
          })),
        );

        if (createRes.error || !createRes.data) {
          throw new Error(createRes.error?.message || 'Gagal membuat barang baru.');
        }

        const createdList = createRes.data;
        newRows.forEach((row, index) => {
          const matched =
            createdList[index] ??
            createdList.find(
              (c) =>
                c.nama_barang.trim().toLowerCase() ===
                row.newItemDraft.nama_barang.trim().toLowerCase(),
            );
          if (matched) {
            createdByRowId.set(row.rowId, matched);
          }
        });
      }

      const catalogById = new Map<string, InventoryItem>(catalog.map((c) => [c.id, c]));
      const finalItems: OcrImportedItem[] = [];

      for (const row of includedRows) {
        const resolvedItem =
          row.resolution === 'new'
            ? createdByRowId.get(row.rowId)
            : row.selectedInventoryId
              ? catalogById.get(row.selectedInventoryId)
              : undefined;

        if (!resolvedItem) {
          throw new Error(`Barang untuk baris "${row.nama_barang}" gagal ditemukan.`);
        }

        finalItems.push({
          item: resolvedItem,
          qty: row.qty > 0 ? row.qty : 1,
          harga_beli: row.harga_beli,
          diskon_mode: row.diskon_mode,
          diskon_value: row.diskon_value,
        });
      }

      const headerUpdates: OcrHeaderUpdates = {};
      if (header.applyTanggal && header.tanggal) {
        headerUpdates.tanggal = header.tanggal;
      }
      if (header.applyNomorNota && header.nomorNota.trim()) {
        headerUpdates.nomorNota = header.nomorNota.trim();
      }
      if (header.applySupplier && header.supplierId) {
        headerUpdates.supplierId = header.supplierId;
        const sup = suppliers.find((s) => s.id === header.supplierId);
        if (sup) headerUpdates.supplierNama = sup.nama;
      }
      if (header.applyDiskonGlobal) {
        headerUpdates.diskonGlobalMode = header.diskonGlobalMode;
        headerUpdates.diskonGlobalValue = header.diskonGlobalValue;
      }
      if (header.applyTotalSupplier && header.totalSupplier > 0) {
        headerUpdates.totalSupplier = header.totalSupplier;
      }

      onComplete({ items: finalItems, headerUpdates });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memasukkan hasil OCR ke keranjang.');
    } finally {
      setIsSubmitting(false);
    }
  }, [
    includedRows,
    pendingRowsCount,
    handleJumpToNextPending,
    catalog,
    header,
    suppliers,
    onComplete,
  ]);

  // Keyboard shortcuts: Escape, Ctrl+Enter, lightweight Tab focus trap
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

      // Ignore Escape/Tab if a SelectInput mobile drawer or listbox portal is open
      const hasOpenPortal = Boolean(
        document.querySelector('[data-vaul-drawer], [role="listbox"]'),
      );

      if (e.key === 'Escape') {
        if (hasOpenPortal) return;
        e.preventDefault();
        if (pendingRescanPhotos) {
          setPendingRescanPhotos(null);
        } else if (showCloseConfirm) {
          setShowCloseConfirm(false);
        } else {
          handleRequestClose();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (isScanning || isSubmitting) return;
        e.preventDefault();
        if (viewState === 'queued' && photosRef.current.length > 0) {
          void runScan(mode);
        } else if (viewState === 'review' && rows.length > 0) {
          if (pendingRowsCount > 0) {
            handleJumpToNextPending();
          } else if (includedRows.length > 0) {
            void handleConfirmImport();
          }
        }
        return;
      }

      if (e.key === 'Tab' && !hasOpenPortal && modalRef.current) {
        const focusable = getFocusableElements(modalRef.current);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !modalRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !modalRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    open,
    isScanning,
    isSubmitting,
    showCloseConfirm,
    pendingRescanPhotos,
    viewState,
    mode,
    rows.length,
    pendingRowsCount,
    includedRows.length,
    handleRequestClose,
    runScan,
    handleJumpToNextPending,
    handleConfirmImport,
  ]);

  if (!open) return null;

  const modalMaxWidth =
    viewState === 'empty'
      ? 'sm:max-w-xl'
      : viewState === 'queued'
        ? 'sm:max-w-4xl'
        : 'sm:max-w-6xl';

  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ocr-wizard-title"
        className="animate-fade-in fixed inset-0 z-[100] flex items-center justify-center bg-neutral-900/65 p-0 backdrop-blur-sm sm:p-4"
      >
        <div
          ref={modalRef}
          className={`flex h-[100dvh] w-full flex-col overflow-hidden rounded-none border-0 bg-white shadow-2xl transition-[max-width] duration-200 sm:h-auto sm:max-h-[92dvh] sm:rounded-3xl sm:border sm:border-neutral-200 dark:bg-neutral-900 sm:dark:border-neutral-800 ${modalMaxWidth}`}
        >
          {/* Compact Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-neutral-200 bg-neutral-50/80 px-4 py-3 sm:px-5 sm:py-3.5 dark:border-neutral-800 dark:bg-neutral-900/70">
            <h2
              id="ocr-wizard-title"
              className="flex items-center gap-2.5 text-base font-bold text-neutral-900 sm:text-lg dark:text-neutral-100"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-100 text-brand-600 dark:bg-brand-900/50 dark:text-brand-400">
                <IconCamera size={18} />
              </span>
              Scan Nota Pembelian
            </h2>
            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isScanning || isSubmitting}
              aria-label="Tutup modal Scan Nota"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-neutral-700 disabled:opacity-40 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
            >
              <IconX size={20} />
            </button>
          </div>

          {/* Inline Confirm: Closing with unsaved OCR results */}
          {showCloseConfirm && (
            <div
              role="alert"
              className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 sm:px-5 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <span>
                Hasil scan belum dimasukkan ke keranjang. Yakin ingin menutup dan membuang hasil?
              </span>
              <div className="flex items-center gap-2">
                <button
                  ref={stayButtonRef}
                  type="button"
                  onClick={() => setShowCloseConfirm(false)}
                  className="btn-press min-h-8 rounded-lg border border-neutral-300 bg-white px-3 font-semibold text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                >
                  Tetap di Sini
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCloseConfirm(false);
                    onClose();
                  }}
                  className="btn-press min-h-8 rounded-lg bg-rose-600 px-3 font-semibold text-white hover:bg-rose-700"
                >
                  Tutup &amp; Buang
                </button>
              </div>
            </div>
          )}

          {/* Inline Confirm: Adding page when manual edits exist */}
          {pendingRescanPhotos && (
            <div
              role="alert"
              className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-brand-200 bg-brand-50 px-4 py-2.5 text-xs text-brand-900 sm:px-5 dark:border-brand-900/60 dark:bg-brand-950/50 dark:text-brand-200"
            >
              <span>
                Menambah halaman akan memindai ulang semua {pendingRescanPhotos.length} foto dan
                mereset editan manual. Lanjutkan?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPendingRescanPhotos(null)}
                  className="btn-press min-h-8 rounded-lg border border-neutral-300 bg-white px-3 font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
                >
                  Nanti Saja
                </button>
                <button
                  type="button"
                  onClick={() => void runScan(mode, pendingRescanPhotos)}
                  className="btn-press min-h-8 rounded-lg bg-brand-600 px-3 font-semibold text-white hover:bg-brand-700"
                >
                  Scan Ulang Semua
                </button>
              </div>
            </div>
          )}

          {/* Error Banner (non-empty state or upload error) */}
          {error && viewState !== 'review' && (
            <div
              role="alert"
              className="mx-4 mt-3 flex shrink-0 items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 sm:mx-5 sm:text-sm dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
            >
              <IconAlertCircle size={18} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {error && viewState === 'review' && rows.length > 0 && (
            <div
              role="alert"
              className="mx-4 mt-3 flex shrink-0 items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 sm:mx-5 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
            >
              <IconAlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Scrollable Body */}
          <div className="custom-scrollbar flex-1 overflow-auto p-3 scroll-pb-28 sm:p-5">
            {viewState === 'review' ? (
              <OcrReviewStep
                photos={photos}
                warnings={warnings}
                highlightedQtyWritten={highlightedQtyWritten}
                highlightDiscountPerUnit={highlightDiscountPerUnit}
                header={header}
                onHeaderChange={(patch) => {
                  setHasManualEdits(true);
                  setHeader((prev) => ({ ...prev, ...patch }));
                }}
                rows={rows}
                onUpdateRow={handleUpdateRow}
                onUpdateRowNewDraft={handleUpdateRowNewDraft}
                onExcludeRow={handleExcludeRow}
                onRestoreAllExcluded={handleRestoreAllExcluded}
                onApplyHighlightDiscountAll={handleApplyHighlightDiscountAll}
                catalog={catalog}
                suppliers={suppliers}
                categories={categories}
                isScanning={isScanning}
                scanError={error}
                isProcessingImages={isProcessingImages}
                onAddFiles={(files) => void handleAddFiles(files)}
                onRotatePhoto={(id) => void handleRotatePhoto(id)}
                onToggleContrast={(id) => void handleToggleContrast(id)}
                onRescan={(targetMode) => void runScan(targetMode ?? mode)}
                onBackToUpload={() => {
                  setHasEnteredReview(false);
                  setDeferAutoScan(true);
                }}
                reviewTab={reviewTab}
                onReviewTabChange={setReviewTab}
                activePage={activePreviewPage}
                onActivePageChange={setActivePreviewPage}
                headerExpanded={headerExpanded}
                onHeaderExpandedChange={setHeaderExpanded}
                jumpTarget={jumpTarget}
              />
            ) : (
              <OcrUploadStep
                photos={photos}
                mode={mode}
                onModeChange={setMode}
                deferAutoScan={deferAutoScan}
                onDeferAutoScanChange={setDeferAutoScan}
                modelDefault={ocrModels.default}
                modelAccurate={ocrModels.accurate}
                customNote={customNote}
                onCustomNoteChange={setCustomNote}
                rememberCustomNote={rememberCustomNote}
                onRememberCustomNoteChange={setRememberCustomNote}
                hasSupplierContext={Boolean(selectedSupplier)}
                supplierName={selectedSupplier?.nama || ''}
                itemHintsCount={itemHints.length}
                isAdmin={isAdmin}
                isProcessingImages={isProcessingImages}
                isNotConfiguredError={isNotConfiguredError}
                onAddFiles={(files) => void handleAddFiles(files)}
                onRotatePhoto={(id) => void handleRotatePhoto(id)}
                onToggleContrast={(id) => void handleToggleContrast(id)}
                onMovePhoto={handleMovePhoto}
                onRemovePhoto={handleRemovePhoto}
              />
            )}
          </div>

          {/* Sticky Footer with safe-area padding */}
          {viewState !== 'empty' && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-neutral-200 bg-neutral-50/85 px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-5 sm:pb-3 dark:border-neutral-800 dark:bg-neutral-900/80">
              {/* Left meta / rescan action */}
              <div className="flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                {viewState === 'review' && (
                  <>
                    <span
                      title={isAdmin && modelUsed ? modelUsed : undefined}
                      className="hidden sm:inline"
                    >
                      Mode: <strong>{mode === 'accurate' ? 'Ekstra Teliti' : 'Standar'}</strong>
                      {durationMs != null ? ` · ${(durationMs / 1000).toFixed(1)}s` : ''}
                    </span>
                    <button
                      type="button"
                      disabled={isScanning || isSubmitting}
                      onClick={() => void runScan('accurate')}
                      className="btn-press inline-flex min-h-9 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                    >
                      {isScanning ? (
                        <IconRefresh size={13} className="animate-spin" />
                      ) : (
                        <IconSparkles size={13} />
                      )}
                      {mode === 'accurate' ? 'Scan Ulang' : 'Scan Teliti'}
                    </button>
                  </>
                )}
                {viewState === 'queued' && (
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => setPhotos([])}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-neutral-600 hover:bg-neutral-200/60 dark:text-neutral-300"
                  >
                    <IconArrowLeft size={14} />
                    Kosongkan
                  </button>
                )}
              </div>

              {/* Right CTA buttons */}
              <div className="flex flex-1 items-center justify-end gap-2 sm:flex-initial">
                <Button
                  variant="subtle"
                  size="sm"
                  disabled={isScanning || isSubmitting}
                  onClick={handleRequestClose}
                  className="min-h-10"
                >
                  Batal
                </Button>

                {viewState === 'queued' ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={photos.length === 0 || isProcessingImages || isScanning}
                    rightIcon={<IconArrowRight size={16} />}
                    onClick={() => void runScan(mode)}
                    className="min-h-10 flex-1 sm:flex-initial"
                  >
                    Mulai Scan ({photos.length})
                  </Button>
                ) : pendingRowsCount > 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isScanning || isSubmitting}
                    onClick={handleJumpToNextPending}
                    className="min-h-10 flex-1 bg-amber-600 hover:bg-amber-700 sm:flex-initial"
                  >
                    Cek {pendingRowsCount} Barang Lagi
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={includedRows.length === 0 || isScanning || isSubmitting}
                    leftIcon={
                      isSubmitting ? (
                        <IconRefresh size={16} className="animate-spin" />
                      ) : (
                        <IconCheck size={16} />
                      )
                    }
                    onClick={() => void handleConfirmImport()}
                    className="min-h-10 flex-1 sm:flex-initial"
                  >
                    {isSubmitting ? (
                      'Memproses...'
                    ) : (
                      <>
                        Masukkan ke Keranjang ({includedRows.length})
                        <span className="ml-1.5 hidden rounded bg-white/20 px-1 py-0.5 text-[10px] font-medium sm:inline">
                          Ctrl+Enter
                        </span>
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
}
