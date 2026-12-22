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

  it('updates prefix live while preserving suffix when kategori changes during auto mode', async () => {
    render(<NewItemDialog open onClose={vi.fn()} onSubmit={vi.fn()} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    });
    const suffix = barcodeInput.value.split('-')[1];

    const kategoriInput = screen.getByLabelText(/kategori/i);
    fireEvent.change(kategoriInput, { target: { value: 'Alat Tulis' } });
    expect(barcodeInput.value).toBe(`AT-${suffix}`);

    fireEvent.change(kategoriInput, { target: { value: '' } });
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

    const kategoriInput = screen.getByLabelText(/kategori/i);
    fireEvent.change(kategoriInput, { target: { value: 'Sandal' } });
    expect(barcodeInput.value).toBe('UM-MANUAL12');

    fireEvent.change(barcodeInput, { target: { value: '' } });
    expect(barcodeInput.value).toMatch(/^SA-[0-9A-HJ-NP-Z]{8}$/);
    expect(screen.getByText(/Barcode dihasilkan otomatis oleh sistem/i)).toBeInTheDocument();
  });

  it('falls back to Umum category on submit when kategori input is cleared', async () => {
    const onSubmit = vi.fn();
    render(<NewItemDialog open onClose={vi.fn()} onSubmit={onSubmit} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    });

    fireEvent.change(screen.getByLabelText(/nama barang/i), { target: { value: 'Barang Tes' } });
    fireEvent.change(screen.getByLabelText(/kategori/i), { target: { value: '   ' } });
    fireEvent.submit(barcodeInput.closest('form')!);

    await waitFor(() => {
      expect(kategoriApi.getOrCreate).toHaveBeenCalledWith('Umum');
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          nama_barang: 'Barang Tes',
          kategori: 'Umum',
          barcode: expect.stringMatching(/^UM-[0-9A-HJ-NP-Z]{8}$/),
        }),
      );
    });
  });

  it('keeps initialBarcode and hides auto indicator', () => {
    render(<NewItemDialog open initialBarcode="8991234567890" onClose={vi.fn()} onSubmit={vi.fn()} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    expect(barcodeInput.value).toBe('8991234567890');
    expect(screen.queryByText(/Barcode dihasilkan otomatis oleh sistem/i)).not.toBeInTheDocument();
  });
});
