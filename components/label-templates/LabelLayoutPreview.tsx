'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  IconAlertTriangle,
  IconGridDots,
  IconRuler,
  IconBorderInner,
  IconColumns,
  IconQrcode,
  IconBinary,
} from '@tabler/icons-react';
import type { LabelSampleItem, LabelTemplateContent } from '@/lib/label-template/schema';
import {
  DOTS_PER_MM,
  simulateLabelLayout,
  type LabelSimulationResult,
  type SimulatedItem,
} from '@/lib/label-template/tspl-sim';
import { getLabelLogoPublicUrl } from '@/lib/label-template/logos';

function buildQrPath(pixs: number[], modules: number, originX: number, originY: number, cellDots: number): string {
  let d = '';
  for (let row = 0; row < modules; row += 1) {
    let runStart = -1;
    for (let col = 0; col <= modules; col += 1) {
      const dark = col < modules && pixs[row * modules + col] === 1;
      if (dark && runStart === -1) {
        runStart = col;
      } else if (!dark && runStart !== -1) {
        const len = col - runStart;
        d += `M${originX + runStart * cellDots},${originY + row * cellDots}h${len * cellDots}v${cellDots}h-${len * cellDots}z`;
        runStart = -1;
      }
    }
  }
  return d;
}

function buildBarcodePath(
  sbs: number[],
  originX: number,
  originY: number,
  heightDots: number,
  moduleWidth = 2,
): string {
  let d = '';
  let x = originX;
  for (let i = 0; i < sbs.length; i += 1) {
    const w = sbs[i] * moduleWidth;
    if (i % 2 === 0) {
      d += `M${x},${originY}h${w}v${heightDots}h-${w}z`;
    }
    x += w;
  }
  return d;
}

interface LogoSvgElementProps {
  src: string;
  logoName: string;
  x: number;
  y: number;
  widthDots: number;
  heightDots: number;
  thermal1Bit: boolean;
}

function LogoSvgElement({
  src,
  logoName,
  x,
  y,
  widthDots,
  heightDots,
  thermal1Bit,
}: LogoSvgElementProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [monoDataUrl, setMonoDataUrl] = useState<{ key: string; url: string } | null>(null);

  const failed = failedSrc === src;
  const monoKey = `${src}|${widthDots}x${heightDots}`;

  useEffect(() => {
    if (!thermal1Bit || failed) return;
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active || typeof document === 'undefined') return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = widthDots;
        canvas.height = heightDots;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, widthDots, heightDots);

        const scale = Math.min(widthDots / img.naturalWidth, heightDots / img.naturalHeight);
        const drawW = Math.max(1, Math.round(img.naturalWidth * scale));
        const drawH = Math.max(1, Math.round(img.naturalHeight * scale));
        const drawX = (widthDots - drawW) / 2;
        const drawY = (heightDots - drawH) / 2;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);

        const imageData = ctx.getImageData(0, 0, widthDots, heightDots);
        const px = imageData.data;
        // Mirror TemplateRenderer.cs: alpha > 100 && brightness < 160 -> solid black
        for (let i = 0; i < px.length; i += 4) {
          const brightness = (px[i] + px[i + 1] + px[i + 2]) / 3;
          const isDark = px[i + 3] > 100 && brightness < 160;
          const c = isDark ? 0 : 255;
          px[i] = c;
          px[i + 1] = c;
          px[i + 2] = c;
          px[i + 3] = 255;
        }
        ctx.putImageData(imageData, 0, 0);
        setMonoDataUrl({ key: monoKey, url: canvas.toDataURL('image/png') });
      } catch {
        // Ignore tainted canvas errors and fall back to original image
      }
    };
    img.onerror = () => {
      if (active) setFailedSrc(src);
    };
    img.src = src;
    return () => {
      active = false;
    };
  }, [src, widthDots, heightDots, thermal1Bit, failed, monoKey]);

  const resolvedHref = thermal1Bit && monoDataUrl?.key === monoKey ? monoDataUrl.url : src;
  const safeHref = (() => {
    if (!resolvedHref) return null;
    if (
      resolvedHref.startsWith('data:image/') ||
      resolvedHref.startsWith('blob:') ||
      (resolvedHref.startsWith('/') && !resolvedHref.startsWith('//'))
    ) {
      return resolvedHref;
    }
    try {
      const parsed = new URL(resolvedHref);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
    } catch {
      return null;
    }
  })();

  if (failed || !safeHref) {
    return (
      <g>
        <rect
          x={x}
          y={y}
          width={widthDots}
          height={heightDots}
          fill="#f4f4f5"
          stroke="#a1a1aa"
          strokeWidth={1}
          strokeDasharray="3 2"
        />
        <text
          x={x + widthDots / 2}
          y={y + heightDots / 2}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={Math.max(5.5, Math.min(9, heightDots * 0.28))}
          fontFamily="ui-monospace, monospace"
          fill="#52525b"
        >
          {logoName.length > 16 ? `${logoName.slice(0, 14)}…` : logoName}
        </text>
      </g>
    );
  }

  return (
    <image
      href={safeHref}
      x={x}
      y={y}
      width={widthDots}
      height={heightDots}
      preserveAspectRatio="xMidYMid meet"
      onError={() => setFailedSrc(src)}
      style={thermal1Bit ? { imageRendering: 'pixelated' } : undefined}
    />
  );
}

