import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PromoPrintDialog } from './PromoPrintDialog';
import { useBulkPrintStore } from '@/lib/store';
import type { Promo } from '@/lib/api/promo';
import type { InventoryItem } from '@/types/inventory';
import {
  MAX_PRINT_LINE_ITEMS,
  type PreparedPromoPrintResult,
} from '@/lib/utils/promo-label-handoff';
import { toast } from 'sonner';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/components/ui', async () => {
  const actual = await vi.importActual<typeof import('@/components/ui')>('@/components/ui');
  return {
    ...actual,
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

function makeInventory(id: string, name: string, barcode: string): InventoryItem {
  return {
    id,
    nama_barang: name,
    kode_barcode: barcode,
    harga_jual: 10000,
    diskon: 0,
    stok: 5,
  };
}

function makePromo(overrides: Partial<Promo> = {}): Promo {
  const now = Date.now();
  return {
    id: 'promo-1',
    nama: 'Promo Akhir Tahun',
    tanggal_mulai: new Date(now - 60 * 60 * 1000).toISOString(),
    tanggal_selesai: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    status: 'aktif',
    is_member_only: false,
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

function makePrepared(
  printable: InventoryItem[],
  overrides: Partial<PreparedPromoPrintResult> = {},
): PreparedPromoPrintResult {
  return {
    printable,
    skippedDiscontinued: 0,
    skippedNoBarcode: 0,
    skippedMissing: 0,
    skippedTotal: 0,
    exceedsJobLimit: false,
    ...overrides,
  };
}

describe('PromoPrintDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useBulkPrintStore.getState().reset();
  });

  it('queues active general promo items directly and navigates to /bulk-print', () => {
    const onAfterQueued = vi.fn();
    const itemA = makeInventory('inv-1', 'Item A', '899111');
    const itemB = makeInventory('inv-2', 'Item B', '899222');

    render(
      <PromoPrintDialog
        isOpen
        promo={makePromo()}
        prepared={makePrepared([itemA, itemB], { skippedDiscontinued: 1, skippedTotal: 1 })}
        onClose={vi.fn()}
        onAfterQueued={onAfterQueued}
      />,
    );

    expect(screen.getByText('2 barang')).toBeInTheDocument();
    expect(screen.getByText(/1 discontinue/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cetak Label Promo' }));

    expect(useBulkPrintStore.getState().items.map((i) => ({ id: i.id, qty: i.qty }))).toEqual([
      { id: 'inv-1', qty: 1 },
      { id: 'inv-2', qty: 1 },
    ]);
    expect(toast.success).toHaveBeenCalled();
    expect(onAfterQueued).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith('/bulk-print');
  });

  it('shows contextual warnings for scheduled and member-only promos', () => {
    const future = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const futureEnd = new Date(Date.now() + 96 * 60 * 60 * 1000).toISOString();

    render(
      <PromoPrintDialog
        isOpen
        promo={makePromo({
          tanggal_mulai: future,
          tanggal_selesai: futureEnd,
          is_member_only: true,
        })}
        prepared={makePrepared([makeInventory('inv-1', 'Item A', '899111')])}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Promo belum aktif')).toBeInTheDocument();
    expect(screen.getByText('Promo khusus member')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lanjut ke Cetak Label' })).toBeInTheDocument();
  });

  it('uses Cetak Harga Normal label for ended/inactive promos', () => {
    render(
      <PromoPrintDialog
        isOpen
        promo={makePromo({ status: 'nonaktif' })}
        prepared={makePrepared([makeInventory('inv-1', 'Item A', '899111')])}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Promo sedang nonaktif')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cetak Harga Normal' })).toBeInTheDocument();
  });

  it('shows 3 conflict actions when queue has existing items and preserves duplicates on merge', () => {
    const existingItem = makeInventory('inv-1', 'Existing', '899111');
    const newItem = makeInventory('inv-2', 'New Item', '899222');
    useBulkPrintStore.getState().addItem(existingItem, 4);

    render(
      <PromoPrintDialog
        isOpen
        promo={makePromo()}
        prepared={makePrepared([existingItem, newItem])}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText(/masih berisi 1 barang/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Batal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Timpa Antrean' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Gabung (Tambahkan)' }));

    expect(useBulkPrintStore.getState().items.map((i) => ({ id: i.id, qty: i.qty }))).toEqual([
      { id: 'inv-1', qty: 4 },
      { id: 'inv-2', qty: 1 },
    ]);
    expect(pushMock).toHaveBeenCalledWith('/bulk-print');
  });

  it('replaces existing queue on Timpa Antrean', () => {
    const existingItem = makeInventory('inv-old', 'Old', '899000');
    const promoItem = makeInventory('inv-2', 'Promo Item', '899222');
    useBulkPrintStore.getState().addItem(existingItem, 3);

    render(
      <PromoPrintDialog
        isOpen
        promo={makePromo()}
        prepared={makePrepared([promoItem])}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Timpa Antrean' }));

    expect(useBulkPrintStore.getState().items.map((i) => ({ id: i.id, qty: i.qty }))).toEqual([
      { id: 'inv-2', qty: 1 },
    ]);
    expect(pushMock).toHaveBeenCalledWith('/bulk-print');
  });

  it('disables submit when printable list is empty and shows warning when > 500 items', () => {
    const { rerender } = render(
      <PromoPrintDialog
        isOpen
        promo={makePromo()}
        prepared={makePrepared([], { skippedNoBarcode: 2, skippedTotal: 2 })}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Cetak Label Promo' })).toBeDisabled();
    expect(screen.getByText(/Tidak ada barang yang dapat dicetak/i)).toBeInTheDocument();

    const many = Array.from({ length: MAX_PRINT_LINE_ITEMS + 1 }, (_, i) =>
      makeInventory(`inv-${i}`, `Item ${i}`, `899${i}`),
    );
    rerender(
      <PromoPrintDialog
        isOpen
        promo={makePromo()}
        prepared={makePrepared(many, { exceedsJobLimit: true })}
        onClose={vi.fn()}
      />,
    );

    expect(
      screen.getByText((content) =>
        content.toLowerCase().includes(`melebihi batas ${MAX_PRINT_LINE_ITEMS} baris`),
      ),
    ).toBeInTheDocument();
  });
});
