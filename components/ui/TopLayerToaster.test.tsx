import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { TopLayerToaster } from './TopLayerToaster';

vi.mock('sonner', () => ({
  Toaster: () => <section data-testid="sonner-mock" aria-label="Notifications" />,
}));

describe('TopLayerToaster', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Toaster without popover attribute when Popover API is unavailable', () => {
    const { getByTestId } = render(<TopLayerToaster />);
    const sonner = getByTestId('sonner-mock');
    const host = sonner.parentElement!;
    expect(host).not.toHaveAttribute('popover');
    expect(host).not.toHaveClass('mwg-toaster-host');
  });

  it('keeps host click-through while re-enabling pointer-events on visible Sonner toasts', () => {
    const cssPath = resolve(process.cwd(), 'components/ui/overlays.css');
    const css = readFileSync(cssPath, 'utf8');
    expect(css).toMatch(/\[popover\]\.mwg-toaster-host\s*\{[^}]*pointer-events:\s*none;/);
    expect(css).toMatch(
      /\[popover\]\.mwg-toaster-host\s+\[data-sonner-toast\]:not\(\[data-visible='false'\]\):not\(\[data-removed='true'\]\)\s*\{[^}]*pointer-events:\s*auto;/,
    );
  });

  it('promotes host with popover="manual" when toast nodes are added and hides when cleared', async () => {
    const proto = HTMLElement.prototype as HTMLElement & {
      showPopover?: () => void;
      hidePopover?: () => void;
    };
    const prevShow = proto.showPopover;
    const prevHide = proto.hidePopover;
    const prevMatches = HTMLElement.prototype.matches;

    let openInTopLayer = false;
    proto.showPopover = vi.fn(() => {
      openInTopLayer = true;
    });
    proto.hidePopover = vi.fn(() => {
      openInTopLayer = false;
    });
    const matchesSpy = vi
      .spyOn(HTMLElement.prototype, 'matches')
      .mockImplementation(function (this: HTMLElement, selector: string) {
        if (selector === ':popover-open') return openInTopLayer;
        return prevMatches.call(this, selector);
      });

    try {
      const { getByTestId } = render(
        <>
          <dialog open />
          <TopLayerToaster />
        </>,
      );

      const host = getByTestId('sonner-mock').parentElement!;
      expect(host).toHaveAttribute('popover', 'manual');
      expect(host).toHaveClass('mwg-toaster-host');
      expect(proto.showPopover).not.toHaveBeenCalled();

      // Simulate Sonner mounting a toast item
      const toastEl = document.createElement('li');
      toastEl.setAttribute('data-sonner-toast', '');
      await act(async () => {
        getByTestId('sonner-mock').appendChild(toastEl);
        await Promise.resolve();
      });
      expect(proto.showPopover).toHaveBeenCalledTimes(1);

      // Adding a second toast while a dialog[open] is present re-promotes above the dialog
      const toastEl2 = document.createElement('li');
      toastEl2.setAttribute('data-sonner-toast', '');
      await act(async () => {
        getByTestId('sonner-mock').appendChild(toastEl2);
        await Promise.resolve();
      });
      expect(proto.hidePopover).toHaveBeenCalledTimes(1);
      expect(proto.showPopover).toHaveBeenCalledTimes(2);

      // Removing all toasts hides the top-layer host
      await act(async () => {
        toastEl.remove();
        toastEl2.remove();
        await Promise.resolve();
      });
      expect(proto.hidePopover).toHaveBeenCalledTimes(2);
    } finally {
      matchesSpy.mockRestore();
      if (prevShow === undefined) {
        delete (proto as { showPopover?: () => void }).showPopover;
      } else {
        proto.showPopover = prevShow;
      }
      if (prevHide === undefined) {
        delete (proto as { hidePopover?: () => void }).hidePopover;
      } else {
        proto.hidePopover = prevHide;
      }
    }
  });
});
