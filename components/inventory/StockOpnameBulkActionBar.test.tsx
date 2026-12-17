import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StockOpnameBulkActionBar } from './StockOpnameBulkActionBar';

const sampleReasons = [
  { value: 'salah_input', label: 'Kesalahan Input' },
  { value: 'rusak', label: 'Barang Rusak' },
  { value: 'hilang', label: 'Barang Hilang' },
];

function renderBar(
  overrides: Partial<React.ComponentProps<typeof StockOpnameBulkActionBar>> = {},
) {
  const props: React.ComponentProps<typeof StockOpnameBulkActionBar> = {
    selectedCount: 3,
    eligibleReasonCount: 2,
    reasonOptions: sampleReasons,
    disabled: false,
    deleting: false,
    onApplyReason: vi.fn(),
    onRequestDelete: vi.fn(),
    onClearSelection: vi.fn(),
    ...overrides,
  };

  return {
    ...render(<StockOpnameBulkActionBar {...props} />),
    props,
  };
}

describe('StockOpnameBulkActionBar', () => {
  beforeEach(() => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('640px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders nothing when selectedCount is 0', () => {
    const { container } = renderBar({ selectedCount: 0, eligibleReasonCount: 0 });
    expect(container.firstChild).toBeNull();
  });

  it('disables reason select and Terapkan when eligibleReasonCount is 0', () => {
    renderBar({ selectedCount: 2, eligibleReasonCount: 0 });

    const trigger = screen.getByRole('button', {
      name: 'Pilih alasan selisih massal',
    }) as HTMLButtonElement;
    const applyBtn = screen.getByRole('button', { name: 'Terapkan' }) as HTMLButtonElement;
    const deleteBtn = screen.getByRole('button', { name: 'Hapus' }) as HTMLButtonElement;

    expect(trigger.disabled).toBe(true);
    expect(applyBtn.disabled).toBe(true);
    expect(deleteBtn.disabled).toBe(false);
    expect(screen.getByText('0 berselisih')).toBeTruthy();
  });

  it('calls onApplyReason with chosen reason and resets select', () => {
    const onApplyReason = vi.fn();
    renderBar({ onApplyReason });

    const trigger = screen.getByRole('button', {
      name: 'Pilih alasan selisih massal',
    }) as HTMLButtonElement;
    const applyBtn = screen.getByRole('button', { name: 'Terapkan' }) as HTMLButtonElement;

    expect(applyBtn.disabled).toBe(true);

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('option', { name: 'Barang Rusak' }));
    expect(applyBtn.disabled).toBe(false);
    expect(trigger).toHaveTextContent('Barang Rusak');

    fireEvent.click(applyBtn);

    expect(onApplyReason).toHaveBeenCalledTimes(1);
    expect(onApplyReason).toHaveBeenCalledWith('rusak');
    expect(trigger).toHaveTextContent('-- Pilih Alasan Massal --');
  });

  it('calls onRequestDelete and onClearSelection', () => {
    const onRequestDelete = vi.fn();
    const onClearSelection = vi.fn();
    renderBar({ onRequestDelete, onClearSelection });

    fireEvent.click(screen.getByRole('button', { name: 'Hapus' }));
    expect(onRequestDelete).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Batal Pilih/i }));
    expect(onClearSelection).toHaveBeenCalledTimes(1);
  });
});
