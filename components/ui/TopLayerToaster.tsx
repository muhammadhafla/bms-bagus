'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Toaster } from 'sonner';
import './overlays.css';

const emptySubscribe = () => () => {};

/**
 * Wraps Sonner's `<Toaster />` inside a `popover="manual"` top-layer host when
 * supported, ensuring toast notifications remain visible above native `<dialog>`
 * modals opened via `showModal()`.
 */
export function TopLayerToaster() {
  const hostRef = useRef<HTMLDivElement>(null);
  const supportsPopover = useSyncExternalStore(
    emptySubscribe,
    () => typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype,
    () => false,
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!supportsPopover || !host) return;

    const syncTopLayer = (repromote: boolean) => {
      const hasToasts = host.querySelectorAll('[data-sonner-toast]').length > 0;
      try {
        if (hasToasts) {
          const hasOpenDialog = Boolean(document.querySelector('dialog[open]'));
          if (host.matches(':popover-open')) {
            if (repromote && hasOpenDialog && typeof host.hidePopover === 'function') {
              host.hidePopover();
              host.showPopover();
            }
          } else if (typeof host.showPopover === 'function') {
            host.showPopover();
          }
        } else if (host.matches(':popover-open') && typeof host.hidePopover === 'function') {
          host.hidePopover();
        }
      } catch {}
    };

    syncTopLayer(false);

    const observer = new MutationObserver((mutations) => {
      const hasAddedToast = mutations.some((m) => m.addedNodes.length > 0);
      syncTopLayer(hasAddedToast);
    });

    observer.observe(host, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      try {
        if (typeof host.hidePopover === 'function' && host.matches(':popover-open')) {
          host.hidePopover();
        }
      } catch {}
    };
  }, [supportsPopover]);

  return (
    <div
      ref={hostRef}
      popover={supportsPopover ? 'manual' : undefined}
      className={supportsPopover ? 'mwg-toaster-host' : undefined}
    >
      <Toaster richColors position="top-center" style={{ zIndex: 9999 }} />
    </div>
  );
}
