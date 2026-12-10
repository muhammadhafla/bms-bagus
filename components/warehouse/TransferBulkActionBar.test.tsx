import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TransferBulkActionBar } from './TransferBulkActionBar';

describe('TransferBulkActionBar', () => {
  it('renders nothing when selectedCount is 0', () => {
    const { container } = render(
      <TransferBulkActionBar
        selectedCount={0}
        onApplyQty={vi.fn()}
        onSetMaxQty={vi.fn()}
        onApplyCatatan={vi.fn()}
        onClearCatatan={vi.fn()}
        onRemoveSelected={vi.fn()}
        onClearSelection={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('applies fixed and percent qty via click and Enter, and triggers Penuhkan Stok & Batal Pilih', () => {
    const onApplyQty = vi.fn();
    const onSetMaxQty = vi.fn();
    const onClearSelection = vi.fn();

    render(
      <TransferBulkActionBar
        selectedCount={3}
        onApplyQty={onApplyQty}
        onSetMaxQty={onSetMaxQty}
        onApplyCatatan={vi.fn()}
        onClearCatatan={vi.fn()}
        onRemoveSelected={vi.fn()}
        onClearSelection={onClearSelection}
      />,
    );

    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('Barang Dipilih')).toBeTruthy();

    const fixedInput = screen.getByLabelText('Nilai qty kirim massal') as HTMLInputElement;
    fireEvent.change(fixedInput, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Terapkan' }));

    expect(onApplyQty).toHaveBeenCalledWith(12, 'fixed');
    expect(fixedInput.value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: '%' }));
    const pctInput = screen.getByLabelText('Persentase qty kirim massal') as HTMLInputElement;
    fireEvent.change(pctInput, { target: { value: '50' } });
    fireEvent.keyDown(pctInput, { key: 'Enter', code: 'Enter' });

    expect(onApplyQty).toHaveBeenCalledWith(50, 'percent');
    expect(pctInput.value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: /Penuhkan Stok/i }));
    expect(onSetMaxQty).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Batal Pilih/i }));
    expect(onClearSelection).toHaveBeenCalledTimes(1);
  });

  it('switches to Catatan mode, applies/clears catatan, and triggers Hapus', () => {
    const onApplyCatatan = vi.fn();
    const onClearCatatan = vi.fn();
    const onRemoveSelected = vi.fn();

    render(
      <TransferBulkActionBar
        selectedCount={2}
        onApplyQty={vi.fn()}
        onSetMaxQty={vi.fn()}
        onApplyCatatan={onApplyCatatan}
        onClearCatatan={onClearCatatan}
        onRemoveSelected={onRemoveSelected}
        onClearSelection={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Catatan' }));

    const noteInput = screen.getByLabelText('Catatan item massal') as HTMLInputElement;
    fireEvent.change(noteInput, { target: { value: 'Kardus #1' } });
    fireEvent.keyDown(noteInput, { key: 'Enter', code: 'Enter' });

    expect(onApplyCatatan).toHaveBeenCalledWith('Kardus #1');
    expect(noteInput.value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: /Kosongkan/i }));
    expect(onClearCatatan).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Hapus/i }));
    expect(onRemoveSelected).toHaveBeenCalledTimes(1);
  });
});
