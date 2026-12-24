'use client';

import React from 'react';
import { IconChevronRight } from '@tabler/icons-react';

export const INTERACTIVE_ROW_CLASSES = [
  'group cursor-pointer transition-colors duration-150 motion-reduce:transition-none',
  'hover:bg-brand-50/60 dark:hover:bg-neutral-800/70',
  'focus-visible:bg-brand-50/65 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500',
  'has-[a:focus-visible]:bg-brand-50/65 dark:has-[a:focus-visible]:bg-neutral-800/70',
  'active:bg-brand-50/80 dark:active:bg-neutral-800',
  '[&>td:first-child]:transition-shadow [&>td:first-child]:duration-150 motion-reduce:[&>td:first-child]:transition-none',
  'hover:[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-brand-500)]',
  'focus-visible:[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-brand-500)]',
  'has-[a:focus-visible]:[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-brand-500)]',
].join(' ');

export const INTERACTIVE_LINK_ROW_CLASSES = [
  'group cursor-pointer transition-colors duration-150 motion-reduce:transition-none',
  'hover:bg-brand-50/60 dark:hover:bg-neutral-800/70',
  'has-[a:focus-visible]:bg-brand-50/65 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-brand-500 dark:has-[a:focus-visible]:bg-neutral-800/70',
  'active:bg-brand-50/80 dark:active:bg-neutral-800',
  '[&>td:first-child]:transition-shadow [&>td:first-child]:duration-150 motion-reduce:[&>td:first-child]:transition-none',
  'hover:[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-brand-500)]',
  'has-[a:focus-visible]:[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-brand-500)]',
].join(' ');

export const INTERACTIVE_LIST_ITEM_CLASSES = [
  'group cursor-pointer transition-[background-color,box-shadow] duration-150 motion-reduce:transition-none',
  'hover:bg-brand-50/60 hover:shadow-[inset_3px_0_0_var(--color-brand-500)]',
  'focus-visible:bg-brand-50/65 focus-visible:shadow-[inset_3px_0_0_var(--color-brand-500)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500',
  'active:bg-brand-50/80',
  'dark:hover:bg-neutral-800/70 dark:focus-visible:bg-neutral-800/70 dark:active:bg-neutral-800',
].join(' ');

export const INTERACTIVE_CARD_CLASSES = [
  'group cursor-pointer transition-all duration-200 motion-reduce:transition-none motion-reduce:transform-none',
  'hover:border-brand-300/80 hover:bg-brand-50/40 hover:shadow-md',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
  'active:scale-[0.985]',
  'dark:hover:border-brand-700/70 dark:hover:bg-neutral-800/80',
].join(' ');

export const STATIC_ROW_HOVER_CLASSES =
  'transition-colors duration-150 hover:bg-neutral-100/75 dark:hover:bg-neutral-800/40 motion-reduce:transition-none';

export const INTERACTIVE_TITLE_CLASSES =
  'transition-colors duration-150 group-hover:text-brand-600 group-focus-visible:text-brand-600 group-has-[a:focus-visible]:text-brand-600 dark:group-hover:text-brand-400 dark:group-focus-visible:text-brand-400 dark:group-has-[a:focus-visible]:text-brand-400 motion-reduce:transition-none';

export const INTERACTIVE_CHEVRON_CLASSES =
  'transition-all duration-200 group-hover:translate-x-1 group-hover:text-brand-600 group-focus-visible:translate-x-1 group-focus-visible:text-brand-600 group-has-[a:focus-visible]:translate-x-1 group-has-[a:focus-visible]:text-brand-600 dark:group-hover:text-brand-400 dark:group-focus-visible:text-brand-400 dark:group-has-[a:focus-visible]:text-brand-400 motion-reduce:transition-none motion-reduce:transform-none';

export function shouldIgnoreRowActivation(
  event: React.MouseEvent<HTMLElement> | React.KeyboardEvent<HTMLElement>,
): boolean {
  if (event.type === 'keydown') {
    return event.target !== event.currentTarget;
  }
  const target = event.target as HTMLElement | null;
  if (!target || typeof target.closest !== 'function') return false;
  const interactive = target.closest(
    'a, button, input, select, textarea, label, [role="menuitem"]',
  );
  return interactive !== null && interactive !== event.currentTarget;
}

export function getInteractiveRowKeyDown(onActivate: () => void) {
  return (event: React.KeyboardEvent<HTMLElement>) => {
    if (shouldIgnoreRowActivation(event)) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onActivate();
    }
  };
}

export interface RowChevronHintProps {
  label?: string;
  size?: number;
  showLabel?: boolean;
  className?: string;
}

export function RowChevronHint({
  label = 'Detail',
  size = 16,
  showLabel = true,
  className = '',
}: RowChevronHintProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 text-neutral-400 transition-colors duration-200 group-hover:text-brand-600 group-focus-visible:text-brand-600 group-has-[a:focus-visible]:text-brand-600 dark:text-neutral-500 dark:group-hover:text-brand-400 dark:group-focus-visible:text-brand-400 dark:group-has-[a:focus-visible]:text-brand-400 motion-reduce:transition-none ${className}`}
      aria-hidden="true"
    >
      {showLabel && (
        <span className="hidden text-xs font-semibold text-brand-600 opacity-0 transition-opacity duration-200 select-none sm:inline group-hover:opacity-100 group-focus-visible:opacity-100 group-has-[a:focus-visible]:opacity-100 dark:text-brand-400 motion-reduce:transition-none">
          {label}
        </span>
      )}
      <IconChevronRight
        size={size}
        className="transition-transform duration-200 group-hover:translate-x-1 group-focus-visible:translate-x-1 group-has-[a:focus-visible]:translate-x-1 motion-reduce:transition-none motion-reduce:transform-none"
        aria-hidden="true"
      />
    </span>
  );
}
