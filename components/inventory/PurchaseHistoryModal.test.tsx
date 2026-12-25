import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PurchaseHistoryModal } from './PurchaseHistoryModal';

const { getPurchaseHistoryMock } = vi.hoisted(() => ({
  getPurchaseHistoryMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  inventoryApi: {
    getPurchaseHistory: getPurchaseHistoryMock,
  },
}));

vi.mock('./PurchaseHistoryTrendChart', () => ({
  PurchaseHistoryTrendChart: ({ points }: { points: unknown[] }) =>
    points.length >= 2 ? (
      <figure aria-label="Grafik tren harga beli">Mock Chart ({points.length})</figure>
    ) : null,
}));

vi.mock('@/components/ui/SelectInput', () => ({
  SelectInput: ({
    value,
    onChange,
    options,
    ariaLabel,
  }: {
    value: string;
    onChange: (value: string) => void;
    options: Array<{ value: string; label: string }>;
    ariaLabel?: string;
  }) => (
    <select
      aria-label={ariaLabel}
      data-testid="select-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  ),
}));

vi.mock('@/components/ui/Modal', () => ({
  Modal: ({
    isOpen,
    title,
    size,
    children,
  }: {
    isOpen: boolean;
    title: string;
    size?: string;
    children: React.ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title} data-size={size}>
        <h2>{title}</h2>
        {children}
      </div>
    ) : null,
}));

function renderModal(props: Partial<React.ComponentProps<typeof PurchaseHistoryModal>> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <PurchaseHistoryModal
        isOpen
        onClose={vi.fn()}
        inventoryId="inv-1"
        itemName="SWALLOW BLACK"
        {...props}
      />
    </QueryClientProvider>,
  );
}

const sampleResponse = {
  data: {
    data: [
      {
        id: 'pi-1',
        pembelian_id: 'pb-1',
        qty: 12,
        harga_beli: 11250,
        diskon: 0,
        diskon_persen: 0,
        harga_final: 11250,
        raw_harga_final: 11250,
        is_legacy_normalized: false,
        tanggal: '2026-12-23',
        created_at: '2026-12-23T10:40:43Z',
        supplier_nama: 'TAN Pekalongan',
        nomor_nota: '011-012',
        prev_harga_final: 9916,
        price_delta: 1334,
        price_delta_pct: 13.5,
      },
      {
        id: 'pi-2',
        pembelian_id: 'pb-2',
        qty: 12,
        harga_beli: 9916,
        diskon: 0,
        diskon_persen: 0,
        harga_final: 9916,
        raw_harga_final: 118992,
        is_legacy_normalized: true,
        tanggal: '2026-04-30',
        created_at: '2026-04-30T09:52:02Z',
        supplier_nama: 'BERLIN',
        nomor_nota: null,
        prev_harga_final: null,
        price_delta: null,
        price_delta_pct: null,
      },
    ],
    chartPoints: [
      {
        id: 'pi-2',
        tanggal: '2026-04-30',
        label: '30 Apr',
        harga_final: 9916,
        qty: 12,
        supplier_nama: 'BERLIN',
        nomor_nota: null,
      },
      {
        id: 'pi-1',
        tanggal: '2026-12-23',
        label: '23 Des',
        harga_final: 11250,
        qty: 12,
        supplier_nama: 'TAN Pekalongan',
        nomor_nota: '011-012',
      },
    ],
    count: 11,
    page: 1,
    totalPages: 2,
    summary: {
      total_count: 11,
      filtered_count: 11,
      latest_price: 11250,
      latest_tanggal: '2026-12-23',
      latest_supplier: 'TAN Pekalongan',
      min_price: 9916,
      min_supplier: 'BERLIN',
      max_price: 11250,
      max_supplier: 'TAN Pekalongan',
      weighted_avg_price: 10583,
      selling_price: 15000,
      margin_amount: 3750,
      margin_pct: 25,
      has_price_variation: true,
      legacy_normalized_count: 1,
      available_suppliers: ['BERLIN', 'TAN Pekalongan'],
      truncated: false,
    },
  },
  error: null,
};

