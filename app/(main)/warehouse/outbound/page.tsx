'use client';

import React, { useRef, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { IconArrowDown } from '@tabler/icons-react';
import { AmbientLayout, PageLoadingSpinner, Spinner } from '@/components/ui';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useWarehouseOutbounds } from './_hooks/useWarehouseOutbounds';
import { OutboundHeaderSection } from './_components/OutboundHeaderSection';
import { OutboundSummaryStrip } from './_components/OutboundSummaryStrip';
import { OutboundListSection } from './_components/OutboundListSection';
import { OutboundFilterPanel } from './_components/OutboundFilterPanel';

const PullToRefresh = dynamic(() => import('react-simple-pull-to-refresh'), { ssr: false });
const CreateOutboundPanel = dynamic(
  () => import('./_components/CreateOutboundPanel'),
  { ssr: false },
);
const OutboundDetailPanel = dynamic(
  () => import('./_components/OutboundDetailPanel'),
  { ssr: false },
);

export default function WarehouseOutboundPage() {
  return (
    <Suspense
      fallback={
        <PageLoadingSpinner
          fullPage={false}
          message="Memuat data pengeluaran gudang..."
        />
      }
    >
      <WarehouseOutboundContent />
    </Suspense>
  );
}

function WarehouseOutboundContent() {
  const isMobile = useMediaQuery('(max-width: 1023px)');
  const limit = isMobile ? 15 : 20;
  const searchInputRef = useRef<HTMLInputElement>(null);

  const state = useWarehouseOutbounds({ limit, searchInputRef });

  const pageContent = (
    <AmbientLayout>
      <div className="flex flex-col gap-4 sm:gap-5">
        <OutboundHeaderSection
          isSupervisorOrAdmin={state.isSupervisorOrAdmin}
          onOpenCreate={state.handleOpenCreate}
          searchInputRef={searchInputRef}
          search={state.search}
          onSearchChange={state.setSearch}
          isRestrictedBranchUser={state.isRestrictedBranchUser}
          userAssignedWarehouse={state.userAssignedWarehouse}
          warehouses={state.warehouses}
          selectedGudangId={state.selectedGudangId}
          onSelectGudang={(val) => {
            state.setSelectedGudangId(val);
            state.setPage(1);
          }}
          selectedWarehouseObj={state.selectedWarehouseObj}
          selectedTipe={state.selectedTipe}
          onSelectTipe={(val) => {
            state.setSelectedTipe(val);
            state.setPage(1);
          }}
          activeTab={state.activeTab}
          onTabChange={(tab) => {
            state.setActiveTab(tab);
            state.setPage(1);
          }}
          counts={state.summary?.counts}
          startDate={state.startDate}
          endDate={state.endDate}
          onClearDates={() => {
            state.setStartDate('');
            state.setEndDate('');
            state.setDateFilterPreset('all');
            state.setPage(1);
          }}
          activeFilterCount={state.activeFilterCount}
          onOpenFilter={() => state.setIsFilterOpen(true)}
          onResetFilters={state.handleResetFilters}
        />

        <OutboundSummaryStrip
          summary={state.summary}
          isLoading={state.isSummaryLoading}
          isError={state.isSummaryError}
          onRetry={() => void state.refetchSummary()}
          onClickDraft={() => {
            state.setActiveTab('DRAFT');
            state.setPage(1);
          }}
          onClickApproved={() => {
            state.setActiveTab('APPROVED');
            state.setPage(1);
          }}
        />

        <OutboundListSection
          outbounds={state.outbounds}
          isLoading={state.isListLoading}
          isError={state.isListError}
          errorMessage={state.listErrorMessage}
          onRetry={() => void state.refetchList()}
          canApproveDoc={state.canApproveDoc}
          isSupervisorOrAdmin={state.isSupervisorOrAdmin}
          activeFilterCount={state.activeFilterCount}
          page={state.page}
          totalPages={state.totalPages}
          totalCount={state.totalCount}
          limit={limit}
          onPageChange={state.setPage}
          onOpenDetail={state.handleOpenDetail}
          onResetFilters={state.handleResetFilters}
          onOpenCreate={state.handleOpenCreate}
        />

        <OutboundFilterPanel
          isOpen={state.isFilterOpen}
          onClose={() => state.setIsFilterOpen(false)}
          activeTab={state.activeTab}
          onTabChange={state.setActiveTab}
          isRestrictedBranchUser={state.isRestrictedBranchUser}
          userAssignedWarehouse={state.userAssignedWarehouse}
          warehouses={state.warehouses}
          selectedGudangId={state.selectedGudangId}
          onSelectGudang={state.setSelectedGudangId}
          selectedTipe={state.selectedTipe}
          onSelectTipe={state.setSelectedTipe}
          dateFilterPreset={state.dateFilterPreset}
          onApplyDatePreset={state.applyDatePreset}
          startDate={state.startDate}
          endDate={state.endDate}
          onStartDateChange={(val) => {
            state.setStartDate(val);
            state.setDateFilterPreset('custom');
          }}
          onEndDateChange={(val) => {
            state.setEndDate(val);
            state.setDateFilterPreset('custom');
          }}
          onResetFilters={state.handleResetFilters}
          onApply={() => {
            state.setPage(1);
            state.setIsFilterOpen(false);
          }}
        />

        {state.isCreateOpen && (
          <CreateOutboundPanel
            isOpen={state.isCreateOpen}
            onForceClose={state.forceCloseCreate}
            isSupervisorOrAdmin={state.isSupervisorOrAdmin}
            isRestrictedBranchUser={state.isRestrictedBranchUser}
            userAssignedWarehouse={state.userAssignedWarehouse}
            warehouses={state.warehouses}
            formGudangId={state.formGudangId}
            onChangeGudang={state.setSelectedFormGudangId}
            formTipe={state.formTipe}
            onChangeTipe={state.setFormTipe}
            formCatatan={state.formCatatan}
            onChangeCatatan={state.setFormCatatan}
            cartItems={state.cartItems}
            onAddItem={state.handleAddItemToCart}
            onRemoveItem={state.handleRemoveCartItem}
            onUpdateQty={state.handleUpdateCartQty}
            onUpdateAlasan={state.handleUpdateCartAlasan}
            onClearCart={() => state.setCartItems([])}
            onSubmit={async (opts) => {
              await state.submitMutation.mutateAsync(opts);
            }}
            isSubmitting={state.submitMutation.isPending}
          />
        )}

        {state.selectedDoc && (
          <OutboundDetailPanel
            doc={state.selectedDoc}
            onClose={state.handleCloseDetail}
            canApprove={state.canApproveDoc(state.selectedDoc)}
            currentStockMap={state.currentStockMap}
            isCurrentStockLoading={state.isCurrentStockLoading}
            showRejectInput={state.showRejectInput}
            setShowRejectInput={state.setShowRejectInput}
            rejectNote={state.rejectNote}
            setRejectNote={state.setRejectNote}
            rejectError={state.rejectError}
            setRejectError={state.setRejectError}
            onApprove={async (docId) => {
              await state.approveMutation.mutateAsync(docId);
            }}
            onReject={async (payload) => {
              await state.rejectMutation.mutateAsync(payload);
            }}
            isApproveLoading={state.approveMutation.isPending}
            isRejectLoading={state.rejectMutation.isPending}
          />
        )}
      </div>
    </AmbientLayout>
  );

  return (
    <ErrorBoundary>
      <PullToRefresh
        onRefresh={state.handleManualRefresh}
        pullingContent={
          <div className="flex items-center justify-center py-4 text-neutral-400">
            <IconArrowDown className="h-5 w-5 animate-bounce" aria-hidden="true" />
          </div>
        }
        refreshingContent={
          <div className="flex items-center justify-center py-4">
            <Spinner size="sm" />
          </div>
        }
      >
        {pageContent}
      </PullToRefresh>
    </ErrorBoundary>
  );
}
