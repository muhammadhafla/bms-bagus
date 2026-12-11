'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { PointerEvent } from 'react';

/**
 * Debounced mouse-hover and keyboard-focus prefetch hook for list rows.
 * Ignores non-mouse pointer events (e.g. touch/pen) so mobile scrolling
 * never fires speculative requests.
 */
export function useRowPrefetch<T>(prefetchFn: (item: T) => void, delayMs = 150) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefetchRef = useRef(prefetchFn);

  useEffect(() => {
    prefetchRef.current = prefetchFn;
  }, [prefetchFn]);

  const cancel = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => cancel, [cancel]);

  const schedule = useCallback(
    (item: T) => {
      cancel();
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        prefetchRef.current(item);
      }, delayMs);
    },
    [cancel, delayMs],
  );

  const getRowPrefetchProps = useCallback(
    (item: T) => ({
      onPointerEnter: (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        schedule(item);
      },
      onPointerLeave: cancel,
      onFocus: () => schedule(item),
      onBlur: cancel,
    }),
    [schedule, cancel],
  );

  return { getRowPrefetchProps, cancelPrefetch: cancel };
}
