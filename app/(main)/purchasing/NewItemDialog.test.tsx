import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NewItemDialog } from './NewItemDialog';
import type { Kategori } from '@/lib/api/kategori';

let mockKategorisState: { data: Kategori[] | undefined; isLoading: boolean } = {
  data: [],
  isLoading: false,
};

vi.mock('@/lib/hooks/useKategoris', () => ({
  useKategoris: () => mockKategorisState,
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

const defaultCategories: Kategori[] = [
  { id: 'cat-1', nama: 'umum', is_default: true, created_at: null },
  { id: 'cat-2', nama: 'Alat Tulis', is_default: false, created_at: null },
  { id: 'cat-3', nama: 'Sandal', is_default: false, created_at: null },
];

describe('NewItemDialog default kategori & auto barcode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockKategorisState = { data: defaultCategories, isLoading: false };
  });

  it('auto-selects explicit is_default kategori and generates matching prefix barcode', async () => {
    render(<NewItemDialog open onClose={vi.fn()} onSubmit={vi.fn()} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    const kategoriTrigger = screen.getByLabelText(/kategori/i);

    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    });
    expect(kategoriTrigger).toHaveTextContent('umum (Default)');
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
    fireEvent.click(screen.getByRole('option', { name: 'umum (Default)' }));
    expect(barcodeInput.value).toBe(`UM-${suffix}`);
  });

  it('does not guess kategori or UM prefix when no kategori is marked is_default', async () => {
    mockKategorisState = {
      data: [
        { id: 'cat-1', nama: 'umum', is_default: false, created_at: null },
        { id: 'cat-2', nama: 'Alat Tulis', is_default: false, created_at: null },
      ],
      isLoading: false,
    };

    render(<NewItemDialog open onClose={vi.fn()} onSubmit={vi.fn()} />);

    const namaInput = screen.getByLabelText(/nama barang/i);
    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    const submitBtn = screen.getByRole('button', { name: /simpan/i });

    fireEvent.change(namaInput, { target: { value: 'Produk Baru' } });
    expect(barcodeInput.value).toBe('');
    expect(submitBtn).toBeDisabled();
    expect(screen.getByText(/Pilih kategori terlebih dahulu/i)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/kategori/i));
    fireEvent.click(screen.getByRole('option', { name: 'Alat Tulis' }));

    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^AT-[0-9A-HJ-NP-Z]{8}$/);
    });
    expect(submitBtn).not.toBeDisabled();
  });

  it('hydrates default kategori once async query finishes without overriding loading state', async () => {
    mockKategorisState = { data: undefined, isLoading: true };
    const { rerender } = render(<NewItemDialog open onClose={vi.fn()} onSubmit={vi.fn()} />);

    expect(screen.queryByText(/Belum ada kategori/i)).not.toBeInTheDocument();

    mockKategorisState = {
      data: [{ id: 'cat-2', nama: 'Alat Tulis', is_default: true, created_at: null }],
      isLoading: false,
    };
    rerender(<NewItemDialog open onClose={vi.fn()} onSubmit={vi.fn()} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^AT-[0-9A-HJ-NP-Z]{8}$/);
    });
    expect(screen.getByLabelText(/kategori/i)).toHaveTextContent('Alat Tulis (Default)');
  });

  it('shows link to Manajemen Kategori and disables submit when there are zero categories', () => {
    mockKategorisState = { data: [], isLoading: false };
    render(<NewItemDialog open onClose={vi.fn()} onSubmit={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/nama barang/i), { target: { value: 'Item Kosong' } });
    expect(screen.getByText(/Belum ada kategori\./i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /simpan/i })).toBeDisabled();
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
    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^SA-[0-9A-HJ-NP-Z]{8}$/);
    });
    expect(screen.getByText(/Barcode dihasilkan otomatis oleh sistem/i)).toBeInTheDocument();
  });

  it('submits selected default category using exact DB casing and id_kategori', async () => {
    const onSubmit = vi.fn();
    render(<NewItemDialog open onClose={vi.fn()} onSubmit={onSubmit} />);

    const barcodeInput = screen.getByLabelText(/barcode/i) as HTMLInputElement;
    await waitFor(() => {
      expect(barcodeInput.value).toMatch(/^UM-[0-9A-HJ-NP-Z]{8}$/);
    });

    fireEvent.change(screen.getByLabelText(/nama barang/i), { target: { value: 'Barang Tes' } });
    fireEvent.submit(barcodeInput.closest('form')!);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          nama_barang: 'Barang Tes',
          kategori: 'umum',
          id_kategori: 'cat-1',
          barcode: expect.stringMatching(/^UM-[0-9A-HJ-NP-Z]{8}$/),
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

    namaInput.focus();
    fireEvent.keyDown(namaInput, { key: 'Enter' });
    expect(document.activeElement).toBe(barcodeInput);

    fireEvent.keyDown(barcodeInput, { key: 'Enter' });
    expect(document.activeElement).toBe(kategoriTrigger);

    fireEvent.keyDown(kategoriTrigger, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.keyDown(kategoriTrigger, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Options sorted: umum (Default), Alat Tulis, Sandal
    fireEvent.keyDown(kategoriTrigger, { key: 'Enter' });
    fireEvent.keyDown(kategoriTrigger, { key: 'ArrowDown' });
    fireEvent.keyDown(kategoriTrigger, { key: 'Enter' });
    expect(kategoriTrigger).toHaveTextContent('Alat Tulis');
    expect(barcodeInput.value).toBe(`AT-${suffix}`);
    expect(document.activeElement).toBe(kategoriTrigger);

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
