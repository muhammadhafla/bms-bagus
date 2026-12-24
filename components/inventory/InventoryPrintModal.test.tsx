import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import InventoryPrintModal from './InventoryPrintModal';
import { toast } from 'sonner';
import { fetchApi } from '@/lib/fetchApi';
import { promoApi } from '@/lib/api';
import { gudangApi } from '@/lib/api/warehouse';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/fetchApi', () => ({
  fetchApi: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  promoApi: {
    getActivePromosMap: vi.fn(),
  },
}));

vi.mock('@/lib/api/warehouse', () => ({
  gudangApi: {
    getAll: vi.fn(),
  },
}));

const mockProfile = { default_gudang_id: 'gdg-1' };

vi.mock('@/lib/auth', () => ({
  useAuthStore: (selector: (s: { profile: typeof mockProfile }) => unknown) =>
    selector({ profile: mockProfile }),
}));

vi.mock('@/components/ui/Modal', () => ({
  Modal: ({ isOpen, children }: { isOpen: boolean; children: React.ReactNode }) =>
    isOpen ? <div>{children}</div> : null,
}));

vi.mock('@/components/ui/SelectInput', () => ({
  default: ({
    label,
    value,
    onChange,
    options,
  }: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    options: Array<{ value: string; label: string }>;
  }) => (
    <label>
      {label}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  ),
}));

vi.mock('@/components/ui/TextInput', () => ({
  default: ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: number | string;
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  }) => (
    <label>
      {label}
      <input aria-label={label} value={value} onChange={onChange} />
    </label>
  ),
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({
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
}));

const sampleItem = {
  id: 'item-1',
  nama_barang: 'Kopi Sachet',
  kode_barcode: '899123',
  harga_jual: 2500,
  diskon: 500,
  stok: 20,
  minimum_stock: 5,
};

describe('InventoryPrintModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (gudangApi.getAll as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: [{ id: 'gdg-1', nama: 'Gudang Utama', kode_gudang: 'UTAMA', is_default: true }],
    });
    (promoApi.getActivePromosMap as ReturnType<typeof vi.fn>).mockResolvedValue({});
  });

  it('prevents duplicate POST /api/print and duplicate toast on rapid double-click', async () => {
    let resolvePrint!: (val: unknown) => void;
    (fetchApi as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url === '/api/templates') {
        return Promise.resolve({
          ok: true,
          json: async () => ({ templates: [{ id: 'tpl-1', name: 'Label Harga' }] }),
        });
      }
      return new Promise((resolve) => {
        resolvePrint = resolve;
      });
    });

    const onClose = vi.fn();
    render(
      <InventoryPrintModal
        isOpen={true}
        onClose={onClose}
        item={sampleItem as unknown as import('@/types/inventory').InventoryItem}
      />,
    );

    const printBtn = await screen.findByRole('button', { name: 'Cetak' });
    await waitFor(() => {
      expect(printBtn).not.toBeDisabled();
    });

    fireEvent.click(printBtn);
    fireEvent.click(printBtn);

    const printCalls = (fetchApi as ReturnType<typeof vi.fn>).mock.calls.filter(
      ([url]) => url === '/api/print',
    );
    expect(printCalls).toHaveLength(1);
    expect(JSON.parse(printCalls[0][1].body)).toEqual({
      template_id: 'tpl-1',
      gudang_id: 'gdg-1',
      items: [{ inventory_id: 'item-1', qty: 1 }],
    });

    await act(async () => {
      resolvePrint({
        ok: true,
        json: async () => ({ job: { id: 'job-1' } }),
      });
    });

    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Antrean cetak berhasil dibuat');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows active promo price preview overriding item.diskon', async () => {
    (fetchApi as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url === '/api/templates') {
        return Promise.resolve({
          ok: true,
          json: async () => ({ templates: [{ id: 'tpl-1', name: 'Label Harga' }] }),
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({ job: { id: 'job-1' } }) });
    });
    (promoApi.getActivePromosMap as ReturnType<typeof vi.fn>).mockResolvedValue({
      'item-1': 1000,
    });

    render(
      <InventoryPrintModal
        isOpen={true}
        onClose={vi.fn()}
        item={sampleItem as unknown as import('@/types/inventory').InventoryItem}
      />,
    );

    expect(await screen.findByText(/1\.500/)).toBeInTheDocument();
    expect(screen.getByText(/Promo -/)).toBeInTheDocument();
    expect(promoApi.getActivePromosMap).toHaveBeenCalledWith({ inventoryIds: ['item-1'] });
  });
});
