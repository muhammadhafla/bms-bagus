import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BulkDiscontinueConfirmModal } from './BulkDiscontinueConfirmModal';
import { InventoryItem } from '@/types/inventory';
import { inventoryApi } from '@/lib/api';
import { toast } from 'sonner';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/api', () => ({
  inventoryApi: {
    setDiscontinuedBatch: vi.fn(),
  },
}));

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/ui')>();
  return {
    ...actual,
    Modal: ({
      isOpen,
      title,
      children,
    }: {
      isOpen: boolean;
      title?: string;
      children: React.ReactNode;
    }) =>
      isOpen ? (
        <div role="dialog" aria-label={title}>
          <h2>{title}</h2>
          {children}
        </div>
      ) : null,
  };
});

function makeItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'item-1',
    nama_barang: 'Pulpen Hitam',
    kode_barcode: 'BRG-001',
    harga_jual: 5000,
    stok: 0,
    diskon: 0,
    is_discontinued: false,
    ...overrides,
  };
}

describe('BulkDiscontinueConfirmModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows stock warning and stock badge when discontinuing items with stok > 0 and still allows submit', async () => {
    vi.mocked(inventoryApi.setDiscontinuedBatch).mockResolvedValueOnce({
      data: {
        success: true,
        updated_count: 2,
        skipped_count: 0,
        is_discontinued: true,
      },
      error: null,
    });

    const onSuccess = vi.fn();
    const onClose = vi.fn();

    render(
      <BulkDiscontinueConfirmModal
        isOpen
        onClose={onClose}
        targetDiscontinued
        onSuccess={onSuccess}
        selectedItems={[
          makeItem({ id: 'a1', nama_barang: 'Buku Tulis', stok: 12 }),
          makeItem({ id: 'a2', nama_barang: 'Penghapus', stok: 0 }),
        ]}
      />,
    );

    expect(screen.getByText('Konfirmasi Discontinue Massal')).toBeTruthy();
    expect(
      screen.getByText(/Peringatan: 1 barang masih memiliki stok > 0/i),
    ).toBeTruthy();
    expect(screen.getByText('Stok: 12')).toBeTruthy();
    expect(screen.getByText('Buku Tulis')).toBeTruthy();
    expect(screen.getByText('Penghapus')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Ya, Discontinue \(2\)/i }));

    await waitFor(() => {
      expect(inventoryApi.setDiscontinuedBatch).toHaveBeenCalledWith(
        ['a1', 'a2'],
        true,
      );
      expect(toast.success).toHaveBeenCalledWith(
        'Berhasil 2 barang di-discontinue.',
      );
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('filters out already-matching items in mixed selection and shows skipped info', async () => {
    vi.mocked(inventoryApi.setDiscontinuedBatch).mockResolvedValueOnce({
      data: {
        success: true,
        updated_count: 1,
        skipped_count: 0,
        is_discontinued: true,
      },
      error: null,
    });

    render(
      <BulkDiscontinueConfirmModal
        isOpen
        onClose={vi.fn()}
        targetDiscontinued
        selectedItems={[
          makeItem({ id: 'a1', nama_barang: 'Item Aktif', is_discontinued: false }),
          makeItem({
            id: 'd1',
            nama_barang: 'Item Sudah Discontinued',
            is_discontinued: true,
          }),
        ]}
      />,
    );

    expect(screen.getByText('Item Aktif')).toBeTruthy();
    expect(screen.queryByText('Item Sudah Discontinued')).toBeNull();
    expect(
      screen.getByText(/1 barang dilewati karena sudah berstatus Discontinued/i),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Ya, Discontinue \(1\)/i }));

    await waitFor(() => {
      expect(inventoryApi.setDiscontinuedBatch).toHaveBeenCalledWith(['a1'], true);
    });
  });

  it('shows reactivation copy without stock warning and submits isDiscontinued=false', async () => {
    vi.mocked(inventoryApi.setDiscontinuedBatch).mockResolvedValueOnce({
      data: {
        success: true,
        updated_count: 1,
        skipped_count: 0,
        is_discontinued: false,
      },
      error: null,
    });

    const onSuccess = vi.fn();
    const onClose = vi.fn();

    render(
      <BulkDiscontinueConfirmModal
        isOpen
        onClose={onClose}
        targetDiscontinued={false}
        onSuccess={onSuccess}
        selectedItems={[
          makeItem({
            id: 'd1',
            nama_barang: 'Barang Lama',
            stok: 5,
            is_discontinued: true,
          }),
        ]}
      />,
    );

    expect(screen.getByText('Konfirmasi Aktifkan Massal')).toBeTruthy();
    expect(
      screen.getByText(/1 barang akan diaktifkan kembali/i),
    ).toBeTruthy();
    expect(screen.queryByText(/Peringatan:/i)).toBeNull();
    expect(screen.queryByText(/Stok: 5/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Ya, Aktifkan \(1\)/i }));

    await waitFor(() => {
      expect(inventoryApi.setDiscontinuedBatch).toHaveBeenCalledWith(['d1'], false);
      expect(toast.success).toHaveBeenCalledWith(
        'Berhasil 1 barang diaktifkan kembali.',
      );
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
