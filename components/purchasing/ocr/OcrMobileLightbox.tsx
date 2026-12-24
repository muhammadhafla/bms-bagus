'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconChevronLeft,
  IconChevronRight,
  IconRotateClockwise2,
  IconX,
  IconZoomIn,
  IconZoomOut,
} from '@tabler/icons-react';
import { Portal } from '@/components/ui/Portal';
import type { OcrPhotoEntry } from './OcrUploadStep';

interface OcrMobileLightboxProps {
  open: boolean;
  photos: OcrPhotoEntry[];
  safePage: number;
  currentPhoto: OcrPhotoEntry | undefined;
  isScanning: boolean;
  isProcessingImages: boolean;
  isRotated: boolean;
  onClose: () => void;
  onActivePageChange: (page: number) => void;
  onRotatePhoto: (id: string) => void;
  onToggleContrast: (id: string) => void;
  onRescanPage?: (pageIndex: number) => void;
  onRescan: () => void;
}

function getFocusable(container: HTMLElement): HTMLElement[] {
  const selector = [
    'button:not([disabled])',
    '[href]',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0,
  );
}

export function OcrMobileLightbox({
  open,
  photos,
  safePage,
  currentPhoto,
  isScanning,
  isProcessingImages,
  isRotated,
  onClose,
  onActivePageChange,
  onRotatePhoto,
  onToggleContrast,
  onRescanPage,
  onRescan,
}: OcrMobileLightboxProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ active: boolean; startDist: number; startZoom: number }>({
    active: false,
    startDist: 0,
    startZoom: 1,
  });
  const historyPushedRef = useRef(false);
  const closedByPopstateRef = useRef(false);
  const gestureRef = useRef({
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    downX: 0,
    downY: 0,
    dragging: false,
    lastTapAt: 0,
  });

  const [zoomState, setZoomState] = useState<{ key: string; zoom: number }>({
    key: '',
    zoom: 1,
  });
  const activeKey = open && currentPhoto ? currentPhoto.id : '';
  const zoom = zoomState.key === activeKey ? zoomState.zoom : 1;

  const applyTransform = useCallback((nextZoom: number, x: number, y: number) => {
    if (imgRef.current) {
      imgRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${nextZoom})`;
    }
  }, []);

  const setZoomForActive = useCallback(
    (updater: number | ((prev: number) => number)) => {
      setZoomState((prev) => {
        const base = prev.key === activeKey ? prev.zoom : 1;
        const raw = typeof updater === 'function' ? updater(base) : updater;
        const clamped = Math.max(1, Math.min(3, Number(raw.toFixed(2))));
        if (clamped <= 1) {
          gestureRef.current.x = 0;
          gestureRef.current.y = 0;
          applyTransform(clamped, 0, 0);
        } else {
          applyTransform(clamped, gestureRef.current.x, gestureRef.current.y);
        }
        return { key: activeKey, zoom: clamped };
      });
    },
    [activeKey, applyTransform],
  );

  // Reset pan offset on open or page switch
  useEffect(() => {
    const pointers = pointersRef.current;
    gestureRef.current.x = 0;
    gestureRef.current.y = 0;
    gestureRef.current.dragging = false;
    pinchRef.current.active = false;
    pointers.clear();
    applyTransform(1, 0, 0);
  }, [activeKey, applyTransform]);

  // Android hardware/gesture Back closes Lightbox before parent OCR modal
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    closedByPopstateRef.current = false;
    if (!historyPushedRef.current) {
      window.history.pushState({ ocrLightbox: true }, '');
      historyPushedRef.current = true;
    }

    const onPopState = () => {
      if (!historyPushedRef.current) return;
      historyPushedRef.current = false;
      closedByPopstateRef.current = true;
      onClose();
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (historyPushedRef.current && !closedByPopstateRef.current) {
        historyPushedRef.current = false;
        window.history.back();
      }
    };
  }, [open, onClose]);

  // Initial focus, focus trap, Escape, and restore focus
  useEffect(() => {
    if (!open) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => closeBtnRef.current?.focus(), 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const items = getFocusable(dialogRef.current);
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !dialogRef.current.contains(document.activeElement)
          ) {
            e.preventDefault();
            e.stopPropagation();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !dialogRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          e.stopPropagation();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown, true);
      const prev = prevFocusRef.current;
      prevFocusRef.current = null;
      if (prev && typeof prev.focus === 'function') {
        window.setTimeout(() => prev.focus(), 0);
      }
    };
  }, [open, onClose]);

  if (!open || !currentPhoto) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pointers = pointersRef.current;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);

    if (pointers.size === 2) {
      const [p1, p2] = Array.from(pointers.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      pinchRef.current = { active: dist > 10, startDist: dist, startZoom: zoom };
      gestureRef.current.dragging = false;
      if (imgRef.current) {
        imgRef.current.style.transition = 'none';
      }
      return;
    }

    gestureRef.current.downX = e.clientX;
    gestureRef.current.downY = e.clientY;
    if (zoom > 1) {
      gestureRef.current.dragging = true;
      gestureRef.current.startX = e.clientX - gestureRef.current.x;
      gestureRef.current.startY = e.clientY - gestureRef.current.y;
      if (imgRef.current) {
        imgRef.current.style.transition = 'none';
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pointers = pointersRef.current;
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 2 && pinchRef.current.active && pinchRef.current.startDist > 0) {
      const [p1, p2] = Array.from(pointers.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const nextZoom = Math.max(
        1,
        Math.min(3, Number(((dist / pinchRef.current.startDist) * pinchRef.current.startZoom).toFixed(2))),
      );
      if (nextZoom <= 1) {
        gestureRef.current.x = 0;
        gestureRef.current.y = 0;
      }
      applyTransform(nextZoom, gestureRef.current.x, gestureRef.current.y);
      setZoomState({ key: activeKey, zoom: nextZoom });
      return;
    }

    if (!gestureRef.current.dragging || zoom <= 1) return;
    const nx = e.clientX - gestureRef.current.startX;
    const ny = e.clientY - gestureRef.current.startY;
    gestureRef.current.x = nx;
    gestureRef.current.y = ny;
    applyTransform(zoom, nx, ny);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const pointers = pointersRef.current;
    const wasPinching = pinchRef.current.active;
    pointers.delete(e.pointerId);

    if (pointers.size < 2 && pinchRef.current.active) {
      pinchRef.current.active = false;
      if (imgRef.current) {
        imgRef.current.style.transition = '';
      }
    }

    const g = gestureRef.current;
    if (g.dragging) {
      g.dragging = false;
      if (imgRef.current) {
        imgRef.current.style.transition = '';
      }
    }
    if (wasPinching || pointers.size > 0) return;

    const dx = e.clientX - g.downX;
    const dy = e.clientY - g.downY;
    const moved = Math.hypot(dx, dy);

    // Swipe left/right between pages when not zoomed
    if (zoom <= 1 && photos.length > 1 && Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && safePage < photos.length - 1) {
        onActivePageChange(safePage + 1);
      } else if (dx > 0 && safePage > 0) {
        onActivePageChange(safePage - 1);
      }
      return;
    }

    // Double-tap zoom (100% <-> 200%)
    if (moved < 12) {
      const now = Date.now();
      if (now - g.lastTapAt < 280) {
        g.lastTapAt = 0;
        setZoomForActive((z) => (z > 1.2 ? 1 : 2));
      } else {
        g.lastTapAt = now;
      }
    }
  };

  const triggerRescan = () => {
    onClose();
    if (onRescanPage) onRescanPage(safePage);
    else onRescan();
  };

  return (
    <Portal>
      <div
        ref={dialogRef}
        data-ocr-lightbox="true"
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
              onClick={() => onActivePageChange(Math.max(0, safePage - 1))}
              aria-label="Halaman sebelumnya"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-30"
            >
              <IconChevronLeft size={20} />
            </button>
            <span className="min-w-[3.5rem] text-center text-sm font-bold tabular-nums">
              {safePage + 1} / {photos.length}
            </span>
            <button
              type="button"
              disabled={safePage >= photos.length - 1}
              onClick={() => onActivePageChange(Math.min(photos.length - 1, safePage + 1))}
              aria-label="Halaman berikutnya"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-30"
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
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-40"
            >
              <IconRotateClockwise2 size={18} />
            </button>
            <button
              type="button"
              disabled={isScanning || isProcessingImages}
              onClick={() => onToggleContrast(currentPhoto.id)}
              aria-pressed={currentPhoto.highContrast}
              className={`inline-flex h-10 items-center rounded-xl px-2.5 text-xs font-bold focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none ${
                currentPhoto.highContrast
                  ? 'bg-amber-400 text-neutral-950'
                  : 'bg-white/10 text-white'
              }`}
            >
              B/W
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Tutup preview foto"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            >
              <IconX size={20} />
            </button>
          </div>
        </div>

        {isRotated && (
          <div className="flex items-center justify-between gap-2 bg-amber-500/20 px-3 py-1.5 text-[11px] text-amber-200">
            <span>Foto diputar — scan ulang agar lebih akurat.</span>
            <button
              type="button"
              onClick={triggerRescan}
              className="shrink-0 font-bold underline focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
            >
              {photos.length > 1 ? `Scan Hal. ${safePage + 1}` : 'Scan Ulang'}
            </button>
          </div>
        )}

        {currentPhoto.highContrast && (
          <div className="flex items-center justify-between gap-2 bg-amber-500/20 px-3 py-1.5 text-[11px] text-amber-200">
            <span>Mode B/W dapat menyamarkan tanda stabilo diskon.</span>
            <button
              type="button"
              onClick={triggerRescan}
              className="shrink-0 font-bold underline focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
            >
              {photos.length > 1 ? `Scan Hal. ${safePage + 1}` : 'Scan Ulang'}
            </button>
          </div>
        )}

        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="flex flex-1 touch-none items-center justify-center overflow-hidden p-3 select-none"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={currentPhoto.prepared.dataUrl}
            alt={`Preview fullscreen nota halaman ${safePage + 1}`}
            draggable={false}
            style={{ transform: `translate3d(0px, 0px, 0) scale(${zoom})`, transformOrigin: 'center center' }}
            className="max-h-full max-w-full rounded-lg object-contain transition-transform duration-150 will-change-transform"
          />
        </div>

        <div className="flex items-center justify-center gap-3 border-t border-white/10 px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] text-white">
          <button
            type="button"
            onClick={() => setZoomForActive((z) => z - 0.5)}
            aria-label="Perkecil"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            <IconZoomOut size={20} />
          </button>
          <button
            type="button"
            onClick={() => setZoomForActive(1)}
            className="min-w-[4rem] text-center text-xs font-bold tabular-nums focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoomForActive((z) => z + 0.5)}
            aria-label="Perbesar"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            <IconZoomIn size={20} />
          </button>
        </div>
      </div>
    </Portal>
  );
}
