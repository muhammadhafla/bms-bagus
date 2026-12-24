'use client';

import React, {
  useId,
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
  useSyncExternalStore,
} from 'react';
import {
  IconChevronDown,
  IconCheck,
  IconSearch,
  IconX,
  IconBan,
} from '@tabler/icons-react';
import { Drawer } from 'vaul';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useBackButtonGuard } from '@/hooks/useBackButtonGuard';
import type { SelectOption } from './SelectInput';
import type { FilterMode } from '@/lib/utils/inventoryFilter';

const emptySubscribe = () => () => {};

export interface MultiSelectInputProps {
  values: string[];
  onChange: (values: string[]) => void;
  options: SelectOption[];
  label?: string;
  error?: string;
  helperText?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  searchable?: boolean;
  clearable?: boolean;
  mode?: FilterMode;
  maxVisibleBadges?: number;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
}

export function MultiSelectInput({
  values = [],
  onChange,
  options = [],
  label,
  error,
  helperText,
  placeholder = 'Pilih...',
  searchPlaceholder = 'Cari...',
  emptyMessage = 'Tidak ada opsi yang sesuai',
  searchable,
  clearable = true,
  mode = 'include',
  maxVisibleBadges = 2,
  id,
  ariaLabel,
  disabled = false,
  className = '',
  triggerClassName = '',
}: MultiSelectInputProps) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const isDesktop = useMediaQuery('(min-width: 640px)');
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const { keyboardInset, viewportHeight } = useKeyboardInset(
    mounted && !isDesktop && isOpen,
  );

  useBackButtonGuard(mounted && !isDesktop && isOpen, {
    onBack: () => {
      setIsOpen(false);
      return 'close';
    },
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const cleanOptions = useMemo(() => {
    const seen = new Set<string>();
    const result: SelectOption[] = [];
    for (const opt of options) {
      if (!opt.value || seen.has(opt.value)) continue;
      seen.add(opt.value);
      result.push(opt);
    }
    return result;
  }, [options]);

  const selectedSet = useMemo(() => new Set(values), [values]);

  const selectedOptions = useMemo(() => {
    const map = new Map(cleanOptions.map((opt) => [opt.value, opt]));
    return values.map((v) => map.get(v) ?? { value: v, label: v });
  }, [cleanOptions, values]);

  const showSearch = searchable !== undefined ? searchable : cleanOptions.length > 5;

  const filteredOptions = useMemo(() => {
    if (!search.trim()) return cleanOptions;
    const q = search.toLowerCase().trim();
    return cleanOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(q)) ||
        (opt.badge && opt.badge.toLowerCase().includes(q)),
    );
  }, [cleanOptions, search]);

  const openDropdown = useCallback(() => {
    if (disabled) return;
    if (triggerRef.current && typeof window !== 'undefined') {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 280 && rect.top > spaceBelow);
    }
    setSearch('');
    setHighlightedIndex(-1);
    setIsOpen(true);
  }, [disabled]);

  useEffect(() => {
    if (!isOpen || !isDesktop) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, isDesktop]);

  useEffect(() => {
    if (isOpen && isDesktop && showSearch) {
      const timeoutId = setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => clearTimeout(timeoutId);
    }
  }, [isOpen, isDesktop, showSearch]);

  const toggleOption = useCallback(
    (optionValue: string) => {
      if (selectedSet.has(optionValue)) {
        onChange(values.filter((v) => v !== optionValue));
      } else {
        onChange([...values, optionValue]);
      }
    },
    [onChange, selectedSet, values],
  );

  const handleSelectAllFiltered = useCallback(() => {
    const next = new Set(values);
    for (const opt of filteredOptions) {
      if (!opt.disabled) next.add(opt.value);
    }
    onChange(Array.from(next));
  }, [filteredOptions, onChange, values]);

  const handleClearAll = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      onChange([]);
      if (e) triggerRef.current?.focus();
    },
    [onChange],
  );

  const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (isOpen) setIsOpen(false);
      else openDropdown();
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      setHighlightedIndex((prev) => (prev < filteredOptions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredOptions.length === 0) return;
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : filteredOptions.length - 1));
    } else if (e.key === 'Enter' || (e.key === ' ' && document.activeElement !== searchInputRef.current)) {
      if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
        e.preventDefault();
        const item = filteredOptions[highlightedIndex];
        if (!item.disabled) {
          toggleOption(item.value);
        }
      }
    }
  };

  const isExcludeMode = mode === 'exclude';
  const hasValues = selectedOptions.length > 0;
  const isClearable = clearable && hasValues && !disabled;
  const visibleBadges = selectedOptions.slice(0, maxVisibleBadges);
  const extraCount = Math.max(0, selectedOptions.length - maxVisibleBadges);

  const triggerBorderClass = error
    ? 'border-accent-rose-400 bg-accent-rose-50/30'
    : isOpen
      ? isExcludeMode
        ? 'border-accent-rose-500 bg-white shadow-[0_0_0_4px_rgba(244,63,94,0.1)] dark:border-accent-rose-400 dark:bg-neutral-950'
        : 'border-brand-500 bg-white shadow-[0_0_0_4px_rgba(99,102,241,0.1)] dark:border-brand-400 dark:bg-neutral-950'
      : isExcludeMode && hasValues
        ? 'border-accent-rose-300 bg-accent-rose-50/40 hover:border-accent-rose-400 dark:border-accent-rose-800/70 dark:bg-accent-rose-950/20'
        : 'border-neutral-200 bg-neutral-50 hover:border-neutral-300 hover:bg-neutral-100/50 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 dark:hover:bg-neutral-800/60';

  const renderOptionRow = (opt: SelectOption, index: number, isMobileRow = false) => {
    const isSelected = selectedSet.has(opt.value);
    const isHighlighted = !isMobileRow && highlightedIndex === index;

    return (
      <button
        key={opt.value}
        id={`${inputId}-option-${index}`}
        type="button"
        role="option"
        aria-selected={isSelected}
        disabled={opt.disabled}
        onClick={() => toggleOption(opt.value)}
        className={`flex w-full cursor-pointer items-center justify-between text-left transition-colors ${
          isMobileRow ? 'min-h-[44px] rounded-2xl px-4 py-3 text-sm' : 'rounded-xl px-3 py-2 text-xs sm:text-sm'
        } ${
          opt.disabled
            ? 'cursor-not-allowed opacity-40'
            : isSelected
              ? isExcludeMode
                ? 'bg-accent-rose-50 font-semibold text-accent-rose-700 dark:bg-accent-rose-950/50 dark:text-accent-rose-300'
                : 'bg-brand-50 font-semibold text-brand-700 dark:bg-brand-950/50 dark:text-brand-300'
              : isHighlighted
                ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100'
                : 'text-neutral-700 hover:bg-neutral-100/80 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800/70 dark:hover:text-neutral-100'
        }`}
      >
        <div className="flex flex-1 items-center gap-2.5 overflow-hidden">
          <span
            aria-hidden="true"
            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
              isSelected
                ? isExcludeMode
                  ? 'border-accent-rose-600 bg-accent-rose-600 text-white'
                  : 'border-brand-600 bg-brand-600 text-white'
                : 'border-neutral-300 bg-white dark:border-neutral-600 dark:bg-neutral-900'
            }`}
          >
            {isSelected && <IconCheck size={12} stroke={2.5} />}
          </span>

          {opt.icon && (
            <span className="shrink-0 text-neutral-400 dark:text-neutral-500">{opt.icon}</span>
          )}

          <div className="flex flex-col overflow-hidden">
            <span className="truncate">{opt.label}</span>
            {opt.sublabel && (
              <span className="truncate text-[11px] font-normal text-neutral-400 dark:text-neutral-500">
                {opt.sublabel}
              </span>
            )}
          </div>
        </div>

        {opt.badge && (
          <span className="ml-2 shrink-0 rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
            {opt.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <div ref={containerRef} className={`w-full space-y-1.5 ${className}`}>
      {label && (
        <label
          id={`${inputId}-label`}
          htmlFor={`${inputId}-trigger`}
          className="block text-sm font-medium text-neutral-700 dark:text-neutral-300"
        >
          {label}
        </label>
      )}

      <div className="relative w-full">
        <button
          id={`${inputId}-trigger`}
          ref={triggerRef}
          type="button"
          disabled={disabled}
          onClick={() => {
            if (isOpen) setIsOpen(false);
            else openDropdown();
          }}
          onKeyDown={handleTriggerKeyDown}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={isOpen ? `${inputId}-listbox` : undefined}
          aria-label={!label ? ariaLabel : undefined}
          aria-labelledby={label ? `${inputId}-label` : undefined}
          aria-describedby={
            error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined
          }
          className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl border py-2 pl-3.5 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
            isClearable ? 'pr-14' : 'pr-9'
          } ${triggerBorderClass} text-neutral-900 dark:text-neutral-100 ${
            disabled ? 'cursor-not-allowed opacity-50' : ''
          } ${triggerClassName}`}
        >
          <div className="flex flex-1 flex-wrap items-center gap-1.5 overflow-hidden pr-1">
            {hasValues ? (
              <>
                {isExcludeMode && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-accent-rose-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                    <IconBan size={11} stroke={2.5} aria-hidden="true" />
                    <span>Kecuali</span>
                  </span>
                )}
                {visibleBadges.map((opt) => (
                  <span
                    key={opt.value}
                    className={`inline-flex max-w-[140px] items-center truncate rounded-lg px-2 py-0.5 text-xs font-medium ${
                      isExcludeMode
                        ? 'bg-accent-rose-100 text-accent-rose-800 dark:bg-accent-rose-900/50 dark:text-accent-rose-200'
                        : 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                  </span>
                ))}
                {extraCount > 0 && (
                  <span className="inline-flex shrink-0 items-center rounded-lg bg-neutral-200/80 px-2 py-0.5 text-xs font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                    +{extraCount} lainnya
                  </span>
                )}
              </>
            ) : (
              <span className="truncate text-sm text-neutral-400 dark:text-neutral-500">
                {placeholder}
              </span>
            )}
          </div>

          <IconChevronDown
            aria-hidden="true"
            className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400 transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-brand-500 dark:text-brand-400' : ''
            }`}
          />
        </button>

        {isClearable && (
          <button
            type="button"
            onClick={handleClearAll}
            className="absolute right-8 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
            title="Kosongkan semua pilihan"
            aria-label="Kosongkan semua pilihan"
          >
            <IconX className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        {/* Desktop Dropdown Popover */}
        {isOpen && isDesktop && (
          <div
            onKeyDown={handleMenuKeyDown}
            className={`animate-fade-in-up absolute left-0 z-[120] w-full min-w-[240px] rounded-2xl border border-neutral-200/90 bg-white/95 p-1.5 shadow-2xl backdrop-blur-md dark:border-neutral-800/90 dark:bg-neutral-900/95 ${
              openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
            }`}
          >
            {showSearch && (
              <div className="mb-1 border-b border-neutral-100 p-1 pb-1.5 dark:border-neutral-800/80">
                <div className="relative flex items-center">
                  <IconSearch
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
                    size={16}
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setHighlightedIndex(-1);
                    }}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-activedescendant={
                      highlightedIndex >= 0 && highlightedIndex < filteredOptions.length
                        ? `${inputId}-option-${highlightedIndex}`
                        : undefined
                    }
                    className="w-full rounded-xl bg-neutral-100/80 py-2 pl-9 pr-8 text-xs font-medium text-neutral-900 outline-none placeholder:text-neutral-400 focus:bg-white focus:ring-2 focus:ring-brand-500 dark:bg-neutral-800/70 dark:text-neutral-100 dark:focus:bg-neutral-950"
                  />
                  {search && (
                    <button
                      type="button"
                      aria-label="Hapus pencarian"
                      onClick={() => setSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded text-neutral-400 hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:hover:text-neutral-200"
                    >
                      <IconX size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {filteredOptions.length > 0 && (
              <div className="mb-1 flex items-center justify-between px-2 py-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                <button
                  type="button"
                  onClick={handleSelectAllFiltered}
                  className="cursor-pointer rounded px-1 py-0.5 hover:text-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:hover:text-brand-400"
                >
                  Pilih semua
                </button>
                {values.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleClearAll()}
                    className="cursor-pointer rounded px-1 py-0.5 hover:text-accent-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-rose-500 dark:hover:text-accent-rose-400"
                  >
                    Kosongkan ({values.length})
                  </button>
                )}
              </div>
            )}

            <div
              id={`${inputId}-listbox`}
              role="listbox"
              aria-multiselectable="true"
              aria-labelledby={label ? `${inputId}-label` : undefined}
              className="max-h-60 space-y-0.5 overflow-y-auto overscroll-contain"
            >
              {filteredOptions.length > 0 ? (
                filteredOptions.map((opt, index) => renderOptionRow(opt, index, false))
              ) : (
                <div className="px-3 py-6 text-center text-xs text-neutral-400 dark:text-neutral-500">
                  {emptyMessage}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mobile Bottom Sheet Drawer (vaul) */}
      {mounted && !isDesktop && (
        <Drawer.Root
          nested={true}
          open={isOpen}
          onOpenChange={setIsOpen}
          repositionInputs={false}
        >
          <Drawer.Portal>
            <Drawer.Overlay className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-xs animate-fade-in" />
            <Drawer.Content
              style={
                keyboardInset > 0 && viewportHeight > 0
                  ? {
                      bottom: `${keyboardInset}px`,
                      height: `${Math.round(viewportHeight * 0.92)}px`,
                      maxHeight: `${Math.round(viewportHeight * 0.92)}px`,
                    }
                  : undefined
              }
              className={`fixed right-0 bottom-0 left-0 z-[131] flex flex-col rounded-t-3xl bg-white shadow-2xl outline-none dark:bg-neutral-950 ${
                showSearch ? 'h-[85dvh] max-h-[90dvh]' : 'max-h-[85dvh]'
              }`}
            >
              <div className="mx-auto mt-3 mb-1 h-1.5 w-12 shrink-0 rounded-full bg-neutral-300 dark:bg-neutral-700" />

              <div className="flex shrink-0 items-center justify-between border-b border-neutral-100 px-5 pt-3 pb-3 dark:border-neutral-800">
                <Drawer.Title className="text-base font-bold text-neutral-900 dark:text-white">
                  {label || placeholder || 'Pilih Opsi'}
                </Drawer.Title>
                <button
                  type="button"
                  aria-label="Tutup pilihan"
                  onClick={() => setIsOpen(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:h-8 sm:w-8 dark:hover:bg-neutral-800"
                >
                  <IconX className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              {showSearch && (
                <div className="shrink-0 border-b border-neutral-100 p-4 pb-2 dark:border-neutral-800">
                  <div className="relative">
                    <IconSearch
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
                      size={18}
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={searchPlaceholder}
                      aria-label={searchPlaceholder}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="search"
                      className="w-full rounded-xl bg-neutral-100 py-3 pl-10 pr-9 text-base font-medium text-neutral-900 outline-none focus:ring-2 focus:ring-brand-500 dark:bg-neutral-900 dark:text-neutral-100"
                    />
                    {search && (
                      <button
                        type="button"
                        aria-label="Hapus pencarian"
                        onClick={() => setSearch('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded text-neutral-400 hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                      >
                        <IconX size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div
                id={`${inputId}-listbox`}
                role="listbox"
                aria-multiselectable="true"
                aria-labelledby={label ? `${inputId}-label` : undefined}
                className="flex-1 space-y-1 overflow-y-auto overscroll-contain p-3 scroll-pb-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]"
              >
                {filteredOptions.length > 0 ? (
                  filteredOptions.map((opt, index) => renderOptionRow(opt, index, true))
                ) : (
                  <div className="px-4 py-12 text-center text-sm text-neutral-400 dark:text-neutral-500">
                    {emptyMessage}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-3 border-t border-neutral-100 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => handleClearAll()}
                  disabled={values.length === 0}
                  className="w-1/2 rounded-xl border border-neutral-200 px-4 py-2.5 text-sm font-semibold text-neutral-700 disabled:opacity-40 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Kosongkan
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="bg-brand-600 w-1/2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
                >
                  Selesai ({values.length})
                </button>
              </div>
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      )}

      {error && (
        <p
          id={`${inputId}-error`}
          role="alert"
          className="text-accent-rose-600 dark:text-accent-rose-400 animate-fade-in-up pl-1 text-xs"
        >
          {error}
        </p>
      )}

      {helperText && !error && (
        <p id={`${inputId}-helper`} className="pl-1 text-xs text-neutral-500 dark:text-neutral-400">
          {helperText}
        </p>
      )}
    </div>
  );
}

MultiSelectInput.displayName = 'MultiSelectInput';

export default MultiSelectInput;
