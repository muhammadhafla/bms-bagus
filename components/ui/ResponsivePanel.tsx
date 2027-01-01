'use client';

import { useRef } from 'react';
import { Drawer } from 'vaul';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useBackButtonGuard } from '@/hooks/useBackButtonGuard';
import { getVaulTopLayerGuardProps } from './vaulOverlayGuards';

interface ResponsivePanelProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  footerClassName?: string;
  children: React.ReactNode;
  snapPoints?: (number | string)[];
  defaultSnap?: number | string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export function ResponsivePanel({
  isOpen,
  onClose,
  title,
  headerExtra,
  footer,
  footerClassName,
  children,
  snapPoints,
  defaultSnap,
  size = 'md',
}: ResponsivePanelProps) {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const direction = isDesktop ? 'right' : 'bottom';
  const { keyboardInset, viewportHeight } = useKeyboardInset(!isDesktop && isOpen);
  const contentRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useBackButtonGuard(isOpen, {
    onBack: () => {
      onClose();
      return 'close';
    },
  });

  return (
    <Drawer.Root
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      direction={direction}
      snapPoints={!isDesktop ? snapPoints : undefined}
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[100] bg-black/50" />

        <Drawer.Content
          ref={contentRef}
          tabIndex={-1}
          {...getVaulTopLayerGuardProps()}
          onOpenAutoFocus={(e) => {
            // Move focus off the opener synchronously before Radix's hideOthers sets aria-hidden on the page wrapper,
            // without auto-focusing child inputs (which would pop up the soft keyboard on mobile).
            e.preventDefault();
            previousFocusRef.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            contentRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(e) => {
            const prev = previousFocusRef.current;
            previousFocusRef.current = null;
            const active = document.activeElement;
            if (
              prev &&
              prev !== document.body &&
              prev.isConnected &&
              (!active || active === document.body || contentRef.current?.contains(active))
            ) {
              e.preventDefault();
              prev.focus({ preventScroll: true });
            }
          }}
          style={
            !isDesktop && keyboardInset > 0 && viewportHeight > 0
              ? {
                  bottom: `${keyboardInset}px`,
                  maxHeight: `${Math.round(viewportHeight * 0.92)}px`,
                }
              : undefined
          }
          className={`fixed z-[101] flex flex-col bg-white focus:outline-none dark:bg-neutral-950 ${
            isDesktop
              ? `top-0 right-0 h-full w-full ${
                  size === 'sm' ? 'max-w-sm' :
                  size === 'lg' ? 'max-w-lg' :
                  size === 'xl' ? 'max-w-2xl' :
                  'max-w-md'
                } shadow-xl`
              : 'right-0 bottom-0 left-0 max-h-[92svh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]'
          } `}
        >
          {/* Drag handle — hanya di mobile */}
          {!isDesktop && (
            <div className="flex shrink-0 justify-center pt-3 pb-1">
              <div className="h-1.5 w-12 rounded-full bg-neutral-300 dark:bg-neutral-700" />
            </div>
          )}

          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-neutral-200 px-4 py-2.5 sm:px-5 sm:py-3.5 dark:border-neutral-800">
            <div className="flex min-w-0 items-center gap-2">
              <Drawer.Title className="truncate text-base font-semibold text-neutral-900 sm:text-lg dark:text-white">
                {title}
              </Drawer.Title>
              {headerExtra}
            </div>
          </div>

          {/* Konten scrollable */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5">{children}</div>

          {footer && (
            <div
              className={`shrink-0 border-t border-neutral-200 bg-neutral-50/70 px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-5 dark:border-neutral-800 dark:bg-neutral-900/60 ${footerClassName || ''}`}
            >
              {footer}
            </div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
