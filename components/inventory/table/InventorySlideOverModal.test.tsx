import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { InventorySlideOverModal } from './InventorySlideOverModal';
import type { InventoryItem, ComplimentaryParentRef } from '@/types/inventory';

vi.mock('@/components/role', () => ({
  AdminOnly: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RoleGuard: ({
    children,
    fallback,
    roles,
  }: {
    children: React.ReactNode;
    fallback?: React.ReactNode;
    roles?: string[];
  }) => <>{roles ? children : fallback}</>,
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
        {children}
        {footer}
      </div>
    ) : null,
}));

vi.mock('../ComplimentaryItemsEditor', () => ({
  ComplimentaryItemsEditor: () => (
    <div data-testid="complimentary-editor">Editor Pelengkap</div>
  ),
}));

const baseItem: InventoryItem = {
  id: 'item-1',
  nama_barang: '611 M Alibaba',
  kode_barcode: 'UM-CY397SNE',
  harga_beli_terakhir: 23000,
  harga_jual: 35000,
  stok: 12,
  diskon: 0,
  minimum_stock: 0,
  has_complimentary_items: false,
};

const sampleParentRef: ComplimentaryParentRef = {
  id: 'pref-1',
  parent_inventory_id: 'parent-1',
  qty: 2,
  is_active: true,
  parent: {
    id: 'parent-1',
    nama_barang: 'Jam Dinding',
    kode_barcode: 'JD-001',
  },
};

function renderModal(
  overrides: Partial<React.ComponentProps<typeof InventorySlideOverModal>> = {},
) {
  const props: React.ComponentProps<typeof InventorySlideOverModal> = {
    isOpen: true,
    onClose: vi.fn(),
    selectedItem: baseItem,
    editForm: {
      nama_barang: baseItem.nama_barang,
      kode_barcode: baseItem.kode_barcode || '',
      id_kategori: 'Umum',
      harga_beli_terakhir: 23000,
      harga_jual: 35000,
      diskon: 0,
      minimum_stock: 0,
    },
    setEditForm: vi.fn(),
    kategoriList: ['Umum'],
    canEdit: true,
    canViewHPP: true,
    isAdminUser: true,
    warehouseStocks: [],
    loadingWarehouseStocks: false,
    complimentaryItems: [],
    setComplimentaryItems: vi.fn(),
    complimentaryParentRefs: [],
    loadingComplimentary: false,
    isSaving: false,
    isCheckingDelete: false,
    onSave: vi.fn(),
    onPromptDelete: vi.fn(),
    onOpenHistory: vi.fn(),
    onOpenPrint: vi.fn(),
    onOpenMergeSingle: vi.fn(),
    onOpenDiscontinue: vi.fn(),
    ...overrides,
  };

  return render(<InventorySlideOverModal {...props} />);
}

describe('InventorySlideOverModal complimentary card height stability', () => {
  it('applies responsive editable min-height on loading skeleton state', () => {
    renderModal({ loadingComplimentary: true, canEdit: true });
    const skeleton = screen.getByLabelText('Memuat item pelengkap');
    const wrapper = skeleton.parentElement;
    expect(wrapper?.className).toContain('min-h-[140px]');
    expect(wrapper?.className).toContain('sm:min-h-[124px]');
  });

  it('applies compact responsive min-height on read-only loading skeleton state', () => {
    renderModal({ loadingComplimentary: true, canEdit: false });
    const skeleton = screen.getByLabelText('Memuat item pelengkap');
    const wrapper = skeleton.parentElement;
    expect(wrapper?.className).toContain('min-h-[68px]');
    expect(wrapper?.className).toContain('sm:min-h-[56px]');
  });

  it('applies responsive min-height on parent reference info banner', () => {
    renderModal({ complimentaryParentRefs: [sampleParentRef], canEdit: true });
    const bannerHeading = screen.getByText(/Digunakan sebagai pelengkap gratis untuk 1 produk/i);
    const banner = bannerHeading.closest('div.flex');
    expect(banner?.className).toContain('min-h-[140px]');
    expect(banner?.className).toContain('sm:min-h-[124px]');
  });

  it('applies responsive min-height around ComplimentaryItemsEditor', () => {
    renderModal({ canEdit: true });
    const editor = screen.getByTestId('complimentary-editor');
    const wrapper = editor.parentElement;
    expect(wrapper?.className).toContain('min-h-[140px]');
    expect(wrapper?.className).toContain('sm:min-h-[124px]');
  });
});
