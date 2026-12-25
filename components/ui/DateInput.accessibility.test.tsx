import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DateInput } from './DateInput';
import { getLocalDateString } from '@/lib/utils';

describe('DateInput', () => {
  it('displays DD/MM/YYYY format and opens custom DayPicker popover with accessibility attributes', () => {
    const handleChange = vi.fn();
    render(<DateInput value="2026-12-23" onChange={handleChange} label="Tanggal:" />);

    const trigger = screen.getByRole('button', { name: /Tanggal:.*23\/12\/2026/i });
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('data-date-input-popover', 'true');
    expect(dialog).toHaveAttribute('data-vaul-no-drag');
    expect(dialog).toHaveAttribute('id', trigger.getAttribute('aria-controls'));
  });

  it('handles ISO timestamp values without shifting the displayed day', () => {
    render(<DateInput value="2026-12-23T00:00:00.000Z" onChange={vi.fn()} />);
    expect(screen.getByText('23/12/2026')).toBeInTheDocument();
  });

  it('respects caller aria-label and renders placeholder when empty without label', () => {
    render(
      <DateInput
        value=""
        onChange={vi.fn()}
        aria-label="Tanggal Retur"
        placeholder="YYYY-MM-DD"
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Tanggal Retur' });
    expect(trigger).toBeInTheDocument();
    expect(screen.getByText('YYYY-MM-DD')).toBeInTheDocument();
  });

  it('selects a day from DayPicker and closes the popover', async () => {
    const handleChange = vi.fn();
    render(<DateInput value="2026-12-10" onChange={handleChange} label="Tanggal" />);

    const trigger = screen.getByRole('button', { name: /10\/12\/2026/i });
    fireEvent.click(trigger);

    const dayButton = screen.getByRole('button', { name: /25 Desember 2026/i });
    fireEvent.click(dayButton);

    expect(handleChange).toHaveBeenCalledWith('2026-12-25');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('supports month/year dropdowns and expands range to include selected year', () => {
    render(<DateInput value="2010-05-12" onChange={vi.fn()} label="Tanggal" />);

    fireEvent.click(screen.getByRole('button', { name: /12\/05\/2010/i }));

    const comboboxes = screen.getAllByRole('combobox');
    expect(comboboxes.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('option', { name: '2010' })).toBeInTheDocument();
  });

  it('resets view month back to value month when reopened after navigating without selecting', async () => {
    render(<DateInput value="2026-12-10" onChange={vi.fn()} label="Tanggal" />);

    const trigger = screen.getByRole('button', { name: /10\/12\/2026/i });
    fireEvent.click(trigger);

    const nextButton = screen.getByRole('button', { name: /Next Month|Bulan berikutnya/i });
    fireEvent.click(nextButton);
    expect(screen.queryByRole('button', { name: /10 Desember 2026/i })).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    fireEvent.click(trigger);
    expect(screen.getByRole('button', { name: /10 Desember 2026/i })).toBeInTheDocument();
  });

  it('selects today WIB using the Hari Ini button and respects max restriction', () => {
    const todayStr = getLocalDateString();
    const handleChange = vi.fn();

    const { rerender } = render(
      <DateInput value="2026-12-10" onChange={handleChange} max="2026-12-20" />,
    );

    fireEvent.click(screen.getByRole('button', { name: /10\/12\/2026/i }));
    const disabledTodayBtn = screen.getByRole('button', { name: 'Hari Ini' });
    expect(disabledTodayBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Tutup kalender' }));

    rerender(<DateInput value="2026-12-10" onChange={handleChange} max={todayStr} />);
    fireEvent.click(screen.getByRole('button', { name: /10\/12\/2026/i }));
    const enabledTodayBtn = screen.getByRole('button', { name: 'Hari Ini' });
    expect(enabledTodayBtn).not.toBeDisabled();
    fireEvent.click(enabledTodayBtn);

    expect(handleChange).toHaveBeenCalledWith(todayStr);
  });

  it('does not open popover and hides clear button when disabled', () => {
    render(
      <DateInput
        value="2026-12-23"
        onChange={vi.fn()}
        label="Tanggal (Terkunci)"
        showClearButton
        disabled
      />,
    );

    const trigger = screen.getByRole('button', { name: /Tanggal \(Terkunci\)/i });
    expect(trigger).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Hapus tanggal' })).not.toBeInTheDocument();

    fireEvent.click(trigger);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('clears value when showClearButton is clicked', () => {
    const handleChange = vi.fn();
    render(<DateInput value="2026-12-23" onChange={handleChange} showClearButton />);

    fireEvent.click(screen.getByRole('button', { name: 'Hapus tanggal' }));
    expect(handleChange).toHaveBeenCalledWith('');
  });

  it('stops Escape propagation in non-native fallback mode so parent dialogs stay open', async () => {
    const parentKeyDown = vi.fn();
    render(
      <div onKeyDown={parentKeyDown}>
        <DateInput value="2026-12-23" onChange={vi.fn()} label="Tanggal" />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: /23\/12\/2026/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const escapeEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    const stopPropagationSpy = vi.spyOn(escapeEvent, 'stopPropagation');
    act(() => {
      document.dispatchEvent(escapeEvent);
    });

    expect(stopPropagationSpy).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
