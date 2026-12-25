import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { CheckoutPanel } from './CheckoutPanel';

const baseProps = {
  totalSebelumDiskon: 100000,
  totalDiskonItem: 0,
  subtotalSebelumDiskon: 100000,
  diskonGlobalMode: 'rp' as const,
  diskonGlobalValue: 0,
  diskonGlobalNominal: 0,
  onChangeDiskonGlobal: vi.fn(),
  totalSistem: 100000,
  totalSupplier: 0,
  selisih: 0,
  isValid: true,
  setShowResetConfirm: vi.fn(),
  handleSimpan: vi.fn(),
  submitting: false,
  itemsCount: 2,
  editId: null,
  isBottomSheetOpen: false,
  setIsBottomSheetOpen: vi.fn(),
  tanggal: '2026-12-17',
  setTanggal: vi.fn(),
  nomorNota: '',
  setNomorNota: vi.fn(),
  selectedSupplierId: null,
  setSelectedSupplierId: vi.fn(),
  setSupplierName: vi.fn(),
  supplierList: [],
  setTotalSupplier: vi.fn(),
};

describe('CheckoutPanel', () => {
  it('displays Total Sebelum Diskon without Diskon Item row when totalDiskonItem is 0', () => {
    render(<CheckoutPanel {...baseProps} />);

    expect(screen.getByText('Total Sebelum Diskon')).toBeInTheDocument();
    expect(screen.getAllByText(/100\.000/).length).toBeGreaterThan(0);
    expect(screen.queryByText('Diskon Item')).not.toBeInTheDocument();
    expect(screen.queryByText(/dari subtotal/i)).not.toBeInTheDocument();
  });

  it('displays Diskon Item and percentage basis caption when Diskon Global % is active with item discounts', () => {
    render(
      <CheckoutPanel
        {...baseProps}
        totalSebelumDiskon={100000}
        totalDiskonItem={10000}
        subtotalSebelumDiskon={90000}
        diskonGlobalMode="persen"
        diskonGlobalValue={10}
        diskonGlobalNominal={9000}
        totalSistem={81000}
      />,
    );

    expect(screen.getByText('Total Sebelum Diskon')).toBeInTheDocument();
    expect(screen.getByText('Diskon Item')).toBeInTheDocument();
    expect(screen.getByText(/-Rp\s?10\.000/)).toBeInTheDocument();
    expect(screen.getByText(/dari subtotal Rp\s?90\.000/)).toBeInTheDocument();
  });

  it('shows static warehouse info banner instead of warehouse dropdown inside mobile bottom sheet', () => {
    render(<CheckoutPanel {...baseProps} isBottomSheetOpen={true} selectedGudangNama="Gudang Pusat" />);

    expect(screen.queryByText('Gudang Masuk')).not.toBeInTheDocument();
    expect(screen.getByText(/Penerimaan masuk ke/)).toBeInTheDocument();
    expect(screen.getByText('Gudang Pusat')).toBeInTheDocument();
  });

  it('disables date input with helper text during revision mode', () => {
    render(
      <CheckoutPanel
        {...baseProps}
        editId="pemb-123"
        isBottomSheetOpen={true}
        tanggal="2026-12-10"
      />,
    );

    const dateButton = screen.getByRole('button', { name: /Tanggal.*10\/12\/2026/i });
    expect(dateButton).toBeDisabled();
    expect(screen.getByText('Tanggal nota tetap sama saat revisi.')).toBeInTheDocument();
  });
});
