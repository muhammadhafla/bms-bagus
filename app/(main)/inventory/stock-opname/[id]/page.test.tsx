import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import StockOpnameDetailPage from './page';
import { toast } from 'sonner';
import { stockOpnameApi } from '@/lib/api/stockOpname';

const { confirmMock } = vi.hoisted(() => ({
  confirmMock: vi.fn((opts: { onConfirm?: () => Promise<void> | void }) => {
    void opts.onConfirm?.();
    return Promise.resolve(true);
  }),
}));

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
    getUncountedItems: vi.fn(),
    submitForApproval: vi.fn(),
    approve: vi.fn(),
    reject: vi.fn(),
    bulkUpdateItems: vi.fn(),
    addItem: vi.fn(),
    deleteItem: vi.fn(),
    bulkDeleteItems: vi.fn(),
  },
}));

vi.mock('@/components/inventory/UncountedOpnamePanel', () => ({
  UncountedOpnamePanel: ({
    mode,
    opnameId,
    gudangId,
  }: {
    mode: string;
    opnameId?: string;
    gudangId?: string;
  }) => (
    <div data-testid="uncounted-opname-panel">
      Uncounted Panel ({mode} / {opnameId} / {gudangId})
    </div>
  ),
}));

vi.mock('@/lib/api/stockAdjustment', () => ({
  stockAdjustmentApi: {},
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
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
      onItemSelected?: (item: {
        id: string;
        nama_barang: string;
        kode_barcode: string;
        unit: string;
      }) => void;
    },
    ref: React.Ref<{ clearInput: () => void; focus: () => void }>,
  ) {
    const inputRef = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(ref, () => ({
      clearInput: () => {
        if (inputRef.current) inputRef.current.value = '';
      },
      focus: () => {
        inputRef.current?.focus();
      },
    }));
    return (
      <div data-testid="barcode-search">
        <input
          ref={inputRef}
          data-testid="barcode-search-input"
          aria-label="Scan barcode atau cari barang"
        />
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
    );
  }),
}));

