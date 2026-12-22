'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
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
} from '@tabler/icons-react';
import { OCR_MAX_IMAGES, type OcrMode } from '@/lib/utils/ocr-invoice';
import type { PreparedOcrImage } from '@/lib/utils/ocr-image';

export interface OcrPhotoEntry {
  id: string;
  file: File;
  rotation: number;
  highContrast: boolean;
  prepared: PreparedOcrImage;
}

interface OcrUploadStepProps {
  photos: OcrPhotoEntry[];
  mode: OcrMode;
  onModeChange: (mode: OcrMode) => void;
  modelDefault?: string | null;
  modelAccurate?: string | null;
  customNote: string;
  onCustomNoteChange: (note: string) => void;
  rememberCustomNote: boolean;
  onRememberCustomNoteChange: (remember: boolean) => void;
  hasSupplierContext: boolean;
  supplierName: string;
  itemHintsCount: number;
  isAdmin: boolean;
  isProcessingImages: boolean;
  isNotConfiguredError: boolean;
  onAddFiles: (files: File[]) => void;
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

export function OcrUploadStep({
  photos,
  mode,
  onModeChange,
  modelDefault,
  modelAccurate,
  customNote,
  onCustomNoteChange,
  rememberCustomNote,
  onRememberCustomNoteChange,
  hasSupplierContext,
  supplierName,
  itemHintsCount,
  isAdmin,
  isProcessingImages,
  isNotConfiguredError,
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

  const canAddMore = photos.length < OCR_MAX_IMAGES;
  const totalBytes = photos.reduce((sum, p) => sum + p.prepared.sizeBytes, 0);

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
      onAddFiles(files);
    }
  };

