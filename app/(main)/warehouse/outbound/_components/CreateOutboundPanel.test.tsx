import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreateOutboundPanel, { type CreateOutboundPanelProps } from './CreateOutboundPanel';
import { Gudang } from '@/types/warehouse';

const mockConfirm = vi.hoisted(() => vi.fn());

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock('@/components/ui', () => ({
  ResponsivePanel: ({
    isOpen,
    onClose,
    title,
    footer,
    children,
  }: {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    footer?: React.ReactNode;
    children: React.ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        <h2>{title}</h2>
        <button type="button" onClick={onClose}>
          Close Panel
        </button>
        <div>{children}</div>
        <div>{footer}</div>
      </div>
    ) : null,
  Button: ({
    children,
    loading: _loading,
    leftIcon,
    rightIcon,
    fullWidth: _fw,
    variant: _v,
    size: _s,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    loading?: boolean;
    leftIcon?: React.ReactNode;
    rightIcon?: React.ReactNode;
    fullWidth?: boolean;
    variant?: string;
    size?: string;
  }) => (
    <button type="button" {...props}>
      {leftIcon}
      {children}
      {rightIcon}
    </button>
  ),
  SelectInput: ({
    label,
    value,
    onChange,
    options,
  }: {
    label?: string;
    value: string;
    onChange: (v: string) => void;
    options: Array<{ value: string; label: string }>;
  }) => (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  ),
  TextInput: ({
    label,
    error,
    ...props
  }: React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }) => (
    <div>
      {label && <label>{label}</label>}
      <input {...props} />
      {error && <p role="alert">{error}</p>}
    </div>
  ),
  useConfirm: () => mockConfirm,
}));

vi.mock('@/components/warehouse/WarehouseBarcodeSearch', () => ({
  WarehouseBarcodeSearch: () => <div data-testid="mock-barcode-search" />,
}));

const sampleWarehouse: Gudang = {
  id: 'g-1',
  kode_gudang: 'GD-01',
  nama: 'Gudang Pusat',
  tipe: 'PUSAT',
  is_active: true,
  is_default: true,
};

function makeProps(overrides: Partial<CreateOutboundPanelProps> = {}): CreateOutboundPanelProps {
  return {
    isOpen: true,
    onForceClose: vi.fn(),
    isSupervisorOrAdmin: true,
    isRestrictedBranchUser: false,
    userAssignedWarehouse: null,
    warehouses: [sampleWarehouse],
    formGudangId: 'g-1',
    onChangeGudang: vi.fn(),
    formTipe: 'RUSAK',
    onChangeTipe: vi.fn(),
    formCatatan: '',
    onChangeCatatan: vi.fn(),
    cartItems: [],
    onAddItem: vi.fn(),
    onRemoveItem: vi.fn(),
    onUpdateQty: vi.fn(),
    onUpdateAlasan: vi.fn(),
    onClearCart: vi.fn(),
    onSubmit: vi.fn(),
    isSubmitting: false,
    ...overrides,
  };
}

describe('CreateOutboundPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows dual action buttons for lead/admin and disables them when cart is empty', () => {
    render(<CreateOutboundPanel {...makeProps()} />);

    const draftBtn = screen.getByRole('button', { name: /Simpan Draft/i });
    const approveBtn = screen.getByRole('button', { name: /Setujui & Potong Stok/i });
    expect(draftBtn).toBeDisabled();
    expect(approveBtn).toBeDisabled();
  });

  it('shows single Ajukan Draft button and staff banner for non-lead users', () => {
    render(<CreateOutboundPanel {...makeProps({ isSupervisorOrAdmin: false })} />);

    expect(screen.getByText(/Alur Pengajuan Staf/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ajukan Draft/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Setujui & Potong Stok/i })).not.toBeInTheDocument();
  });

  it('renders live Estimasi HPP, accessible delete button, per-item alasan, and blocks invalid qty', () => {
    const onRemoveItem = vi.fn();
    const onUpdateAlasan = vi.fn();

    const { rerender } = render(
      <CreateOutboundPanel
        {...makeProps({
          onRemoveItem,
          onUpdateAlasan,
          cartItems: [
            {
              inventory_id: 'inv-1',
              nama_barang: 'Teh Botol 500ml',
              kode_barcode: '899123',
              unit: 'box',
              stok_tersedia: 5,
              harga_beli_terakhir: 25000,
              qty: 2,
              alasan: '',
            },
          ],
        })}
      />,
    );

    expect(screen.getByText(/Estimasi HPP/i)).toBeInTheDocument();
    expect(screen.getAllByText(/50\.000/).length).toBeGreaterThan(0);

    const alasanInput = screen.getByLabelText('Alasan untuk Teh Botol 500ml');
    fireEvent.change(alasanInput, { target: { value: 'Kemasan bocor' } });
    expect(onUpdateAlasan).toHaveBeenCalledWith('inv-1', 'Kemasan bocor');

    const deleteBtn = screen.getByRole('button', { name: 'Hapus Teh Botol 500ml' });
    fireEvent.click(deleteBtn);
    expect(onRemoveItem).toHaveBeenCalledWith('inv-1');

    // Over-stock qty should show alert and disable submit buttons
    rerender(
      <CreateOutboundPanel
        {...makeProps({
          cartItems: [
            {
              inventory_id: 'inv-1',
              nama_barang: 'Teh Botol 500ml',
              kode_barcode: '899123',
              unit: 'box',
              stok_tersedia: 5,
              harga_beli_terakhir: 25000,
              qty: 9,
              alasan: '',
            },
          ],
        })}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/Melebihi stok tersedia/i);
    expect(screen.getByRole('button', { name: /Simpan Draft/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Setujui & Potong Stok/i })).toBeDisabled();
  });

  it('triggers unsaved changes confirmation without closing panel when cart is non-empty', () => {
    const onForceClose = vi.fn();
    render(
      <CreateOutboundPanel
        {...makeProps({
          onForceClose,
          cartItems: [
            {
              inventory_id: 'inv-1',
              nama_barang: 'Roti Tawar',
              kode_barcode: '111222',
              unit: 'pcs',
              stok_tersedia: 10,
              harga_beli_terakhir: 15000,
              qty: 1,
              alasan: '',
            },
          ],
        })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close Panel' }));
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(onForceClose).not.toHaveBeenCalled();
  });
});
