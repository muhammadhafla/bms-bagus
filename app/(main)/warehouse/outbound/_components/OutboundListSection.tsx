'use client';

import React, { useMemo } from 'react';
import { IconAlertCircle, IconRefresh, IconBuildingWarehouse, IconCalendar } from '@tabler/icons-react';
import {
  Card,
  CardTitle,
  DataTable,
  type Column,
  Button,
  EmptyState,
  ModernPagination,
  RowChevronHint,
} from '@/components/ui';
import { PengeluaranGudang } from '@/types/warehouse';
import { formatCurrency, formatDateWIB } from '@/lib/utils';
import { renderOutboundStatusBadge, renderOutboundTipeBadge } from './OutboundStatusBadge';

interface OutboundListSectionProps {
  outbounds: PengeluaranGudang[];
  isLoading: boolean;
  isError: boolean;
  errorMessage: string;
  onRetry: () => void;
  canApproveDoc: (doc: PengeluaranGudang) => boolean;
  isSupervisorOrAdmin: boolean;
  activeFilterCount: number;
  page: number;
  totalPages: number;
  totalCount: number;
  limit: number;
  onPageChange: (page: number) => void;
  onOpenDetail: (doc: PengeluaranGudang) => void;
  onResetFilters: () => void;
  onOpenCreate: () => void;
}

export function OutboundListSection({
  outbounds,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  canApproveDoc,
  isSupervisorOrAdmin,
  activeFilterCount,
  page,
  totalPages,
  totalCount,
  limit,
  onPageChange,
  onOpenDetail,
  onResetFilters,
  onOpenCreate,
}: OutboundListSectionProps) {
  const columns: Column<PengeluaranGudang>[] = useMemo(
    () => [
      {
        key: 'nomor_dokumen',
        header: 'Dokumen',
        render: (row) => (
          <div className="min-w-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetail(row);
              }}
              className="text-brand-600 hover:underline focus-visible:ring-brand-500 rounded text-left text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none dark:text-brand-400"
            >
              {row.nomor_dokumen}
            </button>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
              <span>
                {formatDateWIB(row.tanggal, { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
              {row.created_by_profile?.nama && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[140px]">{row.created_by_profile.nama}</span>
                </>
              )}
            </div>
          </div>
        ),
      },
      {
        key: 'gudang',
        header: 'Lokasi Gudang',
        render: (row) => (
          <div className="text-xs">
            <span className="block font-semibold text-neutral-800 dark:text-neutral-200">
              {row.gudang?.nama || '-'}
            </span>
            {row.gudang?.kode_gudang && (
              <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                {row.gudang.kode_gudang}
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'tipe',
        header: 'Kategori',
        render: (row) => renderOutboundTipeBadge(row.tipe),
      },
      {
        key: 'status',
        header: 'Status',
        render: (row) => renderOutboundStatusBadge(row.status),
      },
      {
        key: 'items',
        header: 'Muatan / Nilai HPP',
        align: 'right',
        render: (row) => (
          <div className="text-xs tabular-nums">
            <span className="block font-semibold text-neutral-900 dark:text-white">
              {row.total_qty ?? 0} unit ({row.total_items ?? 0} jenis)
            </span>
            <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
              {formatCurrency(row.total_nominal ?? 0)}
            </span>
          </div>
        ),
      },
      {
        key: 'actions',
        header: 'Aksi',
        align: 'right',
        render: (row) =>
          canApproveDoc(row) ? (
            <Button
              size="sm"
              variant="secondary"
              className="whitespace-nowrap"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetail(row);
              }}
            >
              Tinjau &amp; Approve
            </Button>
          ) : (
            <RowChevronHint label="Detail" />
          ),
      },
    ],
    [canApproveDoc, onOpenDetail],
  );

  if (isError) {
    return (
      <Card padding="lg">
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
            <IconAlertCircle size={24} aria-hidden="true" />
          </div>
          <h3 className="text-base font-bold text-neutral-900 dark:text-white">
            Gagal Memuat Data Pengeluaran
          </h3>
          <p className="mt-1 max-w-md text-xs text-neutral-500 dark:text-neutral-400">
            {errorMessage}
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            leftIcon={<IconRefresh size={15} aria-hidden="true" />}
            onClick={onRetry}
          >
            Coba Lagi
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-neutral-100 px-4 py-3.5 sm:px-5 dark:border-neutral-800">
        <div>
          <CardTitle className="text-sm font-bold sm:text-base">
            Riwayat Pengeluaran Non-Penjualan
          </CardTitle>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            Total {totalCount} dokumen ditemukan
          </p>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={outbounds}
        keyField="id"
        loading={isLoading}
        className="rounded-none border-0"
        caption="Daftar riwayat pengeluaran khusus dan waste gudang"
        onRowClick={onOpenDetail}
        mobileRender={(row) => (
          <div className="space-y-2.5 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-brand-600 truncate text-sm font-bold dark:text-brand-400">
                  {row.nomor_dokumen}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <IconCalendar size={12} aria-hidden="true" />
                  <span>
                    {formatDateWIB(row.tanggal, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                  {row.created_by_profile?.nama && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{row.created_by_profile.nama}</span>
                    </>
                  )}
                </div>
              </div>
              {renderOutboundStatusBadge(row.status)}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
                <IconBuildingWarehouse size={14} className="text-neutral-400" aria-hidden="true" />
                <span className="font-medium">{row.gudang?.nama || '-'}</span>
              </div>
              {renderOutboundTipeBadge(row.tipe)}
            </div>

            <div className="flex items-center justify-between border-t border-neutral-100 pt-2 text-xs dark:border-neutral-800">
              <div className="tabular-nums">
                <span className="font-semibold text-neutral-900 dark:text-white">
                  {row.total_qty ?? 0} unit ({row.total_items ?? 0} jenis)
                </span>
                <span className="ml-2 font-mono text-neutral-500 dark:text-neutral-400">
                  {formatCurrency(row.total_nominal ?? 0)}
                </span>
              </div>

              {canApproveDoc(row) ? (
                <Button
                  size="sm"
                  variant="secondary"
                  className="text-xs whitespace-nowrap"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDetail(row);
                  }}
                >
                  Tinjau
                </Button>
              ) : (
                <RowChevronHint label="Detail" showLabel={false} />
              )}
            </div>
          </div>
        )}
        emptyState={
          <EmptyState
            size="compact"
            title={
              activeFilterCount > 0
                ? 'Tidak ada dokumen yang cocok'
                : 'Belum ada pengeluaran gudang'
            }
            description={
              activeFilterCount > 0
                ? 'Coba ubah kata kunci pencarian, kategori, atau rentang tanggal.'
                : 'Catat barang rusak, kadaluarsa, sampel, atau pemakaian internal pertama Anda.'
            }
            action={
              activeFilterCount > 0
                ? {
                    label: 'Reset Filter',
                    variant: 'secondary',
                    onClick: onResetFilters,
                  }
                : {
                    label: isSupervisorOrAdmin ? 'Catat Pengeluaran' : 'Ajukan Pengeluaran',
                    variant: 'primary',
                    onClick: onOpenCreate,
                  }
            }
          />
        }
      />

      {totalPages > 1 && (
        <ModernPagination
          page={page}
          totalPages={totalPages}
          total={totalCount}
          limit={limit}
          onPageChange={onPageChange}
          className="rounded-none border-x-0 border-b-0"
        />
      )}
    </Card>
  );
}
