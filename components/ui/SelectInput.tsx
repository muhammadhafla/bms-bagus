'use client';

import React, {
  forwardRef,
  useId,
  useState,
  useRef,
  useEffect,
  useMemo,
  useCallback,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';

const emptySubscribe = () => () => {};
import {
  IconChevronDown,
  IconCheck,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { Drawer } from 'vaul';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useBackButtonGuard } from '@/hooks/useBackButtonGuard';

export interface SelectOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
  sublabel?: string;
  badge?: string;
  disabled?: boolean;
}

type InputSize = 'sm' | 'md' | 'lg';

export interface SelectInputProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  label?: string;
  error?: string;
  helperText?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  inputSize?: InputSize;
  searchable?: boolean;
  clearable?: boolean;
  name?: string;
  id?: string;
  triggerId?: string;
  ariaLabel?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  usePortal?: boolean;
  onFocus?: React.FocusEventHandler<HTMLButtonElement>;
  onTriggerKeyDown?: (e: React.KeyboardEvent<HTMLButtonElement>, isOpen: boolean) => void;
}

export const SelectInput = forwardRef<HTMLInputElement, SelectInputProps>(
  (
    {
      value,
      onChange,
      options = [],
      label,
      error,
      helperText,
      placeholder = 'Pilih...',
      searchPlaceholder = 'Cari...',
      emptyMessage = 'Tidak ada opsi yang sesuai',
      searchable,
      clearable,
      inputSize = 'md',
      name,
      id,
      triggerId,
      ariaLabel,
      required,
      disabled,
      className = '',
      triggerClassName = '',
      usePortal = false,
      onFocus,
      onTriggerKeyDown,
    },
    ref,
  ) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const isDesktop = useMediaQuery('(min-width: 640px)');
    const mounted = useSyncExternalStore(
      emptySubscribe,
      () => true,
      () => false,
    );
    const [isOpen, setIsOpen] = useState(false);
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
    const popoverRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const [portalCoords, setPortalCoords] = useState<{
      top: number;
      left: number;
      width: number;
      openUp: boolean;
    } | null>(null);

    // Filter out duplicates and separate empty/reset option
    const { emptyOption, cleanOptions } = useMemo<{
      emptyOption: SelectOption | null;
      cleanOptions: SelectOption[];
    }>(() => {
      let emptyOpt: SelectOption | null = null;
      const seen = new Set<string>();
      const nonEmpties: SelectOption[] = [];

      options.forEach((opt) => {
        if (opt.value === '') {
          if (!emptyOpt) {
            emptyOpt = opt;
          }
        } else if (!seen.has(opt.value)) {
          seen.add(opt.value);
          nonEmpties.push(opt);
        }
      });

      return { emptyOption: emptyOpt, cleanOptions: nonEmpties };
    }, [options]);

    const computePortalCoords = useCallback(() => {
      if (!usePortal || typeof window === 'undefined') return null;
      const triggerEl = triggerRef.current;
      if (!triggerEl) return null;
      const rect = triggerEl.getBoundingClientRect();
      const estimatedHeight = 260;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
      return {
        top: openUp ? rect.top - 6 : rect.bottom + 6,
        left: rect.left,
        width: Math.max(rect.width, 220),
        openUp,
      };
    }, [usePortal]);

    const openDropdown = useCallback(() => {
      setSearch('');
      const selectedIdx = value
        ? cleanOptions.findIndex((opt) => String(opt.value) === String(value))
        : -1;
      setHighlightedIndex(selectedIdx);
      setPortalCoords(computePortalCoords());
      setIsOpen(true);
    }, [cleanOptions, value, computePortalCoords]);

    // Active selected option
    const selectedOption = useMemo(() => {
      if (!value) return null;
      return cleanOptions.find((opt) => String(opt.value) === String(value)) || null;
    }, [cleanOptions, value]);

    // Auto determine if search bar should appear (if > 5 non-empty items or prop explicitly set)
    const showSearch = searchable !== undefined ? searchable : cleanOptions.length > 5;

    // Filter options by search query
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

    // Close on click outside (Desktop)
    useEffect(() => {
      if (!isOpen || !isDesktop) return;

      const handleClickOutside = (event: MouseEvent) => {
        const target = event.target as Node;
        if (
          containerRef.current &&
          !containerRef.current.contains(target) &&
          (!popoverRef.current || !popoverRef.current.contains(target))
        ) {
          setIsOpen(false);
        }
      };

      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isOpen, isDesktop]);

    // Update fixed portal coordinates on scroll/resize while open on desktop
    useEffect(() => {
      if (!isOpen || !isDesktop || !usePortal) return;

      const updateCoords = () => {
        setPortalCoords(computePortalCoords());
      };

      window.addEventListener('scroll', updateCoords, true);
      window.addEventListener('resize', updateCoords);
      return () => {
        window.removeEventListener('scroll', updateCoords, true);
        window.removeEventListener('resize', updateCoords);
      };
    }, [isOpen, isDesktop, usePortal, computePortalCoords]);

    // Focus search input when desktop dropdown opens and keep popover visible in scrollable containers
    useEffect(() => {
      if (!isOpen || !isDesktop) return;
      const timeoutId = setTimeout(() => {
        if (showSearch) {
          searchInputRef.current?.focus();
        }
        popoverRef.current?.scrollIntoView?.({ block: 'nearest' });
      }, 50);
      return () => clearTimeout(timeoutId);
    }, [isOpen, isDesktop, showSearch]);

    // Keep keyboard-highlighted option scrolled into view on desktop
    useEffect(() => {
      if (!isOpen || !isDesktop || highlightedIndex < 0) return;
      const optionEl = document.getElementById(`${inputId}-option-${highlightedIndex}`);
      optionEl?.scrollIntoView?.({ block: 'nearest' });
    }, [isOpen, isDesktop, highlightedIndex, inputId]);

    // Handle selection
    const handleSelect = useCallback(
      (val: string) => {
        onChange(val);
        setIsOpen(false);
        triggerRef.current?.focus();
      },
      [onChange],
    );

    // Handle clear
    const handleClear = useCallback(
      (e: React.MouseEvent) => {
        e.stopPropagation();
        onChange('');
        triggerRef.current?.focus();
      },
      [onChange],
    );

    const handleMenuKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.nativeEvent?.stopPropagation?.();
        e.nativeEvent?.stopImmediatePropagation?.();
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (filteredOptions.length === 0) return;
        setHighlightedIndex((prev) =>
          prev < filteredOptions.length - 1 ? prev + 1 : 0,
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        if (filteredOptions.length === 0) return;
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredOptions.length - 1,
        );
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
          const item = filteredOptions[highlightedIndex];
          if (!item.disabled) {
            handleSelect(item.value);
          }
        }
      } else if (e.key === 'Tab') {
        setIsOpen(false);
      }
    };

    // Keyboard navigation for desktop
    const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (disabled) return;

      if (isOpen && isDesktop) {
        if (['Escape', 'ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) {
          handleMenuKeyDown(e);
          return;
        }
        if (e.key === 'Tab') {
          setIsOpen(false);
        }
      }

      if (onTriggerKeyDown) {
        onTriggerKeyDown(e, isOpen);
        if (e.defaultPrevented) return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDropdown();
      }
    };

    // Determine if clear button is allowed (only when explicitly set to true)
    const isClearable = Boolean(clearable) && !!value && !disabled;
    const isCompact = inputSize === 'sm';

    // Has display content
    const hasValue = !!value && !!selectedOption;
    const showFloatingLabel = !!label;

    return (
      <div
        ref={containerRef}
        data-select-open={isOpen ? 'true' : undefined}
        className={`w-full space-y-1.5 ${className}`}
      >
        {/* Hidden input for form submission compatibility */}
        <input
          ref={ref}
          type="hidden"
          name={name}
          id={inputId}
          value={value || ''}
          required={required}
          disabled={disabled}
        />

        <div className="group relative w-full">
          {/* Main Trigger Button */}
          <button
            id={triggerId}
            ref={triggerRef}
            type="button"
            disabled={disabled}
            onClick={() => {
              if (disabled) return;
              if (isOpen) setIsOpen(false);
              else openDropdown();
            }}
            onFocus={onFocus}
            onKeyDown={handleTriggerKeyDown}
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            aria-controls={isOpen ? `${inputId}-listbox` : undefined}
            aria-label={!label ? ariaLabel : undefined}
            aria-labelledby={label ? `${inputId}-label` : undefined}
            aria-invalid={!!error}
            aria-activedescendant={
              !showSearch &&
              isOpen &&
              isDesktop &&
              highlightedIndex >= 0 &&
              highlightedIndex < filteredOptions.length
                ? `${inputId}-option-${highlightedIndex}`
                : undefined
            }
            aria-describedby={
              error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined
            }
            className={`relative flex w-full items-center justify-between rounded-xl border text-left transition-all outline-none ${
              label
                ? isCompact
                  ? 'pt-3.5 pb-1 min-h-[40px]'
                  : 'pt-6 pb-2 min-h-[56px]'
                : isCompact
                ? 'py-1.5 min-h-[38px]'
                : 'py-3 min-h-[46px]'
            } ${isCompact ? (isClearable ? 'pl-3 pr-14' : 'pl-3 pr-8') : isClearable ? 'pl-4 pr-16' : 'pl-4 pr-10'} cursor-pointer ${
              error
                ? 'border-accent-rose-400 focus:border-accent-rose-500 bg-accent-rose-50/30 shadow-[0_0_0_1px_rgba(244,63,94,0.1)]'
                : isOpen
                ? 'border-brand-500 bg-white shadow-[0_0_0_4px_rgba(99,102,241,0.1)] dark:border-brand-400 dark:bg-neutral-950'
                : 'border-neutral-200 bg-neutral-50 hover:border-neutral-300 hover:bg-neutral-100/50 focus:border-brand-500 focus:bg-white focus:shadow-[0_0_0_4px_rgba(99,102,241,0.1)] dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700 dark:hover:bg-neutral-800/60 dark:focus:border-brand-400 dark:focus:bg-neutral-950'
            } text-neutral-900 dark:text-neutral-100 ${
              disabled ? 'cursor-not-allowed opacity-50' : ''
            } ${triggerClassName}`}
          >
            {/* Selected Value Text & Optional Icon/Badge */}
            <div className="flex flex-1 items-center gap-2 overflow-hidden pr-2">
              {hasValue ? (
                <>
                  {selectedOption?.icon && (
                    <span className="shrink-0 text-neutral-500 dark:text-neutral-400">
                      {selectedOption.icon}
                    </span>
                  )}
                  <span
                    className={`truncate ${
                      isCompact ? 'text-xs sm:text-sm font-semibold' : 'text-sm sm:text-base font-medium'
                    } text-neutral-900 dark:text-neutral-100`}
                  >
                    {selectedOption?.label}
                  </span>
                  {selectedOption?.badge && (
                    <span className="shrink-0 rounded-md bg-neutral-200/80 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                      {selectedOption.badge}
                    </span>
                  )}
                </>
              ) : (
                <span
                  className={`truncate ${isCompact ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'} ${
                    showFloatingLabel && !isOpen
                      ? 'opacity-0'
                      : 'text-neutral-400 dark:text-neutral-500'
                  }`}
                >
                  {placeholder}
                </span>
              )}
            </div>

            {/* Chevron Indicator inside trigger */}
            <IconChevronDown
              aria-hidden="true"
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${
                isCompact ? 'right-3 h-4 w-4' : 'right-4 h-5 w-5'
              } text-neutral-400 transition-transform duration-200 ${
                isOpen ? 'rotate-180 text-brand-500 dark:text-brand-400' : ''
              }`}
            />
          </button>

          {/* Sibling Clear Button (avoids nested interactive element inside trigger button) */}
          {isClearable && (
            <button
              type="button"
              onClick={handleClear}
              className={`absolute ${
                isCompact ? 'right-8' : 'right-10'
              } top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-200`}
              title="Kosongkan pilihan"
              aria-label="Kosongkan pilihan"
            >
              <IconX className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          {/* Floating / Static Label */}
          {label && (
            <label
              id={`${inputId}-label`}
              onClick={() => triggerRef.current?.focus()}
              className={`pointer-events-none absolute ${
                isCompact
                  ? isClearable
                    ? 'left-3 max-w-[calc(100%-4.5rem)]'
                    : 'left-3 max-w-[calc(100%-3rem)]'
                  : isClearable
                  ? 'left-4 max-w-[calc(100%-5.25rem)]'
                  : 'left-4 max-w-[calc(100%-4rem)]'
              } truncate transition-all tracking-wide uppercase ${
                hasValue || isOpen
                  ? isCompact
                    ? 'top-1 -translate-y-0 text-[9px] font-bold'
                    : 'top-2 -translate-y-0 text-[11px] font-semibold'
                  : isCompact
                  ? 'top-1/2 -translate-y-1/2 text-xs font-normal'
                  : 'top-1/2 -translate-y-1/2 text-sm sm:text-base font-normal'
              } ${
                error
                  ? 'text-accent-rose-500'
                  : isOpen
                  ? 'text-brand-500 dark:text-brand-400'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              {label}
              {required && <span className="text-accent-rose-500 ml-1">*</span>}
            </label>
          )}

          {/* Desktop Floating Popover */}
          {isOpen && isDesktop && (
            <SelectDesktopPopover
              popoverRef={popoverRef}
              searchInputRef={searchInputRef}
              listRef={listRef}
              inputId={inputId}
              label={label}
              value={value}
              required={required}
              usePortal={usePortal}
              portalCoords={portalCoords}
              showSearch={showSearch}
              search={search}
              searchPlaceholder={searchPlaceholder}
              highlightedIndex={highlightedIndex}
              cleanOptions={cleanOptions}
              filteredOptions={filteredOptions}
              emptyOption={emptyOption}
              emptyMessage={emptyMessage}
              onMenuKeyDown={handleMenuKeyDown}
              onSearchChange={setSearch}
              onHighlightChange={setHighlightedIndex}
              onSelect={handleSelect}
            />
          )}
        </div>

        {/* Mobile Bottom Sheet Drawer (vaul) */}
        {mounted && !isDesktop && (
          <SelectMobileDrawer
            inputId={inputId}
            label={label}
            placeholder={placeholder}
            value={value}
            required={required}
            isOpen={isOpen}
            showSearch={showSearch}
            search={search}
            searchPlaceholder={searchPlaceholder}
            keyboardInset={keyboardInset}
            viewportHeight={viewportHeight}
            emptyOption={emptyOption}
            filteredOptions={filteredOptions}
            emptyMessage={emptyMessage}
            onOpenChange={setIsOpen}
            onSearchChange={setSearch}
            onSelect={handleSelect}
          />
        )}

        {/* Error message */}
        {error && (
          <p
            id={`${inputId}-error`}
            role="alert"
            className="text-accent-rose-600 dark:text-accent-rose-400 animate-fade-in-up pl-1 text-xs"
          >
            {error}
          </p>
        )}

        {/* Helper text */}
        {helperText && !error && (
          <p
            id={`${inputId}-helper`}
            className="pl-1 text-xs text-neutral-500 dark:text-neutral-400"
          >
            {helperText}
          </p>
        )}
      </div>
    );
  },
);

