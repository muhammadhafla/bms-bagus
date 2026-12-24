import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import BulkPrintPage from './page';
import { toast } from 'sonner';
import { fetchApi } from '@/lib/fetchApi';
import { gudangApi } from '@/lib/api/warehouse';
import { supabase } from '@/lib/supabase';
import { useBulkPrintStore } from '@/lib/store';
import { useQuery } from '@tanstack/react-query';

const mockPush = vi.fn();
const mockSearchFocus = vi.fn();
const mockReset = vi.fn();
const mockAddItem = vi.fn();
const mockUpdateQty = vi.fn();
const mockRemoveItem = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockRefetchPromos = vi.fn();

vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn(() => ({
    data: {},
    isLoading: false,
    isError: false,
    refetch: mockRefetchPromos,
  })),
}));

vi.mock('@/lib/fetchApi', () => ({
  fetchApi: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  promoApi: {
    getActivePromosMap: vi.fn().mockResolvedValue({}),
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

vi.mock('@/lib/store', () => ({
  useBulkPrintStore: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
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
    onChange: (val: string) => void;
    options: Array<{ value: string; label: string }>;
  }) => (
    <label>
      {label}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">-- Pilih --</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  ),
}));

vi.mock('@/components/ui', () => ({
  Button: ({
    children,
    onClick,
    disabled,
    'aria-label': ariaLabel,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    'aria-label'?: string;
  }) => (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={ariaLabel}>
      {children}
    </button>
  ),
  AmbientLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ConfirmDialog: ({
    isOpen,
    title,
    message,
    confirmLabel = 'Konfirmasi',
    cancelLabel = 'Batal',
    onConfirm,
    onCancel,
  }: {
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    onConfirm: () => void;
    onCancel: () => void;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        <h3>{title}</h3>
        <p>{message}</p>
        <button type="button" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="button" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    ) : null,
}));

vi.mock('@/components/inventory/SharedBarcodeSearch', () => ({
  SharedBarcodeSearch: React.forwardRef(function MockSharedBarcodeSearch(
    {
      onItemSelected,
    }: {
      onItemSelected: (item: Record<string, unknown>) => void;
    },
    ref: React.Ref<{ focus: () => void; clearInput: () => void }>,
  ) {
    React.useImperativeHandle(ref, () => ({
      focus: mockSearchFocus,
      clearInput: vi.fn(),
    }));
    return (
      <div>
        <button
          type="button"
          onClick={() =>
            onItemSelected({
              id: 'item-discontinued',
              kode_barcode: '999',
              nama_barang: 'Barang Lama',
              harga_jual: 5000,
              is_discontinued: true,
            })
          }
        >
          Simulasi Discontinue
        </button>
        <button
          type="button"
          onClick={() =>
            onItemSelected({
              id: 'item-active',
              kode_barcode: '123',
              nama_barang: 'Barang Aktif',
              harga_jual: 10000,
              is_discontinued: false,
            })
          }
        >
          Simulasi Aktif
        </button>
      </div>
    );
  }),
}));

vi.mock('./ItemCart', () => ({
  ItemCart: ({
    items,
    removeItem,
    setSelectedIndex,
    setEditMode,
  }: {
    items: Array<{ id: string; nama_barang: string }>;
    removeItem: (id: string) => void;
    setSelectedIndex: (index: number | null) => void;
    setEditMode: (mode: 'qty' | null) => void;
  }) => (
    <div data-testid="item-cart">
      <span>{items.length} item</span>
      {items.map((item, idx) => (
        <div key={item.id}>
          <button type="button" onClick={() => setSelectedIndex(idx)}>
            Pilih {item.nama_barang}
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedIndex(idx);
              setEditMode('qty');
            }}
          >
            Edit Qty {item.nama_barang}
          </button>
          <button type="button" onClick={() => removeItem(item.id)}>
            Hapus {item.nama_barang}
          </button>
        </div>
      ))}
    </div>
  ),
}));

const defaultItem = {
  id: 'item-1',
  kode_barcode: '123456',
  nama_barang: 'Sabun Mandi',
  harga_jual: 15000,
  harga_beli_terakhir: 10000,
  diskon: 0,
  stok: 10,
  minimum_stock: 2,
  kategori: 'Kebersihan',
  qty: 2,
};

function setupSupabaseTemplates(templates: Array<{ id: string; name: string }>) {
  const limit = vi.fn().mockResolvedValue({ data: templates, error: null });
  const order = vi.fn(() => ({ limit }));
  const select = vi.fn(() => ({ order }));
  (supabase.from as ReturnType<typeof vi.fn>).mockReturnValue({ select });
}

describe('BulkPrintPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    (gudangApi.getAll as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: [{ id: 'gdg-1', nama: 'Gudang Utama', kode_gudang: 'UTAMA', is_default: true }],
    });

    setupSupabaseTemplates([{ id: 'tpl-1', name: 'Label Harga' }]);

    (useBulkPrintStore as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
      items: [defaultItem],
      addItem: mockAddItem,
      updateQty: mockUpdateQty,
      removeItem: mockRemoveItem,
      reset: mockReset,
    });

    (useQuery as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
      data: {},
      isLoading: false,
      isError: false,
      refetch: mockRefetchPromos,
    });
  });

  it('shows only a single Sonner toast on print success with no inline banner and refocuses search input', async () => {
    (fetchApi as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ job: { id: 'job-1' } }),
    });

    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Gudang:')).toHaveValue('gdg-1');
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cetak Semua' }));
    });

    expect(fetchApi).toHaveBeenCalledTimes(1);
    expect(fetchApi).toHaveBeenCalledWith(
      '/api/print',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          template_id: 'tpl-1',
          gudang_id: 'gdg-1',
          items: [{ inventory_id: 'item-1', qty: 2 }],
        }),
      }),
    );
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Antrean cetak berhasil dibuat');
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.queryByText('Semua antrean cetak massal berhasil dibuat')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockReset).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(mockSearchFocus).toHaveBeenCalled();
    });
  });

  it('shows only a single toast.error on API failure without rendering an inline error banner', async () => {
    (fetchApi as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Printer offline' }),
    });

    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cetak Semua' }));
    });

    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('Printer offline');
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.queryByText('Gagal membuat antrean cetak massal')).not.toBeInTheDocument();
  });

  it('uses toast.error instead of inline error banner when selecting a discontinued item', async () => {
    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Simulasi Discontinue' }));

    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(
      'Barang ini sudah tidak aktif (discontinue) sehingga tidak dapat dicetak.',
    );
    expect(mockAddItem).not.toHaveBeenCalled();
  });

  it('prevents duplicate print requests when clicking rapidly before re-render', async () => {
    let resolveFetch!: (val: unknown) => void;
    (fetchApi as ReturnType<typeof vi.fn>).mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    const printBtn = screen.getByRole('button', { name: 'Cetak Semua' });
    fireEvent.click(printBtn);
    fireEvent.click(printBtn);

    expect(fetchApi).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFetch({
        ok: true,
        json: async () => ({ job: { id: 'job-1' } }),
      });
    });

    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('ignores repeated F9 keydown events and submits once on normal F9 press', async () => {
    (fetchApi as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ job: { id: 'job-2' } }),
    });

    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'F9', code: 'F9', repeat: true });
    });
    expect(fetchApi).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'F9', code: 'F9', repeat: false });
    });

    expect(fetchApi).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('disables Reset and Print buttons and ignores F4 when cart is empty', async () => {
    (useBulkPrintStore as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
      items: [],
      addItem: mockAddItem,
      updateQty: mockUpdateQty,
      removeItem: mockRemoveItem,
      reset: mockReset,
    });

    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reset antrean cetak' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cetak Semua' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cetak' })).toBeDisabled();

    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'F4', code: 'F4' });
    });

    expect(mockReset).not.toHaveBeenCalled();
  });

  it('applies lg:min-h-0 on the outer container and lg:sticky on the desktop footer', async () => {
    const { container } = render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    const outerContainer = container.querySelector('.lg\\:min-h-0');
    expect(outerContainer).toBeInTheDocument();
    expect(outerContainer?.className).toContain('lg:h-[calc(100dvh-8.75rem)]');

    const desktopPrintBtn = screen.getByRole('button', { name: 'Cetak Semua' });
    const stickyFooter = desktopPrintBtn.closest('.lg\\:sticky');
    expect(stickyFooter).toBeInTheDocument();
    expect(stickyFooter?.className).toContain('lg:bottom-3');
  });

  it('shows retryable warning banner when promo preview query fails', async () => {
    (useQuery as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: mockRefetchPromos,
    });

    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Preview promo aktif gagal dimuat');
    fireEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(mockRefetchPromos).toHaveBeenCalledTimes(1);
  });

  it('requires confirmation before resetting via desktop Reset button and refocuses search on confirm', async () => {
    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));

    expect(mockReset).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Konfirmasi Reset' });
    expect(dialog).toHaveTextContent('1 macam barang (2 label)');

    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockReset).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Reset' }));

    expect(mockReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(mockSearchFocus).toHaveBeenCalled();
    });
  });

  it('requires confirmation before resetting via mobile Reset button and F4 hotkey', async () => {
    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Reset antrean cetak' }));
    expect(mockReset).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Konfirmasi Reset' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));

    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'F4', code: 'F4' });
    });

    expect(mockReset).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Konfirmasi Reset' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ya, Reset' }));
    expect(mockReset).toHaveBeenCalledTimes(1);
  });

  it('requires confirmation before removing a single item and refocuses search on confirm', async () => {
    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Hapus Sabun Mandi' }));

    expect(mockRemoveItem).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Hapus Barang?' });
    expect(dialog).toHaveTextContent('"Sabun Mandi" (2 label)');

    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockRemoveItem).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Hapus Sabun Mandi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Hapus' }));

    expect(mockRemoveItem).toHaveBeenCalledTimes(1);
    expect(mockRemoveItem).toHaveBeenCalledWith('item-1');
    await waitFor(() => {
      expect(mockSearchFocus).toHaveBeenCalled();
    });
  });

  it('ignores F9 print hotkey while a confirmation dialog is open', async () => {
    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('dialog', { name: 'Konfirmasi Reset' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'F9', code: 'F9', repeat: false });
    });

    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('opens delete confirmation on Delete hotkey only when a row is selected and not editing qty', async () => {
    render(<BulkPrintPage />);

    await waitFor(() => {
      expect(screen.getByLabelText('Template:')).toHaveValue('tpl-1');
    });

    // Editing qty: Delete key must NOT trigger row deletion dialog
    fireEvent.click(screen.getByRole('button', { name: 'Edit Qty Sabun Mandi' }));
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Delete', code: 'Delete' });
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Selected without editMode: Delete key opens confirmation dialog
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Pilih Sabun Mandi' }));
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Delete', code: 'Delete' });
    });
    expect(screen.getByRole('dialog', { name: 'Hapus Barang?' })).toBeInTheDocument();
    expect(mockRemoveItem).not.toHaveBeenCalled();
  });
});
