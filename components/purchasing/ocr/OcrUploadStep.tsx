'use client';

import React, { useRef, useState } from 'react';
import {
  IconCamera,
  IconUpload,
  IconRotateClockwise2,
  IconTrash,
  IconArrowLeft,
  IconArrowRight,
  IconSettings,
  IconSparkles,
  IconAlertTriangle,
  IconInfoCircle,
  IconBolt,
  IconChevronDown,
  IconPlus,
  IconAdjustmentsHorizontal,
} from '@tabler/icons-react';
import { OCR_MAX_IMAGES, type OcrMode } from '@/lib/utils/ocr-invoice';
import { OCR_FILE_INPUT_ACCEPT, type PreparedOcrImage } from '@/lib/utils/ocr-image';

export interface OcrPhotoEntry {
  id: string;
  file: File;
  rotation: number;
  highContrast: boolean;
  prepared: PreparedOcrImage;
  encodedMaxDim: number;
  encodedQuality: number;
}

export type OcrFileSource = 'picker' | 'camera' | 'drop';

interface OcrUploadStepProps {
  photos: OcrPhotoEntry[];
  mode: OcrMode;
  onModeChange: (mode: OcrMode) => void;
  deferAutoScan: boolean;
  onDeferAutoScanChange: (defer: boolean) => void;
  isCameraQueueMode?: boolean;
  modelDefault?: string | null;
  modelAccurate?: string | null;
  customNote: string;
  onCustomNoteChange: (note: string) => void;
  rememberCustomNote: boolean;
  onRememberCustomNoteChange: (remember: boolean) => void;
  hasSupplierContext: boolean;
  supplierName: string;
  itemHintsCount: number;
  supplierAliasesCount?: number;
  isAdmin: boolean;
  isProcessingImages: boolean;
  isNotConfiguredError: boolean;
  hasReviewRows?: boolean;
  photosModifiedSinceReview?: boolean;
  onAddFiles: (files: File[], source: OcrFileSource) => void;
  onRotatePhoto: (id: string) => void;
  onToggleContrast: (id: string) => void;
  onMovePhoto: (id: string, direction: -1 | 1) => void;
  onRemovePhoto: (id: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getGridClassForCount(count: number): string {
  if (count <= 1) return 'mx-auto grid max-w-[260px] grid-cols-1 gap-3';
  if (count === 2) return 'mx-auto grid max-w-lg grid-cols-2 gap-3';
  if (count === 3) return 'mx-auto grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-3';
  return 'grid grid-cols-2 gap-3 sm:grid-cols-4';
}

export function OcrUploadStep({
  photos,
  mode,
  onModeChange,
  deferAutoScan,
  onDeferAutoScanChange,
  isCameraQueueMode = false,
  modelDefault,
  modelAccurate,
  customNote,
  onCustomNoteChange,
  rememberCustomNote,
  onRememberCustomNoteChange,
  hasSupplierContext,
  supplierName,
  itemHintsCount,
  supplierAliasesCount = 0,
  isAdmin,
  isProcessingImages,
  isNotConfiguredError,
  hasReviewRows = false,
  photosModifiedSinceReview = false,
  onAddFiles,
  onRotatePhoto,
  onToggleContrast,
  onMovePhoto,
  onRemovePhoto,
}: OcrUploadStepProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const canAddMore = photos.length < OCR_MAX_IMAGES;
  const totalBytes = photos.reduce((sum, p) => sum + p.prepared.sizeBytes, 0);
  const hasHighContrastPhoto = photos.some((p) => p.highContrast);
  const hasQueuedPhotos = photos.length > 0;
  const activeModeLabel = mode === 'accurate' ? 'Ekstra Teliti' : 'Standar';

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canAddMore) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canAddMore) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragging(false);
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) {
      onAddFiles(files, 'drop');
    }
  };

  const handleInputFiles = (source: 'picker' | 'camera') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length > 0) {
      onAddFiles(files, source);
    }
  };

  return (
    <div className="animate-fade-in space-y-4">
      {isNotConfiguredError && isAdmin && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <div className="flex items-center gap-2.5">
            <IconAlertTriangle size={18} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <span>API Key Gemini OCR belum diatur. Silakan konfigurasikan terlebih dahulu.</span>
          </div>
          <a
            href="/admin/ocr-settings"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-amber-700"
          >
            <IconSettings size={15} />
            Buka Pengaturan OCR
          </a>
        </div>
      )}

      {hasReviewRows && hasQueuedPhotos && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-brand-200 bg-brand-50/80 px-3.5 py-2 text-xs text-brand-800 dark:border-brand-900/60 dark:bg-brand-950/40 dark:text-brand-200"
        >
          <IconInfoCircle size={15} className="mt-0.5 shrink-0" />
          <span>
            {photosModifiedSinceReview
              ? 'Daftar foto telah diubah. Tekan "Scan Ulang" agar urutan halaman dan hasil review tetap cocok.'
              : 'Hasil review sebelumnya masih tersimpan. Anda dapat kembali ke hasil review tanpa scan ulang jika tidak mengubah foto.'}
          </span>
        </div>
      )}

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept={OCR_FILE_INPUT_ACCEPT}
        multiple
        className="hidden"
        aria-label="Pilih file foto nota"
        onChange={handleInputFiles('picker')}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label="Ambil foto nota dengan kamera"
        onChange={handleInputFiles('camera')}
      />

      {/* Empty State: compact instant drop/paste/camera zone */}
      {!hasQueuedPhotos ? (
        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`relative rounded-2xl border-2 border-dashed p-6 text-center transition-colors sm:p-8 ${
            isDragging
              ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/40'
              : 'border-neutral-300 bg-neutral-50/80 dark:border-neutral-700 dark:bg-neutral-800/40'
          }`}
        >
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-200 bg-white text-brand-500 shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
            <IconCamera size={24} stroke={1.6} />
          </div>

          <h3 className="text-base font-bold text-neutral-800 sm:text-lg dark:text-neutral-100">
            {isDragging ? (
              'Lepaskan foto nota di sini'
            ) : (
              <>
                <span className="sm:hidden">Foto atau Pilih Nota</span>
                <span className="hidden sm:inline">Drop, Pilih, atau Paste (Ctrl+V) Nota</span>
              </>
            )}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-neutral-500 sm:text-sm dark:text-neutral-400">
            {deferAutoScan
              ? `1–${OCR_MAX_IMAGES} halaman · foto akan diantrekan sebelum dipindai.`
              : `JPG, PNG, WebP, HEIC (1–${OCR_MAX_IMAGES} hal.) · otomatis langsung dipindai.`}
          </p>

          {/* Mobile: Camera is primary, Gallery is secondary */}
          <div className="mt-5 flex items-center justify-center gap-2.5 sm:hidden">
            <button
              type="button"
              disabled={!canAddMore || isProcessingImages}
              onClick={() => cameraInputRef.current?.click()}
              className="btn-press inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            >
              <IconCamera size={18} />
              Ambil Foto
            </button>
            <button
              type="button"
              disabled={!canAddMore || isProcessingImages}
              onClick={() => fileInputRef.current?.click()}
              className="btn-press inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-700 shadow-sm transition-colors hover:border-brand-400 hover:text-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-200"
            >
              <IconUpload size={18} />
              Galeri
            </button>
          </div>

          {/* Desktop: Single clear primary CTA (no competing Camera button) */}
          <div className="mt-5 hidden items-center justify-center sm:flex">
            <button
              type="button"
              disabled={!canAddMore || isProcessingImages}
              onClick={() => fileInputRef.current?.click()}
              className="btn-press inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <IconUpload size={17} />
              Pilih Gambar
            </button>
          </div>

          {isProcessingImages && (
            <p
              aria-live="polite"
              className="mt-3 text-xs font-medium text-brand-600 dark:text-brand-400"
            >
              Menyiapkan gambar nota...
            </p>
          )}
        </div>
      ) : (
        /* Queued Mode: compact top strip + adaptive portrait grid */
        <div className="space-y-3">
          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-3.5 py-2.5 transition-colors ${
              isDragging
                ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/40'
                : 'border-neutral-300 bg-neutral-50/80 dark:border-neutral-700 dark:bg-neutral-800/40'
            }`}
          >
            <div className="text-xs text-neutral-600 dark:text-neutral-300">
              <span className="font-bold text-neutral-900 dark:text-white">
                {photos.length} / {OCR_MAX_IMAGES} halaman
              </span>
              {totalBytes > 1024 * 1024 && (
                <span className="ml-2 text-neutral-500">· {formatBytes(totalBytes)}</span>
              )}
              {isProcessingImages && (
                <span aria-live="polite" className="ml-2 font-medium text-brand-600 dark:text-brand-400">
                  Menyiapkan...
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!canAddMore || isProcessingImages}
                onClick={() => cameraInputRef.current?.click()}
                className={`btn-press inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40 sm:hidden ${
                  isCameraQueueMode
                    ? 'bg-brand-600 text-white hover:bg-brand-700'
                    : 'border border-neutral-300 bg-white text-neutral-700 hover:border-brand-400 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-200'
                }`}
              >
                <IconCamera size={15} />
                {isCameraQueueMode ? 'Foto Lagi' : 'Kamera'}
              </button>
              <button
                type="button"
                disabled={!canAddMore || isProcessingImages}
                onClick={() => fileInputRef.current?.click()}
                className="btn-press inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:border-brand-400 hover:text-brand-700 disabled:opacity-40 sm:min-h-9 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-200"
              >
                <IconPlus size={15} />
                Tambah Foto
              </button>
            </div>
          </div>

          <div className={getGridClassForCount(photos.length)}>
            {photos.map((photo, index) => (
              <div
                key={photo.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-700 dark:bg-neutral-900"
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-neutral-100 dark:bg-neutral-800">
                  {/* Gunakan dataUrl (data:image/jpeg;base64,...) agar aman CSP tanpa blob: */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.prepared.dataUrl}
                    alt={`Foto nota halaman ${index + 1}`}
                    className="h-full w-full object-contain"
                  />
                  <span className="absolute top-2 left-2 rounded-lg bg-neutral-900/75 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
                    Hal. {index + 1}
                  </span>
                  {photo.highContrast && (
                    <span className="absolute bottom-2 left-2 rounded-md bg-neutral-900/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur-sm">
                      B/W
                    </span>
                  )}
                  <button
                    type="button"
                    title="Hapus foto"
                    aria-label={`Hapus halaman ${index + 1}`}
                    disabled={isProcessingImages}
                    onClick={() => onRemovePhoto(photo.id)}
                    className="absolute top-2 right-2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-neutral-900/75 text-white backdrop-blur-sm transition-colors hover:bg-rose-600 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:h-8 sm:w-8"
                  >
                    <IconTrash size={15} />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-0.5 p-1.5">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      title="Putar 90°"
                      aria-label={`Putar halaman ${index + 1} 90 derajat`}
                      disabled={isProcessingImages}
                      onClick={() => onRotatePhoto(photo.id)}
                      className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-neutral-600 transition-colors hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 sm:h-8 sm:min-h-8 sm:w-8 sm:min-w-8 dark:text-neutral-300 dark:hover:bg-neutral-800"
                    >
                      <IconRotateClockwise2 size={16} />
                    </button>
                    {photos.length > 1 && (
                      <>
                        <button
                          type="button"
                          title="Geser ke kiri"
                          aria-label={`Geser halaman ${index + 1} ke kiri`}
                          disabled={isProcessingImages || index === 0}
                          onClick={() => onMovePhoto(photo.id, -1)}
                          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-neutral-600 transition-colors hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 sm:h-8 sm:min-h-8 sm:w-8 sm:min-w-8 dark:text-neutral-300 dark:hover:bg-neutral-800"
                        >
                          <IconArrowLeft size={14} />
                        </button>
                        <button
                          type="button"
                          title="Geser ke kanan"
                          aria-label={`Geser halaman ${index + 1} ke kanan`}
                          disabled={isProcessingImages || index === photos.length - 1}
                          onClick={() => onMovePhoto(photo.id, 1)}
                          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-neutral-600 transition-colors hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 sm:h-8 sm:min-h-8 sm:w-8 sm:min-w-8 dark:text-neutral-300 dark:hover:bg-neutral-800"
                        >
                          <IconArrowRight size={14} />
                        </button>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    title="Boost Kontras (B/W)"
                    aria-pressed={photo.highContrast}
                    aria-label={`Toggle kontras tinggi halaman ${index + 1}`}
                    disabled={isProcessingImages}
                    onClick={() => onToggleContrast(photo.id)}
                    className={`inline-flex min-h-10 items-center rounded-lg px-2.5 text-[11px] font-bold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:h-8 sm:min-h-8 sm:px-2 ${
                      photo.highContrast
                        ? 'bg-neutral-900 text-amber-300 dark:bg-amber-500 dark:text-neutral-950'
                        : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300'
                    }`}
                  >
                    B/W
                  </button>
                </div>
              </div>
            ))}
          </div>

          {hasHighContrastPhoto && (
            <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              <IconInfoCircle size={14} className="mt-0.5 shrink-0" />
              <span>
                Mode <strong>B/W</strong> aktif. Matikan bila nota memiliki tanda stabilo warna
                diskon agar warna tidak tersamarkan.
              </span>
            </p>
          )}
        </div>
      )}

      {/* Active context pills (compact, non-intrusive) */}
      {(hasSupplierContext || customNote.trim() || deferAutoScan || supplierAliasesCount > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {hasSupplierContext && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              Supplier: <strong>{supplierName}</strong> ({itemHintsCount} hints
              {supplierAliasesCount > 0 ? ` · ${supplierAliasesCount} alias` : ''})
            </span>
          )}
          {customNote.trim() && (
            <button
              type="button"
              onClick={() => setShowAdvanced(true)}
              className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-brand-50 px-2.5 py-1 font-medium text-brand-700 hover:bg-brand-100 dark:bg-brand-950/50 dark:text-brand-300"
            >
              <span className="truncate">Aturan aktif: &quot;{customNote.trim()}&quot;</span>
            </button>
          )}
          {deferAutoScan && (
            <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-1 font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
              Mode antre aktif
            </span>
          )}
        </div>
      )}

      {/* Progressive Disclosure: Opsi Lanjutan (collapsed by default) */}
      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-50/70 dark:border-neutral-800 dark:bg-neutral-800/30">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          aria-expanded={showAdvanced}
          className="flex min-h-11 w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 sm:min-h-10 dark:text-neutral-200 dark:hover:bg-neutral-800/60"
        >
          <span className="inline-flex items-center gap-2">
            <IconAdjustmentsHorizontal size={15} className="text-neutral-500" />
            Opsi lanjutan
            <span className="font-normal text-neutral-500 dark:text-neutral-400">
              · Mode: {activeModeLabel}
              {deferAutoScan ? ' · Tunda scan' : ''}
            </span>
          </span>
          <IconChevronDown
            size={16}
            className={`text-neutral-400 transition-transform duration-150 ${
              showAdvanced ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showAdvanced && (
          <div className="space-y-4 border-t border-neutral-200 p-3.5 dark:border-neutral-800">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Mode Pembacaan AI */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold tracking-wide text-neutral-600 uppercase dark:text-neutral-300">
                    Mode Pembacaan AI
                  </span>
                  {isAdmin && (
                    <a
                      href="/admin/ocr-settings"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-brand-600 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-brand-400"
                    >
                      <IconSettings size={13} />
                      Pengaturan OCR
                    </a>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onModeChange('default')}
                    aria-pressed={mode === 'default'}
                    className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                      mode === 'default'
                        ? 'border-brand-500 bg-white ring-1 ring-brand-500/30 dark:bg-neutral-900'
                        : 'border-neutral-200 bg-white/60 hover:border-neutral-300 dark:border-neutral-700 dark:bg-neutral-900/40'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-neutral-900 dark:text-white">
                      <IconBolt size={14} className="text-brand-500" />
                      Standar
                    </span>
                    {isAdmin && modelDefault && (
                      <span
                        title={modelDefault}
                        className="mt-0.5 max-w-full truncate font-mono text-[10px] text-neutral-400"
                      >
                        {modelDefault}
                      </span>
                    )}
                    <span className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                      Cepat untuk nota harian.
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onModeChange('accurate')}
                    aria-pressed={mode === 'accurate'}
                    className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
                      mode === 'accurate'
                        ? 'border-brand-500 bg-white ring-1 ring-brand-500/30 dark:bg-neutral-900'
                        : 'border-neutral-200 bg-white/60 hover:border-neutral-300 dark:border-neutral-700 dark:bg-neutral-900/40'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-neutral-900 dark:text-white">
                      <IconSparkles size={14} className="text-amber-500" />
                      Ekstra Teliti
                    </span>
                    {isAdmin && modelAccurate && (
                      <span
                        title={modelAccurate}
                        className="mt-0.5 max-w-full truncate font-mono text-[10px] text-neutral-400"
                      >
                        {modelAccurate}
                      </span>
                    )}
                    <span className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                      Tulisan sulit / faktur karbon.
                    </span>
                  </button>
                </div>
              </div>

              {/* Aturan Khusus Nota */}
              <div className="space-y-1.5">
                <label
                  htmlFor="ocr-custom-note"
                  className="block text-[11px] font-bold tracking-wide text-neutral-600 uppercase dark:text-neutral-300"
                >
                  Aturan Khusus Nota (Opsional)
                </label>
                <textarea
                  id="ocr-custom-note"
                  rows={2}
                  maxLength={500}
                  value={customNote}
                  onChange={(e) => onCustomNoteChange(e.target.value)}
                  placeholder="Contoh: Qty stabilo hijau = diskon Rp 500/pcs"
                  className="w-full resize-none rounded-xl border border-neutral-300 bg-white px-3 py-2 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:outline-none sm:text-xs dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                />
                {hasSupplierContext && (
                  <label
                    htmlFor="ocr-remember-custom-note"
                    className="flex cursor-pointer items-center gap-2 text-[11px] text-neutral-600 dark:text-neutral-400"
                  >
                    <input
                      id="ocr-remember-custom-note"
                      type="checkbox"
                      checked={rememberCustomNote}
                      onChange={(e) => onRememberCustomNoteChange(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-neutral-300 accent-brand-600"
                    />
                    <span>Ingat untuk supplier {supplierName}</span>
                  </label>
                )}
              </div>
            </div>

            {/* Defer auto-scan toggle */}
            <label
              htmlFor="ocr-defer-autoscan"
              className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
            >
              <input
                id="ocr-defer-autoscan"
                type="checkbox"
                checked={deferAutoScan}
                onChange={(e) => onDeferAutoScanChange(e.target.checked)}
                className="h-4 w-4 rounded border-neutral-300 accent-brand-600"
              />
              <span>
                <strong>Tunda scan</strong> — kumpulkan beberapa foto (2–4 halaman) dulu sebelum
                mulai scan
              </span>
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
