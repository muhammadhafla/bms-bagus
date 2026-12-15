import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockIsMobileDevice,
  mockGetByExactBarcode,
  mockFuzzySearch,
  mockSupabaseFrom,
  lastModalPropsRef,
} = vi.hoisted(() => ({
  mockIsMobileDevice: { value: false },
  mockGetByExactBarcode: vi.fn(),
  mockFuzzySearch: vi.fn(),
  mockSupabaseFrom: vi.fn(),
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

vi.mock('@/lib/api/client', () => ({
  supabase: {
    from: mockSupabaseFrom,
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
        <button type="button" onClick={props.onClose}>
          Close Scanner
        </button>
      </div>
    );
  },
}));

import { WarehouseBarcodeSearch } from './WarehouseBarcodeSearch';

function mockWarehouseStock(rows: Array<{ inventory_id: string; stok: number; rak_lokasi?: string | null }>) {
  const inMock = vi.fn().mockResolvedValue({ data: rows, error: null });
  const eqMock = vi.fn().mockReturnValue({ in: inMock });
  const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
  mockSupabaseFrom.mockReturnValue({ select: selectMock });
}

describe('WarehouseBarcodeSearch mobile camera integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsMobileDevice.value = false;
    lastModalPropsRef.current = null;
    mockGetByExactBarcode.mockResolvedValue({ data: null, error: null });
    mockFuzzySearch.mockResolvedValue({ data: [], error: null });
    mockWarehouseStock([]);
  });

  it('hides camera button on desktop', () => {
    mockIsMobileDevice.value = false;
    render(
      <WarehouseBarcodeSearch
        gudangAsalId="g-1"
        onItemSelected={vi.fn()}
        mobileCameraScan={{ enabled: true, defaultMode: 'continuous' }}
      />,
    );
    expect(
      screen.queryByRole('button', { name: /Pindai QR dengan kamera/i }),
    ).not.toBeInTheDocument();
  });

  it('validates origin warehouse stock on mobile camera scan', async () => {
    mockIsMobileDevice.value = true;
    const onItemSelected = vi
      .fn()
      .mockResolvedValue({ status: 'success', message: 'Kopi Sachet ditambahkan' });

    render(
      <WarehouseBarcodeSearch
        gudangAsalId="g-1"
        onItemSelected={onItemSelected}
        mobileCameraScan={{
          enabled: true,
          defaultMode: 'continuous',
          title: 'Scan Barang Transfer',
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Pindai QR dengan kamera/i }));
    await waitFor(() => expect(lastModalPropsRef.current).not.toBeNull());

    const onScan = lastModalPropsRef.current!.onScan as (
      code: string,
      mode: 'single' | 'continuous',
    ) => Promise<{ status: string; message: string }>;

    mockGetByExactBarcode.mockResolvedValueOnce({
      data: {
        id: 'inv-1',
        nama_barang: 'Kopi Sachet',
        kode_barcode: 'BRG-001',
        unit: 'pcs',
        is_discontinued: false,
      },
      error: null,
    });
    mockWarehouseStock([{ inventory_id: 'inv-1', stok: 0, rak_lokasi: 'A1' }]);

    const emptyRes = await onScan('BRG-001', 'continuous');
    expect(emptyRes.status).toBe('error');
    expect(emptyRes.message).toContain('kosong');
    expect(onItemSelected).not.toHaveBeenCalled();

    mockGetByExactBarcode.mockResolvedValueOnce({
      data: {
        id: 'inv-1',
        nama_barang: 'Kopi Sachet',
        kode_barcode: 'BRG-001',
        unit: 'pcs',
        is_discontinued: false,
      },
      error: null,
    });
    mockWarehouseStock([{ inventory_id: 'inv-1', stok: 8, rak_lokasi: 'A1' }]);

    const okRes = await onScan('BRG-001', 'continuous');
    expect(okRes.status).toBe('success');
    expect(onItemSelected).toHaveBeenCalledWith(
      expect.objectContaining({
        inventory_id: 'inv-1',
        stok_tersedia: 8,
        rak_lokasi: 'A1',
      }),
      { source: 'camera', mode: 'continuous' },
    );
  });
});
