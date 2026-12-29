import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BulkCategoryModal } from './BulkCategoryModal';
import { InventoryItem } from '@/types/inventory';
import { inventoryApi, kategoriApi } from '@/lib/api';
import { toast } from 'sonner';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/api', () => ({
  inventoryApi: {
    updateCategoryBatch: vi.fn(),
  },
  kategoriApi: {
    getByName: vi.fn(),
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
    stok: 10,
    diskon: 0,
    is_discontinued: false,
    ...overrides,
  };
}

describe('BulkCategoryModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('disables submit button when no category is selected and has no empty option', () => {
    render(
      <BulkCategoryModal
        isOpen
        onClose={vi.fn()}
        selectedItems={[makeItem()]}
        kategoriList={['Alat Tulis', 'Buku']}
      />,
    );

    expect(screen.queryByText(/Tanpa Kategori/i)).toBeNull();
    const submitBtn = screen.getByRole('button', { name: 'Terapkan' });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('filters inline categories by search query and toggles selected items list', () => {
    render(
      <BulkCategoryModal
        isOpen
        onClose={vi.fn()}
        selectedItems={[makeItem({ nama_barang: 'Pulpen Hitam' })]}
        kategoriList={['Alat Tulis', 'Buku', 'Mainan']}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText('Cari kategori...'), {
      target: { value: 'buk' },
    });
    expect(screen.getByRole('radio', { name: 'Buku' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Mainan' })).toBeNull();

    // Selected items list starts collapsed
    expect(screen.queryByText('Pulpen Hitam')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: /Lihat daftar 1 barang dipilih/i }),
    );
    expect(screen.getByText('Pulpen Hitam')).toBeTruthy();
  });

  it('skips items already in target category (both object and string shapes) and disables when all match', () => {
    render(
      <BulkCategoryModal
        isOpen
        onClose={vi.fn()}
        selectedItems={[
          makeItem({
            id: '1',
            id_kategori: { id: 'kat-1', nama: 'Alat Tulis' },
          }),
          makeItem({
            id: '2',
            id_kategori: 'Alat Tulis',
          }),
        ]}
        kategoriList={['Alat Tulis', 'Buku']}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Alat Tulis' }));

    expect(
      screen.getByText(
        'Seluruh barang sudah berada di kategori "Alat Tulis".',
      ),
    ).toBeTruthy();

    const submitBtn = screen.getByRole('button', { name: 'Terapkan (0)' });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('updates only eligible items, shows skipped info, and calls onSuccess & onClose', async () => {
    vi.mocked(kategoriApi.getByName).mockResolvedValueOnce({
      data: { id: 'kat-2', nama: 'Buku', is_default: false, created_at: null },
      error: null,
    });
    vi.mocked(inventoryApi.updateCategoryBatch).mockResolvedValueOnce({
      data: { updated_count: 1 },
      error: null,
    });

    const onSuccess = vi.fn();
    const onClose = vi.fn();

    render(
      <BulkCategoryModal
        isOpen
        onClose={onClose}
        onSuccess={onSuccess}
        selectedItems={[
          makeItem({
            id: 'item-1',
            nama_barang: 'Pulpen Hitam',
            id_kategori: { id: 'kat-1', nama: 'Alat Tulis' },
          }),
          makeItem({
            id: 'item-2',
            nama_barang: 'Buku Tulis',
            id_kategori: { id: 'kat-2', nama: 'Buku' },
          }),
        ]}
        kategoriList={['Alat Tulis', 'Buku']}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Buku' }));

    expect(
      screen.getByText(
        '1 barang dilewati karena sudah berada di kategori "Buku".',
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Terapkan (1)' }));

    await waitFor(() => {
      expect(kategoriApi.getByName).toHaveBeenCalledWith('Buku');
      expect(inventoryApi.updateCategoryBatch).toHaveBeenCalledWith(
        ['item-1'],
        'kat-2',
      );
      expect(toast.success).toHaveBeenCalledWith(
        'Berhasil memindahkan 1 barang ke "Buku" (1 dilewati).',
      );
      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('shows warning instead of success toast when updateCategoryBatch updates 0 rows', async () => {
    vi.mocked(kategoriApi.getByName).mockResolvedValueOnce({
      data: { id: 'kat-2', nama: 'Buku', is_default: false, created_at: null },
      error: null,
    });
    vi.mocked(inventoryApi.updateCategoryBatch).mockResolvedValueOnce({
      data: { updated_count: 0 },
      error: null,
    });

    const onSuccess = vi.fn();
    const onClose = vi.fn();

    render(
      <BulkCategoryModal
        isOpen
        onClose={onClose}
        onSuccess={onSuccess}
        selectedItems={[
          makeItem({
            id: 'item-1',
            id_kategori: { id: 'kat-1', nama: 'Alat Tulis' },
          }),
        ]}
        kategoriList={['Alat Tulis', 'Buku']}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Buku' }));
    fireEvent.click(screen.getByRole('button', { name: 'Terapkan (1)' }));

    await waitFor(() => {
      expect(toast.warning).toHaveBeenCalledTimes(1);
      expect(toast.success).not.toHaveBeenCalled();
      expect(onSuccess).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});
