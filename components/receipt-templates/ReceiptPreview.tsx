'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import bwipjs from 'bwip-js';
import {
  IconAdjustmentsHorizontal,
  IconAlertTriangle,
  IconChevronDown,
  IconChevronUp,
  IconCoins,
  IconEyeOff,
  IconGridDots,
  IconInfoCircle,
  IconLayoutList,
  IconPhotoOff,
  IconPrinter,
  IconScissors,
  IconBraces,
} from '@tabler/icons-react';
import {
  simulateReceiptTemplate,
  type PaperWidthMm,
  type PreviewRenderMode,
  type SimulatedLine,
  type SimulationWarning,
} from '@/lib/receipt-template/simulator';
import { getPresetsForType } from '@/lib/receipt-template/presets';
import { type ReceiptTemplateDoc } from '@/lib/receipt-template/schema';
import type { StoredReceiptLogo } from '@/lib/receipt-template/logos';
import { BinaryThresholdCanvas } from './ReceiptLogoManager';

function QrCanvas({ data, sizePx }: { data: string; sizePx: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    try {
      const options = {
        bcid: 'qrcode',
        text: data && data.trim() ? data : '-',
        scale: 2,
        paddingwidth: 0,
        paddingheight: 0,
        eclevel: 'Q',
      } as bwipjs.RenderOptions;
      bwipjs.toCanvas(canvas, options);
    } catch {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
  }, [data]);

  return (
    <canvas
      ref={ref}
      style={{ width: sizePx, height: sizePx, imageRendering: 'pixelated' }}
      className="bg-white"
      aria-label={`QR ${data}`}
    />
  );
}

function buildCharRuler(maxChars: number): string {
  let out = '';
  for (let i = 1; i <= maxChars; i++) {
    if (i === 1) {
      out += '1';
    } else if (i % 10 === 0) {
      out += String(Math.floor(i / 10));
    } else if (i % 5 === 0) {
      out += '·';
    } else if (i === maxChars) {
      out += String(maxChars % 10);
    } else {
      out += ' ';
    }
  }
  return out;
}

export interface ReceiptPreviewProps {
  doc: ReceiptTemplateDoc;
  paperWidthMm?: PaperWidthMm;
  onPaperWidthChange?: (mm: PaperWidthMm) => void;
  presetId?: string;
  onPresetChange?: (presetId: string) => void;
  selectedBandIndex?: number | null;
  selectedElementIndex?: number | null;
  hoveredTarget?: { bandIndex: number; elementIndex: number } | null;
  storedLogos?: StoredReceiptLogo[];
  onSelectTarget?: (bandIndex: number, elementIndex: number) => void;
  compactThumbnail?: boolean;
}

