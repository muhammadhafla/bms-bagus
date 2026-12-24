'use client';

import { useEffect, useState } from 'react';

interface KeyboardViewportState {
  keyboardInset: number;
  viewportHeight: number;
}

const DEFAULT_STATE: KeyboardViewportState = {
  keyboardInset: 0,
  viewportHeight: 0,
};

/**
 * Tracks mobile virtual keyboard overlap via `window.visualViewport` while `active` is true.
 * Returns `keyboardInset: 0` when inactive, unsupported, or on desktop viewports.
 */
export function useKeyboardInset(active: boolean): KeyboardViewportState {
  const [state, setState] = useState<KeyboardViewportState>(DEFAULT_STATE);

  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) {
      return;
    }

    const vv = window.visualViewport;
    const update = () => {
      const overlap = Math.round(window.innerHeight - (vv.height + vv.offsetTop));
      // Ignore small dynamic browser chrome fluctuations (URL bar collapse/expand)
      const keyboardInset = overlap > 80 ? overlap : 0;
      const viewportHeight = Math.round(vv.height);
      setState((prev) =>
        prev.keyboardInset === keyboardInset && prev.viewportHeight === viewportHeight
          ? prev
          : { keyboardInset, viewportHeight },
      );
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('resize', update);

    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [active]);

  return active ? state : DEFAULT_STATE;
}
