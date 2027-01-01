import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RiwayatPembelianTab } from './RiwayatPembelianTab';

const { getByIdMock, getPreviousPurchasePricesMock } = vi.hoisted(() => ({
  getByIdMock: vi.fn(),
  getPreviousPurchasePricesMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/lib/api/pembelian', () => ({
  purchasesApi: {
    getById: getByIdMock,
  },
}));

vi.mock('@/lib/api/warehouse', () => ({
  gudangApi: {
    getAll: vi.fn().mockResolvedValue({ data: [], error: null }),
  },
  transferStokApi: {
    getByPembelianId: vi.fn().mockResolvedValue({ data: [], error: null }),
  },
}));

vi.mock('@/lib/api', () => ({
  inventoryApi: {
    getPreviousPurchasePrices: getPreviousPurchasePricesMock,
  },
}));

vi.mock('@/lib/auth', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      profile: { id: 'u1', default_gudang_id: null },
      isAdmin: () => true,
      hasRole: () => true,
      hasAnyRole: () => true,
    }),
}));

vi.mock('@/hooks/useRowPrefetch', () => ({
  useRowPrefetch: () => ({ getRowPrefetchProps: () => ({}) }),
}));

vi.mock('@/components/ui/SlideOver', () => ({
  SlideOver: ({ isOpen, children }: { isOpen: boolean; children: React.ReactNode }) =>
    isOpen ? <div role="region" aria-label="Detail Pembelian">{children}</div> : null,
}));

vi.mock('@/components/inventory/PurchaseHistoryModal', () => ({
  PurchaseHistoryModal: ({
    isOpen,
    inventoryId,
    itemName,
    queueItems,
  }: {
    isOpen: boolean;
    inventoryId: string | null;
    itemName?: string;
    queueItems?: Array<{ id: string; name: string }>;
  }) =>
    isOpen ? (
      <div
        data-testid="mock-history-modal"
        data-inventory-id={inventoryId || ''}
        data-item-name={itemName || ''}
        data-queue-ids={(queueItems || []).map((q) => q.id).join(',')}
      />
    ) : null,
}));

vi.mock('./TransactionHistoryTable', () => ({
  TransactionHistoryTable: ({
    renderTableRow,
  }: {
    renderTableRow: (record: Record<string, unknown>, idx: number, startIdx?: number) => React.ReactNode;
  }) => (
    <table>
      <tbody>
        {renderTableRow(
          {
            id: 'pb-curr',
            tanggal: '2026-12-23',
            nomor_nota: '011-012',
            supplier_nama: 'TAN Pekalongan',
            total: 500000,
            total_supplier: 500000,
            selisih: 0,
          },
          0,
          0,
        )}
      </tbody>
    </table>
  ),
}));

const mockDetail = {
  id: 'pb-curr',
  tanggal: '2026-12-23',
  created_at: '2026-12-23 10:40:43',
  nomor_nota: '011-012',
  supplier_nama: 'TAN Pekalongan',
  total_sistem: 500000,
  total_supplier: 500000,
  selisih: 0,
  items: [
    {
      id: 'line-same',
      inventory_id: 'inv-same',
      nama_barang: 'BARANG TETAP',
      qty: 5,
      harga_beli: 10000,
      diskon: 0,
      diskon_persen: 0,
      harga_final: 10000,
    },
    {
      id: 'line-up',
      inventory_id: 'inv-up',
      nama_barang: 'SWALLOW BLACK',
      qty: 12,
      harga_beli: 11250,
      diskon: 0,
      diskon_persen: 0,
      harga_final: 11250,
    },
    {
      id: 'line-new',
      inventory_id: 'inv-new',
      nama_barang: 'BARANG BARU',
      qty: 2,
      harga_beli: 20000,
      diskon: 0,
      diskon_persen: 0,
      harga_final: 20000,
    },
    {
      id: 'line-free',
      inventory_id: 'inv-free',
      nama_barang: 'BONUS GRATIS',
      qty: 1,
      harga_beli: 0,
      diskon: 0,
      diskon_persen: 0,
      harga_final: 0,
    },
  ],
};

function renderTab() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <RiwayatPembelianTab
        search=""
        startDate=""
        endDate=""
        sortBy="tanggal"
        sortDir="desc"
      />
    </QueryClientProvider>,
  );
}