interface SelectDesktopPopoverProps {
  popoverRef: React.RefObject<HTMLDivElement | null>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  listRef: React.RefObject<HTMLDivElement | null>;
  inputId: string;
  label?: string;
  value?: string | number;
  required?: boolean;
  usePortal: boolean;
  portalCoords: { top: number; left: number; width: number; openUp: boolean } | null;
  showSearch: boolean;
  search: string;
  searchPlaceholder: string;
  highlightedIndex: number;
  cleanOptions: SelectOption[];
  filteredOptions: SelectOption[];
  emptyOption: SelectOption | null;
  emptyMessage: string;
  onMenuKeyDown: (e: React.KeyboardEvent) => void;
  onSearchChange: (next: string) => void;
  onHighlightChange: (idx: number) => void;
  onSelect: (val: string) => void;
}

function SelectDesktopPopover({
  popoverRef,
  searchInputRef,
  listRef,
  inputId,
  label,
  value,
  required,
  usePortal,
  portalCoords,
  showSearch,
  search,
  searchPlaceholder,
  highlightedIndex,
  cleanOptions,
  filteredOptions,
  emptyOption,
  emptyMessage,
  onMenuKeyDown,
  onSearchChange,
  onHighlightChange,
  onSelect,
}: SelectDesktopPopoverProps) {
  const findSelectedIndex = () =>
    value ? cleanOptions.findIndex((opt) => String(opt.value) === String(value)) : -1;

  const popoverContent = (
    <div
      ref={popoverRef}
      onKeyDown={onMenuKeyDown}
      style={
        usePortal && portalCoords
          ? {
              position: 'fixed',
              top: portalCoords.top,
              left: portalCoords.left,
              width: portalCoords.width,
              transform: portalCoords.openUp ? 'translateY(-100%)' : undefined,
            }
          : undefined
      }
      className={
        usePortal
          ? 'animate-fade-in-up z-[140] min-w-[220px] rounded-2xl border border-neutral-200/90 bg-white/95 p-1.5 shadow-2xl backdrop-blur-md dark:border-neutral-800/90 dark:bg-neutral-900/95'
          : 'animate-fade-in-up absolute left-0 top-full z-[120] mt-1.5 w-full min-w-[220px] rounded-2xl border border-neutral-200/90 bg-white/95 p-1.5 shadow-2xl backdrop-blur-md dark:border-neutral-800/90 dark:bg-neutral-900/95'
      }
    >
      {showSearch && (
        <div className="p-1 pb-1.5 border-b border-neutral-100 dark:border-neutral-800/80 mb-1">
          <div className="relative flex items-center">
            <IconSearch
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
              size={16}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => {
                const nextSearch = e.target.value;
                onSearchChange(nextSearch);
                onHighlightChange(nextSearch.trim() ? 0 : findSelectedIndex());
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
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
                onClick={() => {
                  onSearchChange('');
                  onHighlightChange(findSelectedIndex());
                  searchInputRef.current?.focus();
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded dark:hover:text-neutral-200"
              >
                <IconX size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      <div
        id={`${inputId}-listbox`}
        ref={listRef}
        role="listbox"
        aria-labelledby={label ? `${inputId}-label` : undefined}
        className="max-h-60 overflow-y-auto space-y-0.5 overscroll-contain"
      >
        {(!required || emptyOption) && !search && (
          <button
            id={`${inputId}-option-empty`}
            type="button"
            role="option"
            aria-selected={!value}
            onClick={() => onSelect('')}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs sm:text-sm transition-colors ${
              !value
                ? 'bg-neutral-100 font-semibold text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100'
                : 'text-neutral-500 hover:bg-neutral-100/70 hover:text-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800/50 dark:hover:text-neutral-200'
            }`}
          >
            <span className="truncate italic">
              {emptyOption?.label || `Tanpa ${label || 'Pilihan'}`}
            </span>
            {!value && <IconCheck className="h-4 w-4 text-brand-600 dark:text-brand-400" />}
          </button>
        )}

        {filteredOptions.length > 0 ? (
          filteredOptions.map((opt, index) => {
            const isSelected = String(value) === String(opt.value);
            const isHighlighted = highlightedIndex === index;

            return (
              <button
                key={opt.value}
                id={`${inputId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={opt.disabled}
                onClick={() => onSelect(opt.value)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs sm:text-sm transition-all ${
                  opt.disabled
                    ? 'cursor-not-allowed opacity-40'
                    : isSelected
                    ? 'bg-brand-50 font-semibold text-brand-700 dark:bg-brand-950/50 dark:text-brand-300'
                    : isHighlighted
                    ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100'
                    : 'text-neutral-700 hover:bg-neutral-100/80 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800/70 dark:hover:text-neutral-100'
                }`}
              >
                <div className="flex flex-1 items-center gap-2.5 overflow-hidden">
                  {opt.icon && (
                    <span className="shrink-0 text-neutral-400 dark:text-neutral-500">
                      {opt.icon}
                    </span>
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

                <div className="flex items-center gap-2 shrink-0 ml-2">
                  {opt.badge && (
                    <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                      {opt.badge}
                    </span>
                  )}
                  {isSelected && (
                    <IconCheck className="h-4 w-4 text-brand-600 dark:text-brand-400" />
                  )}
                </div>
              </button>
            );
          })
        ) : (
          <div className="py-6 px-3 text-center text-xs text-neutral-400 dark:text-neutral-500">
            {emptyMessage}
          </div>
        )}
      </div>
    </div>
  );

  if (usePortal && typeof document !== 'undefined') {
    return createPortal(popoverContent, document.body);
  }
  return popoverContent;
}

SelectInput.displayName = 'SelectInput';

interface SelectMobileDrawerProps {
  inputId: string;
  label?: string;
  placeholder?: string;
  value?: string | number;
  required?: boolean;
  isOpen: boolean;
  showSearch: boolean;
  search: string;
  searchPlaceholder: string;
  keyboardInset: number;
  viewportHeight: number;
  emptyOption: SelectOption | null;
  filteredOptions: SelectOption[];
  emptyMessage: string;
  onOpenChange: (open: boolean) => void;
  onSearchChange: (next: string) => void;
  onSelect: (val: string) => void;
}

function SelectMobileDrawer({
  inputId,
  label,
  placeholder,
  value,
  required,
  isOpen,
  showSearch,
  search,
  searchPlaceholder,
  keyboardInset,
  viewportHeight,
  emptyOption,
  filteredOptions,
  emptyMessage,
  onOpenChange,
  onSearchChange,
  onSelect,
}: SelectMobileDrawerProps) {
  return (
    <Drawer.Root nested={true} open={isOpen} onOpenChange={onOpenChange} repositionInputs={false}>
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
          className={`fixed right-0 bottom-0 left-0 z-[131] flex flex-col rounded-t-3xl bg-white outline-none dark:bg-neutral-950 shadow-2xl ${
            showSearch ? 'h-[85dvh] max-h-[90dvh]' : 'max-h-[85dvh]'
          }`}
        >
          <div className="mx-auto mt-3 mb-1 h-1.5 w-12 shrink-0 rounded-full bg-neutral-300 dark:bg-neutral-700" />
          <div className="flex shrink-0 items-center justify-between px-5 pt-3 pb-3 border-b border-neutral-100 dark:border-neutral-800">
            <Drawer.Title className="text-base font-bold text-neutral-900 dark:text-white">
              {label || placeholder || 'Pilih Opsi'}
            </Drawer.Title>
            <button
              type="button"
              aria-label="Tutup pilihan"
              onClick={() => onOpenChange(false)}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:h-8 sm:w-8 dark:hover:bg-neutral-800"
            >
              <IconX className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {showSearch && (
            <div className="shrink-0 p-4 pb-2 border-b border-neutral-100 dark:border-neutral-800">
              <div className="relative">
                <IconSearch
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
                  size={18}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => onSearchChange(e.target.value)}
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
                    onClick={() => onSearchChange('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded"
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
            aria-labelledby={label ? `${inputId}-label` : undefined}
            className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-1 scroll-pb-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]"
          >
            {(!required || emptyOption) && !search && (
              <button
                type="button"
                role="option"
                aria-selected={!value}
                onClick={() => onSelect('')}
                className={`flex w-full items-center justify-between rounded-2xl px-4 py-3.5 text-left text-sm transition-colors ${
                  !value
                    ? 'bg-neutral-100 font-semibold text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100'
                    : 'text-neutral-500 hover:bg-neutral-50 dark:text-neutral-400 dark:hover:bg-neutral-900'
                }`}
              >
                <span className="truncate italic">
                  {emptyOption?.label || `Tanpa ${label || 'Pilihan'}`}
                </span>
                {!value && <IconCheck className="h-5 w-5 text-brand-600 dark:text-brand-400" />}
              </button>
            )}

            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt) => {
                const isSelected = String(value) === String(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onClick={() => onSelect(opt.value)}
                    className={`flex w-full items-center justify-between rounded-2xl px-4 py-3.5 text-left text-sm transition-colors ${
                      opt.disabled
                        ? 'cursor-not-allowed opacity-40'
                        : isSelected
                        ? 'bg-brand-50 font-semibold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
                        : 'text-neutral-800 hover:bg-neutral-100/70 active:bg-neutral-200 dark:text-neutral-200 dark:hover:bg-neutral-900 dark:active:bg-neutral-800'
                    }`}
                  >
                    <div className="flex flex-1 items-center gap-3 overflow-hidden">
                      {opt.icon && (
                        <span className="shrink-0 text-neutral-500 dark:text-neutral-400">
                          {opt.icon}
                        </span>
                      )}
                      <div className="flex flex-col overflow-hidden">
                        <span className="truncate text-base">{opt.label}</span>
                        {opt.sublabel && (
                          <span className="truncate text-xs text-neutral-400 dark:text-neutral-500">
                            {opt.sublabel}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 ml-3">
                      {opt.badge && (
                        <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                          {opt.badge}
                        </span>
                      )}
                      {isSelected && (
                        <IconCheck className="h-5 w-5 text-brand-600 dark:text-brand-400" />
                      )}
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="py-12 px-4 text-center text-sm text-neutral-400 dark:text-neutral-500">
                {emptyMessage}
              </div>
            )}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

export default SelectInput;
