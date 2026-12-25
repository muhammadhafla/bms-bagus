import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import OutboundDetailPanel, { type OutboundDetailPanelProps } from './OutboundDetailPanel';
import { PengeluaranGudang } from '@/types/warehouse';

const mockConfirm = vi.hoisted(() => vi.fn());

vi.mock('@/components/ui', () => ({
  ResponsivePanel: ({
    isOpen,
    onClose,
    title,
    headerExtra,
    footer,
    children,
  }: {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    headerExtra?: React.ReactNode;
    footer?: React.ReactNode;
    children: React.ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        <div>
          <h2>{title}</h2>
          {headerExtra}
        </div>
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

const sampleDoc: PengeluaranGudang = {
  id: 'doc-1',
  nomor_dokumen: 'OUT-GD/202612/0001',
  gudang_id: 'g-1',
  tipe: 'RUSAK',
  tanggal: '2026-12-25',
  status: 'DRAFT',
  catatan: 'Pecah di rak depan',
  created_at: '2026-12-25T05:00:00Z',
  gudang: {
    id: 'g-1',
    kode_gudang: 'GD-01',
    nama: 'Gudang Pusat',
    tipe: 'PUSAT',
    is_active: true,
    is_default: true,
  },
  created_by_profile: { id: 'u-1', nama: 'Budi' },
  items: [
    {
      id: 'it-1',
      pengeluaran_id: 'doc-1',
      inventory_id: 'inv-1',
      qty: 3,
      harga_pokok: 20000,
      alasan: 'Botol retak',
      inventory: {
        id: 'inv-1',
        nama_barang: 'Sirup Marjan',
        kode_barcode: '899001',
        unit: 'botol',
      },
    },
  ],
};

function makeProps(overrides: Partial<OutboundDetailPanelProps> = {}): OutboundDetailPanelProps {
  return {
    doc: sampleDoc,
    onClose: vi.fn(),
    canApprove: true,
    currentStockMap: { 'inv-1': 10 },
    isCurrentStockLoading: false,
    showRejectInput: false,
    setShowRejectInput: vi.fn(),
    rejectNote: '',
    setRejectNote: vi.fn(),
    rejectError: null,
    setRejectError: vi.fn(),
    onApprove: vi.fn(),
    onReject: vi.fn(),
    isApproveLoading: false,
    isRejectLoading: false,
    ...overrides,
  };
}

describe('OutboundDetailPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows item reason, unit, and tfoot total HPP', () => {
    render(<OutboundDetailPanel {...makeProps()} />);

    expect(screen.getAllByText(/Alasan: Botol retak/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/3 botol/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/60\.000/).length).toBeGreaterThan(0);
  });

  it('disables Setujui & Potong Stok when pre-flight stock check detects insufficient stock', () => {
    render(
      <OutboundDetailPanel
        {...makeProps({
          currentStockMap: { 'inv-1': 1 },
        })}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/Stok Gudang Saat Ini Tidak Mencukupi/i);
    expect(screen.getByRole('button', { name: /Setujui & Potong Stok/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Tolak$/i })).not.toBeDisabled();
  });

  it('validates mandatory reject reason and fills input via quick-reason chips', () => {
    const setRejectNote = vi.fn();
    const setRejectError = vi.fn();
    const onReject = vi.fn();

    render(
      <OutboundDetailPanel
        {...makeProps({
          showRejectInput: true,
          rejectNote: '   ',
          setRejectNote,
          setRejectError,
          onReject,
        })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi Tolak/i }));
    expect(setRejectError).toHaveBeenCalledWith(
      'Alasan penolakan wajib diisi sebelum menolak pengajuan.',
    );
    expect(onReject).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Barang masih layak pakai' }));
    expect(setRejectNote).toHaveBeenCalledWith('Barang masih layak pakai');
  });

  it('hides approval actions when canApprove is false', () => {
    render(<OutboundDetailPanel {...makeProps({ canApprove: false })} />);

    expect(screen.queryByRole('button', { name: /Setujui & Potong Stok/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Tolak$/i })).not.toBeInTheDocument();
  });
});