describe('PurchaseHistoryModal', () => {
  beforeEach(() => {
    getPurchaseHistoryMock.mockReset();
    getPurchaseHistoryMock.mockResolvedValue(sampleResponse);
  });

  it('renders xl modal with 4 KPI cards, chart, 5-column table, supplier filter, delta Rp + %, and legacy notice', async () => {
    renderModal();

    expect(await screen.findByText('Nota #011-012')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveAttribute('data-size', 'xl');
    expect(screen.getByText('Terakhir')).toBeInTheDocument();
    expect(screen.getAllByText('Termurah').length).toBeGreaterThan(0);
    expect(screen.getByText('Rata-rata')).toBeInTheDocument();
    expect(screen.getByText('Margin Kotor')).toBeInTheDocument();
    expect(screen.getByText('25,0%')).toBeInTheDocument();
    expect(screen.getByText('Sehat')).toBeInTheDocument();
    expect(screen.getByRole('figure', { name: 'Grafik tren harga beli' })).toBeInTheDocument();
    expect(screen.getByTestId('select-input')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter supplier')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Perubahan' })).toBeInTheDocument();
    expect(screen.getAllByText(/\+Rp\s*1\.334/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/13,5%/).length).toBeGreaterThan(0);
    expect(screen.getByText(/1 riwayat lama otomatis disesuaikan/i)).toBeInTheDocument();
    expect(screen.getAllByText(/1-10 dari 11 data/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/12 pcs/i)).not.toBeInTheDocument();
  });

  it('hides supplier dropdown when only 1 supplier exists and shows warning for negative margin', async () => {
    getPurchaseHistoryMock.mockResolvedValueOnce({
      ...sampleResponse,
      data: {
        ...sampleResponse.data,
        summary: {
          ...sampleResponse.data.summary,
          selling_price: 10000,
          margin_amount: -1250,
          margin_pct: -12.5,
          available_suppliers: ['BERLIN'],
        },
      },
    });

    renderModal();

    expect(await screen.findByText('Rugi')).toBeInTheDocument();
    expect(screen.getByText('-12,5%')).toBeInTheDocument();
    expect(screen.queryByLabelText('Filter supplier')).not.toBeInTheDocument();
  });

  it('resets page to 1 when changing sort, range, supplier, or switching inventoryId', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <PurchaseHistoryModal
          isOpen
          onClose={vi.fn()}
          inventoryId="inv-1"
          itemName="SWALLOW BLACK"
        />
      </QueryClientProvider>,
    );

    await screen.findByText('Nota #011-012');

    fireEvent.click(screen.getAllByRole('button', { name: 'Halaman berikutnya' })[0]);
    await waitFor(() => {
      expect(getPurchaseHistoryMock).toHaveBeenCalledWith('inv-1', {
        page: 2,
        limit: 10,
        sort: 'newest',
        supplier: undefined,
        range: 'all',
      });
    });

    fireEvent.click(screen.getByRole('button', { name: '30H' }));
    await waitFor(() => {
      expect(getPurchaseHistoryMock).toHaveBeenCalledWith('inv-1', {
        page: 1,
        limit: 10,
        sort: 'newest',
        supplier: undefined,
        range: '30d',
      });
    });

    fireEvent.change(screen.getByLabelText('Filter supplier'), { target: { value: 'BERLIN' } });
    await waitFor(() => {
      expect(getPurchaseHistoryMock).toHaveBeenCalledWith('inv-1', {
        page: 1,
        limit: 10,
        sort: 'newest',
        supplier: 'BERLIN',
        range: '30d',
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Termurah' }));
    await waitFor(() => {
      expect(getPurchaseHistoryMock).toHaveBeenCalledWith('inv-1', {
        page: 1,
        limit: 10,
        sort: 'cheapest',
        supplier: 'BERLIN',
        range: '30d',
      });
    });

    rerender(
      <QueryClientProvider client={queryClient}>
        <PurchaseHistoryModal
          isOpen
          onClose={vi.fn()}
          inventoryId="inv-2"
          itemName="ITEM LAIN"
        />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(getPurchaseHistoryMock).toHaveBeenCalledWith('inv-2', {
        page: 1,
        limit: 10,
        sort: 'newest',
        supplier: undefined,
        range: 'all',
      });
    });
  });

  it('shows filtered empty state with Reset Filter button when filter matches 0 rows', async () => {
    getPurchaseHistoryMock
      .mockResolvedValueOnce(sampleResponse)
      .mockResolvedValueOnce({
        data: {
          ...sampleResponse.data,
          data: [],
          chartPoints: [],
          count: 0,
          totalPages: 1,
          summary: {
            ...sampleResponse.data.summary,
            filtered_count: 0,
            latest_price: null,
            latest_tanggal: null,
            min_price: null,
            max_price: null,
            weighted_avg_price: null,
            margin_amount: null,
            margin_pct: null,
          },
        },
        error: null,
      })
      .mockResolvedValueOnce(sampleResponse);

    renderModal();
    await screen.findByText('Nota #011-012');

    fireEvent.click(screen.getByRole('button', { name: '30H' }));
    expect(await screen.findByText(/Tidak ada transaksi pada filter ini/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset Filter' }));
    expect(await screen.findByText('Nota #011-012')).toBeInTheDocument();
  });

  it('shows error state with retry button and recovers on retry', async () => {
    getPurchaseHistoryMock
      .mockResolvedValueOnce({ data: null, error: new Error('network error') })
      .mockResolvedValueOnce(sampleResponse);

    renderModal();

    expect(await screen.findByText(/Gagal memuat data riwayat harga beli/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Coba Lagi/i }));

    expect(await screen.findByText('Nota #011-012')).toBeInTheDocument();
  });

  it('renders empty state when no purchase history exists', async () => {
    getPurchaseHistoryMock.mockResolvedValueOnce({
      data: {
        data: [],
        chartPoints: [],
        count: 0,
        page: 1,
        totalPages: 1,
        summary: {
          total_count: 0,
          filtered_count: 0,
          latest_price: null,
          latest_tanggal: null,
          latest_supplier: null,
          min_price: null,
          min_supplier: null,
          max_price: null,
          max_supplier: null,
          weighted_avg_price: null,
          selling_price: 15000,
          margin_amount: null,
          margin_pct: null,
          has_price_variation: false,
          legacy_normalized_count: 0,
          available_suppliers: [],
          truncated: false,
        },
      },
      error: null,
    });

    renderModal();
    expect(
      await screen.findByText(/Belum ada riwayat pembelian untuk barang ini/i),
    ).toBeInTheDocument();
  });

  it('hides Queue Navigator when queueItems is omitted or has only 1 item', async () => {
    renderModal({
      queueItems: [{ id: 'inv-1', name: 'SWALLOW BLACK' }],
      onSelectQueueItem: vi.fn(),
    });

    await screen.findByText('Nota #011-012');
    expect(screen.queryByRole('navigation', { name: 'Navigasi antar barang' })).not.toBeInTheDocument();
  });

  it('supports Queue Navigator buttons, SelectInput jump, [ / ] shortcuts, and adjacent prefetch', async () => {
    const onSelectQueueItem = vi.fn();
    const queueItems = [
      { id: 'inv-1', name: 'SWALLOW BLACK' },
      { id: 'inv-2', name: 'CARVIL HITAM' },
      { id: 'inv-3', name: 'HOMYPAD BIRU' },
    ];

    renderModal({
      inventoryId: 'inv-2',
      itemName: 'CARVIL HITAM',
      queueItems,
      onSelectQueueItem,
    });

    await screen.findByText('Nota #011-012');
    expect(screen.getByRole('navigation', { name: 'Navigasi antar barang' })).toBeInTheDocument();
    expect(screen.getByLabelText('Pilih barang dari daftar')).toBeInTheDocument();

    await waitFor(() => {
      expect(getPurchaseHistoryMock).toHaveBeenCalledWith('inv-3', {
        page: 1,
        limit: 10,
        sort: 'newest',
        supplier: undefined,
        range: 'all',
      });
      expect(getPurchaseHistoryMock).toHaveBeenCalledWith('inv-1', {
        page: 1,
        limit: 10,
        sort: 'newest',
        supplier: undefined,
        range: 'all',
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Barang berikutnya' }));
    expect(onSelectQueueItem).toHaveBeenCalledWith(queueItems[2]);

    fireEvent.click(screen.getByRole('button', { name: 'Barang sebelumnya' }));
    expect(onSelectQueueItem).toHaveBeenCalledWith(queueItems[0]);

    fireEvent.change(screen.getByLabelText('Pilih barang dari daftar'), {
      target: { value: 'inv-3' },
    });
    expect(onSelectQueueItem).toHaveBeenCalledWith(queueItems[2]);

    onSelectQueueItem.mockClear();
    fireEvent.keyDown(window, { key: ']' });
    expect(onSelectQueueItem).toHaveBeenCalledWith(queueItems[2]);

    onSelectQueueItem.mockClear();
    fireEvent.keyDown(window, { key: '[' });
    expect(onSelectQueueItem).toHaveBeenCalledWith(queueItems[0]);

    // Ignore shortcut while typing in an input
    onSelectQueueItem.mockClear();
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: ']' });
    expect(onSelectQueueItem).not.toHaveBeenCalled();
    input.remove();
  });
});
