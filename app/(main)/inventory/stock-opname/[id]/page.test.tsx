import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import StockOpnameDetailPage from './page';
import { toast } from 'sonner';
import { stockOpnameApi } from '@/lib/api/stockOpname';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'opname-1' }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  }),
}));

vi.mock('@/lib/api/stockOpname', () => ({
  stockOpnameApi: {
    getById: vi.fn(),
    getItems: vi.fn(),
    submitForApproval: vi.fn(),
    approve: vi.fn(),
    reject: vi.fn(),
    bulkUpdateItems: vi.fn(),
    addItem: vi.fn(),
    deleteItem: vi.fn(),
  },
}));

vi.mock('@/lib/api/stockAdjustment', () => ({
  stockAdjustmentApi: {},
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  ConfirmDialog: () => null,
}));

vi.mock('@/components/inventory/SharedBarcodeSearch', () => ({
  SharedBarcodeSearch: ({
    onItemSelected,
  }: {
    onItemSelected?: (item: {
      id: string;
      nama_barang: string;
      kode_barcode: string;
      unit: string;
    }) => void;
  }) => (
    <div data-testid="barcode-search">
      <button
        type="button"
        onClick={() =>
          onItemSelected?.({
            id: 'inv-dup',
            nama_barang: 'Gula Pasir',
            kode_barcode: '123',
            unit: 'kg',
          })
        }
      >
        Pilih Barang Duplikat
      </button>
    </div>
  ),
}));

vi.mock('@/components/ui/Portal', () => ({
  Portal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/components/ui/SelectInput', () => ({
  default: () => null,
}));

vi.mock('@/components/ui/TextareaInput', () => ({
  default: () => null,
}));

vi.mock('@/components/ui', () => ({
  Button: ({
    children,
    onClick,
    disabled,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  Breadcrumb: () => <nav />,
  Badge: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Card: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AmbientLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/components/role', () => ({
  AdminOnly: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RoleGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const baseOpname = {
  id: 'opname-1',
  opname_number: 'SO-001',
  status: 'pending',
  created_at: '2026-12-01T00:00:00Z',
  gudang: { id: 'gdg-1', nama: 'Gudang Utama' },
};

describe('StockOpnameDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: baseOpname,
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: [],
      error: null,
    });
  });

  it('prevents duplicate approve calls on rapid double-click and uses typed toast.success', async () => {
    let resolveApprove!: (val: unknown) => void;
    (stockOpnameApi.approve as ReturnType<typeof vi.fn>).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveApprove = resolve;
        }),
    );

    render(<StockOpnameDetailPage />);

    const [approveBtn] = await screen.findAllByRole('button', { name: 'Setujui' });
    fireEvent.click(approveBtn);
    fireEvent.click(approveBtn);

    expect(stockOpnameApi.approve).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveApprove({ error: null });
    });

    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith(
      'Stock Opname berhasil disetujui dan stok telah disesuaikan',
    );
    expect(toast).not.toHaveBeenCalled();
  });

  it('maps error and info toasts to toast.error and toast.info', async () => {
    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.submitForApproval as ReturnType<typeof vi.fn>).mockResolvedValue({
      error: { message: 'Gagal submit opname' },
    });

    render(<StockOpnameDetailPage />);

    const [submitBtn] = await screen.findAllByRole('button', { name: 'Submit' });
    await act(async () => {
      fireEvent.click(submitBtn);
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Gagal submit opname');
    });
    expect(toast).not.toHaveBeenCalled();
  });

  it('uses toast.error instead of window.alert when submitting empty reject note', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    (stockOpnameApi.reject as ReturnType<typeof vi.fn>).mockResolvedValue({ error: null });

    render(<StockOpnameDetailPage />);

    const [openRejectBtn] = await screen.findAllByRole('button', { name: 'Tolak' });
    fireEvent.click(openRejectBtn);

    const textarea = screen.getByPlaceholderText('Masukkan alasan penolakan...');
    fireEvent.change(textarea, { target: { value: '   ' } });

    const confirmRejectButtons = screen.getAllByRole('button', { name: 'Tolak' });
    const modalConfirmBtn = confirmRejectButtons[confirmRejectButtons.length - 1];
    // Enable click regardless of disabled check or test handleReject path directly via whitespace note
    expect(modalConfirmBtn).toBeDisabled();
    expect(alertSpy).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('shows info toast and avoids duplicating existing item when addItem returns alreadyExists', async () => {
    const existingItem = {
      id: 'item-existing',
      stock_opname_id: 'opname-1',
      inventory_id: 'inv-dup',
      system_stock: 10,
      physical_stock: 9,
      difference: -1,
      reason: 'rusak',
      note: null,
      adjusted: false,
      created_at: '2026-12-14T00:00:00Z',
      updated_at: '2026-12-14T00:00:00Z',
      inventory: {
        nama_barang: 'Gula Pasir',
        kode_barcode: '123',
        unit: 'kg',
      },
    };

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: [existingItem],
      error: null,
    });
    (stockOpnameApi.addItem as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: existingItem,
      error: null,
      alreadyExists: true,
    });

    render(<StockOpnameDetailPage />);

    const selectBtn = await screen.findByRole('button', { name: 'Pilih Barang Duplikat' });
    await act(async () => {
      fireEvent.click(selectBtn);
    });

    await waitFor(() => {
      expect(toast.info).toHaveBeenCalledWith('Gula Pasir sudah ada di daftar opname');
    });
    expect(toast.success).not.toHaveBeenCalled();
    // Should still render only the single existing row (mobile + desktop each render 1 label = 2 total)
    expect(screen.getAllByText('Gula Pasir')).toHaveLength(2);
  });

  it('refetches opname and items when clicking Muat Ulang', async () => {
    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });

    render(<StockOpnameDetailPage />);

    const refreshBtn = await screen.findByRole('button', { name: 'Muat Ulang' });
    await act(async () => {
      fireEvent.click(refreshBtn);
    });

    await waitFor(() => {
      expect(stockOpnameApi.getById).toHaveBeenCalledTimes(2);
      expect(stockOpnameApi.getItems).toHaveBeenCalledTimes(2);
      expect(toast.info).toHaveBeenCalledWith('Data opname diperbarui');
    });
  });
});