vi.mock('@/components/ui/Portal', () => ({
  Portal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/components/ui/SelectInput', () => {
  function MockSelectInput({
    triggerId,
    ariaLabel,
    value,
    onChange,
    options = [],
    placeholder = 'Pilih...',
    disabled = false,
    onFocus,
    onTriggerKeyDown,
  }: {
    triggerId?: string;
    ariaLabel?: string;
    value: string;
    onChange: (val: string) => void;
    options: Array<{ value: string; label: string }>;
    placeholder?: string;
    disabled?: boolean;
    onFocus?: React.FocusEventHandler<HTMLButtonElement>;
    onTriggerKeyDown?: (e: React.KeyboardEvent<HTMLButtonElement>, isOpen: boolean) => void;
  }) {
    const [open, setOpen] = React.useState(false);
    const [highlighted, setHighlighted] = React.useState(-1);
    const nonEmptyOptions = options.filter((opt) => opt.value !== '');
    const selected = nonEmptyOptions.find((opt) => opt.value === value);
    return (
      <div data-select-open={open ? 'true' : undefined}>
        <button
          id={triggerId}
          type="button"
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => {
            if (disabled) return;
            setHighlighted(-1);
            setOpen((prev) => !prev);
          }}
          onFocus={onFocus}
          onKeyDown={(e) => {
            if (disabled) return;
            if (open) {
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                return;
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                e.stopPropagation();
                setHighlighted((prev) =>
                  prev < nonEmptyOptions.length - 1 ? prev + 1 : 0,
                );
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                e.stopPropagation();
                setHighlighted((prev) =>
                  prev > 0 ? prev - 1 : nonEmptyOptions.length - 1,
                );
                return;
              }
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                if (highlighted >= 0 && highlighted < nonEmptyOptions.length) {
                  onChange(nonEmptyOptions[highlighted].value);
                }
                setOpen(false);
                return;
              }
            }
            if (onTriggerKeyDown) {
              onTriggerKeyDown(e, open);
              if (e.defaultPrevented) return;
            }
            if (
              e.key === 'Enter' ||
              e.key === ' ' ||
              (e.altKey && e.key === 'ArrowDown')
            ) {
              e.preventDefault();
              setHighlighted(-1);
              setOpen(true);
            }
          }}
        >
          {selected ? selected.label : placeholder}
        </button>
        {open && (
          <div role="listbox" aria-label={ariaLabel}>
            {options.map((opt) => (
              <button
                key={opt.value || 'empty'}
                type="button"
                role="option"
                aria-selected={opt.value === value}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
  return {
    SelectInput: MockSelectInput,
    default: MockSelectInput,
  };
});

vi.mock('@/components/ui/TextareaInput', () => ({
  default: () => null,
}));

vi.mock('@/components/ui', async () => {
  const selectMod = await import('@/components/ui/SelectInput');
  const confirmMod = await import('@/components/ui/ConfirmDialog');
  return {
    SelectInput: selectMod.default,
    ConfirmDialog: confirmMod.ConfirmDialog,
    useConfirm: () => confirmMock,
    useIsConfirmOpen: () => false,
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
  Tabs: ({
    items,
    activeId,
    onChange,
  }: {
    items: Array<{ id: string; label: string }>;
    activeId: string;
    onChange: (id: string) => void;
  }) => (
    <div role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={activeId === item.id}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  ),
  Modal: ({
    isOpen,
    title,
    children,
  }: {
    isOpen: boolean;
    title?: string;
    children: React.ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title || 'Modal'}>
        {title && <h3>{title}</h3>}
        {children}
      </div>
    ) : null,
  };
});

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
    window.localStorage.clear();
    confirmMock.mockImplementation((opts: { onConfirm?: () => Promise<void> | void }) => {
      void opts.onConfirm?.();
      return Promise.resolve(true);
    });
    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: baseOpname,
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: [],
      error: null,
    });
    (stockOpnameApi.getUncountedItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: {
        summary: {
          total_eligible: 10,
          counted_count: 8,
          uncounted_count: 2,
          total_uncounted_qty: 5,
          total_estimated_value: 50000,
        },
        filtered_total: 2,
        items: [],
        limit: 1,
        offset: 0,
      },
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

  it('keeps StockOpnameMobileSheet open when approval is cancelled or fails, and closes it on success', async () => {
    render(<StockOpnameDetailPage />);

    const openSheetBtn = await screen.findByRole('button', {
      name: 'Buka ringkasan dan aksi stock opname',
    });
    fireEvent.click(openSheetBtn);
    expect(screen.getByRole('dialog', { name: 'Tinjau Stock Opname' })).toBeInTheDocument();

    // Case 1: user cancels confirmation -> sheet stays open, API not called
    confirmMock.mockResolvedValueOnce(false);
    const getSheetApproveBtn = () => {
      const sheet = screen.getByRole('dialog', { name: 'Tinjau Stock Opname' });
      return Array.from(sheet.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Setujui'),
      )!;
    };
    await act(async () => {
      fireEvent.click(getSheetApproveBtn());
    });
    expect(stockOpnameApi.approve).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Tinjau Stock Opname' })).toBeInTheDocument();

    // Case 2: API returns error -> shows reason toast and sheet stays open
    (stockOpnameApi.approve as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      error: { message: 'Error koneksi jaringan. Silakan periksa koneksi internet Anda.' },
    });
    await act(async () => {
      fireEvent.click(getSheetApproveBtn());
    });
    expect(toast.error).toHaveBeenCalledWith(
      'Gagal menyetujui dan menyesuaikan stok: Error koneksi jaringan. Silakan periksa koneksi internet Anda.',
    );
    expect(screen.getByRole('dialog', { name: 'Tinjau Stock Opname' })).toBeInTheDocument();

    // Case 3: API succeeds -> closes sheet and shows success toast
    (stockOpnameApi.approve as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      error: null,
    });
    await act(async () => {
      fireEvent.click(getSheetApproveBtn());
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Tinjau Stock Opname' })).toBeNull();
    });
    expect(toast.success).toHaveBeenCalledWith(
      'Stock Opname berhasil disetujui dan stok telah disesuaikan',
    );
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

    const [refreshBtn] = await screen.findAllByRole('button', { name: 'Muat Ulang' });
    await act(async () => {
      fireEvent.click(refreshBtn);
    });

    await waitFor(() => {
      expect(stockOpnameApi.getById).toHaveBeenCalledTimes(2);
      expect(stockOpnameApi.getItems).toHaveBeenCalledTimes(2);
      expect(toast.info).toHaveBeenCalledWith('Data opname diperbarui');
    });
  });

  it('applies bulk reason only to selected items with difference != 0, marks hasChanges, and clears selection', async () => {
    const draftItems = [
      {
        id: 'item-1',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 10,
        physical_stock: 8,
        difference: -2,
        reason: 'salah_input',
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Kopi Sachet', kode_barcode: '001', unit: 'pcs' },
      },
      {
        id: 'item-2',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-2',
        system_stock: 5,
        physical_stock: 5,
        difference: 0,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Teh Celup', kode_barcode: '002', unit: 'box' },
      },
      {
        id: 'item-3',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-3',
        system_stock: 12,
        physical_stock: 10,
        difference: -2,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Susu Kaleng', kode_barcode: '003', unit: 'kaleng' },
      },
    ];

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: draftItems,
      error: null,
    });
    (stockOpnameApi.bulkUpdateItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { success: true, updated_count: 2 },
      error: null,
    });

    render(<StockOpnameDetailPage />);

    const [selectItem1] = await screen.findAllByLabelText('Pilih Kopi Sachet');
    const [selectItem2] = screen.getAllByLabelText('Pilih Teh Celup');
    const [selectItem3] = screen.getAllByLabelText('Pilih Susu Kaleng');

    fireEvent.click(selectItem1);
    fireEvent.click(selectItem2);
    fireEvent.click(selectItem3);

    const bulkReasonTrigger = screen.getByRole('button', {
      name: 'Pilih alasan selisih massal',
    });
    fireEvent.click(bulkReasonTrigger);
    fireEvent.click(screen.getByRole('option', { name: 'Barang Rusak' }));
    fireEvent.click(screen.getByRole('button', { name: 'Terapkan' }));

    expect(toast.success).toHaveBeenCalledWith(
      'Alasan diterapkan ke 2 barang (1 barang tanpa selisih dilewati)',
    );
    expect(screen.queryByRole('region', { name: 'Aksi massal item stock opname' })).toBeNull();

    const [saveBtn] = screen.getAllByRole('button', { name: 'Simpan' });
    await act(async () => {
      fireEvent.click(saveBtn);
    });

    expect(stockOpnameApi.bulkUpdateItems).toHaveBeenCalledWith('opname-1', [
      expect.objectContaining({ id: 'item-1', reason: 'rusak' }),
      expect.objectContaining({ id: 'item-3', reason: 'rusak' }),
    ]);
  });

  it('does not show missing-reason warning and allows submit when items have difference without reason', async () => {
    const draftItems = [
      {
        id: 'item-valid',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 10,
        physical_stock: 8,
        difference: -2,
        reason: 'rusak',
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Item Valid', kode_barcode: '001', unit: 'pcs' },
      },
      {
        id: 'item-no-reason',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-2',
        system_stock: 10,
        physical_stock: 7,
        difference: -3,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Item Tanpa Alasan', kode_barcode: '002', unit: 'pcs' },
      },
    ];

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: draftItems,
      error: null,
    });
    (stockOpnameApi.submitForApproval as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'pending' },
      error: null,
    });

    render(<StockOpnameDetailPage />);

    const [submitBtn] = await screen.findAllByRole('button', { name: 'Submit' });
    expect(screen.queryByText(/belum diisi alasan selisih/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pilih item tanpa alasan' })).toBeNull();
    expect(submitBtn).not.toBeDisabled();

    await act(async () => {
      fireEvent.click(submitBtn);
    });

    await waitFor(() => {
      expect(stockOpnameApi.submitForApproval).toHaveBeenCalledWith('opname-1');
      expect(toast.success).toHaveBeenCalledWith('Stock Opname berhasil dikirim untuk approval');
    });
  });

  it('deletes selected items via ConfirmDialog and clears selection', async () => {
    const draftItems = [
      {
        id: 'item-1',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 10,
        physical_stock: 10,
        difference: 0,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Barang Satu', kode_barcode: '001', unit: 'pcs' },
      },
      {
        id: 'item-2',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-2',
        system_stock: 5,
        physical_stock: 5,
        difference: 0,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Barang Dua', kode_barcode: '002', unit: 'pcs' },
      },
    ];

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: draftItems,
      error: null,
    });
    (stockOpnameApi.bulkDeleteItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { deleted_count: 1 },
      error: null,
    });

    render(<StockOpnameDetailPage />);

    const [checkbox1] = await screen.findAllByLabelText('Pilih Barang Satu');
    fireEvent.click(checkbox1);

    fireEvent.click(screen.getByRole('button', { name: 'Hapus' }));
    expect(screen.getByRole('dialog', { name: 'Hapus Barang Terpilih' })).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ya, Hapus' }));
    });

    await waitFor(() => {
      expect(stockOpnameApi.bulkDeleteItems).toHaveBeenCalledWith('opname-1', ['item-1']);
    });

    expect(screen.queryAllByText('Barang Satu')).toHaveLength(0);
    expect(screen.getAllByText('Barang Dua')).toHaveLength(2);
    expect(screen.queryByRole('region', { name: 'Aksi massal item stock opname' })).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('1 barang berhasil dihapus dari daftar opname');
  });

  it('hides bulk selection checkboxes when status is not draft', async () => {
    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'pending' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: [
        {
          id: 'item-1',
          stock_opname_id: 'opname-1',
          inventory_id: 'inv-1',
          system_stock: 10,
          physical_stock: 9,
          difference: -1,
          reason: 'rusak',
          note: null,
          adjusted: false,
          created_at: '2026-12-14T00:00:00Z',
          updated_at: '2026-12-14T00:00:00Z',
          inventory: { nama_barang: 'Barang Pending', kode_barcode: '001', unit: 'pcs' },
        },
      ],
      error: null,
    });

    render(<StockOpnameDetailPage />);

    await screen.findAllByText('Barang Pending');
    expect(screen.queryAllByLabelText('Pilih semua barang')).toHaveLength(0);
    expect(screen.queryAllByLabelText('Pilih Barang Pending')).toHaveLength(0);
  });

  it('displays coverage summary and switches to Belum Diopname tab', async () => {
    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft', gudang_id: 'gdg-1', opname_date: '2026-12-14' },
      error: null,
    });

    render(<StockOpnameDetailPage />);

    await waitFor(() => {
      expect(stockOpnameApi.getUncountedItems).toHaveBeenCalledWith({
        gudangId: 'gdg-1',
        opnameId: 'opname-1',
        limit: 1,
        offset: 0,
      });
    });

    const uncountedTab = await screen.findByRole('tab', { name: 'Belum Diopname (2)' });
    expect(screen.getAllByText('8/10 terhitung').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(uncountedTab);
    expect(await screen.findByTestId('uncounted-opname-panel')).toBeTruthy();
  });

  it('asks for confirmation before deleting a single opname item', async () => {
    const draftItems = [
      {
        id: 'item-1',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 10,
        physical_stock: 10,
        difference: 0,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Kaos Kaki 10', kode_barcode: '001', unit: 'pcs' },
      },
    ];

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: draftItems,
      error: null,
    });
    (stockOpnameApi.deleteItem as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: null,
      error: null,
    });

    render(<StockOpnameDetailPage />);

    const [deleteBtn] = await screen.findAllByRole('button', { name: 'Hapus Kaos Kaki 10' });
    fireEvent.click(deleteBtn);

    expect(stockOpnameApi.deleteItem).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Hapus Barang' })).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ya, Hapus' }));
    });

    await waitFor(() => {
      expect(stockOpnameApi.deleteItem).toHaveBeenCalledWith('item-1');
    });

    expect(screen.queryAllByText('Kaos Kaki 10')).toHaveLength(0);
    expect(toast.success).toHaveBeenCalledWith('Kaos Kaki 10 dihapus dari daftar opname');
  });

  it('toggles mobile selection mode on demand and reveals mobile checkboxes only when active', async () => {
    const draftItems = [
      {
        id: 'item-1',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 10,
        physical_stock: 10,
        difference: 0,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Kaos Kaki 10', kode_barcode: '001', unit: 'pcs' },
      },
    ];

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: draftItems,
      error: null,
    });

    render(<StockOpnameDetailPage />);

    await screen.findAllByText('Kaos Kaki 10');
    // Only the desktop checkbox is rendered initially
    expect(screen.getAllByLabelText('Pilih Kaos Kaki 10')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Pilih' }));
    expect(screen.getAllByLabelText('Pilih Kaos Kaki 10')).toHaveLength(2);

    const [mobileCheckbox] = screen.getAllByLabelText('Pilih Kaos Kaki 10');
    fireEvent.click(mobileCheckbox);
    expect(screen.getByRole('region', { name: 'Aksi massal item stock opname' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Selesai' }));
    expect(screen.getAllByLabelText('Pilih Kaos Kaki 10')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Aksi massal item stock opname' })).toBeNull();
  });

  it('keeps reason and note collapsed on mobile cards until toggled unless already filled', async () => {
    const draftItems = [
      {
        id: 'item-empty',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 10,
        physical_stock: 8,
        difference: -2,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Barang Kosong', kode_barcode: '001', unit: 'pcs' },
      },
    ];

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: draftItems,
      error: null,
    });

    render(<StockOpnameDetailPage />);

    const toggleBtn = await screen.findByRole('button', {
      name: /\+ Alasan \/ Catatan/i,
    });
    expect(screen.queryByPlaceholderText('Opsional...')).toBeNull();

    fireEvent.click(toggleBtn);
    expect(screen.getByPlaceholderText('Opsional...')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));
    expect(screen.queryByPlaceholderText('Opsional...')).toBeNull();
  });

  it('opens mobile bottom sheet from mini bar for draft submit and pending approval', async () => {
    const draftItems = [
      {
        id: 'item-1',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 10,
        physical_stock: 12,
        difference: 2,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Kaos Kaki 10', kode_barcode: '001', unit: 'pcs' },
      },
    ];

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: draftItems,
      error: null,
    });
    (stockOpnameApi.submitForApproval as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'pending' },
      error: null,
    });

    render(<StockOpnameDetailPage />);

    const miniBarBtn = await screen.findByRole('button', {
      name: 'Buka ringkasan dan aksi stock opname',
    });
    fireEvent.click(miniBarBtn);

    expect(screen.getByRole('dialog', { name: 'Selesaikan Stock Opname' })).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Submit untuk Approval' }));
    });

    await waitFor(() => {
      expect(stockOpnameApi.submitForApproval).toHaveBeenCalledWith('opname-1');
    });
  });

  it('persists physical_stock edits to localStorage and restores them when reopening draft opname', async () => {
    const serverItems = [
      {
        id: 'item-1',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 34,
        physical_stock: 34,
        difference: 0,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Kaos Kaki 10', kode_barcode: '001', unit: 'pcs' },
      },
    ];

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: serverItems,
      error: null,
    });
    (stockOpnameApi.bulkUpdateItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { success: true, updated_count: 1 },
      error: null,
    });

    const { unmount } = render(<StockOpnameDetailPage />);

    const addQtyBtn = await screen.findByRole('button', {
      name: 'Tambah stok fisik Kaos Kaki 10',
    });
    fireEvent.click(addQtyBtn);

    await waitFor(() => {
      const savedRaw = window.localStorage.getItem('stock_opname_draft_opname-1');
      expect(savedRaw).toBeTruthy();
      expect(JSON.parse(savedRaw!).items['item-1'].physical_stock).toBe(35);
    });

    // Simulate closing and reopening the page before saving to server
    unmount();
    render(<StockOpnameDetailPage />);

    const restoredInputs = (await screen.findAllByDisplayValue('35')) as HTMLInputElement[];
    expect(restoredInputs.length).toBeGreaterThanOrEqual(1);
    expect(toast.info).toHaveBeenCalledWith('Draft lokal sebelumnya dipulihkan');

    // Saving to server clears the localStorage draft
    const [saveBtn] = screen.getAllByRole('button', { name: 'Simpan' });
    await act(async () => {
      fireEvent.click(saveBtn);
    });

    await waitFor(() => {
      expect(stockOpnameApi.bulkUpdateItems).toHaveBeenCalledWith('opname-1', [
        expect.objectContaining({ id: 'item-1', physical_stock: 35 }),
      ]);
      expect(window.localStorage.getItem('stock_opname_draft_opname-1')).toBeNull();
    });
  });

  it('does not wipe existing localStorage draft while initial server fetch is still loading', async () => {
    window.localStorage.setItem(
      'stock_opname_draft_opname-1',
      JSON.stringify({
        items: {
          'item-1': { physical_stock: 42, reason: 'salah_hitung', note: 'rak atas' },
        },
        updatedAt: '2026-12-15T06:00:00Z',
      }),
    );

    let resolveItems!: (val: unknown) => void;
    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveItems = resolve;
        }),
    );

    render(<StockOpnameDetailPage />);

    // While still loading, localStorage must remain intact
    expect(window.localStorage.getItem('stock_opname_draft_opname-1')).toBeTruthy();

    await act(async () => {
      resolveItems({
        data: [
          {
            id: 'item-1',
            stock_opname_id: 'opname-1',
            inventory_id: 'inv-1',
            system_stock: 40,
            physical_stock: 40,
            difference: 0,
            reason: null,
            note: null,
            adjusted: false,
            created_at: '2026-12-14T00:00:00Z',
            updated_at: '2026-12-14T00:00:00Z',
            inventory: { nama_barang: 'Kaos Kaki 10', kode_barcode: '001', unit: 'pcs' },
          },
        ],
        error: null,
      });
    });

    expect((await screen.findAllByDisplayValue('42')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('+2').length).toBeGreaterThanOrEqual(1);
  });

  it('auto-saves physical_stock edits silently after debounce and clears localStorage draft', async () => {
    const serverItems = [
      {
        id: 'item-1',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 10,
        physical_stock: 10,
        difference: 0,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Kaos Kaki 10', kode_barcode: '001', unit: 'pcs' },
      },
    ];

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: serverItems,
      error: null,
    });
    (stockOpnameApi.bulkUpdateItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { success: true, updated_count: 1 },
      error: null,
    });

    render(<StockOpnameDetailPage />);

    const addQtyBtn = await screen.findByRole('button', {
      name: 'Tambah stok fisik Kaos Kaki 10',
    });

    vi.useFakeTimers();
    try {
      fireEvent.click(addQtyBtn);
      expect(stockOpnameApi.bulkUpdateItems).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600);
      });

      expect(stockOpnameApi.bulkUpdateItems).toHaveBeenCalledWith('opname-1', [
        expect.objectContaining({ id: 'item-1', physical_stock: 11 }),
      ]);
      expect(toast.success).not.toHaveBeenCalled();
      expect(window.localStorage.getItem('stock_opname_draft_opname-1')).toBeNull();
      expect(screen.getByText('Tersimpan')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps localStorage draft intact when silent auto-save fails', async () => {
    const serverItems = [
      {
        id: 'item-1',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 10,
        physical_stock: 10,
        difference: 0,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Kaos Kaki 10', kode_barcode: '001', unit: 'pcs' },
      },
    ];

    (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...baseOpname, status: 'draft' },
      error: null,
    });
    (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: serverItems,
      error: null,
    });
    (stockOpnameApi.bulkUpdateItems as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: null,
      error: new Error('Network error'),
    });

    render(<StockOpnameDetailPage />);

    const addQtyBtn = await screen.findByRole('button', {
      name: 'Tambah stok fisik Kaos Kaki 10',
    });

    vi.useFakeTimers();
    try {
      fireEvent.click(addQtyBtn);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600);
      });

      expect(stockOpnameApi.bulkUpdateItems).toHaveBeenCalledTimes(1);
      expect(toast.error).not.toHaveBeenCalled();
      expect(window.localStorage.getItem('stock_opname_draft_opname-1')).toBeTruthy();
      expect(screen.getByText('Tersimpan lokal')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('Keyboard navigation and shortcuts', () => {
    const keyboardItems = [
      {
        id: 'item-1',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-1',
        system_stock: 10,
        physical_stock: 10,
        difference: 0,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Barang Satu', kode_barcode: '001', unit: 'pcs' },
      },
      {
        id: 'item-2',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-2',
        system_stock: 20,
        physical_stock: 18,
        difference: -2,
        reason: null,
        note: 'selisih rak',
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Barang Dua', kode_barcode: '002', unit: 'pcs' },
      },
      {
        id: 'item-3',
        stock_opname_id: 'opname-1',
        inventory_id: 'inv-3',
        system_stock: 5,
        physical_stock: 7,
        difference: 2,
        reason: null,
        note: null,
        adjusted: false,
        created_at: '2026-12-14T00:00:00Z',
        updated_at: '2026-12-14T00:00:00Z',
        inventory: { nama_barang: 'Barang Tiga', kode_barcode: '003', unit: 'pcs' },
      },
    ];

    const setupDraftWithItems = async (customItems = keyboardItems) => {
      (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: { ...baseOpname, status: 'draft' },
        error: null,
      });
      (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: customItems,
        error: null,
      });
      render(<StockOpnameDetailPage />);
      await screen.findByLabelText('Stok fisik Barang Satu');
    };

    it('supports F2/F3/F4 focus jumps, ArrowUp/ArrowDown row navigation, Tab across cells, Enter to search, and Escape to clear', async () => {
      await setupDraftWithItems();

      const phys1 = screen.getByLabelText('Stok fisik Barang Satu') as HTMLInputElement;
      const note1 = screen.getByLabelText('Catatan Barang Satu') as HTMLInputElement;
      const phys2 = screen.getByLabelText('Stok fisik Barang Dua') as HTMLInputElement;
      const reason2 = document.getElementById('select-reason-desk-item-2') as HTMLButtonElement;
      const note2 = screen.getByLabelText('Catatan Barang Dua') as HTMLInputElement;
      const reason3 = document.getElementById('select-reason-desk-item-3') as HTMLButtonElement;
      const searchInput = screen.getByTestId('barcode-search-input') as HTMLInputElement;

      // F2 focuses first row physical stock
      fireEvent.keyDown(document.body, { key: 'F2', code: 'F2' });
      expect(document.activeElement).toBe(phys1);

      // ArrowDown moves to row 2 physical stock without mutating value
      fireEvent.keyDown(phys1, { key: 'ArrowDown', code: 'ArrowDown' });
      expect(document.activeElement).toBe(phys2);
      expect(phys1.value).toBe('10');

      // ArrowUp moves back to row 1 physical stock
      fireEvent.keyDown(phys2, { key: 'ArrowUp', code: 'ArrowUp' });
      expect(document.activeElement).toBe(phys1);

      // Tab from row 1 phys skips disabled reason (difference === 0) and goes to note
      fireEvent.keyDown(phys1, { key: 'Tab', code: 'Tab' });
      expect(document.activeElement).toBe(note1);

      // Tab from row 1 note moves to row 2 phys, then reason, then note
      fireEvent.keyDown(note1, { key: 'Tab', code: 'Tab' });
      expect(document.activeElement).toBe(phys2);

      fireEvent.keyDown(phys2, { key: 'Tab', code: 'Tab' });
      expect(document.activeElement).toBe(reason2);

      // ArrowDown on reason skips rows without difference (item-1 if reverse) and moves between item-2 & item-3
      fireEvent.keyDown(reason2, { key: 'ArrowDown', code: 'ArrowDown' });
      expect(document.activeElement).toBe(reason3);
      fireEvent.keyDown(reason3, { key: 'ArrowUp', code: 'ArrowUp' });
      expect(document.activeElement).toBe(reason2);

      // Shift+Tab moves back to phys2
      fireEvent.keyDown(reason2, { key: 'Tab', code: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(phys2);

      // F4 jumps to note on active row (row 2)
      fireEvent.keyDown(document.body, { key: 'F4', code: 'F4' });
      expect(document.activeElement).toBe(note2);

      // Enter returns focus to barcode search
      fireEvent.keyDown(note2, { key: 'Enter', code: 'Enter' });
      expect(document.activeElement).toBe(searchInput);

      // F3 from outside table skips row 1 (no diff) and focuses row 2 reason
      fireEvent.keyDown(document.body, { key: 'F3', code: 'F3' });
      expect(document.activeElement).toBe(reason2);

      // Enter opens custom dropdown on Alasan, ArrowDown + Enter selects option and closes dropdown
      fireEvent.keyDown(reason2, { key: 'Enter', code: 'Enter' });
      expect(reason2).toHaveAttribute('aria-expanded', 'true');
      fireEvent.keyDown(reason2, { key: 'ArrowDown', code: 'ArrowDown' });
      fireEvent.keyDown(reason2, { key: 'Enter', code: 'Enter' });
      expect(reason2).toHaveAttribute('aria-expanded', 'false');
      expect(reason2).toHaveTextContent('Kesalahan Input');
      expect(document.activeElement).toBe(reason2);

      // Space opens custom dropdown on Alasan, Escape closes dropdown while keeping focus on trigger
      fireEvent.keyDown(reason2, { key: ' ', code: 'Space' });
      expect(reason2).toHaveAttribute('aria-expanded', 'true');
      fireEvent.keyDown(reason2, { key: 'Escape', code: 'Escape' });
      expect(reason2).toHaveAttribute('aria-expanded', 'false');
      expect(document.activeElement).toBe(reason2);

      // Escape when dropdown is closed blurs active table cell
      fireEvent.keyDown(reason2, { key: 'Escape', code: 'Escape' });
      expect(document.activeElement).not.toBe(reason2);

      // Slash outside inputs focuses barcode search
      fireEvent.keyDown(document.body, { key: '/', code: 'Slash' });
      expect(document.activeElement).toBe(searchInput);
    });

    it('shows info toast on F3 when no item has discrepancy', async () => {
      await setupDraftWithItems([keyboardItems[0]]);

      fireEvent.keyDown(document.body, { key: 'F3', code: 'F3' });
      expect(toast.info).toHaveBeenCalledWith(
        'Tidak ada barang berselisih untuk diisi alasannya',
      );
    });

    it('handles F6 discard modal, F8 save draft, and F9 submit (ignoring key repeat)', async () => {
      (stockOpnameApi.bulkUpdateItems as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: { success: true, updated_count: 1 },
        error: null,
      });
      (stockOpnameApi.submitForApproval as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: { success: true },
        error: null,
      });

      await setupDraftWithItems();

      // F8 with no changes shows info toast
      fireEvent.keyDown(document.body, { key: 'F8', code: 'F8' });
      expect(toast.info).toHaveBeenCalledWith('Semua perubahan sudah tersimpan');
      expect(stockOpnameApi.bulkUpdateItems).not.toHaveBeenCalled();

      // Edit physical stock of row 1
      const phys1 = screen.getByLabelText('Stok fisik Barang Satu') as HTMLInputElement;
      fireEvent.change(phys1, { target: { value: '12' } });

      // F6 opens discard confirm dialog
      fireEvent.keyDown(document.body, { key: 'F6', code: 'F6' });
      expect(screen.getByRole('dialog', { name: 'Batalkan Perubahan' })).toBeTruthy();

      // Close discard modal so shortcuts re-enable
      fireEvent.click(screen.getByRole('button', { name: 'Tidak, Tetap' }));
      expect(screen.queryByRole('dialog', { name: 'Batalkan Perubahan' })).toBeNull();

      // F8 saves changes
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'F8', code: 'F8' });
      });
      await waitFor(() => {
        expect(stockOpnameApi.bulkUpdateItems).toHaveBeenCalledWith('opname-1', [
          expect.objectContaining({ id: 'item-1', physical_stock: 12 }),
        ]);
      });

      // F9 ignores repeat: true and submits once on normal press
      fireEvent.keyDown(document.body, { key: 'F9', code: 'F9', repeat: true });
      expect(stockOpnameApi.submitForApproval).not.toHaveBeenCalled();

      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'F9', code: 'F9', repeat: false });
      });
      await waitFor(() => {
        expect(stockOpnameApi.submitForApproval).toHaveBeenCalledWith('opname-1');
      });
    });

    it('opens Hapus Barang ConfirmDialog on Delete in Stok Fisik and ignores Delete inside Catatan or search inputs', async () => {
      (stockOpnameApi.deleteItem as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: { success: true },
        error: null,
      });

      await setupDraftWithItems();

      const note1 = screen.getByLabelText('Catatan Barang Satu') as HTMLInputElement;
      const phys1 = screen.getByLabelText('Stok fisik Barang Satu') as HTMLInputElement;
      const searchInput = screen.getByTestId('barcode-search-input') as HTMLInputElement;

      // Delete inside Catatan should NOT delete item or open dialog
      await act(async () => {
        note1.focus();
      });
      fireEvent.keyDown(note1, { key: 'Delete', code: 'Delete' });
      expect(stockOpnameApi.deleteItem).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog', { name: 'Hapus Barang' })).toBeNull();

      // Delete inside search input should NOT delete item or open dialog
      await act(async () => {
        searchInput.focus();
      });
      fireEvent.keyDown(searchInput, { key: 'Delete', code: 'Delete' });
      expect(stockOpnameApi.deleteItem).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog', { name: 'Hapus Barang' })).toBeNull();

      // Delete inside Stok Fisik MUST open ConfirmDialog first
      await act(async () => {
        phys1.focus();
      });
      await act(async () => {
        fireEvent.keyDown(phys1, { key: 'Delete', code: 'Delete' });
      });

      expect(screen.getByRole('dialog', { name: 'Hapus Barang' })).toBeInTheDocument();
      expect(stockOpnameApi.deleteItem).not.toHaveBeenCalled();

      // Confirm deletion inside dialog
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Ya, Hapus' }));
      });

      await waitFor(() => {
        expect(stockOpnameApi.deleteItem).toHaveBeenCalledWith('item-1');
      });
      expect(toast.success).toHaveBeenCalledWith('Barang Satu dihapus dari daftar opname');
    });

    it('disables table shortcuts on non-draft status and when switching to Belum Diopname tab', async () => {
      await setupDraftWithItems();

      // Switch to Belum Diopname tab -> F2 does not focus table
      fireEvent.click(screen.getByRole('button', { name: /Belum Diopname/i }));
      fireEvent.keyDown(document.body, { key: 'F2', code: 'F2' });
      expect(screen.queryByLabelText('Stok fisik Barang Satu')).toBeNull();

      // Non-draft opname (pending) -> F2/F9 do not trigger draft actions
      (stockOpnameApi.getById as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: { ...baseOpname, status: 'pending' },
        error: null,
      });
      (stockOpnameApi.getItems as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: keyboardItems,
        error: null,
      });

      render(<StockOpnameDetailPage />);
      const pendingInputs = await screen.findAllByLabelText('Stok fisik Barang Satu');
      const pendingPhys = pendingInputs[pendingInputs.length - 1];
      fireEvent.keyDown(document.body, { key: 'F2', code: 'F2' });
      expect(document.activeElement).not.toBe(pendingPhys);
    });
  });
});