describe('RiwayatPembelianTab inline price audit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getByIdMock.mockResolvedValue({ data: mockDetail, error: null });
    getPreviousPurchasePricesMock.mockResolvedValue({
      data: {
        'inv-same': {
          inventory_id: 'inv-same',
          last_pembelian_id: 'pb-old-1',
          last_tanggal: '2026-12-01',
          last_created_at: null,
          last_supplier_nama: 'TAN Pekalongan',
          last_nomor_nota: null,
          last_harga_final: 10000,
          last_qty: 5,
          min_harga_final: 10000,
          max_harga_final: 10000,
          purchase_count: 3,
        },
        'inv-up': {
          inventory_id: 'inv-up',
          last_pembelian_id: 'pb-old-2',
          last_tanggal: '2026-12-09',
          last_created_at: null,
          last_supplier_nama: 'BERLIN',
          last_nomor_nota: null,
          last_harga_final: 10834,
          last_qty: 12,
          min_harga_final: 9916,
          max_harga_final: 10834,
          purchase_count: 10,
        },
        'inv-free': {
          inventory_id: 'inv-free',
          last_pembelian_id: 'pb-old-3',
          last_tanggal: '2026-11-15',
          last_created_at: null,
          last_supplier_nama: 'BERLIN',
          last_nomor_nota: null,
          last_harga_final: 5000,
          last_qty: 2,
          min_harga_final: 4500,
          max_harga_final: 5500,
          purchase_count: 4,
        },
      },
      error: null,
    });
  });

  it('renders inline delta + record badges, skips hargaNetto=0, keeps pills stable during search, and prioritizes Naik on Cek Riwayat', async () => {
    renderTab();

    fireEvent.click(screen.getByText('TAN Pekalongan'));

    expect(await screen.findByText('= Sama')).toBeInTheDocument();
    expect(screen.getByText('Tertinggi')).toBeInTheDocument();
    expect(screen.getAllByText('Baru').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/\+Rp\s*416/)).toHaveAttribute(
      'title',
      expect.stringContaining('dari BERLIN'),
    );
    // Bonus / Rp 0 item must NEVER be flagged as Termurah
    expect(screen.queryByText('Termurah')).not.toBeInTheDocument();

    // Summary pills reflect the whole invoice
    expect(screen.getByRole('button', { name: /Naik\s*\(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tetap\s*\(1\)/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Baru\s*\(1\)/i })).toBeInTheDocument();

    // Cek Riwayat on "Semua" prioritizes the first Naik item (SWALLOW BLACK)
    fireEvent.click(screen.getByRole('button', { name: /Cek Riwayat/i }));
    const modal = await screen.findByTestId('mock-history-modal');
    expect(modal).toHaveAttribute('data-inventory-id', 'inv-up');
    expect(modal).toHaveAttribute('data-queue-ids', 'inv-same,inv-up,inv-new,inv-free');

    // Summary pills stay stable when searching inside item list
    fireEvent.change(screen.getByPlaceholderText('Cari nama barang...'), {
      target: { value: 'SWALLOW' },
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Tetap\s*\(1\)/i })).toBeInTheDocument();
    });

    // Original invoice line number (#2 for SWALLOW BLACK) stays intact while filtered
    const swallowRow = screen.getByText('SWALLOW BLACK').closest('tr');
    expect(swallowRow?.querySelector('td')?.textContent?.trim()).toBe('2');

    // Also persists when filtering by price pill (Naik) with empty search
    fireEvent.change(screen.getByPlaceholderText('Cari nama barang...'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Naik\s*\(1\)/i }));
    await waitFor(() => {
      const naikRow = screen.getByText('SWALLOW BLACK').closest('tr');
      expect(naikRow?.querySelector('td')?.textContent?.trim()).toBe('2');
    });
  });

  it('renders invoice line numbers (#) matching original item order', async () => {
    renderTab();
    fireEvent.click(screen.getByText('TAN Pekalongan'));
    await screen.findByText('BARANG TETAP');

    expect(screen.getByRole('columnheader', { name: '#' })).toBeInTheDocument();
    const expectedOrder = ['BARANG TETAP', 'SWALLOW BLACK', 'BARANG BARU', 'BONUS GRATIS'];
    expectedOrder.forEach((name, idx) => {
      const row = screen.getByText(name).closest('tr');
      expect(row?.querySelector('td')?.textContent?.trim()).toBe(String(idx + 1));
    });
  });
});
