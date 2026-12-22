'use client';

import React, { useState, useRef, useEffect, useId, useSyncExternalStore } from 'react';
import { IconCalendar, IconX } from '@tabler/icons-react';
import { Button } from './Button';
import { useFocusTrap } from '@/lib/hooks/useFocusTrap';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { format, subDays, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import './overlays.css';

const emptySubscribe = () => () => {};

export interface DateRangePickerProps {
  startDate: string;
  endDate: string;
  onChange: (start: string, end: string) => void;
  label?: string;
  placeholder?: string;
  className?: string;
  triggerClassName?: string;
  variant?: 'default' | 'floating';
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
  label,
  placeholder = 'Semua Waktu',
  className = '',
  triggerClassName = '',
  variant = 'default',
}: DateRangePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [fallbackCoords, setFallbackCoords] = useState<{ top: number; left: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const rawId = useId();
  const popoverId = rawId;
  const triggerId = `${rawId}-trigger`;
  const anchorName = `--anchor-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const supportsPopover = useSyncExternalStore(
    emptySubscribe,
    () => typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype,
    () => false,
  );

  const supportsAnchor = useSyncExternalStore(
    emptySubscribe,
    () =>
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('position-area', 'block-end'),
    () => false,
  );

  const focusTrapRef = useFocusTrap(isOpen);

  const closePicker = () => {
    if (supportsPopover && focusTrapRef.current?.matches(':popover-open')) {
      focusTrapRef.current.hidePopover();
    } else {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    const panel = focusTrapRef.current;
    if (!supportsPopover || !panel) return;

    const handleToggle = (e: Event) => {
      setIsOpen((e as ToggleEvent).newState === 'open');
    };

    panel.addEventListener('toggle', handleToggle);
    return () => panel.removeEventListener('toggle', handleToggle);
  }, [supportsPopover, focusTrapRef]);

  useEffect(() => {
    if (supportsPopover || !isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, supportsPopover]);

  // Fallback JS positioning for desktop when CSS Anchor Positioning is unsupported (e.g. Firefox)
  useEffect(() => {
    if (!isOpen || supportsAnchor) return;

    const updatePosition = () => {
      if (window.innerWidth < 640) {
        setFallbackCoords(null);
        return;
      }
      const triggerEl = triggerRef.current;
      const panelEl = focusTrapRef.current;
      if (!triggerEl || !panelEl) return;

      const tRect = triggerEl.getBoundingClientRect();
      const pRect = panelEl.getBoundingClientRect();
      if (tRect.width === 0 && tRect.height === 0) return;

      const gap = 8;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const panelW = pRect.width || 340;
      const panelH = pRect.height || 420;

      let top = tRect.bottom + gap;
      if (top + panelH > vh - 8 && tRect.top - panelH - gap >= 8) {
        top = tRect.top - panelH - gap;
      }
      const left = Math.max(8, Math.min(tRect.left, vw - panelW - 8));

      setFallbackCoords({ top, left });
    };

    const rafId = requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, supportsAnchor, focusTrapRef]);

  const presets = [
    {
      label: 'Hari Ini',
      getDates: () => {
        const d = format(new Date(), 'yyyy-MM-dd');
        return [d, d];
      },
    },
    {
      label: '7 Hari Terakhir',
      getDates: () => {
        const end = new Date();
        const start = subDays(new Date(), 6);
        return [format(start, 'yyyy-MM-dd'), format(end, 'yyyy-MM-dd')];
      },
    },
    {
      label: 'Bulan Ini',
      getDates: () => {
        const now = new Date();
        const start = startOfMonth(now);
        const end = endOfMonth(now);
        return [format(start, 'yyyy-MM-dd'), format(end, 'yyyy-MM-dd')];
      },
    },
    {
      label: 'Bulan Lalu',
      getDates: () => {
        const lastMonth = subMonths(new Date(), 1);
        const start = startOfMonth(lastMonth);
        const end = endOfMonth(lastMonth);
        return [format(start, 'yyyy-MM-dd'), format(end, 'yyyy-MM-dd')];
      },
    },
    { label: 'Semua Waktu', getDates: () => ['', ''] },
  ];

  const handlePresetClick = (preset: (typeof presets)[0]) => {
    const [s, e] = preset.getDates();
    onChange(s, e);
    closePicker();
  };

  const parseLocalDate = (dateStr: string): Date | undefined => {
    if (!dateStr) return undefined;
    const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }
    const d = new Date(dateStr);
    return Number.isNaN(d.getTime()) ? undefined : d;
  };

  const formatShortDate = (dateStr: string) => {
    if (!dateStr) return '';
    try {
      const date = parseLocalDate(dateStr);
      if (!date) return dateStr;
      const isCurrentYear = date.getFullYear() === new Date().getFullYear();
      return format(date, isCurrentYear ? 'd MMM' : 'd MMM yyyy', { locale: idLocale });
    } catch {
      return dateStr;
    }
  };

  const displayValue =
    startDate && endDate
      ? `${formatShortDate(startDate)} - ${formatShortDate(endDate)}`
      : startDate
        ? `Mulai: ${formatShortDate(startDate)}`
        : endDate
          ? `Sampai: ${formatShortDate(endDate)}`
          : placeholder;

  const isFloating = variant === 'floating';

  const activeFallbackStyle: React.CSSProperties | undefined =
    isOpen && !supportsAnchor && fallbackCoords
      ? {
          position: 'fixed',
          inset: 'auto',
          margin: 0,
          top: fallbackCoords.top,
          left: fallbackCoords.left,
        }
      : undefined;

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && !isFloating && (
        <label
          htmlFor={triggerId}
          className="mb-1.5 block text-sm font-medium text-neutral-700 dark:text-neutral-300"
        >
          {label}
        </label>
      )}
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        popoverTarget={supportsPopover ? popoverId : undefined}
        onClick={supportsPopover ? undefined : () => setIsOpen((prev) => !prev)}
        style={
          supportsPopover && supportsAnchor ? ({ anchorName } as React.CSSProperties) : undefined
        }
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={popoverId}
        aria-label={label ? `${label}: ${displayValue}` : displayValue}
        className={
          isFloating
            ? `peer flex w-full items-center gap-3 pr-4 pl-4 ${label ? 'pt-6 pb-2' : 'py-3'} focus:border-brand-500 rounded-xl border-2 border-neutral-200 bg-neutral-50 text-left transition-all outline-none focus:bg-white focus:shadow-[0_0_0_4px_rgba(99,102,241,0.1)] dark:border-neutral-800 dark:bg-neutral-900 dark:focus:bg-neutral-950 ${triggerClassName}`
            : `focus:ring-brand-500/50 flex w-full items-center justify-between gap-3 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-700 shadow-sm transition-colors hover:bg-neutral-50 focus:ring-2 focus:outline-none sm:w-auto dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800 ${triggerClassName}`
        }
      >
        <div
          className={`flex items-center gap-2 ${isFloating ? 'w-full text-neutral-900 dark:text-neutral-100' : ''}`}
        >
          <IconCalendar
            className={`h-5 w-5 flex-shrink-0 ${isFloating ? 'text-neutral-400' : 'h-4 w-4 text-neutral-500'}`}
          />
          <span className={isFloating ? 'block min-h-[1.5rem] truncate' : ''}>{displayValue}</span>
        </div>
      </button>

      {label && isFloating && (
        <label
          htmlFor={triggerId}
          className="pointer-events-none absolute top-2 left-4 z-10 max-w-[calc(100%-3rem)] truncate text-[11px] font-semibold tracking-wide text-neutral-500 uppercase transition-all dark:text-neutral-400"
        >
          {label}
        </label>
      )}

      {(supportsPopover || isOpen) && (
        <>
          {/* Mobile Overlay only needed when native [popover]::backdrop is unavailable */}
          {!supportsPopover && (
            <div
              className="animate-fade-in fixed inset-0 z-[59] bg-black/50 backdrop-blur-sm sm:hidden"
              onClick={closePicker}
            />
          )}

          {/* Popover / Bottom Sheet */}
          <div
            ref={focusTrapRef}
            id={popoverId}
            role="dialog"
            popover={supportsPopover ? 'auto' : undefined}
            aria-label={label || 'Pilih rentang tanggal'}
            style={
              {
                ...(supportsPopover && supportsAnchor ? { positionAnchor: anchorName } : {}),
                ...activeFallbackStyle,
              } as React.CSSProperties
            }
            className={
              supportsPopover
                ? 'mwg-popover mwg-anchored-popover mwg-mobile-sheet max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl border border-neutral-200 bg-white p-4 shadow-xl sm:w-[340px] sm:rounded-xl sm:p-5 sm:shadow-lg dark:border-neutral-800 dark:bg-neutral-900'
                : 'animate-slide-up sm:animate-fade-in-up fixed inset-x-0 bottom-0 z-[60] w-full rounded-t-2xl border border-neutral-200 bg-white p-4 shadow-xl sm:absolute sm:inset-auto sm:top-full sm:left-0 sm:mt-2 sm:w-[340px] sm:rounded-xl sm:p-5 sm:shadow-lg dark:border-neutral-800 dark:bg-neutral-900'
            }
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-semibold text-neutral-900 dark:text-white">Pilih Periode</h3>
              <button
                type="button"
                onClick={closePicker}
                aria-label="Tutup dialog pilihan tanggal"
                className="rounded-full bg-neutral-100 p-1 text-neutral-500 hover:text-neutral-700 dark:bg-neutral-800 dark:hover:text-neutral-300"
              >
                <IconX className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-col gap-4">
              <div
                className="flex justify-center overflow-x-auto"
                role="group"
                aria-label="Input rentang tanggal"
              >
                <style
                  dangerouslySetInnerHTML={{
                    __html: `
                  .rdp-root {
                    --rdp-accent-color: #6366f1;
                    --rdp-accent-background-color: #eef2ff;
                    --rdp-day-height: 36px;
                    --rdp-day-width: 36px;
                    margin: 0;
                  }
                  .dark .rdp-root {
                    --rdp-accent-background-color: rgba(99, 102, 241, 0.2);
                    --rdp-background-color: #262626;
                  }
                  .rdp-root * {
                    color: inherit;
                  }
                `,
                  }}
                />
                <DayPicker
                  mode="range"
                  selected={{
                    from: parseLocalDate(startDate),
                    to: parseLocalDate(endDate),
                  }}
                  onSelect={(range) => {
                    const formatLocal = (d: Date | undefined) => {
                      if (!d) return '';
                      return format(d, 'yyyy-MM-dd');
                    };
                    onChange(formatLocal(range?.from), formatLocal(range?.to));
                  }}
                  locale={idLocale}
                />
              </div>

              <div className="h-px w-full bg-neutral-200 dark:bg-neutral-800" />

              <div
                className="flex flex-col gap-2"
                role="group"
                aria-labelledby={`${popoverId}-presets-label`}
              >
                <span
                  id={`${popoverId}-presets-label`}
                  className="text-xs font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400"
                >
                  Preset Cepat
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {presets.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => handlePresetClick(p)}
                      className="rounded-lg bg-neutral-100 px-3 py-2 text-center text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-2 sm:hidden">
                <Button
                  variant="primary"
                  className="w-full justify-center"
                  onClick={closePicker}
                >
                  Terapkan
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default DateRangePicker;
