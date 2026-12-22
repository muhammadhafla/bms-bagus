import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import InquiryNewPage from './page';
import { supabase } from '@/lib/api/client';
import { supplierInquiryApi } from '@/lib/api/inquiry';

const mockPush = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
  useSearchParams: () => mockSearchParams,
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock('@/lib/auth', () => ({
  useIsAdmin: () => true,
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      initialized: true,
      profile: { id: 'u-1', roles: ['admin'], default_gudang_id: 'g-1' },
      isAdmin: () => true,
      hasAnyRole: () => true,
    }),
}));

vi.mock('@/lib/hooks/useSuppliers', () => ({
  useSuppliers: () => ({
    data: [
      { id: 'sup-1', nama: 'BERLIN', kontak: '0811' },
      { id: 'sup-2', nama: 'Tedy', kontak: '0822' },
    ],
  }),
}));

vi.mock('@/lib/api/warehouse', () => ({
  gudangApi: {
    getAll: vi.fn().mockResolvedValue({
      data: [{ id: 'g-1', nama: 'Wonopringgo', kode_gudang: 'PK01' }],
      error: null,
    }),
  },
}));

vi.mock('@/lib/api/inquiry', () => ({
  supplierInquiryApi: {
    getSupplierHistory: vi.fn(),
    getActiveInquiryRefs: vi.fn(),
    createBatchFromGroups: vi.fn(),
    updateHeader: vi.fn(),
  },
}));

vi.mock('@/lib/api/client', () => ({
  supabase: {
    rpc: vi.fn(),
    from: vi.fn(),
  },
}));

vi.mock('@/components/inventory/SharedBarcodeSearch', () => ({
  SharedBarcodeSearch: () => <div data-testid="barcode-search" />,
}));

vi.mock('@/components/inventory/PurchaseHistoryModal', () => ({
  PurchaseHistoryModal: () => null,
}));

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => true,
}));

vi.mock('@/hooks/useHaptic', () => ({
  useHaptic: () => ({ light: vi.fn(), medium: vi.fn(), heavy: vi.fn() }),
}));

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <InquiryNewPage />
    </QueryClientProvider>,
  );
}

describe('InquiryNewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mockSearchParams = new URLSearchParams('source=low-stock');

    const rpcChain: Record<string, any> = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({
        data: [
          {
            id: 'inv-1',
            kode_barcode: 'AUTO-1',
            nama_barang: 'DULUX 740D',
            unit: 'pcs',
            stok: 0,
            minimum_stock: 0,
            harga_beli_terakhir: 18500,
          },
          {
            id: 'inv-2',
            kode_barcode: 'AUTO-2',
            nama_barang: 'HARLES KC',
            unit: 'pcs',
            stok: 0,
            minimum_stock: 0,
            harga_beli_terakhir: 18000,
          },
        ],
        error: null,
      }),
    };
    vi.mocked(supabase.rpc).mockReturnValue(rpcChain as any);

    vi.mocked(supplierInquiryApi.getSupplierHistory).mockResolvedValue({
      data: [
        {
          inventory_id: 'inv-1',
          supplier_id: 'sup-1',
          supplier_nama: 'BERLIN',
          supplier_kontak: '0811',
          last_harga_final: 18500,
          last_harga_beli: 18500,
          last_tanggal: '2026-12-01',
          last_qty: 12,
          purchase_count: 3,
          has_global_discount: false,
          is_within_window: true,
          is_recommended: true,
        },
      ],
      error: null,
    });

    vi.mocked(supplierInquiryApi.getActiveInquiryRefs).mockResolvedValue({
      data: [],
      error: null,
    });
  });

  it('renders full preview summary, static Catatan Umum label, collapsible item notes, and unassigned warning', async () => {
    renderPage();

    expect(await screen.findByText('DULUX 740D')).toBeInTheDocument();
    expect(screen.getByText('HARLES KC')).toBeInTheDocument();

    // Label Catatan Umum tidak terpotong & terhubung ke textarea
    expect(screen.getByLabelText(/Catatan Umum \(opsional\)/i)).toBeInTheDocument();

    // Estimasi total tampil akurat (18.500 + 18.000 = 36.500)
    expect(screen.getByText('Estimasi Total')).toBeInTheDocument();
    expect(screen.getByText(/36\.500/)).toBeInTheDocument();

    // Catatan item awalnya collapsed (+ Catatan), terbuka saat diklik
    const noteToggleButtons = screen.getAllByRole('button', { name: /\+ Catatan/i });
    expect(noteToggleButtons).toHaveLength(2);
    fireEvent.click(noteToggleButtons[0]);
    expect(screen.getByLabelText('Catatan untuk DULUX 740D')).toBeInTheDocument();
  });

  it('filters unassigned rows locally, allows smooth qty editing, and fills qty from history', async () => {
    renderPage();

    expect(await screen.findByText('DULUX 740D')).toBeInTheDocument();

    // Edit qty smoothly: kosongkan lalu ketik 5
    const qtyInput = screen.getByLabelText('Qty minta untuk DULUX 740D') as HTMLInputElement;
    fireEvent.focus(qtyInput);
    fireEvent.change(qtyInput, { target: { value: '' } });
    expect(qtyInput.value).toBe('');
    fireEvent.change(qtyInput, { target: { value: '5' } });
    fireEvent.blur(qtyInput);
    expect(qtyInput.value).toBe('5');

    // Filter Belum Ada Supplier
    fireEvent.click(screen.getByRole('button', { name: /Belum Ada Supplier \(1\)/i }));
    expect(screen.queryByText('DULUX 740D')).not.toBeInTheDocument();
    expect(screen.getByText('HARLES KC')).toBeInTheDocument();
  });

  it('supports bulk qty update via InquiryBulkActionBar and unsaved changes confirm', async () => {
    renderPage();

    expect(await screen.findByText('DULUX 740D')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Pilih semua baris'));
    const bulkQtyInput = screen.getByLabelText('Qty massal');
    fireEvent.change(bulkQtyInput, { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Terapkan Qty' }));

    await waitFor(() => {
      expect((screen.getByLabelText('Qty minta untuk DULUX 740D') as HTMLInputElement).value).toBe(
        '10',
      );
      expect((screen.getByLabelText('Qty minta untuk HARLES KC') as HTMLInputElement).value).toBe(
        '10',
      );
    });

    // Klik kembali -> tampilkan ConfirmDialog
    fireEvent.click(screen.getByRole('link', { name: /Kembali ke daftar inquiry/i }));
    expect(screen.getByText('Tinggalkan halaman?')).toBeInTheDocument();
  });
});
