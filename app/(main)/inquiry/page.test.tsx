import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import InquiryListPage from './page';
import { supplierInquiryApi } from '@/lib/api/inquiry';
import { inventoryApi } from '@/lib/api/inventory';

const mockReplace = vi.fn();
const mockPush = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  usePathname: () => '/inquiry',
  useSearchParams: () => mockSearchParams,
}));

vi.mock('@/lib/auth', () => ({
  useIsAdmin: () => true,
  useHasAnyRole: () => true,
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      initialized: true,
      user: { id: 'u-1' },
      profile: { id: 'u-1', roles: ['admin'], default_gudang_id: null },
      isAdmin: () => true,
      hasAnyRole: () => true,
    }),
}));

vi.mock('@/lib/hooks/useSuppliers', () => ({
  useSuppliers: () => ({ data: [{ id: 'sup-1', nama: 'PT Maju' }] }),
}));

vi.mock('@/lib/api/warehouse', () => ({
  gudangApi: {
    getAll: vi.fn().mockResolvedValue({
      data: [{ id: 'g-1', nama: 'Gudang Pusat', kode_gudang: 'GP' }],
      error: null,
    }),
  },
}));

vi.mock('@/lib/api/inventory', () => ({
  inventoryApi: {
    getLowStockCount: vi.fn().mockResolvedValue(0),
  },
}));

vi.mock('@/lib/api/inquiry', () => ({
  supplierInquiryApi: {
    list: vi.fn(),
    getStatusCounts: vi.fn(),
  },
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
      <InquiryListPage />
    </QueryClientProvider>,
  );
}

describe('InquiryListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    vi.mocked(inventoryApi.getLowStockCount).mockResolvedValue(12);
    vi.mocked(supplierInquiryApi.getStatusCounts).mockResolvedValue({
      data: {
        draft: 1,
        sent: 2,
        quoted: 3,
        partial: 2,
        converted: 4,
        cancelled: 0,
        overdue_sent: 1,
      },
      error: null,
    });
    vi.mocked(supplierInquiryApi.list).mockResolvedValue({
      data: { items: [], total: 0 },
      error: null,
    });
  });

  it('renders onboarding empty state, workflow steps, low-stock badge, and KPI breakdown', async () => {
    renderPage();

    expect(await screen.findByText('Belum ada daftar inquiry')).toBeInTheDocument();
    expect(screen.getByText('Susun daftar barang')).toBeInTheDocument();
    expect(screen.getByText('2 sebagian · 4 selesai')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText('12').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('filters multi-status partial+converted when clicking Sebagian / Selesai KPI', async () => {
    renderPage();

    const kpiButton = await screen.findByRole('button', { name: /Sebagian \/ Selesai/i });
    fireEvent.click(kpiButton);

    await waitFor(() => {
      expect(supplierInquiryApi.list).toHaveBeenLastCalledWith(
        expect.objectContaining({
          statuses: ['partial', 'converted'],
          overdueOnly: false,
        }),
      );
    });

    expect(await screen.findByText('Tidak ada inquiry yang sesuai filter')).toBeInTheDocument();
    const resetButtons = screen.getAllByRole('button', { name: /Reset Filter/i });
    expect(resetButtons.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(resetButtons[0]);

    await waitFor(() => {
      expect(supplierInquiryApi.list).toHaveBeenLastCalledWith(
        expect.objectContaining({
          status: 'all',
          statuses: undefined,
          overdueOnly: false,
        }),
      );
    });
  });

  it('shows error card and retries on list fetch failure', async () => {
    vi.mocked(supplierInquiryApi.list).mockResolvedValueOnce({
      data: null,
      error: new Error('Koneksi terputus'),
    });

    renderPage();

    expect(await screen.findByText('Gagal memuat daftar inquiry')).toBeInTheDocument();
    expect(screen.getByText('Koneksi terputus')).toBeInTheDocument();

    vi.mocked(supplierInquiryApi.list).mockResolvedValueOnce({
      data: { items: [], total: 0 },
      error: null,
    });
    fireEvent.click(screen.getByRole('button', { name: /Coba Lagi/i }));

    expect(await screen.findByText('Belum ada daftar inquiry')).toBeInTheDocument();
  });

  it('toggles overdue quick filter and renders accessible row link with aging badge', async () => {
    const oldSent = new Date();
    oldSent.setUTCDate(oldSent.getUTCDate() - 5);

    vi.mocked(supplierInquiryApi.list).mockResolvedValue({
      data: {
        items: [
          {
            id: 'inq-1',
            nomor_inquiry: 'INQ/202612/0001',
            inquiry_group_id: null,
            supplier_id: 'sup-1',
            gudang_id: 'g-1',
            tanggal: oldSent.toISOString().slice(0, 10),
            status: 'sent',
            catatan: null,
            sent_at: oldSent.toISOString(),
            quoted_at: null,
            converted_at: null,
            created_by: null,
            updated_by: null,
            created_at: oldSent.toISOString(),
            updated_at: oldSent.toISOString(),
            supplier: { id: 'sup-1', nama: 'PT Maju', kontak: '0812' },
            gudang: { id: 'g-1', nama: 'Gudang Pusat', kode_gudang: 'GP' },
            item_count: 2,
            items: [
              {
                id: 'it-1',
                inquiry_id: 'inq-1',
                inventory_id: 'inv-1',
                kode_barcode: null,
                nama_barang: 'Beras 5kg',
                unit: 'sak',
                qty_minta: 10,
                harga_referensi: null,
                harga_penawaran: 65000,
                qty_tersedia: 10,
                catatan_item: null,
                item_status: 'quoted',
                converted_pembelian_id: null,
                created_at: oldSent.toISOString(),
                updated_at: oldSent.toISOString(),
              },
            ],
          },
        ],
        total: 1,
      },
      error: null,
    });

    renderPage();

    const rowLink = await screen.findByRole('link', { name: 'INQ/202612/0001' });
    expect(rowLink).toHaveAttribute('href', '/inquiry/inq-1');
    expect(screen.getAllByText(/Menunggu \d+ hr/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('1/1 dibalas').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Menunggu > 3 hari/i }));

    await waitFor(() => {
      expect(supplierInquiryApi.list).toHaveBeenLastCalledWith(
        expect.objectContaining({
          overdueOnly: true,
          status: 'sent',
          sortBy: 'oldest',
        }),
      );
    });
  });
});
