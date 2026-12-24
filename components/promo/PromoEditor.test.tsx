import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PromoEditor from './PromoEditor';
import { promoApi } from '@/lib/api';
import { useBulkPrintStore } from '@/lib/store';

const pushMock = vi.fn();
const replaceMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
    replace: replaceMock,
    back: vi.fn(),
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/components/role', () => ({
  AdminOnly: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/lib/api', () => ({
  promoApi: {
    getById: vi.fn(),
    upsert: vi.fn(),
  },
  inventoryApi: {
    fuzzySearch: vi.fn(),
    getByExactBarcode: vi.fn(),
  },
}));

vi.mock('@/components/ui/Modal', () => ({
  Modal: ({
    isOpen,
    title,
    children,
    footer,
  }: {
    isOpen: boolean;
    title?: string;
    children: React.ReactNode;
    footer?: React.ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
        {footer}
      </div>
    ) : null,
}));

vi.mock('@/components/ui', async () => {
  const actual = await vi.importActual<typeof import('@/components/ui')>('@/components/ui');
  return {
    ...actual,
    AmbientLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Modal: ({
      isOpen,
      title,
      children,
      footer,
    }: {
      isOpen: boolean;
      title?: string;
      children: React.ReactNode;
      footer?: React.ReactNode;
    }) =>
      isOpen ? (
        <div role="dialog" aria-label={title}>
          <h2>{title}</h2>
          {children}
          {footer}
        </div>
      ) : null,
  };
});

function renderWithQueryClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const existingPromoPayload = {
  promo: {
    id: 'promo-123',
    nama: 'Promo Minggu Ini',
    tanggal_mulai: new Date(Date.now() - 3600_000).toISOString(),
    tanggal_selesai: new Date(Date.now() + 86400_000).toISOString(),
    status: 'aktif',
    is_member_only: false,
    created_at: null,
    updated_at: null,
  },
  items: [
    {
      id: 'pi-1',
      promosi_id: 'promo-123',
      inventory_id: 'inv-1',
      diskon_nominal: 2000,
      created_at: null,
      inventory: {
        id: 'inv-1',
        nama_barang: 'Kopi Tubruk',
        kode_barcode: '899123456',
        harga_jual: 15000,
        diskon: 0,
        stok: 20,
        is_discontinued: false,
      },
    },
  ],
};

describe('PromoEditor print integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useBulkPrintStore.getState().reset();
    vi.mocked(promoApi.getById).mockResolvedValue({ data: existingPromoPayload, error: null });
    vi.mocked(promoApi.upsert).mockResolvedValue({
      data: existingPromoPayload.promo,
      error: null,
    });
  });

  it('opens PromoPrintDialog directly without calling upsert when promo is clean', async () => {
    renderWithQueryClient(<PromoEditor id="promo-123" />);

    await waitFor(() => {
      expect(screen.getAllByText('Kopi Tubruk').length).toBeGreaterThan(0);
    });

    const printButtons = screen.getAllByRole('button', { name: 'Cetak Label' });
    fireEvent.click(printButtons[0]);

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Kirim ke Cetak Label' })).toBeInTheDocument();
    });
    expect(promoApi.upsert).not.toHaveBeenCalled();
  });

  it('auto-saves dirty changes before opening PromoPrintDialog', async () => {
    renderWithQueryClient(<PromoEditor id="promo-123" />);

    await waitFor(() => {
      expect(screen.getAllByText('Kopi Tubruk').length).toBeGreaterThan(0);
    });

    const nameInputs = screen.getAllByDisplayValue('Promo Minggu Ini');
    fireEvent.change(nameInputs[0], { target: { value: 'Promo Minggu Ini Updated' } });

    const printButtons = screen.getAllByRole('button', { name: 'Cetak Label' });
    fireEvent.click(printButtons[0]);

    await waitFor(() => {
      expect(promoApi.upsert).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('dialog', { name: 'Kirim ke Cetak Label' })).toBeInTheDocument();
  });

  it('shows post-save prompt after Simpan Promo and navigates back on cancel', async () => {
    renderWithQueryClient(<PromoEditor id="promo-123" />);

    await waitFor(() => {
      expect(screen.getAllByText('Kopi Tubruk').length).toBeGreaterThan(0);
    });

    const saveButtons = screen.getAllByRole('button', { name: 'Simpan Promo' });
    fireEvent.click(saveButtons[0]);

    await waitFor(() => {
      expect(
        screen.getByRole('dialog', { name: 'Promo Tersimpan — Cetak Label?' }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Kembali ke Daftar Promo' }));
    expect(pushMock).toHaveBeenCalledWith('/inventory/promo');
  });
});
