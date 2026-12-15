'use client';

import React from 'react';
import { IconBan, IconFilter } from '@tabler/icons-react';
import type { FilterMode } from '@/lib/utils/inventoryFilter';

export type { FilterMode };

export interface FilterModeToggleProps {
  value: FilterMode;
  onChange: (mode: FilterMode) => void;
  includeLabel?: string;
  excludeLabel?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
}

export function FilterModeToggle({
  value,
  onChange,
  includeLabel = 'Sertakan',
  excludeLabel = 'Kecualikan',
  ariaLabel = 'Mode filter',
  size = 'sm',
  disabled = false,
  className = '',
}: FilterModeToggleProps) {
  const paddingClass = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs';

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`inline-flex shrink-0 items-center rounded-xl border border-neutral-200/80 bg-neutral-100/90 p-0.5 dark:border-neutral-800 dark:bg-neutral-900 ${
        disabled ? 'pointer-events-none opacity-50' : ''
      } ${className}`}
    >
      <button
        type="button"
        role="radio"
        aria-checked={value === 'include'}
        disabled={disabled}
        onClick={() => onChange('include')}
        className={`inline-flex cursor-pointer items-center gap-1 rounded-[10px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${paddingClass} ${
          value === 'include'
            ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-800 dark:text-neutral-100'
            : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
        }`}
      >
        <IconFilter size={13} stroke={2} aria-hidden="true" />
        <span>{includeLabel}</span>
      </button>

      <button
        type="button"
        role="radio"
        aria-checked={value === 'exclude'}
        disabled={disabled}
        onClick={() => onChange('exclude')}
        className={`inline-flex cursor-pointer items-center gap-1 rounded-[10px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-rose-500 ${paddingClass} ${
          value === 'exclude'
            ? 'bg-accent-rose-600 text-white shadow-xs dark:bg-accent-rose-600'
            : 'text-neutral-500 hover:text-accent-rose-600 dark:text-neutral-400 dark:hover:text-accent-rose-400'
        }`}
      >
        <IconBan size={13} stroke={2} aria-hidden="true" />
        <span>{excludeLabel}</span>
      </button>
    </div>
  );
}

export default FilterModeToggle;
