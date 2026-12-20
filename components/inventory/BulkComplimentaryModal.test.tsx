import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BulkComplimentaryModal } from './BulkComplimentaryModal';
import type { InventoryItem } from '@/types/inventory';

const { bulkSetMock, searchMock, toastSuccessMock, toastErrorMock } = vi.hoisted(() => ({
  bulkSetMock: vi.fn(),
  searchMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  complimentaryApi: {
    bulkSet: bulkSetMock,
  },
  inventoryApi: {
    search: searchMock,
  },
}));

vi.mock('sonner', () => ({
  toast: {
    success: toastSuccessMock,
    error: toastErrorMock,
  },
}));

vi.mock('@/components/ui', () => ({
  Modal: ({ isOpen, title, children }: { isOpen: boolean; title: string; children: React.ReactNode }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    ) : null,
  Button: ({
    children,
    onClick,
    disabled,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  Spinner: () => <span>loading</span>,
}));

const selectedItems: InventoryItem[] = [
  { id: 'toy-1', nama_barang: 'Mainan Pistol', kode_barcode: 'TOY1', harga_jual: 50000, stok: 10, diskon: 0 },
  { id: 'toy-2', nama_barang: 'Mainan Mobil', kode_barcode: 'TOY2', harga_jual: 80000, stok: 5, diskon: 0 },
];

describe('BulkComplimentaryModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchMock.mockResolvedValue({
      data: [
        {
          id: 'bat-aa',
          nama_barang: 'Baterai AA',
          kode_barcode: 'BAT-AA',
          harga_jual: 3000,
          stok: 50,
          diskon: 0,
          has_complimentary_items: false,
        },
      ],
      error: null,
    });
  });

  it('disables submit until at least one item is added in upsert mode, then calls bulkSet', async () => {
    const onSuccess = vi.fn();
    const onClose = vi.fn();
    bulkSetMock.mockResolvedValueOnce({
      data: {
        success: true,
        mode: 'upsert',
        updated_parents: 2,
        rules_affected: 2,
        skipped_self_refs: 0,
        skipped_as_child: 0,
      },
      error: null,
    });

    render(
      <BulkComplimentaryModal
        isOpen={true}
        onClose={onClose}
        selectedItems={selectedItems}
        onSuccess={onSuccess}
      />,
    );

    const saveBtn = screen.getByRole('button', { name: /Simpan Aturan Pelengkap/i });
    expect((saveBtn as HTMLButtonElement).disabled).toBe(true);

    const searchInput = screen.getByLabelText(/Tambah Barang Pelengkap/i);
    fireEvent.change(searchInput, { target: { value: 'Baterai' } });

    const option = await screen.findByText('Baterai AA');
    fireEvent.click(option);

    expect((saveBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(bulkSetMock).toHaveBeenCalledWith(['toy-1', 'toy-2'], 'upsert', [
        { child_inventory_id: 'bat-aa', qty: 1 },
      ]);
      expect(toastSuccessMock).toHaveBeenCalled();
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('supports clear mode without adding items and shows skipped notes in toast', async () => {
    bulkSetMock.mockResolvedValueOnce({
      data: {
        success: true,
        mode: 'clear',
        updated_parents: 1,
        rules_affected: 2,
        skipped_self_refs: 0,
        skipped_as_child: 1,
      },
      error: null,
    });

    render(
      <BulkComplimentaryModal
        isOpen={true}
        onClose={vi.fn()}
        selectedItems={selectedItems}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: /Hapus Semua Pelengkap/i }));
    const clearBtn = screen.getByRole('button', { name: /Hapus Semua Pelengkap/i });
    expect((clearBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(clearBtn);

    await waitFor(() => {
      expect(bulkSetMock).toHaveBeenCalledWith(['toy-1', 'toy-2'], 'clear', []);
      expect(toastSuccessMock).toHaveBeenCalledWith(expect.stringContaining('1 barang dilewati'));
    });
  });
});
