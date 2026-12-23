'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { sanitizePercent } from '@/lib/utils/pembelian-discount';

interface PercentInputProps {
  value: number;
  onChange: (value: number) => void;
  onBlur?: () => void;
  onEnter?: () => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
}

/**
 * Decimal percentage input (0..100, up to 2 decimal places).
 * Supports both '.' and ',' while typing without cursor/decimal loss.
 */
export function PercentInput({
  value,
  onChange,
  onBlur,
  onEnter,
  placeholder = '0',
  className = '',
  autoFocus = false,
  disabled = false,
  id,
  ariaLabel = 'Persentase diskon',
}: PercentInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const formattedValue = value > 0 ? String(value) : '';
  const displayValue = isFocused ? draft : formattedValue;

  useEffect(() => {
    if (autoFocus && inputRef.current) {
      const t = setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 10);
      return () => clearTimeout(t);
    }
  }, [autoFocus]);

  const handleFocus = useCallback(
    (e: React.FocusEvent<HTMLInputElement>) => {
      setDraft(value > 0 ? String(value) : '');
      setIsFocused(true);
      e.target.select();
    },
    [value],
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const normalized = e.target.value.replace(',', '.');
      if (normalized === '') {
        setDraft('');
        onChange(0);
        return;
      }
      if (!/^\d{0,3}(\.\d{0,2})?$/.test(normalized)) {
        return;
      }
      const parsed = parseFloat(normalized);
      if (!Number.isNaN(parsed) && parsed > 100) {
        setDraft('100');
        onChange(100);
        return;
      }
      setDraft(normalized);
      if (!Number.isNaN(parsed)) {
        onChange(sanitizePercent(parsed));
      }
    },
    [onChange],
  );

  const handleBlur = useCallback(() => {
    setIsFocused(false);
    const cleaned = sanitizePercent(value);
    setDraft(cleaned > 0 ? String(cleaned) : '');
    onBlur?.();
  }, [value, onBlur]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        onEnter?.();
      }
    },
    [onEnter],
  );

  return (
    <div className="relative flex w-full items-center">
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={displayValue}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        className={`w-full rounded-lg border border-neutral-300 bg-white py-1.5 pr-6 pl-2.5 text-right text-base tabular-nums transition-colors focus:border-brand-500 focus:outline-none sm:text-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-white ${className}`}
      />
      <span className="pointer-events-none absolute right-2 text-xs font-bold text-neutral-400 dark:text-neutral-500">
        %
      </span>
    </div>
  );
}
