import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockIsMobileDevice,
  mockGetByExactBarcode,
  mockFuzzySearch,
  lastModalPropsRef,
} = vi.hoisted(() => ({
  mockIsMobileDevice: { value: false },
  mockGetByExactBarcode: vi.fn(),
  mockFuzzySearch: vi.fn(),
  lastModalPropsRef: { current: null as Record<string, unknown> | null },
}));

vi.mock('@/hooks/useIsMobileScannerDevice', () => ({
  useIsMobileScannerDevice: () => mockIsMobileDevice.value,
}));

vi.mock('@/lib/api', () => ({
  inventoryApi: {
    getByExactBarcode: mockGetByExactBarcode,
    fuzzySearch: mockFuzzySearch,
  },
}));

vi.mock('@/lib/utils/scannerBeep', () => ({
  unlockScannerAudio: vi.fn(),
}));

vi.mock('@/components/ui/MobileQrScannerModal', () => ({
  default: function MockMobileQrScannerModal(props: {
    onClose: () => void;
    onScan: (code: string, mode: 'single' | 'continuous') => Promise<unknown>;
    title?: string;
    defaultMode?: 'single' | 'continuous';
  }) {
    lastModalPropsRef.current = props;
    return (
      <div data-testid="mock-mobile-qr-scanner">
        <span>{props.title || 'Scanner'}</span>
        <button
          type="button"
          onClick={() => {
            void props.onScan('BRG-001', props.defaultMode || 'single');
          }}
        >
          Trigger Scan
        </button>
        <button type="button" onClick={props.onClose}>
          Close Scanner
        </button>
      </div>
    );
  },
}));

import { SharedBarcodeSearch } from './SharedBarcodeSearch';
import type { InventoryItem } from '@/types/inventory';

const sampleItem: InventoryItem = {
  id: 'inv-1',
  nama_barang: 'Kopi Sachet',
  kode_barcode: 'BRG-001',
  harga_jual: 5000,
  harga_beli_terakhir: 3500,
  diskon: 0,
  stok: 20,
  minimum_stock: 5,
  kategori: { id: 'kat-1', nama: 'Minuman' },
};

