'use client';

import { useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { returnApi } from '@/lib/api/return';
import { formatCurrency, formatDateTimeWIB } from '@/lib/utils';
import {
  RowChevronHint,
  INTERACTIVE_ROW_CLASSES,
  INTERACTIVE_CARD_CLASSES,
  INTERACTIVE_TITLE_CLASSES,
  getInteractiveRowKeyDown,
  shouldIgnoreRowActivation,
} from '@/components/ui';
import { ReturnTransactionModal } from '@/components/dashboard/ReturnTransactionModal';
import { useRowPrefetch } from '@/hooks/useRowPrefetch';
import { queryKeys } from '@/lib/queryKeys';
import { TransactionHistoryTable } from './TransactionHistoryTable';

interface ReturRecord {
  id: string;
  tanggal: string;
  total: number;
  created_at: string;
  note?: string | null;
  items?: Array<{ nama_barang?: string; harga_final: number; qty: number }>;
}

interface RiwayatReturPenjualanTabProps {
  search: string;
  startDate: string;
  endDate: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export function RiwayatReturPenjualanTab({
  search,
  startDate,
  endDate,
  sortBy,
  sortDir,
}: RiwayatReturPenjualanTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<ReturRecord | null>(null);
  const queryClient = useQueryClient();

  const prefetchReturn = useCallback(
    (id: string) => {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.transactions.returnDetail('penjualan_return', id),
        queryFn: async () => {
          const res = await returnApi.getPenjualanReturnDetail(id);
          if (res.error) throw new Error(res.error.message);
          return res.data;
        },
        staleTime: 2 * 60 * 1000,
      });
    },
    [queryClient],
  );
  const { getRowPrefetchProps } = useRowPrefetch(prefetchReturn);

  const handleViewDetail = (record: ReturRecord) => {
    setSelectedId(record.id);
    setSelectedRecord(record);
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    setSelectedId(null);
    setSelectedRecord(null);
  };

  const formatDateTime = (dateStr: string) => {
    return formatDateTimeWIB(dateStr, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const renderMobileCard = (record: ReturRecord, index: number) => (
    <div
      key={record.id}
      role="button"
      tabIndex={0}
      onClick={(e) => {
        if (shouldIgnoreRowActivation(e)) return;
        handleViewDetail(record);
      }}
      onKeyDown={getInteractiveRowKeyDown(() => handleViewDetail(record))}
      className={`rounded-2xl border border-neutral-100 bg-white p-3 shadow-sm dark:border-neutral-800 dark:bg-neutral-900 ${INTERACTIVE_CARD_CLASSES}`}
    >
      <div className="mb-3 flex items-start justify-between">
        <div>
          <p className="mb-1 text-xs text-neutral-500">
            {formatDateTime(record.created_at || record.tanggal)}
          </p>
          <div className="flex items-center gap-2">
            <p className={`font-mono font-medium text-neutral-900 dark:text-white ${INTERACTIVE_TITLE_CLASSES}`}>
              {record.id.slice(0, 8)}...
            </p>
            <span className="bg-accent-rose-100 text-accent-rose-700 dark:bg-accent-rose-900/30 dark:text-accent-rose-400 inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold">
              Retur
            </span>
          </div>
        </div>
        <div className="p-1">
          <RowChevronHint showLabel={false} size={20} />
        </div>
      </div>
      <div className="mt-3 flex justify-end border-t border-neutral-100 pt-3 dark:border-neutral-800">
        <div className="text-right">
          <p className="text-xs text-neutral-500">Total Nominal Retur</p>
          <p className="text-accent-rose-600 dark:text-accent-rose-400 font-bold">
            {formatCurrency(record.total)}
          </p>
        </div>
      </div>
    </div>
  );

  const renderTableHeader = () => (
    <tr>
      <th className="w-16 px-5 py-4 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        #
      </th>
      <th className="px-5 py-4 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        ID Retur
      </th>
      <th className="px-5 py-4 text-left text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        Tanggal & Waktu
      </th>
      <th className="px-5 py-4 text-right text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        Total Nominal Retur
      </th>
      <th className="w-40 px-5 py-4 text-center text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        Status
      </th>
    </tr>
  );

  const renderTableRow = (record: ReturRecord, index: number, pageOffset: number) => (
    <tr
      key={record.id}
      tabIndex={0}
      onClick={(e) => {
        if (shouldIgnoreRowActivation(e)) return;
        handleViewDetail(record);
      }}
      onKeyDown={getInteractiveRowKeyDown(() => handleViewDetail(record))}
      {...getRowPrefetchProps(record.id)}
      className={INTERACTIVE_ROW_CLASSES}
    >
      <td className="px-5 py-4 text-sm text-neutral-600 dark:text-neutral-400">
        {pageOffset + index + 1}
      </td>
      <td className={`px-5 py-4 font-mono text-sm font-medium text-neutral-900 dark:text-neutral-100 ${INTERACTIVE_TITLE_CLASSES}`}>
        {record.id.slice(0, 8)}...
      </td>
      <td className="px-5 py-4 text-sm text-neutral-600 dark:text-neutral-400">
        {formatDateTime(record.created_at || record.tanggal)}
      </td>
      <td className="text-accent-rose-600 dark:text-accent-rose-400 px-5 py-4 text-right text-sm font-bold">
        {formatCurrency(record.total)}
      </td>
      <td className="px-5 py-4 text-center">
        <div className="flex items-center justify-center gap-2">
          <span className="bg-accent-rose-100 text-accent-rose-700 dark:bg-accent-rose-900/30 dark:text-accent-rose-400 inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold">
            Retur
          </span>
          <RowChevronHint label="Detail" />
        </div>
      </td>
    </tr>
  );

  return (
    <>
      <TransactionHistoryTable<ReturRecord>
        fetchFn={returnApi.getAllPenjualanReturns}
        queryKeyPrefix={['retur_penjualan']}
        search={search}
        startDate={startDate}
        endDate={endDate}
        sortBy={sortBy}
        sortDir={sortDir}
        renderMobileCard={renderMobileCard}
        renderTableHeader={renderTableHeader}
        renderTableRow={renderTableRow}
      />

      <ReturnTransactionModal
        isOpen={modalOpen}
        onClose={handleCloseModal}
        transactionId={selectedId}
        transactionType="penjualan_return"
        initialData={selectedRecord}
      />
    </>
  );
}
