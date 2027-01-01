'use client';

import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { IconAlertTriangle, IconInfoCircle } from '@tabler/icons-react';
import { Button } from './Button';
import { Portal } from './Portal';
import { useHaptic } from '@/hooks/useHaptic';
import { useBackButtonGuard } from '@/hooks/useBackButtonGuard';
import './overlays.css';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
  isLoading?: boolean;
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  onConfirm,
  onCancel,
  danger = false,
  isLoading = false,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  const isLoadingRef = useRef(isLoading);
  const dangerRef = useRef(danger);
  const closingFromPropRef = useRef(false);
  const haptic = useHaptic();

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  useEffect(() => {
    dangerRef.current = danger;
  }, [danger]);

  useBackButtonGuard(isOpen, {
    onBack: () => {
      if (isLoadingRef.current) return 'keep';
      onCancelRef.current();
      return 'close';
    },
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !dialog) return;

    const autoFocusTarget = dialog.querySelector<HTMLElement>('[data-autofocus="true"]');
    if (autoFocusTarget) {
      autoFocusTarget.setAttribute('autofocus', '');
    }

    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else {
      dialog.setAttribute('open', '');
    }

    const preferredTarget = dangerRef.current ? cancelBtnRef.current : confirmBtnRef.current;
    if (
      preferredTarget &&
      !preferredTarget.disabled &&
      document.activeElement !== cancelBtnRef.current &&
      document.activeElement !== confirmBtnRef.current
    ) {
      preferredTarget.focus();
    }

    const handleClose = () => {
      if (closingFromPropRef.current) {
        closingFromPropRef.current = false;
        return;
      }
      if (isLoadingRef.current) return;
      onCancelRef.current();
    };

    const handleCancel = (e: Event) => {
      if (isLoadingRef.current) {
        e.preventDefault();
      }
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);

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
      const handlePointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const handlePointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e) && !isLoadingRef.current) {
          if (typeof dialog.close === 'function' && dialog.open) {
            dialog.close();
          } else {
            onCancelRef.current();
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
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
      cleanupPointerFallback?.();
    };
  }, [isOpen]);

  useLayoutEffect(() => {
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
  }, [isOpen]);

  const handleButtonKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const cancelBtn = cancelBtnRef.current;
    const confirmBtn = confirmBtnRef.current;
    if (!cancelBtn || !confirmBtn || cancelBtn.disabled || confirmBtn.disabled) return;
    e.preventDefault();
    if (document.activeElement === cancelBtn) {
      confirmBtn.focus();
    } else {
      cancelBtn.focus();
    }
  };

  if (!isOpen) return null;

  return (
    <Portal>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={descId}
        {...({ closedby: isLoading ? 'none' : 'any' } as Record<string, string>)}
        className="mwg-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-visible border-0 bg-transparent p-0 open:flex open:flex-col"
      >
      <div
        tabIndex={-1}
        aria-busy={isLoading || undefined}
        className="relative flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xl focus:outline-none dark:border-neutral-800 dark:bg-neutral-900"
      >
        <div
          className={`overflow-y-auto border-b p-5 sm:p-6 ${
            danger
              ? 'border-accent-rose-100 bg-accent-rose-50/50 dark:border-accent-rose-900/30 dark:bg-accent-rose-900/10'
              : 'border-neutral-100 dark:border-neutral-800'
          }`}
        >
          <div className="flex items-start gap-4">
            <div
              className={`shrink-0 rounded-xl p-2 ${
                danger
                  ? 'bg-accent-rose-100 text-accent-rose-600 dark:bg-accent-rose-900/30 dark:text-accent-rose-400'
                  : 'bg-brand-100 text-brand-600 dark:bg-brand-900/30 dark:text-brand-400'
              }`}
            >
              {danger ? (
                <IconAlertTriangle className="h-6 w-6" />
              ) : (
                <IconInfoCircle className="h-6 w-6" />
              )}
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <h3
                id={titleId}
                className="text-lg leading-tight font-bold text-neutral-900 dark:text-white"
              >
                {title}
              </h3>
              <div
                id={descId}
                className="mt-2 text-sm leading-relaxed text-neutral-500 dark:text-neutral-400"
              >
                {message}
              </div>
            </div>
          </div>
        </div>

        <div
          onKeyDown={handleButtonKeyDown}
          className="flex shrink-0 flex-col-reverse gap-2 border-t border-neutral-200 bg-neutral-50 px-4 py-3 sm:flex-row sm:justify-end sm:gap-2.5 dark:border-neutral-800 dark:bg-neutral-950/50"
        >
          <Button
            ref={cancelBtnRef}
            variant="subtle"
            size="sm"
            disabled={isLoading}
            onClick={() => {
              haptic.light();
              onCancel();
            }}
            className="min-h-[44px] w-full sm:min-h-[36px] sm:w-auto sm:whitespace-nowrap"
            autoFocus={danger}
            data-autofocus={danger ? 'true' : undefined}
          >
            {cancelLabel}
          </Button>
          <Button
            ref={confirmBtnRef}
            variant={danger ? 'danger' : 'primary'}
            size="sm"
            loading={isLoading}
            disabled={isLoading}
            onClick={() => {
              if (danger) haptic.heavy();
              else haptic.medium();
              onConfirm();
            }}
            className="min-h-[44px] w-full shadow-sm sm:min-h-[36px] sm:w-auto sm:whitespace-nowrap"
            autoFocus={!danger}
            data-autofocus={!danger ? 'true' : undefined}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
      </dialog>
    </Portal>
  );
}
