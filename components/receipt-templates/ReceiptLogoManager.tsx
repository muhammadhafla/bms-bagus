'use client';

import React, { useEffect, useRef, useState } from 'react';
import { IconPhoto, IconTrash, IconUpload, IconCheck, IconAlertTriangle } from '@tabler/icons-react';
import { toast } from 'sonner';
import { useConfirm } from '@/components/ui';
import {
  deleteReceiptLogo,
  uploadReceiptLogo,
  type StoredReceiptLogo,
} from '@/lib/receipt-template/logos';

export interface BinaryThresholdCanvasProps {
  src: string | null;
  maxWidthPx: number;
  threshold: number;
  alt?: string;
  className?: string;
}

/**
 * Renders image using exact binary luminance threshold matching C# & Dart ESC/POS encoders:
 * (0.299R + 0.587G + 0.114B) * a + 255 * (255 - a) < threshold * 255
 */
export function BinaryThresholdCanvas({
  src,
  maxWidthPx,
  threshold,
  alt = 'Preview logo thermal',
  className = '',
}: BinaryThresholdCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src && failedSrc === src);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !src) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled || !canvasRef.current) return;
      const targetWidth = Math.max(8, Math.min(576, maxWidthPx - (maxWidthPx % 8)));
      const targetHeight = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * targetWidth));
      const c = canvasRef.current;
      c.width = targetWidth;
      c.height = targetHeight;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      try {
        const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
        const d = imageData.data;
        const cutoff = Math.max(1, Math.min(254, threshold)) * 1000;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];
          const a = d[i + 3];
          const lum = ((r * 299 + g * 587 + b * 114) * a + 255000 * (255 - a)) / 255;
          const v = lum < cutoff ? 0 : 255;
          d[i] = v;
          d[i + 1] = v;
          d[i + 2] = v;
          d[i + 3] = 255;
        }
        ctx.putImageData(imageData, 0, 0);
        setFailedSrc((prev) => (prev === src ? null : prev));
      } catch {
        setFailedSrc(src);
      }
    };
    img.onerror = () => {
      if (!cancelled) setFailedSrc(src);
    };
    img.src = src;

    return () => {
      cancelled = true;
    };
  }, [src, maxWidthPx, threshold]);

  if (!src || failed) {
    return (
      <div className={`inline-flex items-center justify-center rounded border border-dashed border-neutral-300 bg-neutral-50 px-3 py-2 text-[10px] text-neutral-500 ${className}`}>
        <IconPhoto size={13} className="mr-1" />
        <span>{alt}</span>
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-label={alt}
      className={`max-w-full bg-white ${className}`}
      style={{ imageRendering: 'pixelated' }}
    />
  );
}

export interface ReceiptLogoManagerProps {
  selectedLogoName: string;
  maxWidthPx: number;
  threshold: number;
  storedLogos: StoredReceiptLogo[];
  allLogoReferences: string[];
  onSelect: (logoName: string) => void;
  onLogosChanged: () => void;
}

