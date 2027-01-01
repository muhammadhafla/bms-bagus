'use client';

import { useState, useEffect, useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { Drawer } from 'vaul';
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
import { Button, useConfirm } from '@/components/ui';
import { Portal } from '@/components/ui/Portal';
import { getVaulTopLayerGuardProps } from '@/components/ui/vaulOverlayGuards';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useBackButtonGuard } from '@/hooks/useBackButtonGuard';
import { inventoryApi, kategoriApi, purchasesApi, resolveDefaultKategori } from '@/lib/api';
import { ocrAliasesApi, type SupplierOcrAlias, type UpsertSupplierOcrAliasInput } from '@/lib/api/ocr-aliases';
import { fetchApi } from '@/lib/fetchApi';
import { useAuthStore } from '@/lib/auth';
import {
  buildPreviousPageContext,
  extractCleanAliasKey,
  matchOcrItemsWithCatalog,
  matchOcrSupplier,
  normalizeOcrAlias,
  OCR_MAX_IMAGES,
  OCR_MAX_PROMPT_ALIASES,
  type OcrInvoiceResult,
  type OcrMode,
  type SupplierOcrAliasRule,
} from '@/lib/utils/ocr-invoice';
import { isSupportedOcrImageFile, prepareOcrImage, type PreparedOcrImage } from '@/lib/utils/ocr-image';
import type { DiscountMode } from '@/lib/utils/pembelian-discount';
import type { InventoryItem } from '@/types/inventory';
import { OcrUploadStep, type OcrFileSource, type OcrPhotoEntry } from './ocr/OcrUploadStep';
import {
  OcrReviewStep,
  isRowNeedsCheck,
  type OcrHeaderState,
  type OcrReviewFilterTab,
  type OcrReviewRow,
  type OcrValidationErrors,
} from './ocr/OcrReviewStep';
import {
  getMaxDimensionForMode,
  getQualityForMode,
  mergeScannedHeader,
  mergeScannedRows,
  preparePhotosForTargetMode,
  selectPhotosForScan,
} from './ocr/ocrScanHelpers';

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
  lockTanggal?: boolean;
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
const emptySubscribe = () => () => {};

function getStorageKey(supplierId: string): string {
  return `${CUSTOM_NOTE_STORAGE_PREFIX}${supplierId}`;
}

function computePhotoFingerprint(prepared: PreparedOcrImage): string {
  const b64 = prepared.base64;
  const mid = Math.floor(b64.length / 2);
  return `${prepared.sizeBytes}:${b64.slice(0, 64)}:${b64.slice(mid, mid + 64)}:${b64.slice(-64)}`;
}

