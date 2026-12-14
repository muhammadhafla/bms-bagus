import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DateRangePicker } from './DateRangePicker';

describe('DateRangePicker Accessibility', () => {
  it('has correct accessibility attributes on trigger and popover', () => {
    const handleChange = vi.fn();
    render(
      <DateRangePicker
        startDate="2026-07-01"
        endDate="2026-07-07"
        onChange={handleChange}
        label="Pilih Periode Laporan"
      />,
    );

    // Get trigger button
    const trigger = screen.getByRole('button', { name: /1 Jul - 7 Jul/i });
    expect(trigger).toBeInTheDocument();

    // Check initial attributes when closed
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    const popoverId = trigger.getAttribute('aria-controls');
    expect(popoverId).toBeTruthy();

    // Open popover
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    // Popover elements
    const popover = screen.getByRole('dialog');
    expect(popover).toBeInTheDocument();
    expect(popover).toHaveAttribute('id', popoverId);
    expect(popover).toHaveAttribute('aria-label', 'Pilih Periode Laporan');

    // Inside the popover, look for role="group"
    const groups = screen.getAllByRole('group');
    expect(groups.length).toBe(2);

    // Group 1: Custom date inputs
    const customGroup = groups[0];
    expect(customGroup).toHaveAttribute('aria-label', 'Input rentang tanggal');

    // Group 2: Presets
    const presetGroup = groups[1];
    expect(presetGroup).toHaveAttribute('aria-labelledby', `${popoverId}-presets-label`);
    const presetLabel = screen.getByText('Preset Cepat');
    expect(presetLabel).toBeInTheDocument();
    expect(presetLabel).toHaveAttribute('id', `${popoverId}-presets-label`);
  });

  it('uses default aria-label when no label is provided', () => {
    const handleChange = vi.fn();
    render(<DateRangePicker startDate="2026-07-01" endDate="2026-07-07" onChange={handleChange} />);

    const trigger = screen.getByRole('button', { name: /1 Jul - 7 Jul/i });
    fireEvent.click(trigger);

    const popover = screen.getByRole('dialog');
    expect(popover).toBeInTheDocument();
    expect(popover).toHaveAttribute('aria-label', 'Pilih rentang tanggal');
  });

  it('closes popover when Escape key is pressed', async () => {
    render(
      <DateRangePicker
        startDate="2026-07-01"
        endDate="2026-07-07"
        onChange={vi.fn()}
        label="Pilih Periode Laporan"
      />,
    );

    const trigger = screen.getByRole('button', { name: /1 Jul - 7 Jul/i });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('traps focus inside popover and restores focus to trigger when closed', async () => {
    render(
      <DateRangePicker
        startDate="2026-07-01"
        endDate="2026-07-07"
        onChange={vi.fn()}
        label="Pilih Periode Laporan"
      />,
    );

    const trigger = screen.getByRole('button', { name: /1 Jul - 7 Jul/i });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    const popover = screen.getByRole('dialog');
    const focusable = Array.from(
      popover.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    expect(focusable.length).toBeGreaterThan(1);

    const firstFocusable = focusable[0];
    const lastFocusable = focusable[focusable.length - 1];

    await waitFor(() => {
      expect(document.activeElement).toBe(firstFocusable);
    });

    lastFocusable.focus();
    fireEvent.keyDown(document, { key: 'Tab', bubbles: true, cancelable: true });
    expect(document.activeElement).toBe(firstFocusable);

    firstFocusable.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    expect(document.activeElement).toBe(lastFocusable);

    fireEvent.click(screen.getByRole('button', { name: /Tutup dialog/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(document.activeElement).toBe(trigger);
    });
  });

  it('wires native popover="auto" and popovertarget when Popover API is supported', () => {
    const proto = HTMLElement.prototype as HTMLElement & {
      showPopover?: () => void;
      hidePopover?: () => void;
    };
    const prevShow = proto.showPopover;
    const prevHide = proto.hidePopover;
    proto.showPopover = vi.fn();
    proto.hidePopover = vi.fn();

    try {
      render(
        <DateRangePicker
          startDate="2026-07-01"
          endDate="2026-07-07"
          onChange={vi.fn()}
          label="Pilih Periode"
        />,
      );

      const trigger = screen.getByRole('button', { name: /Pilih Periode/i });
      const popoverId = trigger.getAttribute('aria-controls');
      expect(trigger).toHaveAttribute('popovertarget', popoverId!);

      const panel = document.getElementById(popoverId!);
      expect(panel).toHaveAttribute('popover', 'auto');

      const toggleOpen = new Event('toggle');
      Object.defineProperty(toggleOpen, 'newState', { value: 'open' });
      fireEvent(panel!, toggleOpen);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');

      const toggleClosed = new Event('toggle');
      Object.defineProperty(toggleClosed, 'newState', { value: 'closed' });
      fireEvent(panel!, toggleClosed);
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    } finally {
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
