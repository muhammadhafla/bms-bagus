import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TransferItemCart } from './TransferItemCart';
import type { TransferCartItem } from '@/lib/store/useTransferStore';

const sampleItems: TransferCartItem[] = [
  {
    inventory_id: 'inv-1',
    nama_barang: 'Minyak Goreng 1L',
    kode_barcode: '899123456',
    unit: 'pcs',
    stok_tersedia: 5,
    qty_kirim: 2,
    catatan: '',
    rak_lokasi: 'A1',
  },
  {
    inventory_id: 'inv-2',
    nama_barang: 'Gula Pasir 1Kg',
    kode_barcode: '899654321',
    unit: 'pack',
    stok_tersedia: 10,
    qty_kirim: 1,
    catatan: 'Kardus utuh',
    rak_lokasi: 'B2',
  },
];

function renderCart(overrides: Partial<React.ComponentProps<typeof TransferItemCart>> = {}) {
  const props: React.ComponentProps<typeof TransferItemCart> = {
    items: sampleItems,
    selectedIndex: null,
    editMode: null,
    editValue: '',
    setSelectedIndex: vi.fn(),
    setEditMode: vi.fn(),
    setEditValue: vi.fn(),
    handleEditSubmit: vi.fn(),
    handleEditKeyDown: vi.fn(),
    removeItem: vi.fn(),
    updateQty: vi.fn(),
    updateCatatan: vi.fn(),
    selectedIds: new Set<string>(),
    onToggleSelectRow: vi.fn(),
    onToggleSelectAll: vi.fn(),
    highlightedItemId: null,
    isMobileSelectionMode: false,
    onToggleMobileSelectionMode: vi.fn(),
    ...overrides,
  };
  return { ...render(<TransferItemCart {...props} />), props };
}

describe('TransferItemCart mobile UX', () => {
  it('hides mobile checkboxes by default and toggles selection mode via Pilih button', () => {
    const onToggleMobileSelectionMode = vi.fn();
    const { rerender, props } = renderCart({
      isMobileSelectionMode: false,
      onToggleMobileSelectionMode,
    });

    expect(screen.queryByRole('button', { name: 'Pilih' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Selesai' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Pilih' }));
    expect(onToggleMobileSelectionMode).toHaveBeenCalledTimes(1);

    rerender(<TransferItemCart {...props} isMobileSelectionMode={true} />);
    expect(screen.getByRole('button', { name: 'Selesai' })).toBeInTheDocument();
    expect(screen.getByText('Pilih Semua (2)')).toBeInTheDocument();
  });

  it('adjusts qty with stepper buttons and does not delete item when input is temporarily cleared', () => {
    const updateQty = vi.fn();
    const removeItem = vi.fn();
    renderCart({ updateQty, removeItem });

    const minusBtn = screen.getByRole('button', { name: 'Kurangi qty Minyak Goreng 1L' });
    const plusBtn = screen.getByRole('button', { name: 'Tambah qty Minyak Goreng 1L' });
    const qtyInput = screen.getByLabelText('Qty kirim Minyak Goreng 1L') as HTMLInputElement;

    fireEvent.click(plusBtn);
    expect(updateQty).toHaveBeenCalledWith('inv-1', 3);

    fireEvent.click(minusBtn);
    expect(updateQty).toHaveBeenCalledWith('inv-1', 1);

    // Clearing input temporarily must NOT call updateQty(id, 0) or removeItem
    updateQty.mockClear();
    fireEvent.focus(qtyInput);
    fireEvent.change(qtyInput, { target: { value: '' } });
    expect(updateQty).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();

    // Blur restores a valid positive qty
    fireEvent.blur(qtyInput);
    expect(qtyInput.value).toBe('2');
  });

  it('collapses empty note behind "+ Tambah catatan" and shows prefilled note input directly', () => {
    renderCart();

    expect(screen.queryByLabelText('Catatan Minyak Goreng 1L')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Catatan Gula Pasir 1Kg')).toHaveValue('Kardus utuh');

    fireEvent.click(screen.getByRole('button', { name: /\+ Tambah catatan/i }));
    expect(screen.getByLabelText('Catatan Minyak Goreng 1L')).toBeInTheDocument();
  });
});
