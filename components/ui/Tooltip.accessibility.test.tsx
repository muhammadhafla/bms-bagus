import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import Tooltip from './Tooltip';

describe('Tooltip WCAG 1.4.13 & ARIA Accessibility', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('connects trigger via aria-describedby and renders role="tooltip" while preserving existing aria-describedby', () => {
    render(
      <>
        <span id="existing-hint">Petunjuk awal</span>
        <Tooltip content="Info tambahan">
          <button type="button" aria-describedby="existing-hint">
            Simpan
          </button>
        </Tooltip>
      </>,
    );

    const trigger = screen.getByRole('button', { name: 'Simpan' });
    expect(trigger).toHaveAttribute('aria-describedby', 'existing-hint');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    fireEvent.focus(trigger);

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveTextContent('Info tambahan');
    expect(tooltip.id).toBeTruthy();
    expect(tooltip).not.toHaveClass('pointer-events-none');
    expect(trigger.getAttribute('aria-describedby')).toBe(`existing-hint ${tooltip.id}`);

    fireEvent.blur(trigger);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-describedby', 'existing-hint');
  });

  it('dismisses on Escape key without moving focus away from trigger', () => {
    render(
      <Tooltip content="Tekan Escape untuk menutup">
        <button type="button">Aksi</button>
      </Tooltip>,
    );

    const trigger = screen.getByRole('button', { name: 'Aksi' });
    act(() => {
      trigger.focus();
    });

    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it('remains open when pointer moves from trigger onto tooltip panel and closes after delay on leave', () => {
    vi.useFakeTimers();

    render(
      <Tooltip content="Konten dapat di-hover">
        <button type="button">Hover</button>
      </Tooltip>,
    );

    const trigger = screen.getByRole('button', { name: 'Hover' });
    fireEvent.mouseEnter(trigger);

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toBeInTheDocument();

    // Pointer leaves trigger toward tooltip panel
    fireEvent.mouseLeave(trigger);
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    // Pointer enters tooltip panel before 120ms timeout elapses
    fireEvent.mouseEnter(tooltip);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    // Pointer leaves tooltip panel -> closes after 120ms
    fireEvent.mouseLeave(tooltip);
    act(() => {
      vi.advanceTimersByTime(119);
    });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('supports portal mode with role="tooltip", Escape dismiss, hoverability, and viewport flipping', () => {
    vi.useFakeTimers();

    const { container } = render(
      <Tooltip content="Portal tooltip" position="top" usePortal>
        <button type="button">Portal Trigger</button>
      </Tooltip>,
    );

    const trigger = screen.getByRole('button', { name: 'Portal Trigger' });
    const wrapper = trigger.parentElement as HTMLDivElement;

    // Simulate trigger near the very top edge of the viewport so position="top" flips to "bottom"
    vi.spyOn(wrapper, 'getBoundingClientRect').mockReturnValue({
      top: 4,
      bottom: 36,
      left: 200,
      right: 280,
      width: 80,
      height: 32,
      x: 200,
      y: 4,
      toJSON: () => ({}),
    });

    fireEvent.mouseEnter(trigger);

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(container.contains(tooltip)).toBe(false);
    expect(tooltip).not.toHaveClass('pointer-events-none');
    expect(trigger).toHaveAttribute('aria-describedby', tooltip.id);
    // Flipped from top (-translate-y-full) to bottom (top = rect.bottom + 8 = 44px)
    expect(tooltip.style.top).toBe('44px');
    expect(tooltip).not.toHaveClass('-translate-y-full');

    // Keep open while hovered in portal
    fireEvent.mouseLeave(trigger);
    fireEvent.mouseEnter(tooltip);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('promotes portal tooltip to top layer with popover="manual" when Popover API is supported', () => {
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
      render(
        <Tooltip content="Top layer tooltip" position="top" usePortal>
          <button type="button">TopLayer Trigger</button>
        </Tooltip>,
      );

      const trigger = screen.getByRole('button', { name: 'TopLayer Trigger' });
      fireEvent.mouseEnter(trigger);

      const tooltip = screen.getByRole('tooltip', { hidden: true });
      expect(tooltip).toHaveAttribute('popover', 'manual');
      expect(tooltip).toHaveClass('mwg-tooltip-popover');
      expect(proto.showPopover).toHaveBeenCalledTimes(1);

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(proto.hidePopover).toHaveBeenCalledTimes(1);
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

  it('handles plain text children gracefully by binding aria-describedby on the focusable wrapper', () => {
    render(<Tooltip content="Penjelasan teks">Label Teks</Tooltip>);

    const wrapper = screen.getByText('Label Teks');
    expect(wrapper).toHaveAttribute('tabindex', '0');

    fireEvent.focus(wrapper);
    const tooltip = screen.getByRole('tooltip');
    expect(wrapper).toHaveAttribute('aria-describedby', tooltip.id);
  });
});
