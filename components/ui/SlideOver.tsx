'use client';

import { useEffect, useCallback, useId, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { IconX } from '@tabler/icons-react';
import { useFocusTrap } from '@/lib/hooks/useFocusTrap';
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock';
import { useBackButtonGuard } from '@/hooks/useBackButtonGuard';

const emptySubscribe = () => () => {};

interface SlideOverProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  hideOnPrint?: boolean;
}

export function SlideOver({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  hideOnPrint = false,
}: SlideOverProps) {
  const titleId = useId();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const handleEscape = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    },
    [onClose],
  );

  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, handleEscape]);

  useBodyScrollLock(isOpen);

  useBackButtonGuard(isOpen, {
    onBack: () => {
      onClose();
      return 'close';
    },
  });

  const focusTrapRef = useFocusTrap(isOpen && mounted);

  if (!isOpen || !mounted) return null;

  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-2xl',
  };

  return createPortal(
    <div className={`fixed inset-0 z-[100] flex justify-end${hideOnPrint ? ' print:hidden' : ''}`}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div
        ref={focusTrapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative w-full ${sizeClasses[size]} animate-slide-in flex h-[100dvh] flex-col bg-white shadow-xl focus:outline-none dark:bg-neutral-950`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-neutral-200 px-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 sm:px-5 sm:pt-[max(0.875rem,env(safe-area-inset-top))] sm:pb-3.5 dark:border-neutral-800">
          <h2 id={titleId} className="mr-2 truncate text-base font-semibold text-neutral-900 sm:text-lg dark:text-white">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel"
            className="-mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:h-9 sm:w-9 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          >
            <IconX className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          </button>
        </div>
        <div
          className={`flex-1 overflow-y-auto p-4 sm:p-5${
            footer ? '' : ' pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-[calc(1.25rem+env(safe-area-inset-bottom))]'
          }`}
        >
          {children}
        </div>
        {footer && (
          <div className="shrink-0 border-t border-neutral-200 bg-white/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm sm:px-5 sm:py-3.5 dark:border-neutral-800 dark:bg-neutral-950/95">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
