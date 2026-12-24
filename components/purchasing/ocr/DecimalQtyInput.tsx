'use client';

import React, { useState } from 'react';

interface DecimalQtyInputProps {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  enterKeyHint?: React.InputHTMLAttributes<HTMLInputElement>['enterKeyHint'];
}

/**
 * Controlled decimal quantity input that preserves an editable string draft
 * while focused so clearing the field does not snap to "0".
 */
export function DecimalQtyInput({
  id,
  value,
  onChange,
  disabled = false,
  className = '',
  ariaLabel,
  enterKeyHint,
}: DecimalQtyInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const displayValue = isFocused ? draft : String(value);

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      enterKeyHint={enterKeyHint}
      aria-label={ariaLabel}
      disabled={disabled}
      autoComplete="off"
      value={displayValue}
      onFocus={(e) => {
        setDraft(value > 0 ? String(value) : '');
        setIsFocused(true);
        e.target.select();
      }}
      onChange={(e) => {
        const clean = e.target.value.replace(',', '.');
        if (!/^\d*\.?\d*$/.test(clean)) return;
        setDraft(clean);
        if (clean === '' || clean === '.') {
          onChange(0);
          return;
        }
        const parsed = parseFloat(clean);
        if (!Number.isNaN(parsed)) {
          onChange(Math.max(0, parsed));
        }
      }}
      onBlur={() => {
        setIsFocused(false);
        setDraft('');
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}