function extractImageFilesFromClipboard(e: ClipboardEvent): File[] {
  const items = Array.from(e.clipboardData?.items ?? []);
  const files: File[] = [];
  for (const item of items) {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) continue;
    const raw = item.getAsFile();
    if (!raw) continue;
    const rawType = raw.type.toLowerCase();
    const ext = rawType.includes('png')
      ? 'png'
      : rawType.includes('webp')
        ? 'webp'
        : rawType.includes('heif')
          ? 'heif'
          : rawType.includes('heic')
            ? 'heic'
            : 'jpg';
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

function toAliasRules(aliases: SupplierOcrAlias[]): SupplierOcrAliasRule[] {
  return aliases.map((a) => ({
    raw_alias: a.raw_alias,
    normalized_alias: a.normalized_alias,
    inventory_id: a.inventory_id,
    usage_count: a.usage_count,
  }));
}

function buildPromptAliases(aliases: SupplierOcrAlias[]) {
  return aliases
    .filter((a) => a.inventory?.nama_barang && !a.inventory.is_discontinued)
    .slice(0, OCR_MAX_PROMPT_ALIASES)
    .map((a) => ({
      alias: a.raw_alias,
      targetName: a.inventory!.nama_barang,
    }));
}

function computeHeaderTotal(
  rows: OcrReviewRow[],
  diskonGlobalMode: DiscountMode,
  diskonGlobalValue: number,
): number {
  const active = rows.filter((r) => r.included);
  const gross = active.reduce((sum, r) => sum + r.qty * r.harga_beli, 0);
  const itemDisc = active.reduce((sum, r) => {
    if (r.diskon_value <= 0) return sum;
    if (r.diskon_mode === 'persen') return sum + r.qty * r.harga_beli * (r.diskon_value / 100);
    return sum + r.qty * r.diskon_value;
  }, 0);
  const globalDisc =
    diskonGlobalValue <= 0
      ? 0
      : diskonGlobalMode === 'persen'
        ? Math.max(0, gross - itemDisc) * (diskonGlobalValue / 100)
        : diskonGlobalValue;
  return Math.round(Math.max(0, gross - itemDisc - globalDisc));
}

function mapExtractedItemsToRows(
  extractedItems: OcrInvoiceResult['items'],
  catalog: InventoryItem[],
  categories: Array<{ id: string; nama: string; is_default?: boolean }>,
  supplierAliases: SupplierOcrAlias[],
  pageIndexOverride?: { mode: 'offset'; offset: number } | { mode: 'fixed'; pageIndex: number },
): OcrReviewRow[] {
  const matchResults = matchOcrItemsWithCatalog(
    extractedItems,
    catalog,
    5,
    toAliasRules(supplierAliases),
  );
  const defaultCat = resolveDefaultKategori(categories);
  const stamp = Date.now();

  return extractedItems.map((item, index) => {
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
    const matchedByAlias = Boolean(
      matchResult.bestCandidate?.matchReasons.some((r) => r.toLowerCase().includes('alias')),
    );
    const resolvedPageIndex =
      pageIndexOverride?.mode === 'fixed'
        ? pageIndexOverride.pageIndex
        : pageIndexOverride?.mode === 'offset'
          ? pageIndexOverride.offset + (item.page_index ?? 0)
          : item.page_index ?? 0;

    return {
      rowId: `ocr-${stamp}-${resolvedPageIndex}-${index}`,
      included: true,
      page_index: resolvedPageIndex,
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
      wasManuallyMatched: false,
      wasManuallyEdited: false,
      matchedByAlias: isExactActive && matchedByAlias,
      newItemDraft: {
        nama_barang: item.nama_barang,
        harga_jual: Math.round(hargaBeli * 1.2),
        barcode: '',
        kategori: defaultCat?.nama || '',
        id_kategori: defaultCat?.id || null,
      },
    };
  });
}

interface RunScanOptions {
  scanMode?: 'full' | 'append' | 'single_page';
  newPhotos?: OcrPhotoEntry[];
  allPhotos?: OcrPhotoEntry[];
  pageIndex?: number;
}

export default function ImportOCRWizard({
  open,
  initialFiles,
  lockTanggal = false,
  currentHeader,
  suppliers,
  onClose,
  onComplete,
}: ImportOCRWizardProps) {
  const confirm = useConfirm();
  const isAdmin = useAuthStore((state) => state.isAdmin());
  const isDesktop = useMediaQuery('(min-width: 640px)');
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [photos, setPhotos] = useState<OcrPhotoEntry[]>([]);
  const [mode, setMode] = useState<OcrMode>('default');
  const [deferAutoScan, setDeferAutoScan] = useState(false);
  const [isCameraQueueMode, setIsCameraQueueMode] = useState(false);
  const [hasEnteredReview, setHasEnteredReview] = useState(false);
  const [reviewTab, setReviewTab] = useState<OcrReviewFilterTab>('all');
  const [activePreviewPage, setActivePreviewPage] = useState(0);
  const [headerExpanded, setHeaderExpanded] = useState(false);
  const [jumpTarget, setJumpTarget] = useState<{ rowId: string; seq: number } | null>(null);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [pendingRescanConfirm, setPendingRescanConfirm] = useState<{
    targetMode: OcrMode;
    scanMode: 'full' | 'single_page';
    pageIndex?: number;
  } | null>(null);
  const [rotatedPhotoIds, setRotatedPhotoIds] = useState<Set<string>>(() => new Set());
  const [photosModifiedSinceReview, setPhotosModifiedSinceReview] = useState(false);
  const [pinnedNewRowIds, setPinnedNewRowIds] = useState<Set<string>>(() => new Set());
  const [validationErrors, setValidationErrors] = useState<OcrValidationErrors>({});
  const [mobileNavHost, setMobileNavHost] = useState<HTMLDivElement | null>(null);

  const [customNote, setCustomNote] = useState('');
  const [rememberCustomNote, setRememberCustomNote] = useState(true);
  const [supplierAliases, setSupplierAliases] = useState<SupplierOcrAlias[]>([]);
  const [isProcessingImages, setIsProcessingImages] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isNotConfiguredError, setIsNotConfiguredError] = useState(false);

  // Reference data
  const [catalog, setCatalog] = useState<InventoryItem[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; nama: string; is_default?: boolean }>>([]);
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
  const rescanCancelRef = useRef<HTMLButtonElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);
  const initialFilesHandledRef = useRef(false);
  const photosRef = useRef<OcrPhotoEntry[]>([]);
  const rowsRef = useRef<OcrReviewRow[]>([]);
  const headerRef = useRef<OcrHeaderState>(header);
  const catalogRef = useRef<InventoryItem[]>([]);
  const categoriesRef = useRef<Array<{ id: string; nama: string; is_default?: boolean }>>([]);
  const itemHintsRef = useRef<string[]>([]);
  const supplierAliasesRef = useRef<SupplierOcrAlias[]>([]);
  const loadedAliasSupplierIdRef = useRef<string | null>(null);
  const customNoteManuallyEditedRef = useRef(false);
  const manualHeaderFieldsRef = useRef<Set<keyof OcrHeaderState>>(new Set());
  const referenceReadyRef = useRef<Promise<void> | null>(null);
  const jumpSeqRef = useRef(0);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  useEffect(() => {
    headerRef.current = header;
  }, [header]);
  useEffect(() => {
    catalogRef.current = catalog;
  }, [catalog]);
  useEffect(() => {
    categoriesRef.current = categories;
  }, [categories]);
  useEffect(() => {
    itemHintsRef.current = itemHints;
  }, [itemHints]);
  useEffect(() => {
    supplierAliasesRef.current = supplierAliases;
  }, [supplierAliases]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === (header.supplierId || currentHeader.supplierId)) ?? null,
    [suppliers, header.supplierId, currentHeader.supplierId],
  );

  const viewState: 'empty' | 'queued' | 'review' =
    photos.length === 0
      ? 'empty'
      : hasEnteredReview || !deferAutoScan
        ? 'review'
        : 'queued';

  const useVaulDrawer = mounted && !isDesktop && viewState !== 'review';
  const { keyboardInset, viewportHeight } = useKeyboardInset(open && !isDesktop);
  const isMobileKeyboardOpen = !isDesktop && keyboardInset > 0 && viewportHeight > 0;
  useBodyScrollLock(open && !useVaulDrawer);

  // Refs mirroring dynamic state so mobile Back guard never re-registers on state churn
  const isScanningRef = useRef(isScanning);
  const isSubmittingRef = useRef(isSubmitting);
  const showCloseConfirmRef = useRef(showCloseConfirm);
  const pendingRescanConfirmRef = useRef(pendingRescanConfirm);

  useEffect(() => {
    isScanningRef.current = isScanning;
  }, [isScanning]);
  useEffect(() => {
    isSubmittingRef.current = isSubmitting;
  }, [isSubmitting]);
  useEffect(() => {
    showCloseConfirmRef.current = showCloseConfirm;
  }, [showCloseConfirm]);
  useEffect(() => {
    pendingRescanConfirmRef.current = pendingRescanConfirm;
  }, [pendingRescanConfirm]);

  // Move initial focus inside modal on open & restore focus on close
  useEffect(() => {
    if (open) {
      previousActiveElementRef.current = document.activeElement as HTMLElement | null;
      const timer = window.setTimeout(() => {
        if (!modalRef.current) return;
        const focusable = getFocusableElements(modalRef.current);
        if (focusable.length > 0) {
          focusable[0].focus();
        } else {
          modalRef.current.focus();
        }
      }, 20);
      return () => window.clearTimeout(timer);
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

  // Focus safe cancel button by default when rescan confirm opens
  useEffect(() => {
    if (pendingRescanConfirm) {
      window.setTimeout(() => rescanCancelRef.current?.focus(), 0);
    }
  }, [pendingRescanConfirm]);

  /**
   * Re-match pending / non-manual rows against a supplier's alias dictionary at 0 AI token cost.
   */
  const loadAndRematchSupplierAliases = useCallback(
    async (supplierId: string, options?: { rematchExistingRows?: boolean }) => {
      if (!supplierId || loadedAliasSupplierIdRef.current === supplierId) return;
      loadedAliasSupplierIdRef.current = supplierId;

      try {
        const ctx = await ocrAliasesApi.getSupplierOcrContext(supplierId);
        setSupplierAliases(ctx.aliases);
        supplierAliasesRef.current = ctx.aliases;

        // Load DB custom note unless user already typed manually
        if (!customNoteManuallyEditedRef.current) {
          if (ctx.customNote) {
            setCustomNote(ctx.customNote);
          } else {
            try {
              const localSaved = localStorage.getItem(getStorageKey(supplierId));
              if (localSaved) setCustomNote(localSaved);
            } catch {
              // ignore storage errors
            }
          }
        }

        if (options?.rematchExistingRows && ctx.aliases.length > 0 && rowsRef.current.length > 0) {
          const rules = toAliasRules(ctx.aliases);
          let rematchedCount = 0;
          setRows((prev) => {
            const toMatch = prev.filter((r) => !r.wasManuallyMatched && r.resolution !== 'new');
            if (toMatch.length === 0) return prev;
            const results = matchOcrItemsWithCatalog(toMatch, catalogRef.current, 5, rules);
            const resultByRowId = new Map(toMatch.map((r, i) => [r.rowId, results[i]]));

            return prev.map((row) => {
              const res = resultByRowId.get(row.rowId);
              if (!res) return row;
              const isAliasHit = Boolean(
                res.bestCandidate?.matchReasons.some((m) => m.toLowerCase().includes('alias')),
              );
              if (!isAliasHit) return row;
              const isExactActive =
                res.status === 'exact' &&
                res.bestCandidate !== null &&
                !res.bestCandidate.isDiscontinued;
              if (isExactActive && row.resolution === 'pending') {
                rematchedCount += 1;
              }
              return {
                ...row,
                matchResult: res,
                resolution: isExactActive ? 'existing' : 'pending',
                selectedInventoryId: isExactActive ? res.bestCandidate!.item.id : null,
                matchedByAlias: isExactActive,
              };
            });
          });
          if (rematchedCount > 0) {
            toast.success(`${rematchedCount} barang otomatis cocok dari alias supplier.`);
          }
        }
      } catch (err) {
        console.error('[ImportOCRWizard] Gagal memuat konteks alias supplier:', err);
      }
    },
    [],
  );

  // Load catalog, categories, supplier hints & OCR alias context on open
  useEffect(() => {
    if (!open) {
      initialFilesHandledRef.current = false;
      referenceReadyRef.current = null;
      loadedAliasSupplierIdRef.current = null;
      customNoteManuallyEditedRef.current = false;
      manualHeaderFieldsRef.current = new Set();
      setPhotos([]);
      setMode('default');
      setDeferAutoScan(false);
      setIsCameraQueueMode(false);
      setHasEnteredReview(false);
      setReviewTab('all');
      setActivePreviewPage(0);
      setHeaderExpanded(false);
      setJumpTarget(null);
      setShowCloseConfirm(false);
      setPendingRescanConfirm(null);
      setRotatedPhotoIds(new Set());
      setPhotosModifiedSinceReview(false);
      setPinnedNewRowIds(new Set());
      setValidationErrors({});
      setSupplierAliases([]);
      supplierAliasesRef.current = [];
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
    setCustomNote('');

    const loadRefPromise = Promise.all([
      inventoryApi.getAllForMatching(),
      kategoriApi.getAll(),
      currentHeader.supplierId
        ? purchasesApi.getSupplierItemHints(currentHeader.supplierId)
        : Promise.resolve([]),
      currentHeader.supplierId
        ? ocrAliasesApi.getSupplierOcrContext(currentHeader.supplierId)
        : Promise.resolve({ customNote: '', aliases: [] as SupplierOcrAlias[] }),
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
      .then(([catalogRes, catRes, hints, ocrCtx, modelConfig]) => {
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
        if (currentHeader.supplierId) {
          loadedAliasSupplierIdRef.current = currentHeader.supplierId;
          setSupplierAliases(ocrCtx.aliases);
          supplierAliasesRef.current = ocrCtx.aliases;
          if (!customNoteManuallyEditedRef.current) {
            if (ocrCtx.customNote) {
              setCustomNote(ocrCtx.customNote);
            } else {
              try {
                const localSaved = localStorage.getItem(getStorageKey(currentHeader.supplierId));
                setCustomNote(localSaved || '');
              } catch {
                setCustomNote('');
              }
            }
          }
        }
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
    async (targetMode: OcrMode, options: RunScanOptions = {}) => {
      const scanMode = options.scanMode ?? 'full';
      const allPhotos = options.allPhotos ?? photosRef.current;
      const { photosToSend, singlePageIndex, appendOffset } = selectPhotosForScan(
        allPhotos,
        scanMode,
        options,
      );

      if (photosToSend.length === 0) {
        setError('Tambahkan minimal 1 foto nota terlebih dahulu.');
        return;
      }

      setHasEnteredReview(true);
      setIsCameraQueueMode(false);
      isScanningRef.current = true;
      setIsScanning(true);
      setError(null);
      setIsNotConfiguredError(false);

      // Persist custom note to DB (cross-device) & localStorage fallback
      const effectiveSupplierIdForNote = headerRef.current.supplierId || currentHeader.supplierId;
      if (effectiveSupplierIdForNote && customNoteManuallyEditedRef.current) {
        const trimmed = customNote.trim();
        try {
          if (rememberCustomNote && trimmed) {
            localStorage.setItem(getStorageKey(effectiveSupplierIdForNote), trimmed);
            void ocrAliasesApi.updateSupplierOcrCustomNote(effectiveSupplierIdForNote, trimmed);
          } else if (!rememberCustomNote) {
            localStorage.removeItem(getStorageKey(effectiveSupplierIdForNote));
            void ocrAliasesApi.updateSupplierOcrCustomNote(effectiveSupplierIdForNote, '');
          }
        } catch {
          // ignore storage quota errors
        }
      }

      try {
        // Avoid redundant double re-encoding when target dimension & quality already match
        const { preparedToSend, syncedAll } = await preparePhotosForTargetMode(
          photosToSend,
          allPhotos,
          targetMode,
          Boolean(options.allPhotos),
        );
        if (syncedAll) {
          setPhotos(syncedAll);
          photosRef.current = syncedAll;
        }

        // Build compact text snapshot (~80–150 tokens) for append or single-page rescan
        let previousContext: string | undefined;
        if (scanMode === 'append' || scanMode === 'single_page') {
          const prevSupName = suppliers.find((s) => s.id === headerRef.current.supplierId)?.nama;
          previousContext = buildPreviousPageContext(
            rowsRef.current,
            {
              supplierName: prevSupName || selectedSupplier?.nama,
              nomorNota: headerRef.current.nomorNota,
              tanggal: headerRef.current.tanggal,
            },
            scanMode === 'single_page' ? singlePageIndex : undefined,
          );
        }

        const promptAliases = buildPromptAliases(supplierAliasesRef.current);

        // Call Gemini in parallel with reference data loading on first scan
        const resPromise = fetchApi('/api/purchasing/ocr-invoice', {
          method: 'POST',
          body: JSON.stringify({
            mode: targetMode,
            images: preparedToSend.map((p) => ({
              mimeType: p.prepared.mimeType,
              data: p.prepared.base64,
            })),
            supplierNameHint: selectedSupplier?.nama || undefined,
            itemHints: itemHintsRef.current.length > 0 ? itemHintsRef.current : undefined,
            customNote: customNote.trim() || undefined,
            previousContext,
            supplierAliases: promptAliases.length > 0 ? promptAliases : undefined,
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
        const pageOverride =
          scanMode === 'append'
            ? ({ mode: 'offset', offset: appendOffset } as const)
            : scanMode === 'single_page'
              ? ({ mode: 'fixed', pageIndex: singlePageIndex } as const)
              : undefined;

        const newMappedRows = mapExtractedItemsToRows(
          extracted.items,
          catalogRef.current,
          categoriesRef.current,
          supplierAliasesRef.current,
          pageOverride,
        );

        const mergedRows = mergeScannedRows(
          scanMode,
          rowsRef.current,
          newMappedRows,
          singlePageIndex,
        );
        if (scanMode === 'full') {
          manualHeaderFieldsRef.current = new Set();
        }

        const matchedSupplier = matchOcrSupplier(extracted.supplier_nama, suppliers);
        const nextHeader = mergeScannedHeader({
          scanMode,
          extracted,
          prevHeader: headerRef.current,
          currentHeader,
          lockTanggal,
          matchedSupplierId: matchedSupplier?.id ?? null,
          manualFields: manualHeaderFieldsRef.current,
        });

        const computedTotal = computeHeaderTotal(
          mergedRows,
          nextHeader.diskonGlobalMode,
          nextHeader.diskonGlobalValue,
        );
        const hasTotalMismatch =
          nextHeader.totalSupplier > 0 && Math.abs(computedTotal - nextHeader.totalSupplier) > 100;
        const needsCheckCount = mergedRows.filter((r) => isRowNeedsCheck(r)).length;

        setHeader(nextHeader);
        headerRef.current = nextHeader;
        if (scanMode === 'full') {
          setHeaderExpanded(hasTotalMismatch || !nextHeader.supplierId);
          setActivePreviewPage(0);
          setWarnings(extracted.peringatan || []);
          setHighlightedQtyWritten(extracted.highlighted_qty_total_written ?? null);
          setHighlightDiscountPerUnit(extracted.highlight_discount_per_unit ?? null);
        } else {
          if (hasTotalMismatch) setHeaderExpanded(true);
          if (scanMode === 'append') {
            setActivePreviewPage(Math.max(0, allPhotos.length - 1));
          }
          if ((extracted.peringatan?.length ?? 0) > 0) {
            setWarnings((prev) => Array.from(new Set([...prev, ...(extracted.peringatan || [])])));
          }
          if (extracted.highlighted_qty_total_written != null) {
            setHighlightedQtyWritten(extracted.highlighted_qty_total_written);
          }
          if (extracted.highlight_discount_per_unit != null) {
            setHighlightDiscountPerUnit(extracted.highlight_discount_per_unit);
          }
        }

        setReviewTab(needsCheckCount > 0 ? 'needs_check' : 'all');
        setModelUsed(json.meta?.modelUsed || null);
        setDurationMs(json.meta?.durationMs ?? null);
        setRows(mergedRows);
        rowsRef.current = mergedRows;
        setMode(targetMode);
        setValidationErrors({});
        setPinnedNewRowIds(new Set());
        if (scanMode === 'full') {
          setRotatedPhotoIds(new Set());
          setPhotosModifiedSinceReview(false);
        } else if (scanMode === 'single_page') {
          const rescannedPhotoId = allPhotos[singlePageIndex]?.id;
          if (rescannedPhotoId) {
            setRotatedPhotoIds((prev) => {
              if (!prev.has(rescannedPhotoId)) return prev;
              const next = new Set(prev);
              next.delete(rescannedPhotoId);
              return next;
            });
          }
        }

        // If supplier was newly detected from header, fetch its aliases & rematch at 0 AI tokens!
        if (
          nextHeader.supplierId &&
          nextHeader.supplierId !== loadedAliasSupplierIdRef.current
        ) {
          void loadAndRematchSupplierAliases(nextHeader.supplierId, {
            rematchExistingRows: true,
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memproses scan nota OCR.');
      } finally {
        isScanningRef.current = false;
        setIsScanning(false);
      }
    },
    [
      currentHeader,
      lockTanggal,
      rememberCustomNote,
      customNote,
      selectedSupplier,
      suppliers,
      loadAndRematchSupplierAliases,
    ],
  );

  const requestRescan = useCallback(
    (targetMode: OcrMode, scanMode: 'full' | 'single_page' = 'full', pageIndex?: number) => {
      const affectedRows =
        scanMode === 'single_page' && typeof pageIndex === 'number'
          ? rowsRef.current.filter((r) => r.page_index === pageIndex)
          : rowsRef.current;
      const hasManualEdits = affectedRows.some(
        (r) => r.wasManuallyMatched || r.wasManuallyEdited,
      );
      if (hasManualEdits && rowsRef.current.length > 0) {
        setPendingRescanConfirm({ targetMode, scanMode, pageIndex });
        return;
      }
      void runScan(targetMode, { scanMode, pageIndex });
    },
    [runScan],
  );

  const handleAddFiles = useCallback(
    async (
      files: File[],
      source: OcrFileSource = 'picker',
      options?: { forceAutoScan?: boolean },
    ) => {
      const validFiles: File[] = [];
      for (const file of files) {
        if (!isSupportedOcrImageFile(file)) {
          toast.error(`File "${file.name}" tidak didukung. Gunakan JPG, PNG, WebP, atau HEIC.`);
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
        const existingFingerprints = new Set(
          currentPhotos.map((p) => computePhotoFingerprint(p.prepared)),
        );
        const preparedEntries: OcrPhotoEntry[] = [];
        let skippedDuplicates = 0;

        for (const file of toProcess) {
          const prepared = await prepareOcrImage(file, {
            maxDimension: maxDim,
            quality,
            rotation: 0,
            highContrast: false,
          });
          const fp = computePhotoFingerprint(prepared);
          if (existingFingerprints.has(fp)) {
            skippedDuplicates += 1;
            continue;
          }
          existingFingerprints.add(fp);
          preparedEntries.push({
            id: `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
            file,
            rotation: 0,
            highContrast: false,
            prepared,
            encodedMaxDim: maxDim,
            encodedQuality: quality,
          });
        }

        if (skippedDuplicates > 0) {
          toast.warning(
            skippedDuplicates === 1
              ? 'Foto ini sudah ditambahkan (duplikat dilewati).'
              : `${skippedDuplicates} foto duplikat dilewati.`,
          );
        }

        if (preparedEntries.length === 0) return;

        const nextPhotos = [...photosRef.current, ...preparedEntries].slice(0, OCR_MAX_IMAGES);
        setPhotos(nextPhotos);
        photosRef.current = nextPhotos;

        const alreadyInReview = hasEnteredReview && rowsRef.current.length > 0;
        if (!hasEnteredReview && rowsRef.current.length > 0) {
          setPhotosModifiedSinceReview(true);
        }

        // Mobile camera before review enters multi-shot queue ("Foto Lagi" / "Selesai & Scan")
        if (source === 'camera' && !alreadyInReview && !options?.forceAutoScan) {
          setIsCameraQueueMode(true);
          setDeferAutoScan(true);
          return;
        }

        const shouldAutoScan = options?.forceAutoScan ?? !deferAutoScan;
        if (!shouldAutoScan) return;

        if (alreadyInReview) {
          // Mode Append: scan ONLY the newly added photo(s) + compact text snapshot!
          void runScan(mode, {
            scanMode: 'append',
            newPhotos: preparedEntries,
            allPhotos: nextPhotos,
          });
        } else {
          void runScan(mode, { scanMode: 'full', allPhotos: nextPhotos });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memproses gambar nota.');
      } finally {
        setIsProcessingImages(false);
      }
    },
    [mode, deferAutoScan, hasEnteredReview, runScan],
  );

  // Process initial dropped/pasted files once per open (always auto-scan!)
  useEffect(() => {
    if (!open || !initialFiles || initialFiles.length === 0 || initialFilesHandledRef.current) {
      return;
    }
    initialFilesHandledRef.current = true;
    void handleAddFiles(initialFiles, 'drop', { forceAutoScan: true });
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
      void handleAddFiles(imageFiles, 'drop');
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
        if (rowsRef.current.length > 0) {
          setRotatedPhotoIds((prev) => new Set(prev).add(id));
        }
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
    if (rowsRef.current.length > 0) {
      setPhotosModifiedSinceReview(true);
    }
  }, []);

  const handleRemovePhoto = useCallback((id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    setRotatedPhotoIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (rowsRef.current.length > 0) {
      setPhotosModifiedSinceReview(true);
    }
  }, []);

  const handleHeaderChange = useCallback(
    (patch: Partial<OcrHeaderState>) => {
      const sanitizedPatch = lockTanggal
        ? { ...patch, tanggal: headerRef.current.tanggal, applyTanggal: false }
        : patch;
      (Object.keys(sanitizedPatch) as Array<keyof OcrHeaderState>).forEach((k) => {
        if (lockTanggal && (k === 'tanggal' || k === 'applyTanggal')) return;
        manualHeaderFieldsRef.current.add(k);
      });
      setHeader((prev) => {
        const next = { ...prev, ...sanitizedPatch };
        headerRef.current = next;
        return next;
      });
      if (sanitizedPatch.supplierId && sanitizedPatch.supplierId !== loadedAliasSupplierIdRef.current) {
        void loadAndRematchSupplierAliases(sanitizedPatch.supplierId, {
          rematchExistingRows: true,
        });
      }
    },
    [lockTanggal, loadAndRematchSupplierAliases],
  );

  const handleUpdateRow = useCallback(
    (rowId: string, patch: Partial<OcrReviewRow>, isManualEdit?: boolean) => {
      setRows((prev) =>
        prev.map((r) =>
          r.rowId === rowId
            ? {
                ...r,
                ...patch,
                ...(isManualEdit ? { wasManuallyEdited: true } : {}),
              }
            : r,
        ),
      );
    },
    [],
  );

  const handleUpdateRowNewDraft = useCallback(
    (rowId: string, patch: Partial<OcrReviewRow['newItemDraft']>) => {
      setRows((prev) =>
        prev.map((r) =>
          r.rowId === rowId ? { ...r, newItemDraft: { ...r.newItemDraft, ...patch } } : r,
        ),
      );
    },
    [],
  );

  const handleExcludeRow = useCallback((rowId: string) => {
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

  const handleRestoreRow = useCallback((rowId: string) => {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, included: true } : r)));
  }, []);

  const handleRestoreAllExcluded = useCallback(() => {
    setRows((prev) => prev.map((r) => ({ ...r, included: true })));
  }, []);

  const handleClearValidationError = useCallback(
    (rowId: string, field: 'nama' | 'kategori') => {
      setValidationErrors((prev) => {
        const entry = prev[rowId];
        if (!entry || !entry[field]) return prev;
        const nextEntry = { ...entry };
        delete nextEntry[field];
        const next = { ...prev };
        if (Object.keys(nextEntry).length === 0) delete next[rowId];
        else next[rowId] = nextEntry;
        return next;
      });
    },
    [],
  );

  const handleApplyHighlightDiscountAll = useCallback((nominalPerUnit: number) => {
    const cleanNominal = Math.max(0, Math.round(nominalPerUnit));
    const current = rowsRef.current;
    const activeHighlighted = current.filter((r) => r.included && r.is_highlighted);
    const skippedExcluded = current.filter((r) => !r.included && r.is_highlighted).length;
    const percentReplaced = activeHighlighted.filter(
      (r) => r.diskon_mode === 'persen' && r.diskon_value > 0,
    ).length;

    setRows((prev) =>
      prev.map((r) =>
        r.included && r.is_highlighted
          ? { ...r, diskon_mode: 'rp', diskon_value: cleanNominal, wasManuallyEdited: true }
          : r,
      ),
    );
    const notes: string[] = [];
    if (percentReplaced > 0) notes.push(`${percentReplaced} diskon % diubah ke Rp`);
    if (skippedExcluded > 0) notes.push(`${skippedExcluded} baris non-aktif dilewati`);
    toast.success(
      `Diskon Rp ${cleanNominal.toLocaleString('id-ID')}/pcs diterapkan ke ${activeHighlighted.length} item stabilo${
        notes.length > 0 ? ` (${notes.join(', ')})` : ''
      }.`,
    );
  }, []);

  const includedRows = useMemo(() => rows.filter((r) => r.included), [rows]);
  const pendingRows = useMemo(
    () => includedRows.filter((r) => r.resolution === 'pending'),
    [includedRows],
  );
  const pendingRowsCount = pendingRows.length;
  const pinnedNewCount = useMemo(
    () => includedRows.filter((r) => r.resolution === 'new' && pinnedNewRowIds.has(r.rowId)).length,
    [includedRows, pinnedNewRowIds],
  );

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
    if ((rows.length > 0 || photos.length > 0) && !showCloseConfirm) {
      setShowCloseConfirm(true);
      return;
    }
    setShowCloseConfirm(false);
    onClose();
  }, [isScanning, isSubmitting, rows.length, photos.length, showCloseConfirm, onClose]);

  useBackButtonGuard(open, {
    onBack: () => {
      if (pendingRescanConfirmRef.current) {
        setPendingRescanConfirm(null);
        return 'keep';
      }
      if (isScanningRef.current || isSubmittingRef.current) {
        toast.info('Tunggu proses scan atau penyimpanan selesai.');
        return 'keep';
      }
      if (showCloseConfirmRef.current) {
        setShowCloseConfirm(false);
        return 'keep';
      }
      if (rowsRef.current.length > 0 || photosRef.current.length > 0) {
        setShowCloseConfirm(true);
        return 'keep';
      }
      onClose();
      return 'close';
    },
  });

  const handleFocusPinnedNewRow = useCallback(() => {
    const target = includedRows.find((r) => r.resolution === 'new' && pinnedNewRowIds.has(r.rowId));
    if (!target) return;
    if (reviewTab === 'ready') setReviewTab('needs_check');
    if (target.page_index >= 0 && target.page_index < photosRef.current.length) {
      setActivePreviewPage(target.page_index);
    }
    jumpSeqRef.current += 1;
    setJumpTarget({ rowId: target.rowId, seq: jumpSeqRef.current });
  }, [includedRows, pinnedNewRowIds, reviewTab]);

  const handleConfirmImport = useCallback(async () => {
    if (includedRows.length === 0) {
      toast.error('Tidak ada baris aktif untuk dimasukkan ke keranjang.');
      return;
    }
    if (pendingRowsCount > 0) {
      handleJumpToNextPending();
      return;
    }
    if (pinnedNewCount > 0) {
      handleFocusPinnedNewRow();
      toast.info('Selesaikan peninjauan Barang Baru (klik Selesai) sebelum memasukkan ke keranjang.');
      return;
    }

    const newRows = includedRows.filter((r) => r.resolution === 'new');
    const nextErrors: OcrValidationErrors = {};
    let firstInvalidRow: OcrReviewRow | null = null;
    for (const row of newRows) {
      const rowErr: { nama?: string; kategori?: string } = {};
      if (!row.newItemDraft.nama_barang.trim()) {
        rowErr.nama = 'Nama barang baru wajib diisi.';
      }
      if (!row.newItemDraft.id_kategori) {
        rowErr.kategori = 'Pilih kategori barang baru.';
      }
      if (rowErr.nama || rowErr.kategori) {
        nextErrors[row.rowId] = rowErr;
        if (!firstInvalidRow) firstInvalidRow = row;
      }
    }
    if (firstInvalidRow) {
      setValidationErrors(nextErrors);
      setReviewTab('all');
      if (firstInvalidRow.page_index >= 0 && firstInvalidRow.page_index < photosRef.current.length) {
        setActivePreviewPage(firstInvalidRow.page_index);
      }
      jumpSeqRef.current += 1;
      setJumpTarget({ rowId: firstInvalidRow.rowId, seq: jumpSeqRef.current });
      toast.error('Lengkapi nama & kategori untuk barang baru yang ditandai.');
      return;
    }
    setValidationErrors({});

    isSubmittingRef.current = true;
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
      const aliasEntriesToLearn: UpsertSupplierOcrAliasInput[] = [];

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

        // Auto-learn clean alias key (nama_barang first, fallback stripped raw_text)
        const shouldLearn =
          row.resolution === 'new' ||
          Boolean(row.wasManuallyMatched) ||
          Boolean(row.matchedByAlias);
        if (shouldLearn) {
          const cleanAlias = extractCleanAliasKey(row.nama_barang, row.raw_text);
          const normAlias = normalizeOcrAlias(cleanAlias);
          const normTarget = normalizeOcrAlias(resolvedItem.nama_barang);
          if (normAlias.length >= 2 && normAlias !== normTarget) {
            aliasEntriesToLearn.push({
              raw_alias: cleanAlias,
              inventory_id: resolvedItem.id,
            });
          }
        }
      }

      // Fire-and-forget auto-learn alias upsert (never blocks import!)
      const effectiveSupplierId = header.supplierId || currentHeader.supplierId;
      if (effectiveSupplierId && aliasEntriesToLearn.length > 0) {
        void ocrAliasesApi
          .upsertSupplierOcrAliases(effectiveSupplierId, aliasEntriesToLearn)
          .catch((err) => {
            console.warn('[ImportOCRWizard] Gagal menyimpan alias OCR:', err);
          });
      }

      const headerUpdates: OcrHeaderUpdates = {};
      if (!lockTanggal && header.applyTanggal && header.tanggal) {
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
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    includedRows,
    pendingRowsCount,
    pinnedNewCount,
    handleJumpToNextPending,
    handleFocusPinnedNewRow,
    catalog,
    header,
    lockTanggal,
    currentHeader.supplierId,
    suppliers,
    onComplete,
  ]);

  // Keyboard shortcuts: Escape, Ctrl+Enter, lightweight Tab focus trap
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      handleOcrWizardKeyDown(e, {
        isScanning,
        isSubmitting,
        showCloseConfirm,
        pendingRescanConfirm,
        photosModifiedSinceReview,
        photosLength: photosRef.current.length,
        viewState,
        mode,
        rowsLength: rows.length,
        pendingRowsCount,
        pinnedNewCount,
        includedRowsLength: includedRows.length,
        modalEl: modalRef.current,
        onClearPendingRescan: () => setPendingRescanConfirm(null),
        onCloseConfirm: () => setShowCloseConfirm(false),
        onRequestClose: handleRequestClose,
        onRequestRescan: requestRescan,
        onRunScan: runScan,
        onJumpToNextPending: handleJumpToNextPending,
        onFocusPinnedNewRow: handleFocusPinnedNewRow,
        onConfirmImport: handleConfirmImport,
      });
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    open,
    isScanning,
    isSubmitting,
    showCloseConfirm,
    pendingRescanConfirm,
    photosModifiedSinceReview,
    viewState,
    mode,
    rows.length,
    pendingRowsCount,
    pinnedNewCount,
    includedRows.length,
    handleRequestClose,
    requestRescan,
    runScan,
    handleJumpToNextPending,
    handleFocusPinnedNewRow,
    handleConfirmImport,
  ]);

  if (!open) return null;

  const modalMaxWidth =
    viewState === 'empty'
      ? 'sm:max-w-xl'
      : viewState === 'queued'
        ? 'sm:max-w-4xl'
        : 'sm:max-w-6xl';

  const headerTitleContent = (
    <>
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-100 text-brand-600 dark:bg-brand-900/50 dark:text-brand-400">
        <IconCamera size={18} />
      </span>
      Scan Nota Pembelian
    </>
  );

  const closeButton = (
    <button
      type="button"
      onClick={handleRequestClose}
      disabled={isScanning || isSubmitting}
      aria-label="Tutup modal Scan Nota"
      className="inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-neutral-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
    >
      <IconX size={20} />
    </button>
  );

  const confirmBanner = (
    <OcrWizardConfirmBanner
      showCloseConfirm={showCloseConfirm}
      rowsLength={rows.length}
      photosLength={photos.length}
      stayButtonRef={stayButtonRef}
      onStayOpen={() => setShowCloseConfirm(false)}
      onConfirmClose={() => {
        setShowCloseConfirm(false);
        onClose();
      }}
      pendingRescanConfirm={pendingRescanConfirm}
      rescanCancelRef={rescanCancelRef}
      onCancelRescan={() => setPendingRescanConfirm(null)}
      onConfirmRescan={(pending) => {
        setPendingRescanConfirm(null);
        void runScan(pending.targetMode, {
          scanMode: pending.scanMode,
          pageIndex: pending.pageIndex,
        });
      }}
    />
  );

  const errorBanner = (
    <OcrWizardErrorBanner error={error} viewState={viewState} hasRows={rows.length > 0} />
  );

  const bodyContent = (
    <div className="custom-scrollbar flex-1 overflow-auto overscroll-contain p-3 scroll-pb-28 sm:p-5">
      {viewState === 'review' ? (
        <OcrReviewStep
          photos={photos}
          warnings={warnings}
          highlightedQtyWritten={highlightedQtyWritten}
          highlightDiscountPerUnit={highlightDiscountPerUnit}
          header={header}
          onHeaderChange={handleHeaderChange}
          lockTanggal={lockTanggal}
          rows={rows}
          onUpdateRow={handleUpdateRow}
          onUpdateRowNewDraft={handleUpdateRowNewDraft}
          onExcludeRow={handleExcludeRow}
          onRestoreRow={handleRestoreRow}
          onRestoreAllExcluded={handleRestoreAllExcluded}
          onApplyHighlightDiscountAll={handleApplyHighlightDiscountAll}
          catalog={catalog}
          suppliers={suppliers}
          categories={categories}
          isScanning={isScanning}
          scanError={error}
          isProcessingImages={isProcessingImages}
          onAddFiles={(files, source) => void handleAddFiles(files, source)}
          onRotatePhoto={(id) => void handleRotatePhoto(id)}
          onToggleContrast={(id) => void handleToggleContrast(id)}
          onRescan={(targetMode) => requestRescan(targetMode ?? mode, 'full')}
          onRescanPage={(pageIndex, targetMode) =>
            requestRescan(targetMode ?? mode, 'single_page', pageIndex)
          }
          onBackToUpload={() => {
            setHasEnteredReview(false);
            setDeferAutoScan(true);
            setPendingRescanConfirm(null);
          }}
          reviewTab={reviewTab}
          onReviewTabChange={setReviewTab}
          activePage={activePreviewPage}
          onActivePageChange={setActivePreviewPage}
          headerExpanded={headerExpanded}
          onHeaderExpandedChange={setHeaderExpanded}
          jumpTarget={jumpTarget}
          rotatedPhotoIds={rotatedPhotoIds}
          validationErrors={validationErrors}
          onClearValidationError={handleClearValidationError}
          onPinnedNewRowsChange={setPinnedNewRowIds}
          customNote={customNote}
          onCustomNoteChange={(note) => {
            customNoteManuallyEditedRef.current = true;
            setCustomNote(note);
          }}
          rememberCustomNote={rememberCustomNote}
          onRememberCustomNoteChange={setRememberCustomNote}
          hasSupplierContext={Boolean(selectedSupplier)}
          supplierName={selectedSupplier?.nama || ''}
          supplierAliasesCount={supplierAliases.length}
          mobileNavHost={mobileNavHost}
        />
      ) : (
        <OcrUploadStep
          photos={photos}
          mode={mode}
          onModeChange={setMode}
          deferAutoScan={deferAutoScan}
          onDeferAutoScanChange={(defer) => {
            setDeferAutoScan(defer);
            if (!defer) setIsCameraQueueMode(false);
          }}
          isCameraQueueMode={isCameraQueueMode}
          modelDefault={ocrModels.default}
          modelAccurate={ocrModels.accurate}
          customNote={customNote}
          onCustomNoteChange={(note) => {
            customNoteManuallyEditedRef.current = true;
            setCustomNote(note);
          }}
          rememberCustomNote={rememberCustomNote}
          onRememberCustomNoteChange={setRememberCustomNote}
          hasSupplierContext={Boolean(selectedSupplier)}
          supplierName={selectedSupplier?.nama || ''}
          itemHintsCount={itemHints.length}
          supplierAliasesCount={supplierAliases.length}
          isAdmin={isAdmin}
          isProcessingImages={isProcessingImages}
          isNotConfiguredError={isNotConfiguredError}
          hasReviewRows={rows.length > 0}
          photosModifiedSinceReview={photosModifiedSinceReview}
          onAddFiles={(files, source) => void handleAddFiles(files, source)}
          onRotatePhoto={(id) => void handleRotatePhoto(id)}
          onToggleContrast={(id) => void handleToggleContrast(id)}
          onMovePhoto={handleMovePhoto}
          onRemovePhoto={handleRemovePhoto}
        />
      )}
    </div>
  );

  const footerContent = viewState !== 'empty' && (
    <OcrWizardFooter
      viewState={viewState}
      isAdmin={isAdmin}
      modelUsed={modelUsed}
      mode={mode}
      durationMs={durationMs}
      isScanning={isScanning}
      isSubmitting={isSubmitting}
      isProcessingImages={isProcessingImages}
      photosLength={photos.length}
      activePreviewPage={activePreviewPage}
      rowsLength={rows.length}
      photosModifiedSinceReview={photosModifiedSinceReview}
      isCameraQueueMode={isCameraQueueMode}
      pendingRowsCount={pendingRowsCount}
      pinnedNewCount={pinnedNewCount}
      includedRowsCount={includedRows.length}
      onRequestRescan={requestRescan}
      onReturnToReview={() => setHasEnteredReview(true)}
      onClearPhotos={() => {
        if (photos.length === 0) return;
        void confirm({
          title: 'Kosongkan Semua Foto?',
          message: (
            <>
              Seluruh <strong>{photos.length} foto</strong> yang sudah dipilih akan dihapus dari
              antrean scan OCR.
            </>
          ),
          confirmLabel: 'Ya, Kosongkan',
          danger: true,
          onConfirm: () => {
            setPhotos([]);
            setIsCameraQueueMode(false);
            if (rows.length > 0) setPhotosModifiedSinceReview(true);
          },
        });
      }}
      onRequestClose={handleRequestClose}
      onStartScan={() =>
        rows.length > 0 && !photosModifiedSinceReview
          ? requestRescan(mode, 'full')
          : void runScan(mode, { scanMode: 'full' })
      }
      onJumpToNextPending={handleJumpToNextPending}
      onFocusPinnedNewRow={handleFocusPinnedNewRow}
      onConfirmImport={() => void handleConfirmImport()}
    />
  );

  if (useVaulDrawer) {
    return (
      <OcrVaulDrawerShell
        open={open}
        dismissible={!isScanning && !isSubmitting && rows.length === 0}
        modalRef={modalRef}
        isMobileKeyboardOpen={isMobileKeyboardOpen}
        keyboardInset={keyboardInset}
        viewportHeight={viewportHeight}
        onRequestClose={handleRequestClose}
        headerTitleContent={headerTitleContent}
        closeButton={closeButton}
        confirmBanner={confirmBanner}
        errorBanner={errorBanner}
        bodyContent={bodyContent}
        footerContent={footerContent}
      />
    );
  }

  return (
    <OcrPortalModalShell
      modalRef={modalRef}
      isMobileKeyboardOpen={isMobileKeyboardOpen}
      viewState={viewState}
      viewportHeight={viewportHeight}
      modalMaxWidth={modalMaxWidth}
      headerTitleContent={headerTitleContent}
      closeButton={closeButton}
      confirmBanner={confirmBanner}
      errorBanner={errorBanner}
      bodyContent={bodyContent}
      footerContent={footerContent}
      setMobileNavHost={setMobileNavHost}
    />
  );
}

interface OcrWizardFooterProps {
  viewState: 'empty' | 'queued' | 'review';
  isAdmin: boolean;
  modelUsed: string | null;
  mode: OcrMode;
  durationMs: number | null;
  isScanning: boolean;
  isSubmitting: boolean;
  isProcessingImages: boolean;
  photosLength: number;
  activePreviewPage: number;
  rowsLength: number;
  photosModifiedSinceReview: boolean;
  isCameraQueueMode: boolean;
  pendingRowsCount: number;
  pinnedNewCount: number;
  includedRowsCount: number;
  onRequestRescan: (
    targetMode: OcrMode,
    scanMode?: 'full' | 'single_page',
    pageIndex?: number,
  ) => void;
  onReturnToReview: () => void;
  onClearPhotos: () => void;
  onRequestClose: () => void;
  onStartScan: () => void;
  onJumpToNextPending: () => void;
  onFocusPinnedNewRow: () => void;
  onConfirmImport: () => void;
}

function OcrWizardFooter({
  viewState,
  isAdmin,
  modelUsed,
  mode,
  durationMs,
  isScanning,
  isSubmitting,
  isProcessingImages,
  photosLength,
  activePreviewPage,
  rowsLength,
  photosModifiedSinceReview,
  isCameraQueueMode,
  pendingRowsCount,
  pinnedNewCount,
  includedRowsCount,
  onRequestRescan,
  onReturnToReview,
  onClearPhotos,
  onRequestClose,
  onStartScan,
  onJumpToNextPending,
  onFocusPinnedNewRow,
  onConfirmImport,
}: OcrWizardFooterProps) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-t border-neutral-200 bg-neutral-50/85 px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:flex-wrap sm:px-5 sm:pb-3 dark:border-neutral-800 dark:bg-neutral-900/80">
      <div
        className={`items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400 ${
          viewState === 'review' ? 'hidden sm:flex sm:flex-wrap' : 'flex shrink-0'
        }`}
      >
        {viewState === 'review' && (
          <>
            <span title={isAdmin && modelUsed ? modelUsed : undefined} className="hidden sm:inline">
              Mode: <strong>{mode === 'accurate' ? 'Ekstra Teliti' : 'Standar'}</strong>
              {durationMs != null ? ` · ${(durationMs / 1000).toFixed(1)}s` : ''}
            </span>
            <button
              type="button"
              disabled={isScanning || isSubmitting}
              onClick={() =>
                onRequestRescan(
                  'accurate',
                  photosLength > 1 ? 'single_page' : 'full',
                  activePreviewPage,
                )
              }
              className="btn-press inline-flex min-h-9 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
            >
              {isScanning ? (
                <IconRefresh size={13} className="animate-spin" />
              ) : (
                <IconSparkles size={13} />
              )}
              {photosLength > 1 ? `Scan Teliti Hal. ${activePreviewPage + 1}` : 'Scan Teliti'}
            </button>
            {photosLength > 1 && (
              <button
                type="button"
                disabled={isScanning || isSubmitting}
                onClick={() => onRequestRescan(mode, 'full')}
                className="inline-flex min-h-8 items-center rounded-lg px-2 text-[11px] font-medium text-neutral-500 underline-offset-2 hover:bg-neutral-200/60 hover:text-neutral-800 hover:underline focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40 dark:text-neutral-400 dark:hover:bg-neutral-800"
              >
                Scan Semua
              </button>
            )}
          </>
        )}
        {viewState === 'queued' && (
          <div className="flex items-center gap-1.5">
            {rowsLength > 0 && !photosModifiedSinceReview && (
              <button
                type="button"
                disabled={isScanning}
                onClick={onReturnToReview}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:min-h-9 dark:border-brand-800 dark:bg-brand-950/50 dark:text-brand-300"
              >
                <IconArrowLeft size={14} />
                Kembali ke Hasil
              </button>
            )}
            <button
              type="button"
              disabled={isScanning}
              onClick={onClearPhotos}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-medium text-neutral-600 hover:bg-neutral-200/60 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:min-h-9 dark:text-neutral-300"
            >
              <span className="sm:inline">Kosongkan</span>
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-1 items-center justify-end gap-2 sm:flex-initial">
        <Button
          variant="subtle"
          size="sm"
          disabled={isScanning || isSubmitting}
          onClick={onRequestClose}
          className="min-h-10 shrink-0"
        >
          Batal
        </Button>

        {viewState === 'queued' ? (
          <Button
            variant="primary"
            size="sm"
            disabled={photosLength === 0 || isProcessingImages || isScanning}
            rightIcon={<IconArrowRight size={16} />}
            onClick={onStartScan}
            className="min-h-10 flex-1 whitespace-nowrap sm:flex-initial"
          >
            <span>
              {rowsLength > 0
                ? `Scan Ulang (${photosLength})`
                : isCameraQueueMode
                  ? `Scan (${photosLength})`
                  : `Mulai Scan (${photosLength})`}
            </span>
            <span className="ml-1.5 hidden rounded bg-white/20 px-1 py-0.5 text-[10px] font-medium sm:inline">
              Ctrl+Enter
            </span>
          </Button>
        ) : pendingRowsCount > 0 ? (
          <Button
            variant="primary"
            size="sm"
            disabled={isScanning || isSubmitting}
            onClick={onJumpToNextPending}
            className="min-h-10 flex-1 whitespace-nowrap bg-amber-600 hover:bg-amber-700 sm:flex-initial"
          >
            <span>Cek {pendingRowsCount} Barang Lagi</span>
            <span className="ml-1.5 hidden rounded bg-white/20 px-1 py-0.5 text-[10px] font-medium sm:inline">
              Ctrl+Enter
            </span>
          </Button>
        ) : pinnedNewCount > 0 ? (
          <Button
            variant="primary"
            size="sm"
            disabled={isScanning || isSubmitting}
            onClick={onFocusPinnedNewRow}
            className="min-h-10 flex-1 whitespace-nowrap bg-brand-600 hover:bg-brand-700 sm:flex-initial"
          >
            <span>Selesai Edit Barang Baru ({pinnedNewCount})</span>
            <span className="ml-1.5 hidden rounded bg-white/20 px-1 py-0.5 text-[10px] font-medium sm:inline">
              Ctrl+Enter
            </span>
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            disabled={includedRowsCount === 0 || isScanning || isSubmitting}
            leftIcon={
              isSubmitting ? (
                <IconRefresh size={16} className="animate-spin" />
              ) : (
                <IconCheck size={16} />
              )
            }
            onClick={onConfirmImport}
            className="min-h-10 flex-1 whitespace-nowrap sm:flex-initial"
          >
            {isSubmitting ? (
              'Memproses...'
            ) : (
              <>
                <span className="sm:hidden">Masukkan ({includedRowsCount})</span>
                <span className="hidden sm:inline">
                  Masukkan ke Keranjang ({includedRowsCount})
                </span>
                <span className="ml-1.5 hidden rounded bg-white/20 px-1 py-0.5 text-[10px] font-medium sm:inline">
                  Ctrl+Enter
                </span>
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  );
}

function OcrWizardErrorBanner({
  error,
  viewState,
  hasRows,
}: {
  error: string | null;
  viewState: 'empty' | 'queued' | 'review';
  hasRows: boolean;
}) {
  if (!error) return null;
  if (viewState === 'review' && !hasRows) return null;
  const isCompact = viewState === 'review';
  return (
    <div
      role="alert"
      className={`mx-4 mt-3 flex shrink-0 items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs text-rose-700 sm:mx-5 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300 ${
        isCompact ? 'py-2' : 'py-2.5 sm:text-sm'
      }`}
    >
      <IconAlertCircle size={isCompact ? 16 : 18} className="mt-0.5 shrink-0" />
      <span>{error}</span>
    </div>
  );
}

interface OcrVaulDrawerShellProps {
  open: boolean;
  dismissible: boolean;
  modalRef: React.RefObject<HTMLDivElement | null>;
  isMobileKeyboardOpen: boolean;
  keyboardInset: number;
  viewportHeight: number;
  onRequestClose: () => void;
  headerTitleContent: React.ReactNode;
  closeButton: React.ReactNode;
  confirmBanner: React.ReactNode;
  errorBanner: React.ReactNode;
  bodyContent: React.ReactNode;
  footerContent: React.ReactNode;
}

function OcrVaulDrawerShell({
  open,
  dismissible,
  modalRef,
  isMobileKeyboardOpen,
  keyboardInset,
  viewportHeight,
  onRequestClose,
  headerTitleContent,
  closeButton,
  confirmBanner,
  errorBanner,
  bodyContent,
  footerContent,
}: OcrVaulDrawerShellProps) {
  return (
    <Drawer.Root
      open={open}
      dismissible={dismissible}
      repositionInputs={false}
      onOpenChange={(next) => {
        if (!next) onRequestClose();
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[100] bg-neutral-900/65 backdrop-blur-sm" />
        <Drawer.Content
          ref={modalRef}
          data-ocr-root-drawer="true"
          {...getVaulTopLayerGuardProps()}
          style={
            isMobileKeyboardOpen
              ? {
                  bottom: `${keyboardInset}px`,
                  maxHeight: `${Math.round(viewportHeight * 0.92)}px`,
                }
              : undefined
          }
          className="fixed right-0 bottom-0 left-0 z-[101] flex max-h-[90dvh] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl outline-none dark:bg-neutral-900"
        >
          <div className="mx-auto mt-2.5 mb-1 h-1 w-10 shrink-0 rounded-full bg-neutral-300 dark:bg-neutral-700" />
          <div className="flex shrink-0 items-center justify-between border-b border-neutral-200 bg-neutral-50/80 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900/70">
            <Drawer.Title
              id="ocr-wizard-title"
              className="flex items-center gap-2.5 text-base font-bold text-neutral-900 dark:text-neutral-100"
            >
              {headerTitleContent}
            </Drawer.Title>
            {closeButton}
          </div>
          {confirmBanner}
          {errorBanner}
          {bodyContent}
          {footerContent ?? (
            <div className="h-[env(safe-area-inset-bottom)] shrink-0 bg-white dark:bg-neutral-900" />
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

interface OcrPortalModalShellProps {
  modalRef: React.RefObject<HTMLDivElement | null>;
  isMobileKeyboardOpen: boolean;
  viewState: 'empty' | 'queued' | 'review';
  viewportHeight: number;
  modalMaxWidth: string;
  headerTitleContent: React.ReactNode;
  closeButton: React.ReactNode;
  confirmBanner: React.ReactNode;
  errorBanner: React.ReactNode;
  bodyContent: React.ReactNode;
  footerContent: React.ReactNode;
  setMobileNavHost: (el: HTMLDivElement | null) => void;
}

function OcrPortalModalShell({
  modalRef,
  isMobileKeyboardOpen,
  viewState,
  viewportHeight,
  modalMaxWidth,
  headerTitleContent,
  closeButton,
  confirmBanner,
  errorBanner,
  bodyContent,
  footerContent,
  setMobileNavHost,
}: OcrPortalModalShellProps) {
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
          style={
            isMobileKeyboardOpen && viewState === 'review'
              ? { height: `${viewportHeight}px` }
              : undefined
          }
          className={`flex h-[100dvh] w-full flex-col overflow-hidden rounded-none border-0 bg-white shadow-2xl transition-[max-width] duration-200 sm:h-auto sm:max-h-[92dvh] sm:rounded-3xl sm:border sm:border-neutral-200 dark:bg-neutral-900 sm:dark:border-neutral-800 ${modalMaxWidth}`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-neutral-200 bg-neutral-50/80 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 sm:px-5 sm:py-3.5 dark:border-neutral-800 dark:bg-neutral-900/70">
            <h2
              id="ocr-wizard-title"
              className="flex items-center gap-2.5 text-base font-bold text-neutral-900 sm:text-lg dark:text-neutral-100"
            >
              {headerTitleContent}
            </h2>
            {closeButton}
          </div>

          {confirmBanner}
          {errorBanner}
          {bodyContent}
          <div
            ref={setMobileNavHost}
            className={`shrink-0 lg:hidden ${isMobileKeyboardOpen ? 'hidden' : ''}`}
          />
          {!(isMobileKeyboardOpen && viewState === 'review') && footerContent}
        </div>
      </div>
    </Portal>
  );
}

type PendingRescanConfirm = {
  targetMode: OcrMode;
  scanMode: 'full' | 'single_page';
  pageIndex?: number;
};

interface OcrWizardKeyDownContext {
  isScanning: boolean;
  isSubmitting: boolean;
  showCloseConfirm: boolean;
  pendingRescanConfirm: PendingRescanConfirm | null;
  photosModifiedSinceReview: boolean;
  photosLength: number;
  viewState: 'empty' | 'queued' | 'review';
  mode: OcrMode;
  rowsLength: number;
  pendingRowsCount: number;
  pinnedNewCount: number;
  includedRowsLength: number;
  modalEl: HTMLDivElement | null;
  onClearPendingRescan: () => void;
  onCloseConfirm: () => void;
  onRequestClose: () => void;
  onRequestRescan: (targetMode: OcrMode, scanMode: 'full' | 'single_page') => void;
  onRunScan: (targetMode: OcrMode, options?: RunScanOptions) => Promise<void>;
  onJumpToNextPending: () => void;
  onFocusPinnedNewRow: () => void;
  onConfirmImport: () => Promise<void>;
}

function handleOcrWizardKeyDown(e: KeyboardEvent, ctx: OcrWizardKeyDownContext) {
  if (e.defaultPrevented) return;

  const hasOpenPortal = Boolean(
    document.querySelector(
      '[data-vaul-drawer]:not([data-ocr-root-drawer="true"]), [data-ocr-lightbox="true"], [role="listbox"], [data-date-input-popover="true"]',
    ),
  );

  if (e.key === 'Escape') {
    if (hasOpenPortal) return;
    e.preventDefault();
    if (ctx.pendingRescanConfirm) {
      ctx.onClearPendingRescan();
    } else if (ctx.showCloseConfirm) {
      ctx.onCloseConfirm();
    } else {
      ctx.onRequestClose();
    }
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    if (ctx.isScanning || ctx.isSubmitting || hasOpenPortal) return;
    e.preventDefault();
    if (ctx.viewState === 'queued' && ctx.photosLength > 0) {
      if (ctx.rowsLength > 0 && !ctx.photosModifiedSinceReview) {
        ctx.onRequestRescan(ctx.mode, 'full');
      } else {
        void ctx.onRunScan(ctx.mode, { scanMode: 'full' });
      }
    } else if (ctx.viewState === 'review' && ctx.rowsLength > 0) {
      if (ctx.pendingRowsCount > 0) {
        ctx.onJumpToNextPending();
      } else if (ctx.pinnedNewCount > 0) {
        ctx.onFocusPinnedNewRow();
      } else if (ctx.includedRowsLength > 0) {
        void ctx.onConfirmImport();
      }
    }
    return;
  }

  if (e.key === 'Tab' && !hasOpenPortal && ctx.modalEl) {
    const focusable = getFocusableElements(ctx.modalEl);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || !ctx.modalEl.contains(document.activeElement)) {
        e.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !ctx.modalEl.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  }
}

interface OcrWizardConfirmBannerProps {
  showCloseConfirm: boolean;
  rowsLength: number;
  photosLength: number;
  stayButtonRef: React.RefObject<HTMLButtonElement | null>;
  onStayOpen: () => void;
  onConfirmClose: () => void;
  pendingRescanConfirm: PendingRescanConfirm | null;
  rescanCancelRef: React.RefObject<HTMLButtonElement | null>;
  onCancelRescan: () => void;
  onConfirmRescan: (pending: PendingRescanConfirm) => void;
}

function OcrWizardConfirmBanner({
  showCloseConfirm,
  rowsLength,
  photosLength,
  stayButtonRef,
  onStayOpen,
  onConfirmClose,
  pendingRescanConfirm,
  rescanCancelRef,
  onCancelRescan,
  onConfirmRescan,
}: OcrWizardConfirmBannerProps) {
  return (
    <>
      {showCloseConfirm && (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 sm:px-5 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <span>
            {rowsLength > 0
              ? 'Hasil scan belum dimasukkan ke keranjang. Yakin ingin menutup dan membuang hasil?'
              : `${photosLength} foto nota yang diantrekan akan dibuang. Yakin ingin menutup?`}
          </span>
          <div className="flex items-center gap-2">
            <button
              ref={stayButtonRef}
              type="button"
              onClick={onStayOpen}
              className="btn-press min-h-9 rounded-lg border border-neutral-300 bg-white px-3 font-semibold text-neutral-800 hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:min-h-8 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
            >
              Tetap di Sini
            </button>
            <button
              type="button"
              onClick={onConfirmClose}
              className="btn-press min-h-9 rounded-lg bg-rose-600 px-3 font-semibold text-white hover:bg-rose-700 focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:outline-none sm:min-h-8"
            >
              Tutup &amp; Buang
            </button>
          </div>
        </div>
      )}

      {pendingRescanConfirm && (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 sm:px-5 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <span>
            {pendingRescanConfirm.scanMode === 'single_page' &&
            typeof pendingRescanConfirm.pageIndex === 'number'
              ? `Halaman ${pendingRescanConfirm.pageIndex + 1} sudah memiliki editan manual. Scan ulang akan menimpa baris halaman tersebut.`
              : 'Hasil scan sudah memiliki editan manual. Scan ulang akan menimpa perubahan Anda.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              ref={rescanCancelRef}
              type="button"
              onClick={onCancelRescan}
              className="btn-press min-h-9 rounded-lg border border-neutral-300 bg-white px-3 font-semibold text-neutral-800 hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none sm:min-h-8 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
            >
              Tetap Gunakan Hasil
            </button>
            <button
              type="button"
              onClick={() => onConfirmRescan(pendingRescanConfirm)}
              className="btn-press min-h-9 rounded-lg bg-amber-600 px-3 font-semibold text-white hover:bg-amber-700 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none sm:min-h-8"
            >
              Scan Ulang &amp; Timpa
            </button>
          </div>
        </div>
      )}
    </>
  );
}
