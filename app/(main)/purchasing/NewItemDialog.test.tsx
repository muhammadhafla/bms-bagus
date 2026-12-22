import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NewItemDialog } from './NewItemDialog';
import { kategoriApi } from '@/lib/api';

vi.mock('@/lib/api', () => ({
  kategoriApi: {
    getOrCreate: vi.fn(),
  },
}));

vi.mock('@/lib/hooks/useKategoris', () => ({
  useKategoris: () => ({
    data: [
      { id: 'cat-1', nama: 'Umum' },
      { id: 'cat-2', nama: 'Alat Tulis' },
      { id: 'cat-3', nama: 'Sandal' },
    ],
  }),
}));

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => true,
}));

vi.mock('react-hotkeys-hook', () => ({
  useHotkeys: vi.fn(),
}));

vi.mock('@/components/ui/PriceInput', () => ({
  PriceInput: ({ value, onChange }: { value: number; onChange: (v: number) => void }) => (
    <input
      aria-label="price-input"
      type="number"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  ),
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

describe('NewItemDialog auto barcode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(kategoriApi.getOrCreate).mockResolvedValue({
      data: { id: 'cat-1', nama: 'Umum', created_at: null },
      error: null,
    });
  });

  it('generates UM-[8 CHAR] on open without initialBarcode and shows auto indicator', async () => {
    render(<NewItemDialog open onClose={vi.fn()} onSubmit={vi.fn()} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    });
    expect(screen.getByText(/Barcode dihasilkan otomatis oleh sistem/i)).toBeInTheDocument();
  });

  it('updates prefix live while preserving suffix when kategori is selected from dropdown', async () => {
    render(<NewItemDialog open onClose={vi.fn()} onSubmit={vi.fn()} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    });
    const suffix = barcodeInput.value.split('-')[1];

    const kategoriTrigger = screen.getByLabelText(/kategori/i);
    expect(kategoriTrigger.tagName).toBe('BUTTON');
    fireEvent.click(kategoriTrigger);

    fireEvent.click(screen.getByRole('option', { name: 'Alat Tulis' }));
    expect(barcodeInput.value).toBe(`AT-${suffix}`);
    expect(kategoriTrigger).toHaveTextContent('Alat Tulis');

    fireEvent.click(kategoriTrigger);
    fireEvent.click(screen.getByRole('option', { name: 'Umum' }));
    expect(barcodeInput.value).toBe(`UM-${suffix}`);
  });

  it('does not overwrite manual barcode when kategori changes, and regenerates when cleared', async () => {
    render(<NewItemDialog open onClose={vi.fn()} onSubmit={vi.fn()} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    });

    fireEvent.change(barcodeInput, { target: { value: 'UM-MANUAL12' } });
    expect(screen.queryByText(/Barcode dihasilkan otomatis oleh sistem/i)).not.toBeInTheDocument();

    const kategoriTrigger = screen.getByLabelText(/kategori/i);
    fireEvent.click(kategoriTrigger);
    fireEvent.click(screen.getByRole('option', { name: 'Sandal' }));
    expect(barcodeInput.value).toBe('UM-MANUAL12');

    fireEvent.change(barcodeInput, { target: { value: '' } });
    expect(barcodeInput.value).toMatch(/^SA-[0-9A-HJ-NP-Z]{8}$/);
    expect(screen.getByText(/Barcode dihasilkan otomatis oleh sistem/i)).toBeInTheDocument();
  });

  it('submits selected category with matched id_kategori without calling getOrCreate', async () => {
    const onSubmit = vi.fn();
    render(<NewItemDialog open onClose={vi.fn()} onSubmit={onSubmit} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    });

    fireEvent.change(screen.getByLabelText(/nama barang/i), { target: { value: 'Barang Tes' } });
    fireEvent.click(screen.getByLabelText(/kategori/i));
    fireEvent.click(screen.getByRole('option', { name: 'Sandal' }));
    fireEvent.submit(barcodeInput.closest('form')!);

    await waitFor(() => {
      expect(kategoriApi.getOrCreate).not.toHaveBeenCalled();
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          nama_barang: 'Barang Tes',
          kategori: 'Sandal',
          id_kategori: 'cat-3',
          barcode: expect.stringMatching(/^SA-[0-9A-HJ-NP-Z]{8}$/),
        }),
      );
    });
  });

  it('supports desktop keyboard navigation and guards Escape when dropdown is open', async () => {
    const onClose = vi.fn();
    render(<NewItemDialog open onClose={onClose} onSubmit={vi.fn()} />);

    const namaInput = screen.getByLabelText(/nama barang/i);
    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    const kategoriTrigger = screen.getByLabelText(/kategori/i);

    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    });
    const suffix = barcodeInput.value.split('-')[1];

    // Enter moves focus Nama Barang -> Barcode -> Kategori dropdown button
    namaInput.focus();
    fireEvent.keyDown(namaInput, { key: 'Enter' });
    expect(document.activeElement).toBe(barcodeInput);

    fireEvent.keyDown(barcodeInput, { key: 'Enter' });
    expect(document.activeElement).toBe(kategoriTrigger);

    // ArrowDown opens dropdown; Escape closes only dropdown without closing modal
    fireEvent.keyDown(kategoriTrigger, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.keyDown(kategoriTrigger, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Open again, move to Alat Tulis (options sorted: Alat Tulis, Sandal, Umum), select with Enter
    fireEvent.keyDown(kategoriTrigger, { key: 'Enter' });
    fireEvent.keyDown(kategoriTrigger, { key: 'ArrowDown' });
    fireEvent.keyDown(kategoriTrigger, { key: 'Enter' });
    expect(kategoriTrigger).toHaveTextContent('Alat Tulis');
    expect(barcodeInput.value).toBe(`AT-${suffix}`);
    expect(document.activeElement).toBe(kategoriTrigger);

    // Pressing Escape when dropdown is closed closes the modal
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps initialBarcode and hides auto indicator', () => {
    render(<NewItemDialog open initialBarcode="8991234567890" onClose={vi.fn()} onSubmit={vi.fn()} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    expect(barcodeInput.value).toBe('8991234567890');
    expect(screen.queryByText(/Barcode dihasilkan otomatis oleh sistem/i)).not.toBeInTheDocument();
  });
});