describe('SharedBarcodeSearch mobile camera integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsMobileDevice.value = false;
    lastModalPropsRef.current = null;
    mockGetByExactBarcode.mockResolvedValue({ data: null, error: null });
    mockFuzzySearch.mockResolvedValue({ data: [], error: null });
  });

  it('does not render camera button or mount scanner modal on desktop', () => {
    mockIsMobileDevice.value = false;

    render(
      <SharedBarcodeSearch
        onItemSelected={vi.fn()}
        mobileCameraScan={{ enabled: true, defaultMode: 'continuous' }}
      />,
    );

    expect(
      screen.queryByRole('button', { name: /Pindai QR dengan kamera/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('mock-mobile-qr-scanner')).not.toBeInTheDocument();
  });

  it('does not render camera button on mobile unless mobileCameraScan.enabled is true', () => {
    mockIsMobileDevice.value = true;

    render(<SharedBarcodeSearch onItemSelected={vi.fn()} />);

    expect(
      screen.queryByRole('button', { name: /Pindai QR dengan kamera/i }),
    ).not.toBeInTheDocument();
  });

  it('renders camera button on mobile and returns accurate success, duplicate, and not_found feedback', async () => {
    mockIsMobileDevice.value = true;
    const onItemSelected = vi
      .fn()
      .mockResolvedValue({ status: 'success', message: 'Ditambahkan' });

    const { rerender } = render(
      <SharedBarcodeSearch
        onItemSelected={onItemSelected}
        filterPredicate={() => true}
        mobileCameraScan={{
          enabled: true,
          defaultMode: 'continuous',
          title: 'Scan QR Cetak Label',
          duplicateMessage: 'Barang sudah di daftar',
        }}
      />,
    );

    const camBtn = screen.getByRole('button', { name: /Pindai QR dengan kamera/i });
    fireEvent.click(camBtn);

    const modal = await screen.findByTestId('mock-mobile-qr-scanner');
    expect(modal).toHaveTextContent('Scan QR Cetak Label');

    const onScan = lastModalPropsRef.current?.onScan as (
      code: string,
      mode: 'single' | 'continuous',
    ) => Promise<{ status: string; message: string }>;

    // 1. Success lookup
    mockGetByExactBarcode.mockResolvedValueOnce({ data: sampleItem, error: null });
    const successFeedback = await onScan('BRG-001', 'continuous');
    expect(successFeedback).toEqual({ status: 'success', message: 'Ditambahkan' });
    expect(onItemSelected).toHaveBeenCalledWith(sampleItem, {
      source: 'camera',
      mode: 'continuous',
    });

    // 2. Duplicate rejected by filterPredicate
    rerender(
      <SharedBarcodeSearch
        onItemSelected={onItemSelected}
        filterPredicate={() => false}
        mobileCameraScan={{
          enabled: true,
          defaultMode: 'continuous',
          title: 'Scan QR Cetak Label',
          duplicateMessage: 'Barang sudah di daftar',
        }}
      />,
    );
    const onScanDup = lastModalPropsRef.current?.onScan as (
      code: string,
      mode: 'single' | 'continuous',
    ) => Promise<{ status: string; message: string }>;
    mockGetByExactBarcode.mockResolvedValueOnce({ data: sampleItem, error: null });
    const dupFeedback = await onScanDup('BRG-001', 'continuous');
    expect(dupFeedback).toEqual({
      status: 'duplicate',
      message: 'Barang sudah di daftar',
    });

    // 3. Not found
    mockGetByExactBarcode.mockResolvedValueOnce({ data: null, error: null });
    mockFuzzySearch.mockResolvedValueOnce({ data: [], error: null });
    const notFoundFeedback = await onScanDup('UNKNOWN-QR', 'continuous');
    expect(notFoundFeedback).toEqual({
      status: 'not_found',
      message: 'QR "UNKNOWN-QR" tidak ditemukan',
    });

    await waitFor(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Close Scanner' }));
      expect(screen.queryByTestId('mock-mobile-qr-scanner')).not.toBeInTheDocument();
    });
  });
});

describe('SharedBarcodeSearch trailingAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsMobileDevice.value = false;
  });

  it('renders trailingAction on desktop and invokes onClick without submitting or opening QR scanner', () => {
    const onActionClick = vi.fn();

    render(
      <SharedBarcodeSearch
        onItemSelected={vi.fn()}
        trailingAction={{
          icon: <span data-testid="ocr-icon" />,
          label: 'Scan Nota (OCR)',
          onClick: onActionClick,
        }}
      />,
    );

    const input = screen.getByPlaceholderText('Cari atau scan barcode...');
    expect(input.className).toContain('pr-13');

    const actionBtn = screen.getByRole('button', { name: 'Scan Nota (OCR)' });
    expect(actionBtn).toHaveAttribute('title', 'Scan Nota (OCR)');
    expect(actionBtn).toHaveAttribute('type', 'button');

    fireEvent.click(actionBtn);
    expect(onActionClick).toHaveBeenCalledTimes(1);
    expect(mockGetByExactBarcode).not.toHaveBeenCalled();
    expect(screen.queryByTestId('mock-mobile-qr-scanner')).not.toBeInTheDocument();
  });

  it('disables trailingAction when search or action is disabled', () => {
    const { rerender } = render(
      <SharedBarcodeSearch
        onItemSelected={vi.fn()}
        disabled
        trailingAction={{
          icon: <span />,
          label: 'Scan Nota (OCR)',
          onClick: vi.fn(),
        }}
      />,
    );

    expect(screen.getByRole('button', { name: 'Scan Nota (OCR)' })).toBeDisabled();

    rerender(
      <SharedBarcodeSearch
        onItemSelected={vi.fn()}
        trailingAction={{
          icon: <span />,
          label: 'Scan Nota (OCR)',
          onClick: vi.fn(),
          disabled: true,
        }}
      />,
    );

    expect(screen.getByRole('button', { name: 'Scan Nota (OCR)' })).toBeDisabled();
  });
});
