import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ItemCart } from './ItemCart';
import { useTableNavigation } from '@/components/inventory/useTableNavigation';
import { useBulkPrintStore } from '@/lib/store';
import type { InventoryItem } from '@/types/inventory';

function BulkPrintCartHarness() {
  const { items, updateQty, removeItem } = useBulkPrintStore();
  const focusInput = vi.fn();

  const {
    selectedIndex,
    setSelectedIndex,
    editMode,
    setEditMode,
    editValue,
    setEditValue,
    handleEditSubmit,
    handleEditKeyDown,
  } = useTableNavigation({
    items,
    onRemoveItem: removeItem,
    onUpdateQty: updateQty,
    focusInput,
  });

  return (
    <ItemCart
      items={items}
      selectedIndex={selectedIndex}
      editMode={editMode as 'qty' | null}
      editValue={editValue}
      setSelectedIndex={setSelectedIndex}
      setEditMode={setEditMode}
      setEditValue={setEditValue}
      handleEditSubmit={handleEditSubmit}
      handleEditKeyDown={handleEditKeyDown}
      updateQty={updateQty}
      removeItem={removeItem}
    />
  );
}

describe('BulkPrint ItemCart + useTableNavigation + useBulkPrintStore', () => {
  beforeEach(() => {
    useBulkPrintStore.getState().reset();
  });

  it('allows editing qty inline via Enter and blur even when added from purchasing CartItem payload', () => {
    const purchaseCartLikeItem = {
      id: 'inv-1',
      kode_barcode: '899000111',
      nama_barang: 'Kopi Sachet',
      harga_jual: 15000,
      harga_beli_terakhir: 10000,
      diskon: 0,
      stok: 20,
      minimum_stock: 2,
      kategori: { id: 'cat-1', nama: 'Minuman' },
      lineId: 'inv-1:1734000000000:1',
      harga_final: 10000,
      subtotal: 20000,
    };

    useBulkPrintStore.getState().addItem(purchaseCartLikeItem as unknown as InventoryItem, 2);

    render(<BulkPrintCartHarness />);

    // Click qty button in desktop table (first match is desktop table button)
    const qtyButtons = screen.getAllByRole('button', { name: '2' });
    fireEvent.click(qtyButtons[0]);

    const input = screen.getAllByRole('textbox')[0];
    fireEvent.change(input, { target: { value: '7' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(useBulkPrintStore.getState().items[0].qty).toBe(7);
    expect(screen.getAllByRole('button', { name: '7' }).length).toBeGreaterThan(0);

    // Edit again and commit via blur
    fireEvent.click(screen.getAllByRole('button', { name: '7' })[0]);
    const inputAfter = screen.getAllByRole('textbox')[0];
    fireEvent.change(inputAfter, { target: { value: '12' } });
    fireEvent.blur(inputAfter);

    expect(useBulkPrintStore.getState().items[0].qty).toBe(12);
    expect(screen.getAllByRole('button', { name: '12' }).length).toBeGreaterThan(0);
  });

  it('allows editing qty inline even if legacy state still holds lineId', () => {
    useBulkPrintStore.setState({
      items: [
        {
          id: 'inv-legacy-ui',
          kode_barcode: '899000222',
          nama_barang: 'Teh Botol',
          harga_jual: 5000,
          diskon: 0,
          stok: 10,
          qty: 3,
          lineId: 'inv-legacy-ui:old:2',
        } as unknown as ReturnType<typeof useBulkPrintStore.getState>['items'][number],
      ],
    });

    render(<BulkPrintCartHarness />);

    fireEvent.click(screen.getAllByRole('button', { name: '3' })[0]);
    const input = screen.getAllByRole('textbox')[0];
    fireEvent.change(input, { target: { value: '8' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(useBulkPrintStore.getState().items[0].qty).toBe(8);
  });
});
