'use client';

import { useEffect, useId, useRef } from 'react';
import {
  registerOverlay,
  shouldEnableBackGuard,
  unregisterOverlay,
  type BackGuardDecision,
} from '@/lib/navigation/overlayBackManager';

export type { BackGuardDecision };

export interface UseBackButtonGuardOptions {
  /** Override enable condition (default: true on mobile/touch viewports) */
  enabled?: boolean;
  /**
   * Called when hardware/gesture Back is pressed while this overlay is on top
   * of the LIFO stack. Return `'keep'` to keep the overlay open (e.g. while
   * scanning or displaying a confirmation banner).
   */
  onBack: () => BackGuardDecision;
}

export function useBackButtonGuard(
  isOpen: boolean,
  options: UseBackButtonGuardOptions,
): void {
  const { enabled = true, onBack } = options;
  const overlayId = useId();
  const onBackRef = useRef(onBack);

  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!isOpen || !enabled) return;
    if (!shouldEnableBackGuard()) return;

    registerOverlay(overlayId, () => onBackRef.current());
    return () => {
      unregisterOverlay(overlayId);
    };
  }, [isOpen, enabled, overlayId]);
}
