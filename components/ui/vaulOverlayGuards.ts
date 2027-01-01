const TOP_LAYER_OVERLAY_TARGET_SELECTOR =
  'dialog.mwg-dialog, [data-top-layer-overlay="true"]';
const ACTIVE_TOP_LAYER_OVERLAY_SELECTOR =
  'dialog.mwg-dialog[open], [data-top-layer-overlay="true"]:not([hidden]):not([aria-hidden="true"])';

/**
 * Kontrak: komponen non-`<dialog>` yang memasang `data-top-layer-overlay="true"`
 * hanya boleh ter-mount (atau tidak `hidden` / `aria-hidden="true"`) selama
 * overlay tersebut aktif, agar drawer Vaul di belakangnya tidak terkunci.
 */
export function isTopLayerOverlayActive(event?: Event): boolean {
  if (typeof document === 'undefined') return false;

  const customOriginalTarget =
    event && 'detail' in event
      ? (event as CustomEvent<{ originalEvent?: Event }>).detail?.originalEvent?.target
      : undefined;
  const rawTarget = customOriginalTarget ?? event?.target;

  if (rawTarget instanceof Element && rawTarget.closest(TOP_LAYER_OVERLAY_TARGET_SELECTOR)) {
    return true;
  }

  return Boolean(document.querySelector(ACTIVE_TOP_LAYER_OVERLAY_SELECTOR));
}

function preventIfTopLayerOverlayActive(event: Event): void {
  if (isTopLayerOverlayActive(event)) {
    event.preventDefault();
  }
}

/**
 * Props guard untuk `<Drawer.Content>` milik Vaul agar klik/tap/fokus/Escape
 * pada ConfirmDialog atau portal top-layer lain tidak menutup atau merebut
 * fokus dari drawer di belakangnya.
 *
 * Parameter bertipe `Event` agar kompatibel secara contravariant dengan seluruh
 * callback DismissableLayer Radix (`KeyboardEvent`, `PointerDownOutsideEvent`,
 * dan `FocusOutsideEvent`).
 */
export function getVaulTopLayerGuardProps() {
  return {
    onPointerDownOutside: preventIfTopLayerOverlayActive,
    onInteractOutside: preventIfTopLayerOverlayActive,
    onFocusOutside: preventIfTopLayerOverlayActive,
    onEscapeKeyDown: preventIfTopLayerOverlayActive,
  };
}
