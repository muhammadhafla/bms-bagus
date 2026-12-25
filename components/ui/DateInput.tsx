'use client';

import React, {
  forwardRef,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { IconCalendar, IconX } from '@tabler/icons-react';
import { DayPicker, type Matcher } from 'react-day-picker';
import 'react-day-picker/style.css';
import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { useFocusTrap } from '@/lib/hooks/useFocusTrap';
import { getLocalDateString } from '@/lib/utils';
import './overlays.css';

const emptySubscribe = () => () => {};

type InputSize = 'sm' | 'md' | 'lg';

export interface DateInputProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'type' | 'onChange' | 'value'
> {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  error?: string;
  helperText?: string;
  inputSize?: InputSize;
  showClearButton?: boolean;
  min?: string;
  max?: string;
  name?: string;
  required?: boolean;
  placeholder?: string;
}

function parseLocalDate(dateStr?: string): Date | undefined {
  if (!dateStr) return undefined;
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return undefined;
  }
  return parsed;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return dateStr;
  return format(parsed, 'dd/MM/yyyy');
}

function formatDateValue(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

function mergeRefs<T>(...refs: Array<React.Ref<T> | undefined>) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (!ref) continue;
      if (typeof ref === 'function') {
        ref(node);
      } else {
        (ref as React.MutableRefObject<T | null>).current = node;
      }
    }
  };
}

