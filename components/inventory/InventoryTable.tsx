'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { IconPackage } from '@tabler/icons-react';
import { InventoryItem } from '@/types/inventory';
import { useAuthStore, useIsAdmin } from '@/lib/auth';
import { INQUIRY_HANDOFF_STORAGE_KEY } from '@/types/inquiry';
import {
  useInventoryTableState,
  InventoryPaginationProps,
} from './table/useInventoryTableState';
import { InventoryBulkActionBar } from './table/InventoryBulkActionBar';
import { InventoryDesktopTable } from './table/InventoryDesktopTable';
import { InventoryMobileCards } from './table/InventoryMobileCards';
import { InventorySlideOverModal } from './table/InventorySlideOverModal';
import { InventoryAuxiliaryModals } from './table/InventoryAuxiliaryModals';

interface InventoryTableProps {
  items: InventoryItem[];
  onUpdate: (id: string, data: Partial<InventoryItem>) => void;
  onDelete?: (id: string) => Promise<boolean | void> | void;
  onRefresh?: () => void;
  pagination?: InventoryPaginationProps;
  kategoriList: string[];
}

export const InventoryTable = React.memo(function InventoryTable({
  items,
  onUpdate,
  onDelete,
  onRefresh,
  pagination,
  kategoriList,
}: InventoryTableProps) {
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const hasAnyRole = useAuthStore((s) => s.hasAnyRole);
  const canCreateInquiry = isAdmin || hasAnyRole(['kepala_gudang', 'kepala_cabang', 'finance']);
  const state = useInventoryTableState({
    items,
    onUpdate,
    onDelete,
    onRefresh,
  });

  const handleCreateInquiryFromSelection = () => {
    const ids = state.selectedItems.map((it) => it.id);
    if (ids.length === 0) return;
    if (ids.length <= 20) {
      router.push(`/purchasing/inquiry/new?addItemIds=${encodeURIComponent(ids.join(','))}`);
    } else if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(INQUIRY_HANDOFF_STORAGE_KEY, JSON.stringify(ids));
      router.push('/purchasing/inquiry/new?handoff=1');
    }
  };

  if (items.length === 0) {
    return (
      <div className="flex h-64 flex-col items-center justify-center text-neutral-400 dark:text-neutral-500">
        <IconPackage size={64} className="mb-4 opacity-50" />
        <p className="text-lg font-medium">Tidak ada data inventory</p>
        <p className="text-sm">Tambahkan barang melalui halaman Pembelian</p>
      </div>
    );
  }

  return (
    <>
      <InventoryBulkActionBar
        selectedCount={state.selectedItems.length}
        activeSelectedCount={state.activeSelectedCount}
        discontinuedSelectedCount={state.discontinuedSelectedCount}
        isAdminUser={state.isAdminUser}
        canEdit={state.canEdit}
        isBulkSnoozing={state.isBulkSnoozing}
        showBulkSnoozeOpts={state.showBulkSnoozeOpts}
        onToggleBulkSnoozeOpts={() =>
          state.setShowBulkSnoozeOpts((prev) => !prev)
        }
        bulkSnoozeRef={state.bulkSnoozeRef}
        onOpenBulkCategory={state.handleOpenBulkCategory}
        onOpenBulkComplimentary={state.handleOpenBulkComplimentary}
        onCreateInquiry={canCreateInquiry ? handleCreateInquiryFromSelection : undefined}
        onOpenBulkMerge={state.handleOpenBulkMerge}
        onOpenBulkDelete={state.handleOpenBulkDelete}
        onOpenBulkDiscontinue={() => state.handleOpenBulkDiscontinue(true)}
        onOpenBulkReactivate={() => state.handleOpenBulkDiscontinue(false)}
        onClearSelection={state.handleClearSelection}
        onBulkSnooze={state.handleBulkSnooze}
      />

      <InventoryDesktopTable
        items={items}
        selectedIds={state.selectedIds}
        canViewHPP={state.canViewHPP}
        pagination={pagination}
        onToggleSelectAll={state.toggleSelectAll}
        onToggleSelect={state.toggleSelect}
        onOpenSlideOver={state.openSlideOver}
      />

      <InventoryMobileCards
        items={items}
        canViewHPP={state.canViewHPP}
        pagination={pagination}
        onOpenSlideOver={state.openSlideOver}
      />

      <InventorySlideOverModal
        isOpen={state.isSlideOverOpen}
        onClose={state.closeSlideOver}
        selectedItem={state.selectedItem}
        editForm={state.editForm}
        setEditForm={state.setEditForm}
        kategoriList={kategoriList}
        canEdit={state.canEdit}
        canViewHPP={state.canViewHPP}
        isAdminUser={state.isAdminUser}
        warehouseStocks={state.warehouseStocks}
        loadingWarehouseStocks={state.loadingWarehouseStocks}
        complimentaryItems={state.complimentaryItems}
        setComplimentaryItems={state.setComplimentaryItems}
        complimentaryParentRefs={state.complimentaryParentRefs}
        loadingComplimentary={state.loadingComplimentary}
        isSaving={state.isSaving}
        isCheckingDelete={state.isCheckingDelete}
        onSave={state.handleSave}
        onPromptDelete={state.handlePromptDelete}
        onOpenHistory={() => state.setHistoryModalOpen(true)}
        onOpenPrint={() => state.setPrintModalOpen(true)}
        onOpenMergeSingle={() => {
          if (state.selectedItem) {
            state.setMergeSourceItems([state.selectedItem]);
            state.setMergeModalOpen(true);
          }
        }}
        onOpenDiscontinue={() => state.setDiscontinueConfirm(true)}
      />

      <InventoryAuxiliaryModals
        selectedItem={state.selectedItem}
        editNamaBarang={state.editForm.nama_barang}
        isSlideOverOpen={state.isSlideOverOpen}
        deletionBlockedInfo={state.deletionBlockedInfo}
        onCloseDeletionBlocked={() => state.setDeletionBlockedInfo(null)}
        onRedirectMergeFromBlocked={() => {
          const itemToMerge = state.selectedItem;
          state.setDeletionBlockedInfo(null);
          if (itemToMerge) {
            state.setMergeSourceItems([itemToMerge]);
            state.setMergeModalOpen(true);
          }
        }}
        mergeModalOpen={state.mergeModalOpen}
        onCloseMerge={() => state.setMergeModalOpen(false)}
        mergeSourceItems={state.mergeSourceItems}
        onMergeSuccess={state.handleMergeSuccess}
        bulkDeleteModalOpen={state.bulkDeleteModalOpen}
        onCloseBulkDelete={() => state.setBulkDeleteModalOpen(false)}
        selectedItemsForBulkDelete={state.selectedItems}
        onBulkDeleteSuccess={state.handleBulkDeleteSuccess}
        bulkCategoryModalOpen={state.bulkCategoryModalOpen}
        onCloseBulkCategory={() => state.setBulkCategoryModalOpen(false)}
        selectedItemsForBulkCategory={state.selectedItems}
        kategoriList={kategoriList}
        onBulkCategorySuccess={state.handleBulkCategorySuccess}
        bulkComplimentaryModalOpen={state.bulkComplimentaryModalOpen}
        onCloseBulkComplimentary={() => state.setBulkComplimentaryModalOpen(false)}
        onBulkComplimentarySuccess={state.handleBulkComplimentarySuccess}
        onRedirectToMerge={(itemsToMerge) => {
          state.setMergeSourceItems(itemsToMerge);
          state.setMergeModalOpen(true);
        }}
        onRedirectToDiscontinue={(itemsToDiscontinue) =>
          state.handleOpenBulkDiscontinue(true, itemsToDiscontinue)
        }
        bulkDiscontinueModalOpen={state.bulkDiscontinueModalOpen}
        onCloseBulkDiscontinue={() => state.setBulkDiscontinueModalOpen(false)}
        bulkDiscontinueItems={state.bulkDiscontinueItems}
        bulkDiscontinueTarget={state.bulkDiscontinueTarget}
        onBulkDiscontinueSuccess={state.handleBulkDiscontinueSuccess}
        deleteConfirm={state.deleteConfirm}
        onCloseDeleteConfirm={() => state.setDeleteConfirm(false)}
        onConfirmDelete={state.handleDelete}
        discontinueConfirm={state.discontinueConfirm}
        onCloseDiscontinueConfirm={() => state.setDiscontinueConfirm(false)}
        onConfirmDiscontinue={state.handleToggleDiscontinue}
        printModalOpen={state.printModalOpen}
        onClosePrintModal={() => state.setPrintModalOpen(false)}
        historyModalOpen={state.historyModalOpen}
        onCloseHistoryModal={() => state.setHistoryModalOpen(false)}
      />
    </>
  );
});