export function ReceiptLogoManager({
  selectedLogoName,
  maxWidthPx,
  threshold,
  storedLogos,
  allLogoReferences,
  onSelect,
  onLogosChanged,
}: ReceiptLogoManagerProps) {
  const confirm = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingName, setDeletingName] = useState<string | null>(null);

  const selectedLogo = storedLogos.find(
    (l) => l.name.toLowerCase() === selectedLogoName.trim().toLowerCase(),
  );

  const refSet = new Set(allLogoReferences.map((n) => n.toLowerCase()));

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadReceiptLogo(file);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Logo '${res.name}' berhasil diunggah.`);
      onSelect(res.name);
      onLogosChanged();
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleDelete = async (logo: StoredReceiptLogo) => {
    if (refSet.has(logo.name.toLowerCase())) {
      toast.error(
        `Logo '${logo.name}' masih digunakan oleh template lain (aktif atau nonaktif/cabang). Lepas referensinya terlebih dahulu.`,
      );
      return;
    }

    const ok = await confirm({
      title: 'Hapus Logo Struk?',
      message: `Hapus file '${logo.name}' dari bucket logo/receipt-logos/? Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      danger: true,
    });
    if (!ok) return;

    setDeletingName(logo.name);
    try {
      const res = await deleteReceiptLogo(logo.name);
      if (!res.success) {
        toast.error(res.error || 'Gagal menghapus logo.');
        return;
      }
      toast.success(`Logo '${logo.name}' berhasil dihapus.`);
      if (selectedLogoName.toLowerCase() === logo.name.toLowerCase()) {
        onSelect('');
      }
      onLogosChanged();
    } finally {
      setDeletingName(null);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400"
          title="Folder penyimpanan: logo/receipt-logos/"
        >
          Galeri Logo
        </span>
        <input
          ref={fileRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,image/*"
          className="hidden"
          onChange={(e) => handleUpload(e.target.files?.[0])}
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
        >
          <IconUpload size={12} />
          <span>{uploading ? 'Mengunggah…' : 'Upload Logo'}</span>
        </button>
      </div>

      {selectedLogo && (
        <div className="rounded-lg border border-neutral-200 bg-white p-2 dark:border-neutral-700 dark:bg-neutral-900">
          <p className="mb-1 text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
            Simulasi Binary Threshold ({threshold}, lebar{' '}
            {Math.max(8, maxWidthPx - (maxWidthPx % 8))}px)
          </p>
          <div className="flex justify-center rounded bg-neutral-100 p-2 dark:bg-neutral-800">
            <BinaryThresholdCanvas
              src={selectedLogo.publicUrl}
              maxWidthPx={maxWidthPx}
              threshold={threshold}
              alt={selectedLogo.name}
            />
          </div>
          <p className="mt-1.5 flex items-start gap-1 text-[10px] text-amber-700 dark:text-amber-300">
            <IconAlertTriangle size={11} className="mt-0.5 shrink-0" />
            <span>
              Desktop memotong margin putih/transparan otomatis (CropToVisible); Android mencetak margin apa adanya.
            </span>
          </p>
        </div>
      )}

      <div className="max-h-40 overflow-y-auto rounded-lg border border-neutral-200 bg-white p-1.5 dark:border-neutral-700 dark:bg-neutral-900">
        <button
          type="button"
          onClick={() => onSelect('')}
          className={`mb-1 flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[11px] transition-colors ${
            !selectedLogoName.trim()
              ? 'bg-brand-50 font-semibold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
              : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800'
          }`}
        >
          <span>Gunakan Logo Default Toko (Fallback)</span>
          {!selectedLogoName.trim() && <IconCheck size={13} />}
        </button>

        {storedLogos.length === 0 ? (
          <p className="py-3 text-center text-[10px] text-neutral-400">
            Belum ada file logo tersimpan.
          </p>
        ) : (
          <ul className="space-y-1">
            {storedLogos.map((logo) => {
              const isSelected = logo.name.toLowerCase() === selectedLogoName.trim().toLowerCase();
              const isReferenced = refSet.has(logo.name.toLowerCase());
              return (
                <li
                  key={logo.name}
                  className={`flex items-center gap-2 rounded-md border px-1.5 py-1 transition-colors ${
                    isSelected
                      ? 'border-brand-300 bg-brand-50/70 dark:border-brand-700 dark:bg-brand-950/40'
                      : 'border-transparent hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(logo.name)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={logo.publicUrl}
                      alt={logo.name}
                      className="h-7 w-7 shrink-0 rounded border border-neutral-200 bg-white object-contain dark:border-neutral-700"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-[11px] text-neutral-800 dark:text-neutral-100">
                        {logo.name}
                      </p>
                      {isReferenced && (
                        <p className="text-[9px] text-emerald-600 dark:text-emerald-400">
                          Dipakai di template
                        </p>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={deletingName === logo.name}
                    onClick={() => handleDelete(logo)}
                    title={isReferenced ? 'Dipakai di template lain' : 'Hapus logo'}
                    className={`rounded p-1 transition-colors ${
                      isReferenced
                        ? 'text-neutral-300 hover:bg-neutral-200 hover:text-neutral-500 dark:text-neutral-600'
                        : 'text-neutral-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40'
                    }`}
                    aria-label={`Hapus logo ${logo.name}`}
                  >
                    <IconTrash size={13} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