type ZoomMode = 'fit' | 5 | 8 | 10 | 12;

export interface LabelLayoutPreviewProps {
  content: LabelTemplateContent | null;
  samples: LabelSampleItem[];
  mode?: 'thumbnail' | 'editor';
  selectedIndex?: number | null;
  onSelectIndex?: (index: number | null) => void;
  onNudgeItem?: (index: number, dxMm: number, dyMm: number) => void;
  logoUrls?: Record<string, string>;
  simulation?: LabelSimulationResult;
  forceQrByteMode?: boolean;
  onToggleQrByteMode?: (next: boolean) => void;
  showRollStrip?: boolean;
  onToggleRollStrip?: (next: boolean) => void;
  className?: string;
}

export function LabelLayoutPreview({
  content,
  samples,
  mode = 'editor',
  selectedIndex = null,
  onSelectIndex,
  onNudgeItem,
  logoUrls,
  simulation: externalSim,
  forceQrByteMode = false,
  onToggleQrByteMode,
  showRollStrip = false,
  onToggleRollStrip,
  className = '',
}: LabelLayoutPreviewProps) {
  const [zoom, setZoom] = useState<ZoomMode>('fit');
  const [showGrid, setShowGrid] = useState(true);
  const [showRuler, setShowRuler] = useState(true);
  const [showSafeMargin, setShowSafeMargin] = useState(true);
  const [thermal1Bit, setThermal1Bit] = useState(true);

  const isThumbnail = mode === 'thumbnail';

  const sim = useMemo(() => {
    if (externalSim) return externalSim;
    if (!content) return null;
    return simulateLabelLayout(content, samples, {
      forceQrByteMode,
      simulateColumns: !isThumbnail && showRollStrip ? undefined : 1,
    });
  }, [externalSim, content, samples, forceQrByteMode, isThumbnail, showRollStrip]);

  if (!content || !sim) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 text-xs text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900/50 dark:text-neutral-400 ${
          isThumbnail ? 'h-12 w-28' : 'min-h-[220px] w-full p-6'
        } ${className}`}
      >
        {isThumbnail ? 'Invalid' : 'Perbaiki error JSON untuk melihat preview layout.'}
      </div>
    );
  }

  const { page, labelWidthDots, labelHeightDots } = sim;
  const isRollMode = !isThumbnail && showRollStrip && page.colOffsetsDots.length > 1;
  const canvasWidthDots = isRollMode
    ? Math.round(page.rollWidthMm * DOTS_PER_MM)
    : labelWidthDots;
  const canvasHeightDots = labelHeightDots;

  const padLeft = isThumbnail || !showRuler ? 0 : 28;
  const padTop = isThumbnail || !showRuler ? 0 : 22;
  const padRight = isThumbnail ? 0 : 12;
  const padBottom = isThumbnail ? 0 : 14;

  const viewWidth = canvasWidthDots + padLeft + padRight;
  const viewHeight = canvasHeightDots + padTop + padBottom;

  const safeMarginDots = DOTS_PER_MM; // 1 mm
  const blockingWarningCount = sim.warnings.filter(
    (w) => w.kind === 'out_of_bounds' || w.kind === 'overlap' || w.kind === 'cut_line_cross',
  ).length;

  const selectedSimItem: SimulatedItem | undefined =
    selectedIndex != null
      ? sim.columns[0]?.items.find((it) => it.index === selectedIndex)
      : undefined;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isThumbnail || selectedIndex == null || !onNudgeItem) return;
    const step = e.shiftKey ? 0.1 : 0.5;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onNudgeItem(selectedIndex, -step, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onNudgeItem(selectedIndex, step, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      onNudgeItem(selectedIndex, 0, -step);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      onNudgeItem(selectedIndex, 0, step);
    }
  };

  const renderItem = (item: SimulatedItem, colBaseX: number, colIndex: number) => {
    const absX = colBaseX + item.xDots;
    const absY = item.yDots;
    const isSelected = !isThumbnail && selectedIndex === item.index && colIndex === 0;
    const hasOutOfBounds = item.warningKinds.includes('out_of_bounds');
    const hasOtherWarn =
      item.warningKinds.includes('overlap') || item.warningKinds.includes('cut_line_cross');

    const outlineColor = hasOutOfBounds
      ? '#ef4444'
      : hasOtherWarn
        ? '#f97316'
        : isSelected
          ? '#2563eb'
          : null;

    let body: React.ReactNode = null;

    if (item.type === 'text' || item.type === 'price') {
      const charW = item.fontMetrics?.charWidthDots ?? 12;
      const charH = item.fontMetrics?.charHeightDots ?? 20;
      const fontSizePx = Math.round(charH * 0.92);
      body = (
        <text
          x={absX}
          y={absY + charH * 0.78}
          fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
          fontWeight={700}
          fontSize={fontSizePx}
          fill="#0a0a0a"
          textLength={item.value.length > 0 ? item.value.length * charW : undefined}
          lengthAdjust="spacingAndGlyphs"
          style={{ userSelect: 'none', pointerEvents: 'none' }}
        >
          {item.value}
        </text>
      );
    } else if (item.type === 'qrcode') {
      const matrix = item.qrInfo?.matrix;
      const cellDots = Math.max(1, Math.round(item.widthDots / (item.qrInfo?.modules ?? 21)));
      if (matrix) {
        const d = buildQrPath(matrix.pixs, matrix.modules, absX, absY, cellDots);
        body = <path d={d} fill="#0a0a0a" shapeRendering="crispEdges" />;
      } else {
        body = (
          <rect
            x={absX}
            y={absY}
            width={item.widthDots}
            height={item.heightDots}
            fill="#e5e7eb"
            stroke="#52525b"
          />
        );
      }
    } else if (item.type === 'barcode') {
      if (item.barcodeModules) {
        const d = buildBarcodePath(item.barcodeModules.sbs, absX, absY, item.heightDots, 2);
        body = <path d={d} fill="#0a0a0a" shapeRendering="crispEdges" />;
      } else {
        body = (
          <rect x={absX} y={absY} width={item.widthDots} height={item.heightDots} fill="#a3a3a3" />
        );
      }
    } else if (item.type === 'line') {
      body = (
        <rect
          x={absX}
          y={absY}
          width={Math.max(1, item.widthDots)}
          height={Math.max(1, item.heightDots)}
          fill="#0a0a0a"
          shapeRendering="crispEdges"
        />
      );
    } else if (item.type === 'logo') {
      const name = item.logoName || 'LOGO.bmp';
      const src = logoUrls?.[name] ?? getLabelLogoPublicUrl(name);
      body = (
        <LogoSvgElement
          src={src}
          logoName={name}
          x={absX}
          y={absY}
          widthDots={item.widthDots}
          heightDots={item.heightDots}
          thermal1Bit={thermal1Bit}
        />
      );
    }

    return (
      <g
        key={`${colIndex}-${item.index}`}
        onClick={
          isThumbnail
            ? undefined
            : (e) => {
                e.stopPropagation();
                onSelectIndex?.(item.index);
              }
        }
        style={isThumbnail ? undefined : { cursor: 'pointer' }}
      >
        {!isThumbnail && (
          <rect
            x={absX - 1}
            y={absY - 1}
            width={Math.max(6, item.widthDots + 2)}
            height={Math.max(6, item.heightDots + 2)}
            fill="transparent"
          />
        )}
        {body}
        {outlineColor && !isThumbnail && (
          <rect
            x={absX - 1}
            y={absY - 1}
            width={Math.max(4, item.widthDots + 2)}
            height={Math.max(4, item.heightDots + 2)}
            fill={isSelected ? 'rgba(37, 99, 235, 0.08)' : 'none'}
            stroke={outlineColor}
            strokeWidth={isSelected ? 1.6 : 1.2}
            strokeDasharray={hasOutOfBounds || hasOtherWarn ? '3 2' : undefined}
            pointerEvents="none"
          />
        )}
        {isThumbnail && hasOutOfBounds && (
          <rect
            x={absX}
            y={absY}
            width={Math.max(4, item.widthDots)}
            height={Math.max(4, item.heightDots)}
            fill="none"
            stroke="#ef4444"
            strokeWidth={2}
            strokeDasharray="4 2"
          />
        )}
      </g>
    );
  };

  const svgWidthStyle =
    isThumbnail || zoom === 'fit'
      ? '100%'
      : `${Math.round((viewWidth / DOTS_PER_MM) * zoom * 3.78)}px`;

  if (isThumbnail) {
    return (
      <div
        className={`relative inline-flex items-center justify-center overflow-hidden rounded-lg border bg-white p-1 shadow-xs dark:bg-white ${
          blockingWarningCount > 0
            ? 'border-accent-rose-300 dark:border-accent-rose-700'
            : 'border-neutral-200 dark:border-neutral-700'
        } ${className}`}
        title={
          blockingWarningCount > 0
            ? `${blockingWarningCount} peringatan layout terdeteksi`
            : `${page.labelWidthMm} × ${page.heightMm} mm`
        }
      >
        <svg
          viewBox={`0 0 ${canvasWidthDots} ${canvasHeightDots}`}
          className="block h-11 w-auto max-w-[116px]"
          role="img"
          aria-label={`Preview layout label ${page.labelWidthMm} kali ${page.heightMm} mm`}
        >
          <rect x={0} y={0} width={canvasWidthDots} height={canvasHeightDots} fill="#ffffff" />
          {sim.columns[0]?.items.map((item) => renderItem(item, 0, 0))}
        </svg>
        {blockingWarningCount > 0 && (
          <span
            className="bg-accent-rose-500 absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full text-white shadow-xs"
            aria-label={`${blockingWarningCount} peringatan`}
          >
            <IconAlertTriangle size={10} stroke={2.5} />
          </span>
        )}
      </div>
    );
  }

  const totalMmX = Math.ceil(canvasWidthDots / DOTS_PER_MM);
  const totalMmY = Math.ceil(canvasHeightDots / DOTS_PER_MM);

  return (
    <div className={`flex flex-col gap-2.5 ${className}`}>
      {/* Viewer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50/80 px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-900/60">
        <div className="flex flex-wrap items-center gap-1">
          {(['fit', 5, 8, 10, 12] as ZoomMode[]).map((z) => (
            <button
              key={String(z)}
              type="button"
              onClick={() => setZoom(z)}
              className={`rounded-lg px-2 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                zoom === z
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-neutral-600 hover:bg-neutral-200/70 dark:text-neutral-300 dark:hover:bg-neutral-800'
              }`}
            >
              {z === 'fit' ? 'Fit' : `${z}×`}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setShowRuler((v) => !v)}
            title="Tampilkan penggaris mm"
            aria-pressed={showRuler}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
              showRuler
                ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white'
                : 'text-neutral-500 hover:bg-neutral-200/60 dark:text-neutral-400 dark:hover:bg-neutral-800'
            }`}
          >
            <IconRuler size={14} stroke={1.75} />
            <span className="hidden sm:inline">Ruler</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Tampilkan grid 1 mm"
            aria-pressed={showGrid}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
              showGrid
                ? 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white'
                : 'text-neutral-500 hover:bg-neutral-200/60 dark:text-neutral-400 dark:hover:bg-neutral-800'
            }`}
          >
            <IconGridDots size={14} stroke={1.75} />
            <span className="hidden sm:inline">Grid</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSafeMargin((v) => !v)}
            title="Tampilkan safe margin 1 mm"
            aria-pressed={showSafeMargin}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
              showSafeMargin
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                : 'text-neutral-500 hover:bg-neutral-200/60 dark:text-neutral-400 dark:hover:bg-neutral-800'
            }`}
          >
            <IconBorderInner size={14} stroke={1.75} />
            <span className="hidden sm:inline">Safe 1mm</span>
          </button>

          <button
            type="button"
            onClick={() => setThermal1Bit((v) => !v)}
            title="Simulasi logo 1-bit monokrom (brightness < 160)"
            aria-pressed={thermal1Bit}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
              thermal1Bit
                ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                : 'text-neutral-500 hover:bg-neutral-200/60 dark:text-neutral-400 dark:hover:bg-neutral-800'
            }`}
          >
            <IconBinary size={14} stroke={1.75} />
            <span className="hidden sm:inline">1-bit</span>
          </button>

          {page.colOffsetsDots.length > 1 && onToggleRollStrip && (
            <button
              type="button"
              onClick={() => onToggleRollStrip(!showRollStrip)}
              title="Bandingkan 1 label vs roll penuh multi-kolom"
              aria-pressed={showRollStrip}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                showRollStrip
                  ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/40 dark:text-brand-300'
                  : 'text-neutral-500 hover:bg-neutral-200/60 dark:text-neutral-400 dark:hover:bg-neutral-800'
              }`}
            >
              <IconColumns size={14} stroke={1.75} />
              <span>Roll {page.colOffsetsDots.length} kol</span>
            </button>
          )}

          {onToggleQrByteMode && (
            <button
              type="button"
              onClick={() => onToggleQrByteMode(!forceQrByteMode)}
              title="Simulasi worst-case QR Byte-mode (huruf kecil / non-alfanumerik)"
              aria-pressed={forceQrByteMode}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                forceQrByteMode
                  ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300'
                  : 'text-neutral-500 hover:bg-neutral-200/60 dark:text-neutral-400 dark:hover:bg-neutral-800'
              }`}
            >
              <IconQrcode size={14} stroke={1.75} />
              <span>QR Byte</span>
            </button>
          )}
        </div>
      </div>

      {/* Canvas Frame */}
      <div
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onClick={() => onSelectIndex?.(null)}
        aria-label="Kanvas preview layout label. Klik elemen lalu gunakan tombol panah untuk menggeser 0.5 mm (Shift+panah untuk 0.1 mm)."
        className="relative overflow-auto rounded-2xl border border-neutral-200 bg-neutral-200/70 p-3 outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-neutral-800 dark:bg-neutral-950"
      >
        <svg
          viewBox={`0 0 ${viewWidth} ${viewHeight}`}
          style={{ width: svgWidthStyle, maxWidth: zoom === 'fit' ? '100%' : 'none' }}
          className="mx-auto block h-auto select-none"
          role="img"
          aria-label={`Simulasi cetak TSPL ${isRollMode ? `roll ${page.rollWidthMm}` : `label ${page.labelWidthMm}`} kali ${page.heightMm} mm pada 203 DPI`}
        >
          {/* Ruler background labels */}
          {showRuler && (
            <g fontFamily="ui-monospace, monospace" fontSize={6.5} fill="#52525b">
              {Array.from({ length: totalMmX + 1 }, (_, mm) => {
                const x = padLeft + mm * DOTS_PER_MM;
                const major = mm % 5 === 0;
                return (
                  <g key={`rx-${mm}`}>
                    <line
                      x1={x}
                      y1={padTop - (major ? 6 : 3)}
                      x2={x}
                      y2={padTop}
                      stroke={major ? '#52525b' : '#a1a1aa'}
                      strokeWidth={0.6}
                    />
                    {major && (
                      <text x={x} y={padTop - 9} textAnchor="middle">
                        {mm}
                      </text>
                    )}
                  </g>
                );
              })}
              {Array.from({ length: totalMmY + 1 }, (_, mm) => {
                const y = padTop + mm * DOTS_PER_MM;
                const major = mm % 5 === 0;
                return (
                  <g key={`ry-${mm}`}>
                    <line
                      x1={padLeft - (major ? 6 : 3)}
                      y1={y}
                      x2={padLeft}
                      y2={y}
                      stroke={major ? '#52525b' : '#a1a1aa'}
                      strokeWidth={0.6}
                    />
                    {major && (
                      <text x={padLeft - 8} y={y + 2.2} textAnchor="end">
                        {mm}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {/* Roll or Label Paper Backing */}
          <g transform={`translate(${padLeft}, ${padTop})`}>
            <rect
              x={0}
              y={0}
              width={canvasWidthDots}
              height={canvasHeightDots}
              fill={isRollMode ? '#f3f4f6' : '#ffffff'}
              stroke="#9ca3af"
              strokeWidth={0.8}
            />

            {/* Individual Label Stickers */}
            {sim.columns.map((col) => {
              const colBaseX = isRollMode ? col.baseXDots : 0;
              return (
                <g key={`col-bg-${col.colIndex}`}>
                  {isRollMode && (
                    <rect
                      x={colBaseX}
                      y={0}
                      width={labelWidthDots}
                      height={labelHeightDots}
                      rx={4}
                      ry={4}
                      fill="#ffffff"
                      stroke="#cbd5e1"
                      strokeWidth={0.8}
                    />
                  )}

                  {/* Grid 1 mm */}
                  {showGrid && (
                    <g opacity={0.45} pointerEvents="none">
                      {Array.from(
                        { length: Math.floor(labelWidthDots / DOTS_PER_MM) },
                        (_, idx) => {
                          const gx = colBaseX + (idx + 1) * DOTS_PER_MM;
                          const is5 = (idx + 1) % 5 === 0;
                          return (
                            <line
                              key={`gx-${col.colIndex}-${idx}`}
                              x1={gx}
                              y1={0}
                              x2={gx}
                              y2={labelHeightDots}
                              stroke={is5 ? '#94a3b8' : '#e2e8f0'}
                              strokeWidth={is5 ? 0.5 : 0.35}
                            />
                          );
                        },
                      )}
                      {Array.from(
                        { length: Math.floor(labelHeightDots / DOTS_PER_MM) },
                        (_, idx) => {
                          const gy = (idx + 1) * DOTS_PER_MM;
                          const is5 = (idx + 1) % 5 === 0;
                          return (
                            <line
                              key={`gy-${col.colIndex}-${idx}`}
                              x1={colBaseX}
                              y1={gy}
                              x2={colBaseX + labelWidthDots}
                              y2={gy}
                              stroke={is5 ? '#94a3b8' : '#e2e8f0'}
                              strokeWidth={is5 ? 0.5 : 0.35}
                            />
                          );
                        },
                      )}
                    </g>
                  )}

                  {/* Safe Margin 1 mm */}
                  {showSafeMargin &&
                    labelWidthDots > safeMarginDots * 2 &&
                    labelHeightDots > safeMarginDots * 2 && (
                      <rect
                        x={colBaseX + safeMarginDots}
                        y={safeMarginDots}
                        width={labelWidthDots - safeMarginDots * 2}
                        height={labelHeightDots - safeMarginDots * 2}
                        fill="none"
                        stroke="#10b981"
                        strokeWidth={0.7}
                        strokeDasharray="2.5 2"
                        pointerEvents="none"
                      />
                    )}

                  {/* Rendered Elements */}
                  {col.items.map((item) => renderItem(item, colBaseX, col.colIndex))}
                </g>
              );
            })}

            {/* Physical Bottom Edge Reference */}
            <line
              x1={0}
              y1={canvasHeightDots}
              x2={canvasWidthDots}
              y2={canvasHeightDots}
              stroke="#ef4444"
              strokeWidth={0.7}
              pointerEvents="none"
            />
          </g>
        </svg>
      </div>

      {/* Diagnostic Telemetry Footer */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="tabular-nums">
            {isRollMode
              ? `Roll ${page.rollWidthMm}×${page.heightMm} mm (${page.colOffsetsDots.length} kol)`
              : `${page.labelWidthMm}×${page.heightMm} mm (${labelWidthDots}×${labelHeightDots} dot)`}
          </span>
          <span className="text-neutral-300 dark:text-neutral-700">·</span>
          <span>203 DPI (8 dot/mm tetap)</span>
          <span className="text-neutral-300 dark:text-neutral-700">·</span>
          <span className="tabular-nums">
            Gap V: {page.gapMm} mm
          </span>
          {page.usesDefaultThreeColOffsets && (
            <>
              <span className="text-neutral-300 dark:text-neutral-700">·</span>
              <span className="tabular-nums">Offset: 16 / 293 / 570 dot</span>
            </>
          )}
        </div>

        {selectedSimItem && (
          <div className="text-brand-700 dark:text-brand-300 flex flex-wrap items-center gap-1.5 font-mono">
            <span>
              #{selectedSimItem.index + 1} {selectedSimItem.type}
            </span>
            {selectedSimItem.effectiveFont && (
              <span>
                font {selectedSimItem.downscaled ? `${selectedSimItem.initialFont}→` : ''}
                {selectedSimItem.effectiveFont}
              </span>
            )}
            {selectedSimItem.qrInfo && (
              <span>
                V{selectedSimItem.qrInfo.version}/{selectedSimItem.qrInfo.ecc} (
                {selectedSimItem.qrInfo.modules}×{selectedSimItem.qrInfo.modules}=
                {selectedSimItem.qrInfo.sizeMm.toFixed(2)}mm · ↓
                {selectedSimItem.qrInfo.marginBottomMm.toFixed(2)}mm · →
                {selectedSimItem.qrInfo.marginRightMm.toFixed(2)}mm)
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
