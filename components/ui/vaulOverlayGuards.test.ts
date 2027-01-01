import { afterEach, describe, expect, it } from 'vitest';
import {
  getVaulTopLayerGuardProps,
  isTopLayerOverlayActive,
} from './vaulOverlayGuards';

describe('vaulOverlayGuards', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('returns false when no active dialog or top-layer overlay exists', () => {
    const closedDialog = document.createElement('dialog');
    closedDialog.className = 'mwg-dialog';
    document.body.appendChild(closedDialog);

    const hiddenOverlay = document.createElement('div');
    hiddenOverlay.setAttribute('data-top-layer-overlay', 'true');
    hiddenOverlay.setAttribute('hidden', '');
    document.body.appendChild(hiddenOverlay);

    const ariaHiddenOverlay = document.createElement('div');
    ariaHiddenOverlay.setAttribute('data-top-layer-overlay', 'true');
    ariaHiddenOverlay.setAttribute('aria-hidden', 'true');
    document.body.appendChild(ariaHiddenOverlay);

    expect(isTopLayerOverlayActive()).toBe(false);
  });

  it('returns true when an open mwg-dialog or visible top-layer overlay exists', () => {
    const openDialog = document.createElement('dialog');
    openDialog.className = 'mwg-dialog';
    openDialog.setAttribute('open', '');
    document.body.appendChild(openDialog);
    expect(isTopLayerOverlayActive()).toBe(true);

    openDialog.remove();

    const portalOverlay = document.createElement('div');
    portalOverlay.setAttribute('data-top-layer-overlay', 'true');
    document.body.appendChild(portalOverlay);
    expect(isTopLayerOverlayActive()).toBe(true);
  });

  it('detects CustomEvent detail.originalEvent.target inside top-layer overlay', () => {
    const overlay = document.createElement('div');
    overlay.setAttribute('data-top-layer-overlay', 'true');
    overlay.setAttribute('aria-hidden', 'true');
    const innerBtn = document.createElement('button');
    overlay.appendChild(innerBtn);
    document.body.appendChild(overlay);

    const originalEvent = new Event('pointerdown');
    Object.defineProperty(originalEvent, 'target', { value: innerBtn });
    const customEvent = new CustomEvent('pointerdownoutside', {
      cancelable: true,
      detail: { originalEvent },
    });

    expect(isTopLayerOverlayActive(customEvent)).toBe(true);
  });

  it('calls preventDefault on guard callbacks only when overlay is active', () => {
    const guards = getVaulTopLayerGuardProps();

    const idleEscape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    guards.onEscapeKeyDown(idleEscape);
    expect(idleEscape.defaultPrevented).toBe(false);

    const openDialog = document.createElement('dialog');
    openDialog.className = 'mwg-dialog';
    openDialog.setAttribute('open', '');
    document.body.appendChild(openDialog);

    const activeEscape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    guards.onEscapeKeyDown(activeEscape);
    expect(activeEscape.defaultPrevented).toBe(true);

    const activeOutside = new CustomEvent('pointerdownoutside', {
      cancelable: true,
      detail: { originalEvent: new Event('pointerdown') },
    });
    guards.onPointerDownOutside(activeOutside);
    expect(activeOutside.defaultPrevented).toBe(true);

    const activeInteract = new CustomEvent('interactoutside', {
      cancelable: true,
      detail: { originalEvent: new Event('pointerdown') },
    });
    guards.onInteractOutside(activeInteract);
    expect(activeInteract.defaultPrevented).toBe(true);

    const activeFocus = new CustomEvent('focusoutside', {
      cancelable: true,
      detail: { originalEvent: new Event('focusin') },
    });
    guards.onFocusOutside(activeFocus);
    expect(activeFocus.defaultPrevented).toBe(true);
  });
});
