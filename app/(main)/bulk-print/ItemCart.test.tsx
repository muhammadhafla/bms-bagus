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

  it('displays active promo price, strikethrough base price, and Promo badge', () => {
    useBulkPrintStore.setState({
      items: [
        {
          id: 'item-promo',
          kode_barcode: 'SE-RU5SJF5C',
          nama_barang: 'Ando Almare 37/41',
          harga_jual: 219900,
          diskon: 0,
          stok: 10,
          qty: 2,
        } as unknown as ReturnType<typeof useBulkPrintStore.getState>['items'][number],
        {
          id: 'item-fallback',
          kode_barcode: 'BRG-002',
          nama_barang: 'Sandal Diskon Item',
          harga_jual: 50000,
          diskon: 5000,
          stok: 10,
          qty: 1,
        } as unknown as ReturnType<typeof useBulkPrintStore.getState>['items'][number],
      ],
    });

    render(
      <ItemCart
        items={useBulkPrintStore.getState().items}
        selectedIndex={null}
        editMode={null}
        editValue={0}
        setSelectedIndex={vi.fn()}
        setEditMode={vi.fn()}
        setEditValue={vi.fn()}
        handleEditSubmit={vi.fn()}
        handleEditKeyDown={vi.fn()}
        updateQty={vi.fn()}
        removeItem={vi.fn()}
        activePromosMap={{ 'item-promo': 20900 }}
      />,
    );

    expect(screen.getAllByText(/199\.000/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/219\.900/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Promo -/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/45\.000/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Diskon -/).length).toBeGreaterThan(0);
  });

  it('renders accessible delete buttons for desktop and mobile that pass item.id', () => {
    const onRemove = vi.fn();
    useBulkPrintStore.setState({
      items: [
        {
          id: 'item-del-1',
          kode_barcode: '899000333',
          nama_barang: 'Sabun Cair',
          harga_jual: 25000,
          diskon: 0,
          stok: 5,
          qty: 2,
        } as unknown as ReturnType<typeof useBulkPrintStore.getState>['items'][number],
      ],
    });

    render(
      <ItemCart
        items={useBulkPrintStore.getState().items}
        selectedIndex={null}
        editMode={null}
        editValue={0}
        setSelectedIndex={vi.fn()}
        setEditMode={vi.fn()}
        setEditValue={vi.fn()}
        handleEditSubmit={vi.fn()}
        handleEditKeyDown={vi.fn()}
        updateQty={vi.fn()}
        removeItem={onRemove}
      />,
    );

    const deleteButtons = screen.getAllByRole('button', { name: 'Hapus Sabun Cair' });
    expect(deleteButtons).toHaveLength(2);
    expect(deleteButtons[0]).toHaveAttribute('type', 'button');
    expect(deleteButtons[1]).toHaveAttribute('type', 'button');

    fireEvent.click(deleteButtons[0]);
    fireEvent.click(deleteButtons[1]);
    expect(onRemove).toHaveBeenCalledTimes(2);
    expect(onRemove).toHaveBeenNthCalledWith(1, 'item-del-1');
    expect(onRemove).toHaveBeenNthCalledWith(2, 'item-del-1');
  });
});