export const DateInput = forwardRef<HTMLButtonElement, DateInputProps>(
  (
    {
      value,
      onChange,
      label,
      error,
      helperText,
      inputSize = 'md',
      showClearButton = false,
      className = '',
      id,
      name,
      required,
      min,
      max,
      placeholder,
      disabled = false,
      'aria-label': ariaLabelProp,
      'aria-describedby': ariaDescribedByProp,
      onClick,
      ...props
    },
    ref,
  ) => {
    const [isOpen, setIsOpen] = useState(false);
    const [prevDisabled, setPrevDisabled] = useState(disabled);
    if (disabled !== prevDisabled) {
      setPrevDisabled(disabled);
      if (disabled && isOpen) {
        setIsOpen(false);
      }
    }
    const [fallbackCoords, setFallbackCoords] = useState<{ top: number; left: number } | null>(
      null,
    );
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    const rawId = useId();
    const inputId = id || rawId;
    const popoverId = `${rawId}-popover`;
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

    const selectedDate = useMemo(() => parseLocalDate(value), [value]);
    const minDate = useMemo(() => parseLocalDate(min), [min]);
    const maxDate = useMemo(() => parseLocalDate(max), [max]);
    const todayDate = useMemo(() => parseLocalDate(getLocalDateString()) ?? new Date(), []);

    const [viewMonth, setViewMonth] = useState<Date>(() => selectedDate ?? todayDate);

    const effectiveOpen = isOpen && !disabled;
    const focusTrapRef = useFocusTrap(effectiveOpen);

    const resetViewMonth = () => {
      const latestToday = parseLocalDate(getLocalDateString()) ?? new Date();
      setViewMonth(parseLocalDate(value) ?? latestToday);
    };

    const closePicker = () => {
      if (supportsPopover && focusTrapRef.current?.matches(':popover-open')) {
        focusTrapRef.current.hidePopover();
      } else {
        setIsOpen(false);
      }
    };

    // Sync native popover toggle state
    useEffect(() => {
      const panel = focusTrapRef.current;
      if (!supportsPopover || !panel) return;

      const handleToggle = (e: Event) => {
        const opened = (e as ToggleEvent).newState === 'open';
        setIsOpen(opened);
        if (opened) {
          const latestToday = parseLocalDate(getLocalDateString()) ?? new Date();
          setViewMonth(parseLocalDate(value) ?? latestToday);
        }
      };

      panel.addEventListener('toggle', handleToggle);
      return () => panel.removeEventListener('toggle', handleToggle);
    }, [supportsPopover, focusTrapRef, value]);

    // Close native popover DOM node if component becomes disabled while open
    useEffect(() => {
      if (!disabled) return;
      if (supportsPopover && focusTrapRef.current?.matches(':popover-open')) {
        focusTrapRef.current.hidePopover();
      }
    }, [disabled, supportsPopover, focusTrapRef]);

    // Outside click & Escape handling for non-native popover fallback
    useEffect(() => {
      if (supportsPopover || !effectiveOpen) return;

      const handleClickOutside = (event: MouseEvent) => {
        const target = event.target as Node;
        if (
          containerRef.current?.contains(target) ||
          focusTrapRef.current?.contains(target)
        ) {
          return;
        }
        setIsOpen(false);
      };
      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          setIsOpen(false);
        }
      };

      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown, true);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
        document.removeEventListener('keydown', handleKeyDown, true);
      };
    }, [effectiveOpen, supportsPopover, focusTrapRef]);

    // Fallback fixed JS positioning when CSS Anchor Positioning is unsupported (or non-native popover)
    useEffect(() => {
      const needsFallbackPosition = !supportsPopover || !supportsAnchor;
      if (!effectiveOpen || !needsFallbackPosition) return;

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
        const panelW = pRect.width || 320;
        const panelH = pRect.height || 380;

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
    }, [effectiveOpen, supportsPopover, supportsAnchor, focusTrapRef]);

    const { startMonth, endMonth } = useMemo(() => {
      const currentYear = todayDate.getFullYear();
      const years = [currentYear - 10, currentYear + 5];
      if (selectedDate) years.push(selectedDate.getFullYear());
      if (minDate) years.push(minDate.getFullYear());
      if (maxDate) years.push(maxDate.getFullYear());
      const minYear = Math.min(...years);
      const maxYear = Math.max(...years);
      return {
        startMonth: new Date(minYear, 0, 1),
        endMonth: new Date(maxYear, 11, 1),
      };
    }, [todayDate, selectedDate, minDate, maxDate]);

    const disabledMatchers = useMemo<Matcher[]>(() => {
      const matchers: Matcher[] = [];
      if (minDate) matchers.push({ before: startOfLocalDay(minDate) });
      if (maxDate) matchers.push({ after: startOfLocalDay(maxDate) });
      return matchers;
    }, [minDate, maxDate]);

    const latestTodayStr = getLocalDateString();
    const latestTodayDate = parseLocalDate(latestTodayStr) ?? todayDate;
    const todayMs = startOfLocalDay(latestTodayDate).getTime();
    const isTodayDisabled =
      (minDate ? todayMs < startOfLocalDay(minDate).getTime() : false) ||
      (maxDate ? todayMs > startOfLocalDay(maxDate).getTime() : false);

    const handleClear = (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (disabled) return;
      onChange('');
      if (effectiveOpen) {
        closePicker();
      }
    };

    const handleSelectDay = (date: Date | undefined) => {
      if (!date || disabled) return;
      onChange(formatDateValue(date));
      closePicker();
    };

    const handleSelectToday = () => {
      if (disabled || isTodayDisabled) return;
      const wibToday = getLocalDateString();
      onChange(wibToday);
      closePicker();
    };

    const handleTriggerClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(e);
      if (e.defaultPrevented || disabled) return;
      if (!supportsPopover) {
        const nextOpen = !isOpen;
        if (nextOpen) {
          resetViewMonth();
        }
        setIsOpen(nextOpen);
      }
    };

    const displayText = value ? formatDisplayDate(value) : '';
    const emptyText = placeholder || 'DD/MM/YYYY';
    const showEmptyText = !value && (!label || effectiveOpen);
    const isLabelFloating = Boolean(value) || effectiveOpen;

    const sizeClasses =
      inputSize === 'sm'
        ? label
          ? 'pt-5 pb-1.5 text-sm'
          : 'py-2 text-sm'
        : inputSize === 'lg'
          ? label
            ? 'pt-6.5 pb-2.5 text-lg'
            : 'py-3.5 text-lg'
          : label
            ? 'pt-6 pb-2'
            : 'py-3';

    const describedBy =
      error ? `${inputId}-error` : helperText ? `${inputId}-helper` : ariaDescribedByProp;

    const resolvedAriaLabel =
      ariaLabelProp ??
      (label ? `${label}: ${displayText || emptyText}` : displayText || emptyText);

    const activeFallbackStyle: React.CSSProperties | undefined =
      effectiveOpen && (!supportsPopover || !supportsAnchor) && fallbackCoords
        ? {
            position: 'fixed',
            inset: 'auto',
            margin: 0,
            top: fallbackCoords.top,
            left: fallbackCoords.left,
          }
        : undefined;

    return (
      <div className="w-full space-y-1.5" ref={containerRef}>
        {name && <input type="hidden" name={name} value={value} />}

        <div className="group relative w-full">
          <button
            ref={mergeRefs(ref, triggerRef)}
            type="button"
            id={inputId}
            disabled={disabled}
            popoverTarget={supportsPopover && !disabled ? popoverId : undefined}
            onClick={handleTriggerClick}
            style={
              supportsPopover && supportsAnchor
                ? ({ anchorName } as React.CSSProperties)
                : undefined
            }
            aria-haspopup="dialog"
            aria-expanded={effectiveOpen}
            aria-controls={supportsPopover || effectiveOpen ? popoverId : undefined}
            aria-label={resolvedAriaLabel}
            aria-describedby={describedBy}
            data-invalid={Boolean(error) || undefined}
            className={`flex w-full items-center pl-4 text-left ${showClearButton && value && !disabled ? 'pr-10' : 'pr-4'} ${sizeClasses} rounded-xl border-2 transition-all outline-none ${
              error
                ? 'border-accent-rose-400 focus:border-accent-rose-500 bg-accent-rose-50/30 focus:shadow-[0_0_0_4px_rgba(244,63,94,0.15)]'
                : effectiveOpen
                  ? 'border-brand-500 bg-white shadow-[0_0_0_4px_rgba(99,102,241,0.1)] dark:border-brand-500 dark:bg-neutral-950'
                  : 'focus:border-brand-500 border-neutral-200 bg-neutral-50 hover:bg-neutral-100/70 focus:bg-white focus:shadow-[0_0_0_4px_rgba(99,102,241,0.1)] dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800/80 dark:focus:bg-neutral-950'
            } ${disabled ? 'cursor-not-allowed opacity-60 hover:bg-neutral-50 dark:hover:bg-neutral-900' : 'cursor-pointer'} ${className}`}
            {...props}
          >
            <span
              className={`block min-h-[1.5rem] truncate ${
                showEmptyText
                  ? 'text-neutral-400 dark:text-neutral-500'
                  : 'text-neutral-900 dark:text-neutral-100'
              }`}
            >
              {displayText || (showEmptyText ? emptyText : '')}
            </span>
            <IconCalendar
              className={`ml-auto h-5 w-5 flex-shrink-0 transition-colors ${
                effectiveOpen ? 'text-brand-500' : 'text-neutral-400'
              }`}
              aria-hidden="true"
            />
          </button>

          {label && (
            <label
              htmlFor={inputId}
              className={`pointer-events-none absolute left-4 z-10 max-w-[calc(100%-3rem)] truncate tracking-wide uppercase transition-all ${
                isLabelFloating
                  ? 'top-2 -translate-y-0 text-[11px] font-semibold'
                  : 'top-1/2 -translate-y-1/2 text-base font-normal'
              } ${
                effectiveOpen
                  ? 'text-brand-500'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              {label}
              {required && <span className="text-accent-rose-500 ml-1">*</span>}
            </label>
          )}

          {showClearButton && value && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="absolute top-1/2 right-3 z-30 -translate-y-1/2 rounded-md p-1 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-300"
              aria-label="Hapus tanggal"
            >
              <IconX className="h-4 w-4" />
            </button>
          )}
        </div>

        {(supportsPopover || effectiveOpen) && (
          <>
            {!supportsPopover && (
              <div
                className="animate-fade-in fixed inset-0 z-[199] bg-black/50 backdrop-blur-sm sm:hidden"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  closePicker();
                }}
              />
            )}

            <div
              ref={focusTrapRef}
              id={popoverId}
              role="dialog"
              popover={supportsPopover ? 'auto' : undefined}
              data-date-input-popover={effectiveOpen ? 'true' : undefined}
              data-vaul-no-drag=""
              aria-label={label || ariaLabelProp || 'Pilih tanggal'}
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              style={
                {
                  ...(supportsPopover && supportsAnchor ? { positionAnchor: anchorName } : {}),
                  ...activeFallbackStyle,
                } as React.CSSProperties
              }
              className={
                supportsPopover
                  ? 'bms-single-date-picker mwg-popover mwg-anchored-popover mwg-mobile-sheet max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl border border-neutral-200 bg-white p-4 shadow-xl sm:w-[320px] sm:rounded-xl sm:p-4 sm:shadow-lg dark:border-neutral-800 dark:bg-neutral-900'
                  : 'bms-single-date-picker animate-slide-up sm:animate-fade-in-up fixed inset-x-0 bottom-0 z-[200] max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl border border-neutral-200 bg-white p-4 shadow-xl sm:inset-auto sm:w-[320px] sm:rounded-xl sm:p-4 sm:shadow-lg dark:border-neutral-800 dark:bg-neutral-900'
              }
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                  {label ? label.replace(/:$/, '') : 'Pilih Tanggal'}
                </h3>
                <button
                  type="button"
                  data-autofocus=""
                  onClick={closePicker}
                  aria-label="Tutup kalender"
                  className="rounded-full bg-neutral-100 p-1 text-neutral-500 transition-colors hover:bg-neutral-200 hover:text-neutral-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:bg-neutral-800 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-neutral-200"
                >
                  <IconX className="h-4 w-4" />
                </button>
              </div>

              <div className="flex justify-center overflow-x-auto">
                <style
                  dangerouslySetInnerHTML={{
                    __html: `
                  .bms-single-date-picker .rdp-root {
                    --rdp-accent-color: #6366f1;
                    --rdp-accent-background-color: #eef2ff;
                    --rdp-day-height: 36px;
                    --rdp-day-width: 36px;
                    margin: 0;
                  }
                  .dark .bms-single-date-picker .rdp-root {
                    --rdp-accent-background-color: rgba(99, 102, 241, 0.25);
                    --rdp-background-color: #262626;
                    color: #f5f5f5;
                  }
                  .bms-single-date-picker .rdp-dropdowns {
                    display: inline-flex;
                    align-items: center;
                    gap: 0.375rem;
                  }
                  .bms-single-date-picker .rdp-dropdown_root {
                    position: relative;
                    display: inline-flex;
                    align-items: center;
                  }
                  .bms-single-date-picker .rdp-dropdown {
                    cursor: pointer;
                    border-radius: 0.5rem;
                    border: 1px solid #e5e5e5;
                    background-color: #fafafa;
                    color: #171717;
                    font-size: 0.875rem;
                    font-weight: 600;
                    padding: 0.25rem 0.5rem;
                  }
                  .bms-single-date-picker .rdp-dropdown option {
                    background-color: #ffffff;
                    color: #171717;
                  }
                  .dark .bms-single-date-picker .rdp-dropdown {
                    border-color: #404040;
                    background-color: #262626;
                    color: #f5f5f5;
                  }
                  .dark .bms-single-date-picker .rdp-dropdown option {
                    background-color: #171717;
                    color: #f5f5f5;
                  }
                  .bms-single-date-picker .rdp-chevron {
                    fill: currentColor;
                  }
                  .bms-single-date-picker .rdp-today:not(.rdp-selected) {
                    font-weight: 700;
                    color: #4f46e5;
                  }
                  .dark .bms-single-date-picker .rdp-today:not(.rdp-selected) {
                    color: #818cf8;
                  }
                `,
                  }}
                />
                <DayPicker
                  mode="single"
                  selected={selectedDate}
                  month={viewMonth}
                  onMonthChange={setViewMonth}
                  onSelect={handleSelectDay}
                  captionLayout="dropdown"
                  startMonth={startMonth}
                  endMonth={endMonth}
                  disabled={disabledMatchers.length > 0 ? disabledMatchers : undefined}
                  locale={idLocale}
                  showOutsideDays
                />
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                {showClearButton && value ? (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                  >
                    Hapus
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  disabled={isTodayDisabled}
                  onClick={handleSelectToday}
                  className="bg-brand-50 text-brand-700 hover:bg-brand-100 dark:bg-brand-950/50 dark:text-brand-300 dark:hover:bg-brand-900/60 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Hari Ini
                </button>
              </div>
            </div>
          </>
        )}

        {error && (
          <p
            id={`${inputId}-error`}
            role="alert"
            className="text-accent-rose-600 dark:text-accent-rose-400 animate-fade-in-up pl-1 text-sm"
          >
            {error}
          </p>
        )}
        {helperText && !error && (
          <p
            id={`${inputId}-helper`}
            className="pl-1 text-sm text-neutral-500 dark:text-neutral-400"
          >
            {helperText}
          </p>
        )}
      </div>
    );
  },
);

DateInput.displayName = 'DateInput';

export default DateInput;
