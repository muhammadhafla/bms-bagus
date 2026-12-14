import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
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
  it('renders nothing when selectedCount is 0', () => {
    const { container } = renderBar({ selectedCount: 0, eligibleReasonCount: 0 });
    expect(container.firstChild).toBeNull();
  });

  it('disables reason select and Terapkan when eligibleReasonCount is 0', () => {
    renderBar({ selectedCount: 2, eligibleReasonCount: 0 });

    const select = screen.getByLabelText('Pilih alasan selisih massal') as HTMLSelectElement;
    const applyBtn = screen.getByRole('button', { name: 'Terapkan' }) as HTMLButtonElement;
    const deleteBtn = screen.getByRole('button', { name: 'Hapus' }) as HTMLButtonElement;

    expect(select.disabled).toBe(true);
    expect(applyBtn.disabled).toBe(true);
    expect(deleteBtn.disabled).toBe(false);
    expect(screen.getByText('0 berselisih')).toBeTruthy();
  });

  it('calls onApplyReason with chosen reason and resets select', () => {
    const onApplyReason = vi.fn();
    renderBar({ onApplyReason });

    const select = screen.getByLabelText('Pilih alasan selisih massal') as HTMLSelectElement;
    const applyBtn = screen.getByRole('button', { name: 'Terapkan' }) as HTMLButtonElement;

    expect(applyBtn.disabled).toBe(true);

    fireEvent.change(select, { target: { value: 'rusak' } });
    expect(applyBtn.disabled).toBe(false);

    fireEvent.click(applyBtn);

    expect(onApplyReason).toHaveBeenCalledTimes(1);
    expect(onApplyReason).toHaveBeenCalledWith('rusak');
    expect(select.value).toBe('');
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
