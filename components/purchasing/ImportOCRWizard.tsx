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
  type OcrHeaderState,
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

function getStorageKey(supplierId: string): string {
  return `${CUSTOM_NOTE_STORAGE_PREFIX}${supplierId}`;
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

  const [step, setStep] = useState<1 | 2>(1);
  const [photos, setPhotos] = useState<OcrPhotoEntry[]>([]);
  const [mode, setMode] = useState<OcrMode>('default');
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

  const initialFilesHandledRef = useRef<boolean>(false);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === currentHeader.supplierId) ?? null,
    [suppliers, currentHeader.supplierId],
  );

  // Load catalog, categories, supplier hints & saved custom note on open
  useEffect(() => {
    if (!open) {
      initialFilesHandledRef.current = false;
      setStep(1);
      setPhotos([]);
      setMode('default');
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

    // Load saved custom note for current supplier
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

    Promise.all([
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
        if (catalogRes.data) setCatalog(catalogRes.data);
        if (catRes.data) setCategories(catRes.data);
        setItemHints(hints);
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

    return () => {
      cancelled = true;
    };
  }, [open, currentHeader.supplierId]);

  const handleAddFiles = useCallback(
    async (files: File[]) => {
      const validFiles: File[] = [];
      for (const file of files) {
        if (!isSupportedOcrImageFile(file)) {
          toast.error(`File "${file.name}" tidak didukung. Gunakan JPG, PNG, atau WebP.`);
          continue;
        }
        validFiles.push(file);
      }
      if (validFiles.length === 0) return;

      const remainingSlots = Math.max(0, OCR_MAX_IMAGES - photos.length);
      if (remainingSlots === 0) {
        toast.error(`Maksimal ${OCR_MAX_IMAGES} foto nota dalam satu kali scan.`);
        return;
      }

      const toProcess = validFiles.slice(0, remainingSlots);
      if (validFiles.length > remainingSlots) {
        toast.warning(`Hanya ${remainingSlots} foto pertama yang ditambahkan (maks. ${OCR_MAX_IMAGES}).`);
      }

      setIsProcessingImages(true);
      setError(null);
      try {
        const maxDim = getMaxDimensionForMode(mode);
        const preparedEntries: OcrPhotoEntry[] = [];
        for (const file of toProcess) {
          const prepared = await prepareOcrImage(file, {
            maxDimension: maxDim,
            quality: 0.82,
            rotation: 0,
            highContrast: false,
          });
          preparedEntries.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            rotation: 0,
            highContrast: false,
            prepared,
          });
        }
        setPhotos((prev) => [...prev, ...preparedEntries].slice(0, OCR_MAX_IMAGES));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memproses gambar nota.');
      } finally {
        setIsProcessingImages(false);
      }
    },
    [photos.length, mode],
  );

  // Process initial dropped files once per open
  useEffect(() => {
    if (!open || !initialFiles || initialFiles.length === 0 || initialFilesHandledRef.current) {
      return;
    }
    initialFilesHandledRef.current = true;
    void handleAddFiles(initialFiles);
  }, [open, initialFiles, handleAddFiles]);

  const handleRotatePhoto = useCallback(
    async (id: string) => {
      const target = photos.find((p) => p.id === id);
      if (!target) return;
      const nextRotation = (target.rotation + 90) % 360;
      setIsProcessingImages(true);
      try {
        const prepared = await prepareOcrImage(target.file, {
          maxDimension: getMaxDimensionForMode(mode),
          quality: 0.82,
          rotation: nextRotation,
          highContrast: target.highContrast,
        });
        setPhotos((prev) =>
          prev.map((p) => (p.id === id ? { ...p, rotation: nextRotation, prepared } : p)),
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Gagal memutar foto');
      } finally {
        setIsProcessingImages(false);
      }
    },
    [photos, mode],
  );

  const handleToggleContrast = useCallback(
    async (id: string) => {
      const target = photos.find((p) => p.id === id);
      if (!target) return;
      const nextContrast = !target.highContrast;
      setIsProcessingImages(true);
      try {
        const prepared = await prepareOcrImage(target.file, {
          maxDimension: getMaxDimensionForMode(mode),
          quality: 0.82,
          rotation: target.rotation,
          highContrast: nextContrast,
        });
        setPhotos((prev) =>
          prev.map((p) => (p.id === id ? { ...p, highContrast: nextContrast, prepared } : p)),
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Gagal memproses kontras foto');
      } finally {
        setIsProcessingImages(false);
      }
    },
    [photos, mode],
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

  const runScan = useCallback(
    async (targetMode: OcrMode) => {
      if (photos.length === 0) {
        setError('Tambahkan minimal 1 foto nota terlebih dahulu.');
        return;
      }

      setIsScanning(true);
      setError(null);
      setIsNotConfiguredError(false);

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
        // Re-encode from original File so accurate mode uses 2048px without re-uploading
        const targetMaxDim = getMaxDimensionForMode(targetMode);
        const reencodedPhotos: OcrPhotoEntry[] = [];
        for (const photo of photos) {
          const prepared = await prepareOcrImage(photo.file, {
            maxDimension: targetMaxDim,
            quality: targetMode === 'accurate' ? 0.86 : 0.82,
            rotation: photo.rotation,
            highContrast: photo.highContrast,
          });
          reencodedPhotos.push({ ...photo, prepared });
        }
        setPhotos(reencodedPhotos);

        const res = await fetchApi('/api/purchasing/ocr-invoice', {
          method: 'POST',
          body: JSON.stringify({
            mode: targetMode,
            images: reencodedPhotos.map((p) => ({
              mimeType: p.prepared.mimeType,
              data: p.prepared.base64,
            })),
            supplierNameHint: selectedSupplier?.nama || undefined,
            itemHints: itemHints.length > 0 ? itemHints : undefined,
            customNote: customNote.trim() || undefined,
          }),
        });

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
        const matchResults = matchOcrItemsWithCatalog(extracted.items, catalog, 5);
        const defaultCat =
          categories.find((c) => c.nama.toLowerCase() === 'umum') ?? categories[0] ?? null;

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

        setHeader({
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
        });

        setModelUsed(json.meta?.modelUsed || null);
        setDurationMs(json.meta?.durationMs ?? null);
        setWarnings(extracted.peringatan || []);
        setHighlightedQtyWritten(extracted.highlighted_qty_total_written ?? null);
        setHighlightDiscountPerUnit(extracted.highlight_discount_per_unit ?? null);
        setRows(mappedRows);
        setMode(targetMode);
        setStep(2);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memproses scan nota OCR.');
      } finally {
        setIsScanning(false);
      }
    },
    [
      photos,
      currentHeader,
      rememberCustomNote,
      customNote,
      selectedSupplier,
      itemHints,
      catalog,
      categories,
      suppliers,
    ],
  );

  const handleUpdateRow = useCallback((rowId: string, patch: Partial<OcrReviewRow>) => {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  }, []);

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

  const handleApplyHighlightDiscountAll = useCallback((nominalPerUnit: number) => {
    const cleanNominal = Math.max(0, Math.round(nominalPerUnit));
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
  const pendingRowsCount = useMemo(
    () => includedRows.filter((r) => r.resolution === 'pending').length,
    [includedRows],
  );

  const handleConfirmImport = useCallback(async () => {
    if (includedRows.length === 0) {
      toast.error('Tidak ada baris aktif untuk dimasukkan ke keranjang.');
      return;
    }
    if (pendingRowsCount > 0) {
      toast.error(`Masih ada ${pendingRowsCount} barang yang perlu dicocokkan.`);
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
  }, [includedRows, pendingRowsCount, catalog, header, suppliers, onComplete]);

  if (!open) return null;

  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ocr-wizard-title"
        className="animate-fade-in fixed inset-0 z-[100] flex items-center justify-center bg-neutral-900/65 p-3 backdrop-blur-sm sm:p-4"
      >
        <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-neutral-200 bg-neutral-50/70 px-5 py-4 sm:px-6 dark:border-neutral-800 dark:bg-neutral-900/60">
            <div>
              <h2
                id="ocr-wizard-title"
                className="flex items-center gap-2.5 text-lg font-bold text-neutral-900 sm:text-xl dark:text-neutral-100"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 text-brand-600 dark:bg-brand-900/50 dark:text-brand-400">
                  <IconCamera size={20} />
                </span>
                Scan Nota Pembelian (OCR)
              </h2>
              <p className="mt-0.5 text-xs text-neutral-500 sm:text-sm dark:text-neutral-400">
                {step === 1
                  ? 'Langkah 1/2: Unggah atau foto nota supplier (1–4 halaman)'
                  : 'Langkah 2/2: Periksa hasil baca, diskon stabilo, dan cocokkan katalog'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isScanning || isSubmitting}
              aria-label="Tutup modal Scan Nota OCR"
              className="rounded-full p-2 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-600 disabled:opacity-40 dark:hover:bg-neutral-800 dark:hover:text-neutral-300"
            >
              <IconX size={20} />
            </button>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="mx-5 mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 sm:mx-6 sm:text-sm dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
              <IconAlertCircle size={18} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Body */}
          <div className="custom-scrollbar flex-1 overflow-auto p-5 sm:p-6">
            {step === 1 ? (
              <OcrUploadStep
                photos={photos}
                mode={mode}
                onModeChange={setMode}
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
            ) : (
              <OcrReviewStep
                photos={photos}
                modelUsed={modelUsed}
                durationMs={durationMs}
                warnings={warnings}
                highlightedQtyWritten={highlightedQtyWritten}
                highlightDiscountPerUnit={highlightDiscountPerUnit}
                header={header}
                onHeaderChange={(patch) => setHeader((prev) => ({ ...prev, ...patch }))}
                rows={rows}
                onUpdateRow={handleUpdateRow}
                onUpdateRowNewDraft={handleUpdateRowNewDraft}
                onApplyHighlightDiscountAll={handleApplyHighlightDiscountAll}
                catalog={catalog}
                suppliers={suppliers}
                categories={categories}
                isRescanning={isScanning}
                onRescanAccurate={() => void runScan('accurate')}
              />
            )}
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 bg-neutral-50/70 px-5 py-3.5 sm:px-6 dark:border-neutral-800 dark:bg-neutral-900/60">
            <div>
              {step === 2 && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isScanning || isSubmitting}
                  leftIcon={<IconArrowLeft size={16} />}
                  onClick={() => setStep(1)}
                >
                  Ubah Foto
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <Button
                variant="subtle"
                size="sm"
                disabled={isScanning || isSubmitting}
                onClick={onClose}
              >
                Batal
              </Button>

              {step === 1 ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={photos.length === 0 || isProcessingImages || isScanning}
                  leftIcon={
                    isScanning ? <IconRefresh size={16} className="animate-spin" /> : undefined
                  }
                  rightIcon={!isScanning ? <IconArrowRight size={16} /> : undefined}
                  onClick={() => void runScan(mode)}
                >
                  {isScanning ? 'Membaca Nota...' : 'Mulai Scan Nota'}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={
                    includedRows.length === 0 ||
                    pendingRowsCount > 0 ||
                    isScanning ||
                    isSubmitting
                  }
                  leftIcon={
                    isSubmitting ? (
                      <IconRefresh size={16} className="animate-spin" />
                    ) : (
                      <IconCheck size={16} />
                    )
                  }
                  onClick={() => void handleConfirmImport()}
                >
                  {isSubmitting
                    ? 'Memproses...'
                    : pendingRowsCount > 0
                      ? `Cocokkan ${pendingRowsCount} Barang Lagi`
                      : `Masukkan ke Keranjang (${includedRows.length})`}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
