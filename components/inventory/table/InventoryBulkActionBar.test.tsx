import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { InventoryBulkActionBar } from './InventoryBulkActionBar';

function renderBar(
  overrides: Partial<React.ComponentProps<typeof InventoryBulkActionBar>> = {},
) {
  const props: React.ComponentProps<typeof InventoryBulkActionBar> = {
    selectedCount: 3,
    activeSelectedCount: 3,
    discontinuedSelectedCount: 0,
    isAdminUser: true,
    canEdit: true,
    isBulkSnoozing: false,
    showBulkSnoozeOpts: false,
    onToggleBulkSnoozeOpts: vi.fn(),
    bulkSnoozeRef: { current: null },
    onOpenBulkCategory: vi.fn(),
    onOpenBulkComplimentary: vi.fn(),
    onOpenBulkMerge: vi.fn(),
    onOpenBulkDelete: vi.fn(),
    onOpenBulkDiscontinue: vi.fn(),
    onOpenBulkReactivate: vi.fn(),
    onClearSelection: vi.fn(),
    onBulkSnooze: vi.fn(),
    ...overrides,
  };

  return {
    ...render(<InventoryBulkActionBar {...props} />),
    props,
  };
}

describe('InventoryBulkActionBar', () => {
  it('renders nothing when selectedCount is 0', () => {
    const { container } = renderBar({ selectedCount: 0, activeSelectedCount: 0 });
    expect(container.firstChild).toBeNull();
  });

  it('hides admin actions for non-admin users while keeping Snooze and Batal Pilih', () => {
    const onClearSelection = vi.fn();
    renderBar({
      isAdminUser: false,
      canEdit: false,
      selectedCount: 2,
      activeSelectedCount: 1,
      discontinuedSelectedCount: 1,
      onClearSelection,
    });

    expect(screen.queryByRole('button', { name: /Ganti Kategori/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Atur Pelengkap/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Discontinue/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Aktifkan/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Gabung Massal/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Hapus Massal/i })).toBeNull();

    expect(screen.getByRole('button', { name: /Snooze Massal/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Batal Pilih/i }));
    expect(onClearSelection).toHaveBeenCalledTimes(1);
  });

  it('shows Ganti Kategori and Atur Pelengkap for non-admin users with canEdit (e.g. kepala_cabang)', () => {
    const onOpenBulkCategory = vi.fn();
    const onOpenBulkComplimentary = vi.fn();
    renderBar({
      isAdminUser: false,
      canEdit: true,
      onOpenBulkCategory,
      onOpenBulkComplimentary,
    });

    const catBtn = screen.getByRole('button', { name: 'Ganti Kategori' });
    const compBtn = screen.getByRole('button', { name: 'Atur Pelengkap' });
    expect(catBtn).toBeTruthy();
    expect(compBtn).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Hapus Massal/i })).toBeNull();

    fireEvent.click(catBtn);
    expect(onOpenBulkCategory).toHaveBeenCalledTimes(1);
    fireEvent.click(compBtn);
    expect(onOpenBulkComplimentary).toHaveBeenCalledTimes(1);
  });

  it('shows only Discontinue Massal when all selected items are active', () => {
    const onOpenBulkDiscontinue = vi.fn();
    renderBar({
      selectedCount: 3,
      activeSelectedCount: 3,
      discontinuedSelectedCount: 0,
      onOpenBulkDiscontinue,
    });

    const discBtn = screen.getByRole('button', { name: 'Discontinue Massal' });
    expect(discBtn).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Aktifkan/i })).toBeNull();

    fireEvent.click(discBtn);
    expect(onOpenBulkDiscontinue).toHaveBeenCalledTimes(1);
  });

  it('shows only Aktifkan Massal when all selected items are discontinued', () => {
    const onOpenBulkReactivate = vi.fn();
    renderBar({
      selectedCount: 2,
      activeSelectedCount: 0,
      discontinuedSelectedCount: 2,
      onOpenBulkReactivate,
    });

    const reactivateBtn = screen.getByRole('button', { name: 'Aktifkan Massal' });
    expect(reactivateBtn).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Discontinue/i })).toBeNull();

    fireEvent.click(reactivateBtn);
    expect(onOpenBulkReactivate).toHaveBeenCalledTimes(1);
  });

  it('shows both count-labeled Discontinue and Aktifkan buttons for mixed selection', () => {
    const onOpenBulkDiscontinue = vi.fn();
    const onOpenBulkReactivate = vi.fn();
    renderBar({
      selectedCount: 5,
      activeSelectedCount: 3,
      discontinuedSelectedCount: 2,
      onOpenBulkDiscontinue,
      onOpenBulkReactivate,
    });

    const discBtn = screen.getByRole('button', { name: 'Discontinue (3)' });
    const reactivateBtn = screen.getByRole('button', { name: 'Aktifkan (2)' });

    expect(discBtn).toBeTruthy();
    expect(reactivateBtn).toBeTruthy();

    fireEvent.click(discBtn);
    fireEvent.click(reactivateBtn);
    expect(onOpenBulkDiscontinue).toHaveBeenCalledTimes(1);
    expect(onOpenBulkReactivate).toHaveBeenCalledTimes(1);
  });
});