export function ReceiptPreview({
  doc,
  paperWidthMm: controlledPaperMm,
  onPaperWidthChange,
  presetId: controlledPresetId,
  onPresetChange,
  selectedBandIndex = null,
  selectedElementIndex = null,
  hoveredTarget = null,
  storedLogos = [],
  onSelectTarget,
  compactThumbnail = false,
}: ReceiptPreviewProps) {
  const presets = useMemo(() => getPresetsForType(doc.type), [doc.type]);
  const [internalPaperMm, setInternalPaperMm] = useState<PaperWidthMm>(58);
  const [internalPresetId, setInternalPresetId] = useState<string>(presets[0]?.id ?? '');
  const [renderMode, setRenderMode] = useState<PreviewRenderMode>('values');
  const [showGrid, setShowGrid] = useState(false);
  const [showBandBorders, setShowBandBorders] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [simulateReprint, setSimulateReprint] = useState(false);
  const [simulateLogoFailure, setSimulateLogoFailure] = useState(false);
  const [warningsExpanded, setWarningsExpanded] = useState(false);
  const [displayOptionsOpen, setDisplayOptionsOpen] = useState(false);
  const optionsPopoverRef = useRef<HTMLDivElement>(null);

  const activeOptionCount =
    Number(showGrid) +
    Number(showBandBorders) +
    Number(showHidden) +
    Number(simulateReprint) +
    Number(simulateLogoFailure);

  useEffect(() => {
    if (!displayOptionsOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (optionsPopoverRef.current && !optionsPopoverRef.current.contains(e.target as Node)) {
        setDisplayOptionsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDisplayOptionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [displayOptionsOpen]);

  const paperWidthMm = controlledPaperMm ?? internalPaperMm;
  const activePreset =
    presets.find((p) => p.id === (controlledPresetId ?? internalPresetId)) ?? presets[0];

  const availableLogoNames = useMemo(
    () => new Set(storedLogos.map((l) => l.name)),
    [storedLogos],
  );

  const logoUrlByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const logo of storedLogos) {
      map.set(logo.name.toLowerCase(), logo.publicUrl);
    }
    return map;
  }, [storedLogos]);

  const simulation = useMemo(
    () =>
      simulateReceiptTemplate(doc, activePreset.context, {
        paperWidthMm,
        renderMode: compactThumbnail ? 'values' : renderMode,
        showHidden: compactThumbnail ? false : showHidden,
        selectedBandIndex: compactThumbnail ? null : selectedBandIndex,
        selectedElementIndex: compactThumbnail ? null : selectedElementIndex,
        simulateReprint: compactThumbnail ? false : simulateReprint,
        simulateLogoFailure: compactThumbnail ? false : simulateLogoFailure,
        availableLogoNames: storedLogos.length > 0 ? availableLogoNames : undefined,
      }),
    [
      doc,
      activePreset,
      paperWidthMm,
      compactThumbnail,
      renderMode,
      showHidden,
      selectedBandIndex,
      selectedElementIndex,
      simulateReprint,
      simulateLogoFailure,
      storedLogos.length,
      availableLogoNames,
    ],
  );

  const handlePaperChange = (mm: PaperWidthMm) => {
    if (onPaperWidthChange) onPaperWidthChange(mm);
    else setInternalPaperMm(mm);
  };

  const handlePresetChange = (id: string) => {
    if (onPresetChange) onPresetChange(id);
    else setInternalPresetId(id);
  };

  const renderLineContent = (line: SimulatedLine) => {
    const isDoubleW = line.size === '2x1' || line.size === '2x2';
    const isDoubleH = line.size === '1x2' || line.size === '2x2';
    const sizeStyle: React.CSSProperties | undefined =
      isDoubleW || isDoubleH
        ? {
            display: 'inline-block',
            transform: `scale(${isDoubleW ? 1.85 : 1}, ${isDoubleH ? 1.45 : 1})`,
            transformOrigin:
              line.align === 'center'
                ? 'center center'
                : line.align === 'right'
                  ? 'right center'
                  : 'left center',
            marginBlock: isDoubleH ? '3px' : undefined,
          }
        : undefined;

    if (line.kind === 'spacer') {
      return <div className="h-[1.25em]" aria-hidden="true" />;
    }

    if (line.kind === 'divider') {
      return <div className="whitespace-pre text-neutral-700">{line.text}</div>;
    }

    if (line.kind === 'image') {
      const logoSrc = line.logoName ? logoUrlByName.get(line.logoName.toLowerCase()) ?? null : null;
      return (
        <div
          className={`flex py-1 ${
            line.align === 'center'
              ? 'justify-center'
              : line.align === 'right'
                ? 'justify-end'
                : 'justify-start'
          }`}
        >
          {logoSrc ? (
            <BinaryThresholdCanvas
              src={logoSrc}
              maxWidthPx={line.logoMaxWidthPx ?? 90}
              threshold={line.logoThreshold ?? 128}
              alt={line.logoName ?? 'Logo'}
            />
          ) : (
            <div className="rounded border border-dashed border-neutral-400 bg-neutral-100 px-3 py-2 text-[10px] font-medium text-neutral-600">
              {line.logoName ? `LOGO: ${line.logoName}` : 'LOGO TOKO (FALLBACK)'}
            </div>
          )}
        </div>
      );
    }

    if (line.kind === 'qrcode') {
      const px = Math.min(130, Math.max(42, (line.qrModuleSize ?? 2) * 26));
      return (
        <div
          className={`flex py-1 ${
            line.align === 'center'
              ? 'justify-center'
              : line.align === 'right'
                ? 'justify-end'
                : 'justify-start'
          }`}
        >
          <QrCanvas data={line.qrData ?? '-'} sizePx={px} />
        </div>
      );
    }

    if (line.kind === 'qr_footer') {
      const lines = line.footerLines ?? [];
      return (
        <div className="my-1 flex items-center gap-2.5 border border-neutral-200 bg-white px-2 py-1.5 font-sans">
          <div className="shrink-0">
            <QrCanvas data={line.qrData ?? '-'} sizePx={compactThumbnail ? 42 : 64} />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5 text-left text-neutral-900">
            <p className="truncate text-[10.5px] font-bold leading-tight">{lines[0] ?? ''}</p>
            <p className="truncate text-[9px] font-semibold leading-tight text-neutral-800">
              {lines[1] ?? ''}
            </p>
            <p className="truncate text-[9px] font-semibold leading-tight text-neutral-800">
              {lines[2] ?? ''}
            </p>
          </div>
        </div>
      );
    }

    if (line.kind === 'cut') {
      return (
        <div className="my-1 flex items-center gap-1.5 border-y border-dashed border-neutral-400 py-0.5 font-sans text-[9px] font-medium text-neutral-500">
          <IconScissors size={11} />
          <span className="truncate">{line.text}</span>
        </div>
      );
    }

    if (line.kind === 'open_drawer') {
      return (
        <div
          className={`my-0.5 flex items-center justify-center gap-1 rounded border px-1.5 py-0.5 font-sans text-[9px] font-semibold ${
            line.drawerBlocked
              ? 'border-rose-300 bg-rose-50 text-rose-700 line-through'
              : 'border-emerald-300 bg-emerald-50 text-emerald-800'
          }`}
        >
          <IconCoins size={11} />
          <span>{line.drawerBlocked ? 'Laci Kas Diblokir (Reprint)' : line.text}</span>
        </div>
      );
    }

    const alignClass =
      line.align === 'center'
        ? 'text-center'
        : line.align === 'right'
          ? 'text-right'
          : 'text-left';

    return (
      <div
        className={`whitespace-pre ${alignClass} ${line.bold ? 'font-bold' : 'font-normal'} ${
          line.font === 'B' ? 'text-[9.5px] tracking-tight' : ''
        } ${renderMode === 'tokens' && line.text.includes('{{') ? 'bg-brand-50/70 text-brand-900' : ''}`}
      >
        <span style={sizeStyle}>{line.text || '\u00A0'}</span>
      </div>
    );
  };

  const paperWidthStyle: React.CSSProperties = {
    width: `${paperWidthMm === 58 ? 32 : 48}ch`,
    minWidth: `${paperWidthMm === 58 ? 32 : 48}ch`,
  };

  const warningCount = simulation.warnings.filter((w) => w.severity !== 'info').length;
  const infoCount = simulation.warnings.filter((w) => w.severity === 'info').length;

  const groupedByBand = useMemo(() => {
    const groups: Array<{
      bandIndex: number;
      bandName: string;
      bandKind: 'static' | 'repeat';
      bandWhen?: string;
      lines: SimulatedLine[];
    }> = [];
    for (const line of simulation.lines) {
      const last = groups[groups.length - 1];
      if (last && last.bandIndex === line.bandIndex) {
        last.lines.push(line);
      } else {
        groups.push({
          bandIndex: line.bandIndex,
          bandName: line.bandName,
          bandKind: line.bandKind,
          bandWhen: line.bandWhen,
          lines: [line],
        });
      }
    }
    return groups;
  }, [simulation.lines]);

  const optionItemCls = (active: boolean) =>
    `flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-[11px] transition-colors ${
      active
        ? 'border-brand-500 bg-brand-50 text-brand-800 dark:border-brand-500/80 dark:bg-brand-950/50 dark:text-brand-200'
        : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
    }`;

  return (
    <div className={compactThumbnail ? '' : 'flex h-full min-h-0 flex-col gap-2.5'}>
      {/* Single-row compact toolbar with Opsi Tampilan popover */}
      {!compactThumbnail && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-white p-2 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="inline-flex shrink-0 rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 dark:border-neutral-700 dark:bg-neutral-800">
            {([58, 80] as PaperWidthMm[]).map((mm) => (
              <button
                key={mm}
                type="button"
                onClick={() => handlePaperChange(mm)}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                  paperWidthMm === mm
                    ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-900 dark:text-white'
                    : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400'
                }`}
              >
                {mm}mm ({mm === 58 ? 32 : 48})
              </button>
            ))}
          </div>
          <select
            value={activePreset.id}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="min-w-[140px] flex-1 rounded-lg border border-neutral-200 bg-white px-2 py-1 text-[11px] text-neutral-800 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            aria-label="Pilih preset data preview"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-pressed={renderMode === 'tokens'}
            onClick={() => setRenderMode((m) => (m === 'values' ? 'tokens' : 'values'))}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
              renderMode === 'tokens'
                ? 'border-brand-500 bg-brand-600 text-white'
                : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
            }`}
          >
            <IconBraces size={12} />
            <span>{renderMode === 'tokens' ? 'Variabel' : 'Nilai'}</span>
          </button>

          <div ref={optionsPopoverRef} className="relative shrink-0">
            <button
              type="button"
              aria-expanded={displayOptionsOpen}
              aria-haspopup="true"
              onClick={() => setDisplayOptionsOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                displayOptionsOpen || activeOptionCount > 0
                  ? 'border-brand-500/70 bg-brand-50 text-brand-700 dark:border-brand-500/60 dark:bg-brand-950/50 dark:text-brand-300'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800'
              }`}
            >
              <IconAdjustmentsHorizontal size={13} />
              <span>Opsi Tampilan</span>
              {activeOptionCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold text-white">
                  {activeOptionCount}
                </span>
              )}
            </button>

            {displayOptionsOpen && (
              <div
                role="dialog"
                aria-label="Opsi Tampilan Preview"
                className="absolute right-0 z-30 mt-1.5 w-64 space-y-1.5 rounded-xl border border-neutral-200 bg-white p-2.5 shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
              >
                <div className="flex items-center justify-between px-0.5 pb-1">
                  <span className="text-[10px] font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                    Simulasi &amp; Panduan Visual
                  </span>
                  {activeOptionCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowGrid(false);
                        setShowBandBorders(false);
                        setShowHidden(false);
                        setSimulateReprint(false);
                        setSimulateLogoFailure(false);
                      }}
                      className="text-[10px] font-medium text-brand-600 hover:underline dark:text-brand-400"
                    >
                      Reset Opsi
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  aria-pressed={showGrid}
                  onClick={() => setShowGrid((v) => !v)}
                  className={optionItemCls(showGrid)}
                >
                  <IconGridDots size={14} className="mt-0.5 shrink-0" />
                  <span className="min-w-0">
                    <span className="block font-semibold">Grid Kolom</span>
                    <span className="block text-[10px] opacity-75">
                      Penggaris karakter &amp; garis tengah
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={showBandBorders}
                  onClick={() => setShowBandBorders((v) => !v)}
                  className={optionItemCls(showBandBorders)}
                >
                  <IconLayoutList size={14} className="mt-0.5 shrink-0" />
                  <span className="min-w-0">
                    <span className="block font-semibold">Batas Band</span>
                    <span className="block text-[10px] opacity-75">
                      Outline tiap band &amp; label IF/repeat
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={showHidden}
                  onClick={() => setShowHidden((v) => !v)}
                  className={optionItemCls(showHidden)}
                >
                  <IconEyeOff size={14} className="mt-0.5 shrink-0" />
                  <span className="min-w-0">
                    <span className="block font-semibold">Blok Tersembunyi</span>
                    <span className="block text-[10px] opacity-75">
                      Tampilkan elemen yang di-skip IF
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={simulateReprint}
                  onClick={() => setSimulateReprint((v) => !v)}
                  className={optionItemCls(simulateReprint)}
                >
                  <IconPrinter size={14} className="mt-0.5 shrink-0" />
                  <span className="min-w-0">
                    <span className="block font-semibold">Reprint</span>
                    <span className="block text-[10px] opacity-75">
                      Simulasikan cetak ulang (blok laci kas)
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={simulateLogoFailure}
                  onClick={() => setSimulateLogoFailure((v) => !v)}
                  className={optionItemCls(simulateLogoFailure)}
                >
                  <IconPhotoOff size={14} className="mt-0.5 shrink-0" />
                  <span className="min-w-0">
                    <span className="block font-semibold">Tanpa Logo</span>
                    <span className="block text-[10px] opacity-75">
                      Uji fallback saat logo gagal dimuat
                    </span>
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Thermal paper stage */}
      <div
        className={
          compactThumbnail
            ? 'flex justify-center overflow-hidden rounded-lg bg-neutral-100 p-2 dark:bg-neutral-950'
            : 'flex flex-1 items-start justify-center overflow-auto rounded-xl border border-neutral-200 bg-neutral-100 p-4 dark:border-neutral-800 dark:bg-neutral-950'
        }
      >
        <div
          className={`relative bg-white text-neutral-900 shadow-md ${
            compactThumbnail ? 'px-2.5 py-2 text-[6.5px] leading-[1.28]' : 'px-3.5 py-3 text-[11px] leading-[1.35]'
          } font-mono tabular-nums`}
          style={{
            borderTop: '3px dotted #d4d4d8',
            borderBottom: '3px dotted #d4d4d8',
          }}
        >
          {/* Optional Column Ruler */}
          {!compactThumbnail && showGrid && (
            <div
              className="mb-1 border-b border-brand-200 pb-0.5 text-[11px] font-semibold whitespace-pre text-brand-600/80 select-none"
              style={paperWidthStyle}
            >
              {buildCharRuler(simulation.maxChars)}
            </div>
          )}

          {/* Paper content with optional column vertical guides */}
          <div className="relative" style={paperWidthStyle}>
            {!compactThumbnail && showGrid && (
              <>
                <div
                  className="pointer-events-none absolute inset-y-0 left-1/2 z-10 border-l border-dashed border-brand-400/50"
                  aria-hidden="true"
                />
                <div
                  className="pointer-events-none absolute inset-y-0 right-0 z-10 border-r border-dashed border-rose-400/50"
                  aria-hidden="true"
                />
              </>
            )}

            {groupedByBand.map((group) => (
              <div
                key={`bgroup-${group.bandIndex}-${group.lines[0]?.key ?? 'x'}`}
                className={
                  !compactThumbnail && showBandBorders && group.bandIndex >= 0
                    ? 'relative my-1 rounded border border-dashed border-sky-400/70 bg-sky-50/20 pt-3'
                    : ''
                }
              >
                {!compactThumbnail && showBandBorders && group.bandIndex >= 0 && (
                  <span className="pointer-events-none absolute top-0 left-0 rounded-br bg-sky-600 px-1 py-0 font-sans text-[8px] font-semibold text-white">
                    {group.bandName}
                    {group.bandKind === 'repeat' ? ' ↻' : ''}
                    {group.bandWhen ? ' [IF]' : ''}
                  </span>
                )}

                {group.lines.map((line) => {
                  const isSelected =
                    !compactThumbnail &&
                    selectedBandIndex === line.bandIndex &&
                    selectedElementIndex === line.elementIndex &&
                    line.elementIndex >= 0;
                  const isHovered =
                    !compactThumbnail &&
                    hoveredTarget?.bandIndex === line.bandIndex &&
                    hoveredTarget?.elementIndex === line.elementIndex &&
                    line.elementIndex >= 0;
                  const clickable = !compactThumbnail && onSelectTarget && line.bandIndex >= 0 && line.elementIndex >= 0;

                  return (
                    <div
                      key={line.key}
                      onClick={
                        clickable
                          ? () => onSelectTarget(line.bandIndex, line.elementIndex)
                          : undefined
                      }
                      title={line.isGhost ? line.hiddenReason : undefined}
                      className={`${clickable ? 'cursor-pointer' : ''} ${
                        line.isGhost
                          ? 'my-0.5 rounded border border-dashed border-amber-400/80 bg-amber-50/60 opacity-55'
                          : ''
                      } ${
                        isSelected
                          ? 'bg-brand-100/80 ring-1 ring-brand-500'
                          : isHovered
                            ? 'bg-brand-50/70'
                            : ''
                      }`}
                    >
                      {renderLineContent(line)}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Collapsible warning & notes bar (KB size lives in modal footer) */}
      {!compactThumbnail && simulation.warnings.length > 0 && (
        <div className="rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <button
            type="button"
            onClick={() => setWarningsExpanded((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-[11px]"
          >
            <div className="flex flex-wrap items-center gap-2">
              {warningCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  <IconAlertTriangle size={11} /> {warningCount} peringatan
                </span>
              )}
              {infoCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                  <IconInfoCircle size={11} /> {infoCount} catatan
                </span>
              )}
            </div>
            {warningsExpanded ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
          </button>

          {warningsExpanded && simulation.warnings.length > 0 && (
            <ul className="max-h-36 space-y-1 overflow-y-auto border-t border-neutral-100 p-2 dark:border-neutral-800">
              {simulation.warnings.map((w: SimulationWarning, idx: number) => {
                const canJump =
                  onSelectTarget && w.bandIndex !== undefined && w.bandIndex >= 0;
                return (
                  <li key={idx}>
                    <button
                      type="button"
                      disabled={!canJump}
                      onClick={() => {
                        if (canJump && w.bandIndex !== undefined) {
                          onSelectTarget(w.bandIndex, w.elementIndex ?? -1);
                        }
                      }}
                      className={`flex w-full items-start gap-1.5 rounded-md px-2 py-1 text-left text-[10px] ${
                        w.severity === 'error'
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                          : w.severity === 'warning'
                            ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                      } ${canJump ? 'hover:brightness-95' : 'cursor-default'}`}
                    >
                      {w.severity === 'info' ? (
                        <IconInfoCircle size={12} className="mt-0.5 shrink-0" />
                      ) : (
                        <IconAlertTriangle size={12} className="mt-0.5 shrink-0" />
                      )}
                      <span>{w.message}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
