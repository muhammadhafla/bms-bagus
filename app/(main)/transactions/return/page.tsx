'use client';

import React, { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { navigateBackOrDashboard } from '@/lib/navigation/safeBack';
import { toast } from 'sonner';
import { AlasanRetur } from '@/lib/api/return';
import { Supplier } from '@/lib/api/supplier';
import { AmbientLayout, PageLoadingSpinner } from '@/components/ui';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { RoleGuard } from '@/components/role';
import { useReturnCart } from './_hooks/useReturnCart';
import { useReturnSubmit } from './_hooks/useReturnSubmit';
import { useReturnShortcuts } from './_hooks/useReturnShortcuts';
import { ReturnHeaderControls } from './_components/ReturnHeaderControls';
import { ReturnCartSection } from './_components/ReturnCartSection';
import { ReturnModals } from './_components/ReturnModals';

export default function NewReturnPage() {
  const router = useRouter();

  const cart = useReturnCart();
  const {
    suppliers,
    warehouses,
    selectedGudangId,
    selectedGudangNama,
    canSwitchGudang,
    selectedSupplier,
    setSelectedSupplier,
    tanggal,
    setTanggal,
    aggregatedItems,
    loadingItems,
    metodeKompensasi,
    setMetodeKompensasi,
    refundReceived,
    setRefundReceived,
    note,
    setNote,
    error,
    setError,
    expandedRows,
    setExpandedRows,
    supplierModalOpen,
    setSupplierModalOpen,
    supplierOptions,
    pendingScanItem,
    setPendingScanItem,
    showResetConfirm,
    setShowResetConfirm,
    searchRef,
    loadSupplierItems,
    handleGudangChange,
    handleSelectSupplier,
    handleItemSelectedFromSearch,
    handleSelectAggregatedItem,
    handleQtyChange,
    handleSetMaxQty,
    handleAlasanChange,
    handleSetAllAlasan,
    handleRemoveItem,
    handleConfirmReset,
    handleClearSupplierOrPrompt,
    clearAfterSubmit,
    activeCartItems,
    totalReturnAmount,
    totalReturnQty,
  } = cart;

  const submitState = useReturnSubmit({
    selectedSupplier,
    selectedGudangId,
    selectedGudangNama,
    tanggal,
    activeCartItems,
    metodeKompensasi,
    refundReceived,
    note,
    totalReturnAmount,
    totalReturnQty,
    setError,
    clearAfterSubmit,
  });

  const isAnyModalOpen =
    supplierModalOpen ||
    showResetConfirm ||
    submitState.showPreview ||
    Boolean(submitState.successModalData);

  useReturnShortcuts({
    searchRef,
    hasItems: activeCartItems.length > 0 && totalReturnQty > 0,
    canReset: Boolean(selectedSupplier) || activeCartItems.length > 0 || Boolean(note),
    submitting: submitState.submitting,
    enabled: !isAnyModalOpen,
    onRequestReset: handleClearSupplierOrPrompt,
    onPrepareSubmit: submitState.handlePrepareSubmit,
  });

  const handleToggleExpand = useCallback(
    (inventoryId: string) => {
      setExpandedRows((prev) => ({
        ...prev,
        [inventoryId]: !prev[inventoryId],
      }));
    },
    [setExpandedRows],
  );

  const handlePickScannedSupplier = useCallback(
    async (
      matchedSup: Supplier,
      draft: Record<string, { qty: number; alasan: AlasanRetur }>,
    ) => {
      setSupplierModalOpen(false);
      setSelectedSupplier(matchedSup);
      await loadSupplierItems(matchedSup.id, selectedGudangId, draft, {
        warnOnAdjustment: true,
      });
      toast.success(`Supplier diset ke ${matchedSup.nama} dan barang ditambahkan.`);
      setPendingScanItem(null);
      searchRef.current?.clearInput();
    },
    [
      loadSupplierItems,
      searchRef,
      selectedGudangId,
      setPendingScanItem,
      setSelectedSupplier,
      setSupplierModalOpen,
    ],
  );

  return (
    <ErrorBoundary>
      <AmbientLayout>
        <RoleGuard
          roles={['kepala_gudang', 'kepala_cabang', 'finance']}
          loadingFallback={<PageLoadingSpinner message="Memeriksa hak akses..." />}
          fallback={
            <div className="flex min-h-[50vh] items-center justify-center p-6 text-center">
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Anda tidak memiliki akses ke halaman Retur Pembelian.
              </p>
            </div>
          }
        >
          <div className="flex min-h-[calc(100vh-2rem)] flex-col lg:h-[calc(100vh-2rem)]">
            <ReturnHeaderControls
              onBack={() => navigateBackOrDashboard(router, '/dashboard')}
              selectedSupplier={selectedSupplier}
              onClearSupplierOrPrompt={handleClearSupplierOrPrompt}
              warehouses={warehouses}
              selectedGudangId={selectedGudangId}
              selectedGudangNama={selectedGudangNama}
              canSwitchGudang={canSwitchGudang}
              onGudangChange={handleGudangChange}
              tanggal={tanggal}
              onTanggalChange={setTanggal}
              error={error}
              onDismissError={() => setError(null)}
              searchRef={searchRef}
              onItemSelected={handleItemSelectedFromSearch}
              onSelectAggregatedItem={handleSelectAggregatedItem}
              onSearchError={(msg) => setError(msg)}
              aggregatedItems={aggregatedItems}
              loadingItems={loadingItems}
              suppliers={suppliers}
              onSelectSupplier={handleSelectSupplier}
            />

            <ReturnCartSection
              loadingItems={loadingItems}
              selectedSupplier={selectedSupplier}
              activeCartItems={activeCartItems}
              totalReturnQty={totalReturnQty}
              totalReturnAmount={totalReturnAmount}
              expandedRows={expandedRows}
              onToggleExpand={handleToggleExpand}
              onAlasanChange={handleAlasanChange}
              onSetAllAlasan={handleSetAllAlasan}
              onQtyChange={handleQtyChange}
              onSetMaxQty={handleSetMaxQty}
              onRemoveItem={handleRemoveItem}
              metodeKompensasi={metodeKompensasi}
              onMetodeKompensasiChange={setMetodeKompensasi}
              refundReceived={refundReceived}
              onRefundReceivedChange={setRefundReceived}
              note={note}
              onNoteChange={setNote}
              submitting={submitState.submitting}
              onOpenResetConfirm={() => setShowResetConfirm(true)}
              onPrepareSubmit={submitState.handlePrepareSubmit}
            />

            <ReturnModals
              supplierModalOpen={supplierModalOpen}
              pendingScanItem={pendingScanItem}
              supplierOptions={supplierOptions}
              suppliers={suppliers}
              selectedGudangId={selectedGudangId}
              onCloseSupplierModal={() => {
                setSupplierModalOpen(false);
                setPendingScanItem(null);
              }}
              onPickScannedSupplier={handlePickScannedSupplier}
              showResetConfirm={showResetConfirm}
              onCloseResetConfirm={() => setShowResetConfirm(false)}
              onConfirmReset={handleConfirmReset}
              showPreview={submitState.showPreview}
              previewData={submitState.previewData}
              error={error}
              submitting={submitState.submitting}
              onClosePreview={() => submitState.setShowPreview(false)}
              onConfirmSubmit={submitState.handleConfirmSubmit}
              successModalData={submitState.successModalData}
              pdfError={submitState.pdfError}
              exportingPdf={submitState.exportingPdf}
              onExportPdf={submitState.handleExportPdf}
              onCloseSuccess={() => submitState.setSuccessModalData(null)}
              onNavigateHistory={() => router.push('/transactions/history?type=retur_pembelian')}
            />
          </div>
        </RoleGuard>
      </AmbientLayout>
    </ErrorBoundary>
  );
}
