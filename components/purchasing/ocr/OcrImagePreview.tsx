'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconChevronLeft,
  IconChevronRight,
  IconInfoCircle,
  IconPlus,
  IconRotateClockwise2,
  IconZoomIn,
  IconZoomOut,
} from '@tabler/icons-react';
import type { OcrPhotoEntry } from './OcrUploadStep';

interface OcrImagePreviewProps {
  photos: OcrPhotoEntry[];
  safePage: number;
  currentPhoto: OcrPhotoEntry | undefined;
  warnings: string[];
  canAddMore: boolean;
  isScanning: boolean;
  isProcessingImages: boolean;
  isRotated: boolean;
  onActivePageChange: (page: number) => void;
  onRotatePhoto: (id: string) => void;
  onToggleContrast: (id: string) => void;
  onRescanPage?: (pageIndex: number) => void;
  onRescan: () => void;
  onAddPageClick: () => void;
}

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 3;

export function OcrImagePreview({
  photos,
  safePage,
  currentPhoto,
  warnings,
  canAddMore,
  isScanning,
  isProcessingImages,
  isRotated,
  onActivePageChange,
  onRotatePhoto,
  onToggleContrast,
  onRescanPage,
  onRescan,
  onAddPageClick,
}: OcrImagePreviewProps) {
  const [zoomState, setZoomState] = useState<{ photoId: string | undefined; zoom: number }>({
    photoId: currentPhoto?.id,
    zoom: 1,
  });
  const viewportRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const panRef = useRef({ x: 0, y: 0, startX: 0, startY: 0, dragging: false });
  const zoom = zoomState.photoId === currentPhoto?.id ? zoomState.zoom : 1;

  const applyTransform = useCallback((nextZoom: number, x: number, y: number) => {
    if (imgRef.current) {
      imgRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${nextZoom})`;
    }
  }, []);

  const setZoomForCurrent = useCallback(
    (updater: number | ((prev: number) => number)) => {
      setZoomState((prev) => {
        const base = prev.photoId === currentPhoto?.id ? prev.zoom : 1;
        const raw = typeof updater === 'function' ? updater(base) : updater;
        const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(raw.toFixed(2))));
        if (clamped <= 1) {
          panRef.current.x = 0;
          panRef.current.y = 0;
          applyTransform(clamped, 0, 0);
        } else {
          applyTransform(clamped, panRef.current.x, panRef.current.y);
        }
        return { photoId: currentPhoto?.id, zoom: clamped };
      });
    },
    [currentPhoto?.id, applyTransform],
  );

  // Reset DOM pan offset cleanly when switching photo
  useEffect(() => {
    panRef.current = { x: 0, y: 0, startX: 0, startY: 0, dragging: false };
    applyTransform(1, 0, 0);
  }, [currentPhoto?.id, applyTransform]);

  // Support Ctrl/Cmd + Wheel zoom inside the desktop preview canvas
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      setZoomForCurrent((z) => z + delta);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setZoomForCurrent]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1 || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panRef.current.dragging = true;
    panRef.current.startX = e.clientX - panRef.current.x;
    panRef.current.startY = e.clientY - panRef.current.y;
    if (imgRef.current) {
      imgRef.current.style.transition = 'none';
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panRef.current.dragging) return;
    const nx = e.clientX - panRef.current.startX;
    const ny = e.clientY - panRef.current.startY;
    panRef.current.x = nx;
    panRef.current.y = ny;
    applyTransform(zoom, nx, ny);
  };

  const handlePointerUp = () => {
    if (!panRef.current.dragging) return;
    panRef.current.dragging = false;
    if (imgRef.current) {
      imgRef.current.style.transition = '';
    }
  };

  const handleDoubleClick = () => {
    setZoomForCurrent((z) => (z > 1.2 ? 1 : 2));
  };

  const triggerRescan = () => {
    if (onRescanPage) onRescanPage(safePage);
    else onRescan();
  };

  return (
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
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-30 dark:text-neutral-300 dark:hover:bg-neutral-800"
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
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-30 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <IconChevronRight size={16} />
            </button>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setZoomForCurrent((z) => z - 0.25)}
              aria-label="Perkecil preview"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <IconZoomOut size={15} />
            </button>
            <button
              type="button"
              onClick={() => setZoomForCurrent(1)}
              title="Reset zoom ke 100%"
              className="rounded-lg px-1.5 py-1 text-[11px] font-semibold tabular-nums text-neutral-600 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoomForCurrent((z) => z + 0.25)}
              aria-label="Perbesar preview"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:text-neutral-300 dark:hover:bg-neutral-800"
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
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  <IconRotateClockwise2 size={15} />
                </button>
                <button
                  type="button"
                  disabled={isScanning || isProcessingImages}
                  onClick={() => onToggleContrast(currentPhoto.id)}
                  aria-pressed={currentPhoto.highContrast}
                  title="Boost Kontras (B/W)"
                  className={`inline-flex h-7 items-center rounded-lg px-1.5 text-[10px] font-bold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40 ${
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

        {/* Conditional rotated warning */}
        {isRotated && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
            <span className="flex items-center gap-1">
              <IconInfoCircle size={13} className="shrink-0" />
              Foto diputar — scan ulang agar lebih akurat.
            </span>
            <button
              type="button"
              disabled={isScanning}
              onClick={triggerRescan}
              className="shrink-0 font-bold underline hover:text-amber-950 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none disabled:opacity-50"
            >
              {photos.length > 1 ? `Scan Hal. ${safePage + 1}` : 'Scan Ulang'}
            </button>
          </div>
        )}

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
              onClick={triggerRescan}
              className="shrink-0 font-bold underline hover:text-amber-950 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none disabled:opacity-50"
            >
              {photos.length > 1 ? `Scan Hal. ${safePage + 1}` : 'Scan Ulang'}
            </button>
          </div>
        )}

        {/* Tall Portrait Canvas with double-click zoom, Ctrl+Wheel & drag-to-pan */}
        <div
          ref={viewportRef}
          onDoubleClick={handleDoubleClick}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          title={zoom > 1 ? 'Geser untuk pan · klik ganda untuk reset' : 'Klik ganda atau Ctrl+Scroll untuk zoom'}
          className={`relative flex h-[calc(92dvh-14.5rem)] min-h-[380px] items-center justify-center overflow-hidden p-2.5 select-none ${
            zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
          }`}
        >
          {currentPhoto ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              ref={imgRef}
              src={currentPhoto.prepared.dataUrl}
              alt={`Preview nota halaman ${safePage + 1}`}
              draggable={false}
              style={{
                transform: `translate3d(0px, 0px, 0) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
              className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-150 will-change-transform"
            />
          ) : (
            <span className="text-xs text-neutral-400">Tidak ada preview foto</span>
          )}
          {isScanning && (
            <div className="pointer-events-none absolute inset-0 bg-white/35 backdrop-blur-[1px] dark:bg-neutral-950/40">
              <div className="h-full w-full animate-pulse bg-gradient-to-b from-brand-500/10 via-transparent to-brand-500/10" />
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
                onClick={() => onActivePageChange(idx)}
                aria-label={`Pilih halaman ${idx + 1}`}
                className={`relative h-12 w-9 shrink-0 overflow-hidden rounded-lg border transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none ${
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
              onClick={onAddPageClick}
              className="inline-flex h-12 shrink-0 items-center gap-1 rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-2.5 text-[11px] font-semibold text-neutral-600 transition-colors hover:border-brand-400 hover:text-brand-600 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800/50 dark:text-neutral-300"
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
  );
}
