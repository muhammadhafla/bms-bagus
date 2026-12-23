import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ImportOCRWizard from '../ImportOCRWizard';

const mocks = vi.hoisted(() => ({
  fetchApi: vi.fn(),
  prepareOcrImage: vi.fn(),
  getAllForMatching: vi.fn(),
  getAllCategories: vi.fn(),
}));

vi.mock('@/lib/fetchApi', () => ({
  fetchApi: (...args: unknown[]) => mocks.fetchApi(...args),
}));

vi.mock('@/lib/utils/ocr-image', () => ({
  isSupportedOcrImageFile: () => true,
  prepareOcrImage: (...args: unknown[]) => mocks.prepareOcrImage(...args),
}));

vi.mock('@/lib/api', () => ({
  inventoryApi: {
    getAllForMatching: () => mocks.getAllForMatching(),
    createBatch: vi.fn(),
  },
  kategoriApi: {
    getAll: () => mocks.getAllCategories(),
  },
  purchasesApi: {
    getSupplierItemHints: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/lib/api/ocr-aliases', () => ({
  ocrAliasesApi: {
    getSupplierOcrContext: vi.fn().mockResolvedValue({ customNote: '', aliases: [] }),
    updateSupplierOcrCustomNote: vi.fn().mockResolvedValue(undefined),
    upsertSupplierOcrAliases: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/lib/auth', () => ({
  useAuthStore: (selector: (s: { isAdmin: () => boolean }) => boolean) =>
    selector({ isAdmin: () => false }),
}));

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => true,
}));

const baseProps = {
  open: true,
  currentHeader: {
    tanggal: '2026-12-23',
    nomorNota: '',
    supplierId: null,
    diskonGlobalMode: 'rp' as const,
    diskonGlobalValue: 0,
    totalSupplier: 0,
  },
  suppliers: [{ id: 'sup-1', nama: 'Toko Sumber' }],
  onClose: vi.fn(),
  onComplete: vi.fn(),
};

describe('ImportOCRWizard guards and flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.prepareOcrImage.mockResolvedValue({
      mimeType: 'image/jpeg',
      base64: 'ZmFrZQ==',
      dataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
      width: 900,
      height: 1200,
      sizeBytes: 12000,
    });
    mocks.getAllForMatching.mockResolvedValue({
      data: [
        {
          id: 'inv-1',
          nama_barang: 'Pulpen Hitam Standard',
          kode_barcode: '899123456',
          harga_beli_terakhir: 2000,
          harga_jual: 3000,
          is_discontinued: false,
        },
      ],
    });
    mocks.getAllCategories.mockResolvedValue({
      data: [{ id: 'cat-1', nama: 'Umum' }],
    });
    mocks.fetchApi.mockImplementation((url: string, init?: { method?: string }) => {
      if (init?.method === 'GET') {
        return Promise.resolve({
          ok: true,
          json: async () => ({ data: { modelDefault: 'm1', modelAccurate: 'm2' } }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          data: {
            supplier_nama: 'Toko Sumber',
            nomor_nota: 'INV-123',
            tanggal: '2026-12-23',
            total_nota: 2000,
            diskon_global_mode: 'rp',
            diskon_global_value: 0,
            items: [
              {
                nama_barang: 'Pulpen Hitam Standard',
                raw_text: 'Pulpen Hitam Standard 1x2000',
                satuan_raw: 'pcs',
                qty: 1,
                harga_beli: 2000,
                is_highlighted: false,
                highlight_color: null,
                diskon_mode: 'rp',
                diskon_value: 0,
                subtotal_nota: 2000,
                confidence: 'high',
                catatan: null,
                page_index: 0,
              },
            ],
            peringatan: [],
          },
          meta: { modelUsed: 'm1', mode: 'default', durationMs: 500 },
        }),
      });
    });
  });

  it('supports returning from Kelola Foto without rescanning when photos are unchanged, and confirms rescan after manual edit', async () => {
    const file = new File(['fake'], 'nota.jpg', { type: 'image/jpeg' });
    render(<ImportOCRWizard {...baseProps} initialFiles={[file]} />);

    // Wait for scan result
    await waitFor(() => {
      expect(screen.getByText(/Pulpen Hitam Standard/i)).toBeInTheDocument();
    });

    // Go to Kelola Foto and back without rescanning
    fireEvent.click(screen.getAllByRole('button', { name: /Kelola Foto/i })[0]);
    expect(screen.getByRole('button', { name: /Kembali ke Hasil/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Kembali ke Hasil/i }));
    await waitFor(() => {
      expect(screen.getByText(/Pulpen Hitam Standard/i)).toBeInTheDocument();
    });

    // Expand row & make manual edit, then click Scan Teliti -> confirm banner appears
    fireEvent.click(screen.getByRole('button', { name: /Ubah baris 1/i }));
    const qtyInput = screen.getByLabelText('Qty');
    fireEvent.focus(qtyInput);
    fireEvent.change(qtyInput, { target: { value: '3' } });

    fireEvent.click(screen.getAllByRole('button', { name: /Scan Teliti/i })[0]);
    expect(screen.getByRole('alert')).toHaveTextContent(/editan manual/i);
    fireEvent.click(screen.getByRole('button', { name: /Tetap Gunakan Hasil/i }));
    expect(screen.queryByText(/editan manual/i)).not.toBeInTheDocument();
  });

  it('blocks premature import while a "Barang Baru" row is pinned and shows inline error when name is empty', async () => {
    const file = new File(['fake'], 'nota.jpg', { type: 'image/jpeg' });
    render(<ImportOCRWizard {...baseProps} initialFiles={[file]} />);

    await waitFor(() => {
      expect(screen.getByText(/Pulpen Hitam Standard/i)).toBeInTheDocument();
    });

    // Open row and switch to Barang Baru inside Perlu Dicek tab
    fireEvent.click(screen.getByRole('tab', { name: /Perlu Dicek/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Semua/i }));
    fireEvent.click(screen.getByRole('button', { name: /Ubah baris 1/i }));
    fireEvent.click(screen.getByRole('button', { name: /Barang Baru/i }));

    // Clear name and click Masukkan ke Keranjang -> inline alert appears
    const nameInput = screen.getByLabelText(/Nama Barang Baru/i);
    fireEvent.change(nameInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Masukkan ke Keranjang/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Nama barang baru wajib diisi/i);
    });
  });

  it('asks for confirmation when closing modal in queued mode with photos', async () => {
    const onClose = vi.fn();
    render(<ImportOCRWizard {...baseProps} onClose={onClose} />);

    // Enable defer auto-scan in Opsi lanjutan
    fireEvent.click(screen.getByRole('button', { name: /Opsi lanjutan/i }));
    fireEvent.click(screen.getByLabelText(/Tunda scan/i));

    const fileInput = screen.getByLabelText('Pilih file foto nota');
    const file = new File(['fake'], 'nota.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Mulai Scan \(1\)/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Tutup modal Scan Nota/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/1 foto nota yang diantrekan/i);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Tutup & Buang/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
