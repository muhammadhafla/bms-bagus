'use client';

import { useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Drawer } from 'vaul';
import { IconX } from '@tabler/icons-react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useBackButtonGuard } from '@/hooks/useBackButtonGuard';
import './overlays.css';

const emptySubscribe = () => () => {};
const TOP_LAYER_DIALOG_SELECTOR = 'dialog.mwg-dialog';

function isTopLayerDialogActive(
  event?: Event | { target: EventTarget | null; detail?: { originalEvent?: Event } },
): boolean {
  if (typeof document === 'undefined') return false;
  const rawTarget =
    event && 'detail' in event && event.detail?.originalEvent
      ? event.detail.originalEvent.target
      : event?.target;
  if (rawTarget instanceof Element && rawTarget.closest(TOP_LAYER_DIALOG_SELECTOR)) {
    return true;
  }
  return Boolean(document.querySelector(`${TOP_LAYER_DIALOG_SELECTOR}[open]`));
}

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  footerClassName?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl';
  isBottomSheetOnMobile?: boolean;
  isFullScreenOnMobile?: boolean;
  nested?: boolean;
  repositionInputs?: boolean;
  showCloseButton?: boolean;
  preventClose?: boolean;
}

export function Modal({
  isOpen,
  onClose,
  title,
  headerExtra,
  footer,
  footerClassName,
  children,
  size = 'md',
  isBottomSheetOnMobile = false,
  isFullScreenOnMobile = false,
  nested = false,
  repositionInputs = false,
  showCloseButton = true,
  preventClose = false,
}: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  const preventCloseRef = useRef(preventClose);
  const closingFromPropRef = useRef(false);

  const isDesktop = useMediaQuery('(min-width: 640px)');
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const useVaulDrawer = mounted && isBottomSheetOnMobile && !isDesktop;
  const { keyboardInset, viewportHeight } = useKeyboardInset(useVaulDrawer && isOpen);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    preventCloseRef.current = preventClose;
  }, [preventClose]);

  useBackButtonGuard(isOpen, {
    onBack: () => {
      onCloseRef.current();
      return 'close';
    },
  });

  useEffect(() => {
    if (useVaulDrawer) return;
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;

    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else {
      dialog.setAttribute('open', '');
    }

    const handleClose = () => {
      if (closingFromPropRef.current) {
        closingFromPropRef.current = false;
        return;
      }
      if (preventCloseRef.current) return;
      onCloseRef.current();
    };

    const handleCancel = (e: Event) => {
      if (preventCloseRef.current) {
        e.preventDefault();
      }
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);

    let cleanupPointerFallback: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) return false;
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      const isInsidePopover = (e: PointerEvent) => {
        const target = e.target as Element | null;
        return Boolean(target?.closest?.('[popover], [data-date-input-popover="true"]'));
      };
      const handlePointerDown = (e: PointerEvent) => {
        if (preventCloseRef.current) {
          pressedOutside = false;
          return;
        }
        pressedOutside = !isInsidePopover(e) && isOutside(e);
      };
      const handlePointerUp = (e: PointerEvent) => {
        if (preventCloseRef.current) {
          pressedOutside = false;
          return;
        }
        if (pressedOutside && !isInsidePopover(e) && isOutside(e)) {
          if (typeof dialog.close === 'function' && dialog.open) {
            dialog.close();
          } else {
            onCloseRef.current();
          }
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
      cleanupPointerFallback = () => {
        dialog.removeEventListener('pointerdown', handlePointerDown);
        dialog.removeEventListener('pointerup', handlePointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
      cleanupPointerFallback?.();
    };
  }, [isOpen, useVaulDrawer]);

  useLayoutEffect(() => {
    if (useVaulDrawer) return;
    const dialog = dialogRef.current;
    return () => {
      if (dialog && dialog.open) {
        closingFromPropRef.current = true;
        if (typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
    };
  }, [isOpen, useVaulDrawer]);

  if (!isOpen) return null;

  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-2xl',
    '2xl': 'max-w-3xl',
    '3xl': 'max-w-4xl',
    '4xl': 'max-w-5xl',
  };

  const smSizeClasses = {
    sm: 'sm:max-w-sm',
    md: 'sm:max-w-md',
    lg: 'sm:max-w-lg',
    xl: 'sm:max-w-2xl',
    '2xl': 'sm:max-w-3xl',
    '3xl': 'sm:max-w-4xl',
    '4xl': 'sm:max-w-5xl',
  };

  if (useVaulDrawer) {
    return (
      <Drawer.Root
        nested={nested}
        open={isOpen}
        dismissible={!preventClose}
        onOpenChange={(open) => {
          if (!open && !preventCloseRef.current) onClose();
        }}
        repositionInputs={repositionInputs}
      >
        <Drawer.Portal>
          <Drawer.Overlay className={`fixed inset-0 bg-black/50 ${nested ? 'z-[120]' : 'z-[100]'}`} />
          <Drawer.Content
            onPointerDownOutside={(e) => {
              if (isTopLayerDialogActive(e)) e.preventDefault();
            }}
            onInteractOutside={(e) => {
              if (isTopLayerDialogActive(e)) e.preventDefault();
            }}
            onFocusOutside={(e) => {
              if (isTopLayerDialogActive(e)) e.preventDefault();
            }}
            onEscapeKeyDown={(e) => {
              if (isTopLayerDialogActive(e)) e.preventDefault();
            }}
            style={
              keyboardInset > 0 && viewportHeight > 0
                ? {
                    bottom: `${keyboardInset}px`,
                    maxHeight: `${Math.round(viewportHeight * 0.92)}px`,
                  }
                : undefined
            }
            className={`fixed right-0 bottom-0 left-0 flex max-h-[92dvh] flex-col rounded-t-2xl bg-white outline-none dark:bg-neutral-950 ${nested ? 'z-[121]' : 'z-[101]'}`}
          >
            <div className="mx-auto mt-2.5 mb-1 h-1 w-10 shrink-0 rounded-full bg-neutral-300 dark:bg-neutral-700" />
            {title && (
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-neutral-200 px-4 py-2.5 dark:border-neutral-800">
                <div className="flex min-w-0 items-center gap-2">
                  <Drawer.Title
                    id={titleId}
                    className="truncate text-base font-bold text-neutral-900 dark:text-white"
                  >
                    {title}
                  </Drawer.Title>
                  {headerExtra}
                </div>
                {showCloseButton && (
                  <button
                    type="button"
                    disabled={preventClose}
                    onClick={() => {
                      if (!preventCloseRef.current) onCloseRef.current();
                    }}
                    aria-label="Tutup modal"
                    title="Tutup"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                  >
                    <IconX size={18} stroke={2} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
            <div className="flex-1 overflow-y-auto overscroll-contain p-3 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] sm:p-5">
              {children}
            </div>
            {footer && (
              <div
                className={`shrink-0 border-t border-neutral-200 bg-neutral-50/50 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] dark:border-neutral-800 dark:bg-neutral-900/50 ${footerClassName || ''}`}
              >
                {footer}
              </div>
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={title ? titleId : undefined}
      {...({ closedby: preventClose ? 'none' : 'any' } as Record<string, string>)}
      className={`mwg-dialog flex-col overflow-hidden border border-neutral-200/80 bg-white p-0 shadow-xl open:flex dark:border-neutral-800 dark:bg-neutral-950 ${
        isFullScreenOnMobile
          ? `m-0 h-[100dvh] max-h-none w-screen max-w-none rounded-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:w-full ${smSizeClasses[size]} sm:rounded-2xl sm:pt-0 sm:pb-0`
          : isBottomSheetOnMobile
            ? `m-auto mb-0 max-h-[90dvh] w-full ${sizeClasses[size]} rounded-t-2xl pb-[env(safe-area-inset-bottom)] sm:mb-auto sm:w-[calc(100vw-2rem)] sm:rounded-2xl sm:pb-0`
            : `m-auto max-h-[90dvh] w-[calc(100vw-1.5rem)] sm:w-full ${sizeClasses[size]} rounded-2xl`
      }`}
    >
      {isBottomSheetOnMobile && (
        <div className="flex w-full shrink-0 justify-center bg-transparent pt-2.5 pb-1 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-neutral-300 dark:bg-neutral-700" />
        </div>
      )}
      {title && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-neutral-200 px-4 py-2.5 sm:px-5 sm:py-3.5 dark:border-neutral-800">
          <div className="mr-1 flex min-w-0 items-center gap-2">
            <h2
              id={titleId}
              className="truncate text-base font-bold text-neutral-900 sm:text-xl dark:text-white"
            >
              {title}
            </h2>
            {headerExtra}
          </div>
          {showCloseButton && (
            <button
              type="button"
              disabled={preventClose}
              onClick={() => {
                if (!preventCloseRef.current) onCloseRef.current();
              }}
              aria-label="Tutup modal"
              title={preventClose ? 'Proses sedang berjalan' : 'Tutup (Esc)'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
            >
              <IconX size={18} stroke={2} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>
      {footer && (
        <div
          className={`shrink-0 rounded-b-2xl border-t border-neutral-200 bg-neutral-50/50 px-4 py-3 sm:px-6 sm:py-3.5 dark:border-neutral-800 dark:bg-neutral-900/50 ${footerClassName || ''}`}
        >
          {footer}
        </div>
      )}
    </dialog>
  );
}
