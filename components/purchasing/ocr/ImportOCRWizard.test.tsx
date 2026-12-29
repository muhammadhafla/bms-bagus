import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ImportOCRWizard from '../ImportOCRWizard';
import { ConfirmProvider } from '@/components/ui';
import { resetOverlayBackManagerForTests } from '@/lib/navigation/overlayBackManager';

vi.mock('next/navigation', () => ({
  usePathname: () => '/purchasing',
}));

function renderWithConfirm(ui: React.ReactElement) {
  return render(<ConfirmProvider>{ui}</ConfirmProvider>);
}

const mocks = vi.hoisted(() => ({
  fetchApi: vi.fn(),
  prepareOcrImage: vi.fn(),
  getAllForMatching: vi.fn(),
  getAllCategories: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    info: (...args: unknown[]) => mocks.toastInfo(...args),
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock('@/lib/fetchApi', () => ({
  fetchApi: (...args: unknown[]) => mocks.fetchApi(...args),
}));

vi.mock('@/lib/utils/ocr-image', () => ({
  OCR_FILE_INPUT_ACCEPT: 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif',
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
  resolveDefaultKategori: (cats: Array<{ is_default?: boolean }> | null | undefined) =>
    cats?.find((c) => c.is_default === true) ?? null,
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
      data: [{ id: 'cat-1', nama: 'Umum', is_default: true }],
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
    renderWithConfirm(<ImportOCRWizard {...baseProps} initialFiles={[file]} />);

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
    renderWithConfirm(<ImportOCRWizard {...baseProps} initialFiles={[file]} />);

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
    renderWithConfirm(<ImportOCRWizard {...baseProps} onClose={onClose} />);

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

describe('ImportOCRWizard mobile back guard', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.clearAllMocks();
    resetOverlayBackManagerForTests();
    window.history.replaceState({ __NA: true }, '', '/purchasing');
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: query === '(max-width: 1023px)',
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    mocks.prepareOcrImage.mockResolvedValue({
      mimeType: 'image/jpeg',
      base64: 'ZmFrZQ==',
      dataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
      width: 900,
      height: 1200,
      sizeBytes: 12000,
    });
    mocks.getAllForMatching.mockResolvedValue({ data: [], error: null });
    mocks.getAllCategories.mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => {
    resetOverlayBackManagerForTests();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: originalMatchMedia,
    });
    vi.restoreAllMocks();
  });

  it('does not call history.back() when scanning starts/finishes, and holds back during scan', async () => {
    let resolveScan!: (value: unknown) => void;
    let postScanStarted = false;
    mocks.fetchApi.mockImplementation((url: string, init?: { method?: string }) => {
      if (init?.method === 'POST' && String(url).includes('/api/purchasing/ocr-invoice')) {
        postScanStarted = true;
        return new Promise((resolve) => {
          resolveScan = resolve;
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ configured: true, models: { default: 'gemini-flash', accurate: null } }),
      });
    });

    const pushSpy = vi.spyOn(window.history, 'pushState');
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    const onClose = vi.fn();
    const file = new File(['fake'], 'nota.jpg', { type: 'image/jpeg' });

    renderWithConfirm(<ImportOCRWizard {...baseProps} onClose={onClose} initialFiles={[file]} />);

    await waitFor(() => {
      expect(postScanStarted).toBe(true);
    });

    // Only 1 initial sentinel push; no history.back() triggered by isScanning: false -> true
    expect(pushSpy).toHaveBeenCalledTimes(1);
    expect(backSpy).not.toHaveBeenCalled();

    // Pressing Back during active scan must keep modal open and notify user
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(mocks.toastInfo).toHaveBeenCalledTimes(1);
    expect(pushSpy).toHaveBeenCalledTimes(2);

    // Finish scan -> still no spurious history.back()
    act(() => {
      resolveScan({
        ok: true,
        json: async () => ({
          data: {
            items: [],
            warnings: [],
            header: {},
            modelUsed: 'gemini-flash',
            durationMs: 100,
          },
        }),
      });
    });
    await waitFor(() => {
      expect(screen.queryByText(/Memproses/i)).not.toBeInTheDocument();
    });
    expect(backSpy).not.toHaveBeenCalled();
  });

  it('toggles close confirm banner on repeated Back presses without discarding queued photos', async () => {
    const onClose = vi.fn();
    renderWithConfirm(<ImportOCRWizard {...baseProps} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: /Opsi lanjutan/i }));
    fireEvent.click(screen.getByLabelText(/Tunda scan/i));

    const fileInput = screen.getByLabelText('Pilih file foto nota');
    const file = new File(['fake'], 'nota.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Mulai Scan \(1\)/i })).toBeInTheDocument();
    });

    // Back #1: opens confirmation banner and stays in modal
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/1 foto nota yang diantrekan/i);
    expect(onClose).not.toHaveBeenCalled();

    // Back #2: dismisses confirmation banner and STILL stays in modal
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
