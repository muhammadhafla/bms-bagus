import { useEffect, useLayoutEffect } from 'react';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Locks body scrolling while any modal or dialog is open and compensates for
 * the vanished scrollbar width before first paint so the layout does not shift.
 */
export function useBodyScrollLock(isLocked: boolean) {
  useIsomorphicLayoutEffect(() => {
    if (!isLocked) return;

    const prevCount = parseInt(document.body.dataset.scrollLockCount || '0', 10);
    const newCount = prevCount + 1;
    document.body.dataset.scrollLockCount = String(newCount);

    if (prevCount === 0) {
      const clientWidth = document.documentElement.clientWidth;
      const scrollbarWidth =
        clientWidth > 0 ? Math.max(0, window.innerWidth - clientWidth) : 0;

      document.body.dataset.prevOverflow = document.body.style.overflow;
      document.body.dataset.prevPaddingRight = document.body.style.paddingRight;

      if (scrollbarWidth > 0) {
        const computedPadding = parseFloat(
          window.getComputedStyle(document.body).paddingRight || '0',
        );
        document.body.style.paddingRight = `${computedPadding + scrollbarWidth}px`;
      }
      document.body.style.overflow = 'hidden';
    }

    return () => {
      const currentCount = parseInt(document.body.dataset.scrollLockCount || '1', 10);
      const nextCount = Math.max(0, currentCount - 1);
      if (nextCount === 0) {
        document.body.style.overflow = document.body.dataset.prevOverflow || '';
        document.body.style.paddingRight = document.body.dataset.prevPaddingRight || '';
        delete document.body.dataset.scrollLockCount;
        delete document.body.dataset.prevOverflow;
        delete document.body.dataset.prevPaddingRight;
      } else {
        document.body.dataset.scrollLockCount = String(nextCount);
      }
    };
  }, [isLocked]);
}
