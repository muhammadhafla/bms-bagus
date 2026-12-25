'use client';

import React, { useState, useRef, useEffect, useId, useSyncExternalStore } from 'react';
import { IconCalendarEvent, IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useFocusTrap } from '@/lib/hooks/useFocusTrap';
import { parse, format, getYear } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import './overlays.css';

const emptySubscribe = () => () => {};

export interface MonthPickerProps {
  value: string; // YYYY-MM
  onChange: (value: string) => void;
  label?: string;
  className?: string;
  disabled?: boolean;
  variant?: 'popover' | 'inline';
}

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
];

const FULL_MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export function MonthPicker({
  value,
  onChange,
  label,
  className = '',
  disabled = false,
  variant = 'popover',
}: MonthPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [fallbackCoords, setFallbackCoords] = useState<{ top: number; left: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const rawId = useId();
  const popoverId = rawId;
  const labelId = `${rawId}-label`;
  const valueId = `${rawId}-value`;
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

  const effectiveOpen = isOpen && !disabled;
  const focusTrapRef = useFocusTrap(variant === 'popover' && effectiveOpen);

  const closePicker = () => {
    if (supportsPopover && focusTrapRef.current?.matches(':popover-open')) {
      focusTrapRef.current.hidePopover();
    } else {
      setIsOpen(false);
    }
  };

  // Parse current value
  const initialDate = value ? parse(value, 'yyyy-MM', new Date()) : new Date();
  const initialYear = getYear(initialDate);

  const [viewYear, setViewYear] = useState(initialYear);
  const [prevValue, setPrevValue] = useState(value);

  // Sync view year if value changed externally during render
  if (value !== prevValue) {
    setPrevValue(value);
    if (value) {
      try {
        const y = getYear(parse(value, 'yyyy-MM', new Date()));
        if (y !== viewYear) {
          setViewYear(y);
        }
      } catch {}
    }
  }

  useEffect(() => {
    if (variant === 'inline' || !supportsPopover) return;
    const panel = focusTrapRef.current;
    if (!panel) return;

    const handleToggle = (e: Event) => {
      setIsOpen((e as ToggleEvent).newState === 'open');
    };

    panel.addEventListener('toggle', handleToggle);
    return () => panel.removeEventListener('toggle', handleToggle);
  }, [variant, supportsPopover, focusTrapRef]);

  useEffect(() => {
    if (variant === 'inline' || supportsPopover || !isOpen) return;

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
  }, [isOpen, variant, supportsPopover]);

  useEffect(() => {
    if (disabled && supportsPopover && focusTrapRef.current?.matches(':popover-open')) {
      focusTrapRef.current.hidePopover();
    }
  }, [disabled, supportsPopover, focusTrapRef]);

  // Fallback JS positioning when CSS Anchor Positioning is unsupported (e.g. Firefox)
  useEffect(() => {
    if (variant === 'inline' || !effectiveOpen || supportsAnchor) return;

    const updatePosition = () => {
      const triggerEl = triggerRef.current;
      const panelEl = focusTrapRef.current;
      if (!triggerEl || !panelEl) return;

      const tRect = triggerEl.getBoundingClientRect();
      const pRect = panelEl.getBoundingClientRect();
      if (tRect.width === 0 && tRect.height === 0) return;

      const gap = 8;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const panelW = pRect.width || 280;
      const panelH = pRect.height || 260;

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
  }, [variant, effectiveOpen, supportsAnchor, focusTrapRef]);

  const handleSelectMonth = (monthIndex: number) => {
    const yearStr = viewYear.toString();
    const monthStr = (monthIndex + 1).toString().padStart(2, '0');
    onChange(`${yearStr}-${monthStr}`);
    if (variant === 'popover') {
      closePicker();
    }
  };

  const getDisplayValue = () => {
    if (!value) return 'Pilih Bulan';
    try {
      const d = parse(value, 'yyyy-MM', new Date());
      return format(d, 'MMMM yyyy', { locale: idLocale });
    } catch {
      return value;
    }
  };

  // Inline Variant (Embedded directly in dialogs, drawers, or pages)
  if (variant === 'inline') {
    return (
      <div
        className={`w-full rounded-2xl border border-neutral-200/90 bg-white p-3.5 sm:p-4 shadow-xs dark:border-neutral-800 dark:bg-neutral-900 ${className}`}
        role="group"
        aria-label="Pilih Periode Bulan"
      >
        {/* Header with Year Selector */}
        <div className="flex items-center justify-between mb-3 px-1">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setViewYear((y) => y - 1)}
            aria-label="Tahun Sebelumnya"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
          >
            <IconChevronLeft size={20} />
          </button>

          <div className="flex flex-col items-center">
            <span className="font-extrabold text-base sm:text-lg text-neutral-900 dark:text-white tracking-tight">
              {viewYear}
            </span>
            {value && (
              <span className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 capitalize">
                {getDisplayValue()}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => setViewYear((y) => y + 1)}
            aria-label="Tahun Berikutnya"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
          >
            <IconChevronRight size={20} />
          </button>
        </div>

        {/* 12 Months Grid */}
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {MONTH_NAMES.map((mName, i) => {
            const monthCode = (i + 1).toString().padStart(2, '0');
            const isSelected = value === `${viewYear}-${monthCode}`;
            const now = new Date();
            const isCurrentMonthYear = getYear(now) === viewYear && now.getMonth() === i;

            return (
              <button
                key={i}
                type="button"
                disabled={disabled}
                onClick={() => handleSelectMonth(i)}
                aria-pressed={isSelected}
                aria-label={`${FULL_MONTH_NAMES[i]} ${viewYear}`}
                className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-semibold transition-all relative flex flex-col items-center justify-center min-h-[44px]
                  focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98]
                  ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}
                  ${
                    isSelected
                      ? 'bg-brand-600 text-white shadow-xs font-bold ring-2 ring-brand-500/30 dark:bg-brand-500'
                      : isCurrentMonthYear
                      ? 'border border-brand-400/60 bg-brand-50/50 text-brand-700 dark:border-brand-600/60 dark:bg-brand-950/30 dark:text-brand-300 hover:bg-brand-100/60'
                      : 'border border-neutral-200/80 bg-neutral-50/50 text-neutral-700 hover:bg-neutral-100 hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-800/50 dark:text-neutral-300 dark:hover:bg-neutral-800'
                  }
                `}
              >
                <span>{mName}</span>
                {isCurrentMonthYear && !isSelected && (
                  <span className="text-[9px] font-normal opacity-75 leading-none mt-0.5">Kini</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const activeFallbackStyle: React.CSSProperties | undefined =
    effectiveOpen && !supportsAnchor && fallbackCoords
      ? {
          position: 'fixed',
          inset: 'auto',
          margin: 0,
          top: fallbackCoords.top,
          left: fallbackCoords.left,
        }
      : undefined;

  // Popover Variant (Dropdown Button)
  return (
    <div className={`relative w-full ${className}`} ref={containerRef}>
      {label && (
        <span
          id={labelId}
          className={`pointer-events-none absolute left-4 z-10 max-w-[calc(100%-3rem)] truncate tracking-wide uppercase transition-all
            ${!value && !effectiveOpen ? 'top-1/2 -translate-y-1/2 text-base font-normal text-neutral-400' : 'top-2 -translate-y-0 text-[11px] font-semibold'}
            ${effectiveOpen ? 'text-brand-500' : 'text-neutral-500 dark:text-neutral-400'}
          `}
        >
          {label}
        </span>
      )}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        popoverTarget={supportsPopover ? popoverId : undefined}
        onClick={supportsPopover ? undefined : () => !disabled && setIsOpen((prev) => !prev)}
        style={
          supportsPopover && supportsAnchor ? ({ anchorName } as React.CSSProperties) : undefined
        }
        aria-labelledby={label ? `${labelId} ${valueId}` : undefined}
        aria-expanded={effectiveOpen}
        aria-haspopup="dialog"
        aria-controls={effectiveOpen || supportsPopover ? popoverId : undefined}
        className={`flex w-full items-center justify-between pl-4 pr-4 ${label ? 'pt-6 pb-2' : 'py-3'} min-h-[46px] rounded-xl border-2 transition-all text-left
          ${effectiveOpen 
            ? 'border-brand-500 bg-white shadow-[0_0_0_4px_rgba(99,102,241,0.1)] dark:border-brand-500 dark:bg-neutral-950' 
            : 'border-neutral-200 bg-neutral-50 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800/80'}
          ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
        `}
      >
        <span
          id={valueId}
          className={`block truncate ${!value && !label ? 'text-neutral-400' : 'text-neutral-900 dark:text-neutral-100'}`}
        >
          {getDisplayValue()}
        </span>
        <IconCalendarEvent className={`h-5 w-5 flex-shrink-0 transition-colors ${effectiveOpen ? 'text-brand-500' : 'text-neutral-400'}`} aria-hidden="true" />
      </button>

      {(supportsPopover || effectiveOpen) && (
        <div
          id={popoverId}
          role="dialog"
          popover={supportsPopover ? 'auto' : undefined}
          aria-label="Pilih Bulan"
          ref={focusTrapRef}
          style={
            {
              ...(supportsPopover && supportsAnchor ? { positionAnchor: anchorName } : {}),
              ...activeFallbackStyle,
            } as React.CSSProperties
          }
          className={
            supportsPopover
              ? 'mwg-popover mwg-anchored-popover w-full min-w-[280px] rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-neutral-800 dark:bg-neutral-900 sm:w-auto'
              : 'absolute z-50 mt-2 w-full min-w-[280px] origin-top rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-neutral-800 dark:bg-neutral-900 sm:w-auto left-0'
          }
        >
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={() => setViewYear(y => y - 1)}
              aria-label="Tahun Sebelumnya"
              className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
            >
              <IconChevronLeft size={20} />
            </button>
            <span className="font-bold text-lg text-neutral-900 dark:text-white">
              {viewYear}
            </span>
            <button
              type="button"
              onClick={() => setViewYear(y => y + 1)}
              aria-label="Tahun Berikutnya"
              className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none"
            >
              <IconChevronRight size={20} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {MONTH_NAMES.map((mName, i) => {
              const monthCode = (i + 1).toString().padStart(2, '0');
              const isSelected = value === `${viewYear}-${monthCode}`;
              const now = new Date();
              const isCurrentMonthYear = getYear(now) === viewYear && now.getMonth() === i;

              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSelectMonth(i)}
                  aria-pressed={isSelected}
                  aria-label={`${FULL_MONTH_NAMES[i]} ${viewYear}`}
                  className={`py-2 px-1 rounded-xl text-sm font-medium transition-all focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.98]
                    ${isSelected 
                      ? 'bg-brand-600 text-white shadow-xs font-semibold' 
                      : isCurrentMonthYear
                      ? 'border border-brand-400/60 bg-brand-50/50 text-brand-700 dark:border-brand-600/60 dark:bg-brand-950/30 dark:text-brand-300 hover:bg-brand-100/60'
                      : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800'}
                  `}
                >
                  {mName}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