  const handleInputFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length > 0) {
      onAddFiles(files);
    }
  };

  return (
    <div className="animate-fade-in space-y-5">
      {isNotConfiguredError && isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center gap-2.5">
            <IconAlertTriangle size={18} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <span>API Key Gemini OCR belum diatur. Silakan konfigurasikan terlebih dahulu.</span>
          </div>
          <Link
            href="/admin/ocr-settings"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-amber-700"
          >
            <IconSettings size={15} />
            Buka Pengaturan OCR
          </Link>
        </div>
      )}

      {/* Dropzone & Camera */}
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
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          aria-label="Pilih file foto nota"
          onChange={handleInputFiles}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          aria-label="Ambil foto nota dengan kamera"
          onChange={handleInputFiles}
        />

        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-neutral-200 bg-white text-brand-500 shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
          <IconCamera size={28} stroke={1.6} />
        </div>
        <h3 className="text-base font-bold text-neutral-800 sm:text-lg dark:text-neutral-100">
          {isDragging ? 'Lepaskan foto nota di sini' : 'Unggah atau Foto Nota Supplier'}
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-neutral-500 sm:text-sm dark:text-neutral-400">
          Mendukung JPG, PNG, atau WebP (maks. {OCR_MAX_IMAGES} foto sekaligus). Foto hanya diproses
          sementara di memori dan tidak disimpan ke server.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={!canAddMore || isProcessingImages}
            onClick={() => fileInputRef.current?.click()}
            className="btn-press inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <IconUpload size={17} />
            Pilih Gambar
          </button>
          <button
            type="button"
            disabled={!canAddMore || isProcessingImages}
            onClick={() => cameraInputRef.current?.click()}
            className="btn-press inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2 text-sm font-semibold text-neutral-700 shadow-sm transition-colors hover:border-brand-400 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-brand-500 dark:hover:text-brand-300"
          >
            <IconCamera size={17} />
            Ambil Foto
          </button>
        </div>

        {isProcessingImages && (
          <p className="mt-3 text-xs font-medium text-brand-600 dark:text-brand-400">
            Mengoptimalkan gambar nota...
          </p>
        )}
      </div>

      {/* Thumbnail Grid */}
      {photos.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="font-semibold text-neutral-700 dark:text-neutral-300">
              {photos.length} / {OCR_MAX_IMAGES} foto siap dipindai
            </span>
            <span>Total ukuran kirim: {formatBytes(totalBytes)}</span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {photos.map((photo, index) => (
              <div
                key={photo.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-700 dark:bg-neutral-900"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-neutral-100 dark:bg-neutral-800">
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
                  <span className="absolute right-2 bottom-2 rounded-md bg-neutral-900/70 px-1.5 py-0.5 text-[10px] font-medium text-neutral-100">
                    {formatBytes(photo.prepared.sizeBytes)}
                  </span>
                </div>

                <div className="space-y-2 p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Putar 90°"
                        aria-label={`Putar halaman ${index + 1} 90 derajat`}
                        onClick={() => onRotatePhoto(photo.id)}
                        className="rounded-lg p-1.5 text-neutral-600 transition-colors hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                      >
                        <IconRotateClockwise2 size={16} />
                      </button>
                      <button
                        type="button"
                        title="Geser ke kiri"
                        aria-label={`Geser halaman ${index + 1} ke kiri`}
                        disabled={index === 0}
                        onClick={() => onMovePhoto(photo.id, -1)}
                        className="rounded-lg p-1.5 text-neutral-600 transition-colors hover:bg-neutral-100 disabled:opacity-30 dark:text-neutral-300 dark:hover:bg-neutral-800"
                      >
                        <IconArrowLeft size={15} />
                      </button>
                      <button
                        type="button"
                        title="Geser ke kanan"
                        aria-label={`Geser halaman ${index + 1} ke kanan`}
                        disabled={index === photos.length - 1}
                        onClick={() => onMovePhoto(photo.id, 1)}
                        className="rounded-lg p-1.5 text-neutral-600 transition-colors hover:bg-neutral-100 disabled:opacity-30 dark:text-neutral-300 dark:hover:bg-neutral-800"
                      >
                        <IconArrowRight size={15} />
                      </button>
                    </div>
                    <button
                      type="button"
                      title="Hapus foto"
                      aria-label={`Hapus halaman ${index + 1}`}
                      onClick={() => onRemovePhoto(photo.id)}
                      className="rounded-lg p-1.5 text-rose-500 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <IconTrash size={16} />
                    </button>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-neutral-50 px-2 py-1.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800/70 dark:text-neutral-300">
                    <input
                      type="checkbox"
                      checked={photo.highContrast}
                      onChange={() => onToggleContrast(photo.id)}
                      className="h-3.5 w-3.5 rounded border-neutral-300 accent-brand-600"
                    />
                    <span>Boost Kontras (B/W)</span>
                  </label>
                </div>
              </div>
            ))}
          </div>

          <p className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-400">
            <IconInfoCircle size={14} className="mt-0.5 shrink-0" />
            <span>
              Biarkan <strong>Boost Kontras</strong> mati (Full Color) bila nota memiliki tanda
              stabilo warna diskon, karena mode hitam-putih dapat menyamarkan warna stabilo.
            </span>
          </p>
        </div>
      )}

      {/* Mode Selection & Custom Note */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-2 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-800/40">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wide text-neutral-600 uppercase dark:text-neutral-300">
              Mode Pembacaan AI
            </span>
            {isAdmin && (
              <Link
                href="/admin/ocr-settings"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-brand-600 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-brand-400"
              >
                <IconSettings size={14} />
                Pengaturan OCR
              </Link>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onModeChange('default')}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                mode === 'default'
                  ? 'border-brand-500 bg-white ring-1 ring-brand-500/30 dark:bg-neutral-900'
                  : 'border-neutral-200 bg-white/60 hover:border-neutral-300 dark:border-neutral-700 dark:bg-neutral-900/40'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-900 dark:text-white">
                <IconBolt size={14} className="text-brand-500" />
                Standar
              </span>
              {modelDefault && (
                <span
                  title={modelDefault}
                  className="mt-0.5 max-w-full truncate font-mono text-[10px] font-medium text-neutral-500 dark:text-neutral-400"
                >
                  {modelDefault}
                </span>
              )}
              <span className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                Cepat &amp; hemat kredit untuk nota harian.
              </span>
            </button>
            <button
              type="button"
              onClick={() => onModeChange('accurate')}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                mode === 'accurate'
                  ? 'border-brand-500 bg-white ring-1 ring-brand-500/30 dark:bg-neutral-900'
                  : 'border-neutral-200 bg-white/60 hover:border-neutral-300 dark:border-neutral-700 dark:bg-neutral-900/40'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-900 dark:text-white">
                <IconSparkles size={14} className="text-amber-500" />
                Ekstra Teliti
              </span>
              {modelAccurate && (
                <span
                  title={modelAccurate}
                  className="mt-0.5 max-w-full truncate font-mono text-[10px] font-medium text-neutral-500 dark:text-neutral-400"
                >
                  {modelAccurate}
                </span>
              )}
              <span className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                Untuk tulisan sambung sulit / faktur karbon.
              </span>
            </button>
          </div>
          {hasSupplierContext && (
            <p className="pt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
              Petunjuk supplier <strong>{supplierName}</strong> aktif ({itemHintsCount} nama barang
              unik dari riwayat pembelian).
            </p>
          )}
        </div>

        <div className="space-y-2 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-800/40">
          <label
            htmlFor="ocr-custom-note"
            className="block text-xs font-bold tracking-wide text-neutral-600 uppercase dark:text-neutral-300"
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
            className="w-full resize-none rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
          />
          {hasSupplierContext && (
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-neutral-600 dark:text-neutral-400">
              <input
                type="checkbox"
                checked={rememberCustomNote}
                onChange={(e) => onRememberCustomNoteChange(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-neutral-300 accent-brand-600"
              />
              <span>Ingat aturan ini untuk supplier {supplierName} di browser ini</span>
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
