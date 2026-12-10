import { renderHook, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useTransferShortcuts } from './useTransferShortcuts';
import type { TransferCartItem } from '@/lib/store/useTransferStore';

const mockItems: TransferCartItem[] = [
  {
    inventory_id: 'inv-1',
    kode_barcode: '123456',
    nama_barang: 'Produk A',
    unit: 'pcs',
    qty_kirim: 2,
    stok_tersedia: 10,
    catatan: '',
  },
];

describe('useTransferShortcuts', () => {
  it('ignores repeated F9 keydown events and triggers handleSimpan once on normal F9', () => {
    const handleSimpan = vi.fn();

    renderHook(() =>
      useTransferShortcuts({
        items: mockItems,
        setSelectedIndex: vi.fn(),
        setEditMode: vi.fn(),
        setEditValue: vi.fn(),
        removeItem: vi.fn(),
        selectedIndex: null,
        setShowResetConfirm: vi.fn(),
        handleSimpan,
        submitting: false,
        enabled: true,
      }),
    );

    fireEvent.keyDown(document.body, { key: 'F9', code: 'F9', repeat: true });
    expect(handleSimpan).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { key: 'F9', code: 'F9', repeat: false });
    expect(handleSimpan).toHaveBeenCalledTimes(1);
  });

  it('blocks F9 when submitting is true', () => {
    const handleSimpan = vi.fn();

    renderHook(() =>
      useTransferShortcuts({
        items: mockItems,
        setSelectedIndex: vi.fn(),
        setEditMode: vi.fn(),
        setEditValue: vi.fn(),
        removeItem: vi.fn(),
        selectedIndex: null,
        setShowResetConfirm: vi.fn(),
        handleSimpan,
        submitting: true,
        enabled: true,
      }),
    );

    fireEvent.keyDown(document.body, { key: 'F9', code: 'F9', repeat: false });
    expect(handleSimpan).not.toHaveBeenCalled();
  });

  it('clears bulk selection on Escape when hasSelection is true', () => {
    const setSelectedIndex = vi.fn();
    const setEditMode = vi.fn();
    const onClearSelection = vi.fn();

    renderHook(() =>
      useTransferShortcuts({
        items: mockItems,
        setSelectedIndex,
        setEditMode,
        setEditValue: vi.fn(),
        removeItem: vi.fn(),
        selectedIndex: 0,
        setShowResetConfirm: vi.fn(),
        handleSimpan: vi.fn(),
        submitting: false,
        enabled: true,
        hasSelection: true,
        onClearSelection,
      }),
    );

    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' });
    expect(setEditMode).toHaveBeenCalledWith(null);
    expect(setSelectedIndex).toHaveBeenCalledWith(null);
    expect(onClearSelection).toHaveBeenCalledTimes(1);
  });
});
