'use client';

import React, { useState } from 'react';

export interface QtyDraftInputProps {
  value: number;
  onChange: (nextQty: number) => void;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
}

/**
 * Input angka qty yang memungkinkan pengguna mengosongkan kolom saat mengetik ulang
 * (mis. menghapus "1" lalu mengetik "12") tanpa langsung snap kembali ke "1".
 */
export function QtyDraftInput({
  value,
  onChange,
  ariaLabel,
  className = '',
  disabled = false,
}: QtyDraftInputProps) {
  const [draft, setDraft] = useState<string>('');
  const [isFocused, setIsFocused] = useState(false);

  const commitValue = (raw: string) => {
    const normalized = raw.replace(',', '.').trim();
    const parsed = Number(normalized);
    if (!normalized || Number.isNaN(parsed) || parsed < 1) {
      onChange(1);
      return;
    }
    onChange(parsed);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      disabled={disabled}
      value={isFocused ? draft : String(value)}
      onFocus={(e) => {
        setDraft(String(value));
        setIsFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const next = e.target.value;
        if (!/^[0-9.,]*$/.test(next)) return;
        setDraft(next);
        const parsed = Number(next.replace(',', '.'));
        if (next.trim() !== '' && !Number.isNaN(parsed) && parsed >= 1) {
          onChange(parsed);
        }
      }}
      onBlur={() => {
        setIsFocused(false);
        commitValue(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={`w-16 rounded-lg border border-neutral-200 bg-white px-2 py-1 text-right text-sm font-semibold tabular-nums text-neutral-900 transition-colors focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white ${className}`}
    />
  );
}
