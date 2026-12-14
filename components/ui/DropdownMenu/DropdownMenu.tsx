'use client';

import React, { useState, useRef, useEffect, useId, useSyncExternalStore } from 'react';
import { IconChevronDown, IconCheck } from '@tabler/icons-react';
import '../overlays.css';

const emptySubscribe = () => () => {};

export interface DropdownMenuItem {
  label: string;
  value: string;
  icon?: React.ReactNode;
}

export interface DropdownMenuProps {
  trigger: React.ReactNode;
  items: DropdownMenuItem[];
  onSelect: (value: string) => void;
  value?: string;
  align?: 'left' | 'right';
  className?: string;
}

export function DropdownMenu({
  trigger,
  items,
  onSelect,
  value,
  align = 'left',
  className = '',
}: DropdownMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [fallbackCoords, setFallbackCoords] = useState<{ top: number; left: number } | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const rawId = useId();
  const popoverId = `${rawId}-menu`;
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

  const closeMenu = () => {
    if (supportsPopover && menuRef.current?.matches(':popover-open')) {
      menuRef.current.hidePopover();
    } else {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    const menu = menuRef.current;
    if (!supportsPopover || !menu) return;

    const handleToggle = (e: Event) => {
      const nextOpen = (e as ToggleEvent).newState === 'open';
      setIsOpen(nextOpen);
      if (!nextOpen) {
        const active = document.activeElement;
        if (active === document.body || menu.contains(active)) {
          triggerRef.current?.focus();
        }
      }
    };

    menu.addEventListener('toggle', handleToggle);
    return () => menu.removeEventListener('toggle', handleToggle);
  }, [supportsPopover]);

  useEffect(() => {
    if (!isOpen || !menuRef.current) return;
    const firstBtn = menuRef.current.querySelector<HTMLButtonElement>('button[role="menuitem"]');
    if (!firstBtn) return;
    const timeoutId = setTimeout(() => firstBtn.focus(), 50);
    return () => clearTimeout(timeoutId);
  }, [isOpen]);

  useEffect(() => {
    if (supportsPopover || !isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, supportsPopover]);

  // Fallback JS positioning only when Popover API is present without CSS Anchor Positioning (e.g. Firefox)
  useEffect(() => {
    if (!isOpen || supportsAnchor) return;

    const updatePosition = () => {
      const triggerEl = triggerRef.current;
      const menuEl = menuRef.current;
      if (!triggerEl || !menuEl) return;

      const tRect = triggerEl.getBoundingClientRect();
      const mRect = menuEl.getBoundingClientRect();
      if (tRect.width === 0 && tRect.height === 0) return;

      const gap = 4;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const menuW = mRect.width || 180;
      const menuH = mRect.height || 160;

      let top = tRect.bottom + gap;
      if (top + menuH > vh - 8 && tRect.top - menuH - gap >= 8) {
        top = tRect.top - menuH - gap;
      }

      let left = align === 'right' ? tRect.right - menuW : tRect.left;
      left = Math.max(8, Math.min(left, vw - menuW - 8));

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
  }, [isOpen, supportsAnchor, align]);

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
    <div ref={dropdownRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-controls={isOpen || supportsPopover ? popoverId : undefined}
        popoverTarget={supportsPopover ? popoverId : undefined}
        onClick={supportsPopover ? undefined : () => setIsOpen((prev) => !prev)}
        style={
          supportsPopover && supportsAnchor ? ({ anchorName } as React.CSSProperties) : undefined
        }
        className="focus-visible:ring-brand-500 inline-flex items-center gap-2 rounded-lg focus-visible:ring-2 focus-visible:outline-none"
      >
        {trigger}
        <IconChevronDown
          className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {(supportsPopover || isOpen) && (
        <div
          id={popoverId}
          ref={menuRef}
          role="menu"
          popover={supportsPopover ? 'auto' : undefined}
          data-align={align}
          style={
            {
              ...(supportsPopover && supportsAnchor ? { positionAnchor: anchorName } : {}),
              ...activeFallbackStyle,
            } as React.CSSProperties
          }
          className={
            supportsPopover
              ? 'mwg-popover mwg-anchored-popover min-w-[180px] rounded-xl border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-800 dark:bg-neutral-900'
              : `animate-fade-in-up absolute top-full z-50 mt-1 min-w-[180px] rounded-xl border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-800 dark:bg-neutral-900 ${align === 'right' ? 'right-0' : 'left-0'}`
          }
        >
          {items.map((item, index) => (
            <button
              key={index}
              type="button"
              role="menuitem"
              onClick={() => {
                onSelect(item.value);
                closeMenu();
                triggerRef.current?.focus();
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  (e.currentTarget.nextElementSibling as HTMLElement)?.focus();
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  (e.currentTarget.previousElementSibling as HTMLElement)?.focus();
                }
              }}
              className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm transition-colors hover:bg-neutral-100 focus:bg-neutral-100 focus:outline-none dark:hover:bg-neutral-800 dark:focus:bg-neutral-800 ${
                value === item.value
                  ? 'text-brand-600 dark:text-brand-400 font-medium'
                  : 'text-neutral-700 dark:text-neutral-300'
              }`}
            >
              <span className="flex items-center gap-2">
                {item.icon}
                {item.label}
              </span>
              {value === item.value && <IconCheck className="h-4 w-4" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default DropdownMenu;
