import { useHotkeys } from 'react-hotkeys-hook';
import type { RefObject } from 'react';
import type { SharedBarcodeSearchRef } from '@/components/inventory/SharedBarcodeSearch';

interface UseReturnShortcutsProps {
  searchRef: RefObject<SharedBarcodeSearchRef | null>;
  hasItems: boolean;
  canReset: boolean;
  submitting: boolean;
  enabled: boolean;
  onRequestReset: () => void;
  onPrepareSubmit: () => void;
}

export function useReturnShortcuts({
  searchRef,
  hasItems,
  canReset,
  submitting,
  enabled,
  onRequestReset,
  onPrepareSubmit,
}: UseReturnShortcutsProps) {
  useHotkeys(
    'f2',
    (e) => {
      e.preventDefault();
      searchRef.current?.focus();
    },
    { enableOnFormTags: true, enabled },
    [searchRef, enabled],
  );

  useHotkeys(
    'slash',
    (e) => {
      e.preventDefault();
      searchRef.current?.focus();
    },
    { enableOnFormTags: false, enabled },
    [searchRef, enabled],
  );

  useHotkeys(
    'f6',
    (e) => {
      e.preventDefault();
      if (canReset && !submitting) {
        onRequestReset();
      }
    },
    { enableOnFormTags: true, enabled },
    [canReset, submitting, enabled, onRequestReset],
  );

  useHotkeys(
    'f9',
    (e) => {
      e.preventDefault();
      if (e.repeat) return;
      if (hasItems && !submitting) {
        onPrepareSubmit();
      }
    },
    { enableOnFormTags: true, enabled },
    [hasItems, submitting, enabled, onPrepareSubmit],
  );
}
