'use client';

import { useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  returnApi,
  METODE_KOMPENSASI_LABEL_MAP,
  STATUS_KOMPENSASI_META,
  normalizeMetodeKompensasi,
  type StatusKompensasi,
} from '@/lib/api/return';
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
import { useAuthStore, useIsAdmin } from '@/lib/auth';
import { useRowPrefetch } from '@/hooks/useRowPrefetch';
import { queryKeys } from '@/lib/queryKeys';
import { TransactionHistoryTable } from './TransactionHistoryTable';

interface ReturRecord {
  id: string;
  tanggal: string;
  supplier_nama?: string | null;
  gudang?: { id?: string; nama?: string } | null;
  metode_kompensasi?: string | null;
  status_kompensasi?: StatusKompensasi | null;
  nominal_kompensasi?: number | null;
  nominal_terpakai?: number | null;
  total: number;
  created_at: string;
  note?: string | null;
  items?: Array<{ nama_barang?: string; harga_final: number; qty: number }>;
}

interface RiwayatReturPembelianTabProps {
  search: string;
  startDate: string;
  endDate: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  gudangId?: string;
}

type StatusFilter = 'all' | 'active' | 'settled' | 'rejected';

function getStatusBadgeClass(tone: 'info' | 'warning' | 'success' | 'danger' | 'default') {
  switch (tone) {
    case 'warning':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    case 'info':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300';
    case 'success':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'danger':
      return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
    default:
      return 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300';
  }
}

export function RiwayatReturPembelianTab({
  search,
  startDate,
  endDate,
  sortBy,
  sortDir,
  gudangId,
}: RiwayatReturPembelianTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<ReturRecord | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const isAdminUser = useIsAdmin();
  const hasAnyRole = useAuthStore((state) => state.hasAnyRole);
  const canAccess =
    isAdminUser || hasAnyRole(['admin', 'finance', 'kepala_cabang', 'kepala_gudang']);
  const queryClient = useQueryClient();

  const prefetchReturn = useCallback(
    (id: string) => {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.transactions.returnDetail('pembelian_return', id),
        queryFn: async () => {
          const res = await returnApi.getReturnDetail(id);
          if (res.error) throw new Error(res.error.message);
          return res.data;
        },
        staleTime: 2 * 60 * 1000,
      });
    },
    [queryClient],
  );
  const { getRowPrefetchProps } = useRowPrefetch(prefetchReturn);

  if (!canAccess) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <p className="text-neutral-500 dark:text-neutral-400">
          Anda tidak memiliki akses ke halaman ini.
        </p>
      </div>
    );
  }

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

  const renderCompensationBadge = (record: ReturRecord) => {
    const metode = normalizeMetodeKompensasi(record.metode_kompensasi);
    const status = (record.status_kompensasi || 'SELESAI') as StatusKompensasi;
    const meta = STATUS_KOMPENSASI_META[status] || STATUS_KOMPENSASI_META.SELESAI;
    const nominal = Number(record.nominal_kompensasi ?? record.total ?? 0);
    const terpakai = Number(record.nominal_terpakai ?? 0);
    const sisa = Math.max(0, nominal - terpakai);

    return (
      <div className="flex flex-col items-start gap-1 lg:items-end">
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${getStatusBadgeClass(meta.tone)}`}
        >
          {meta.label}
          {metode === 'potong_nota' &&
          (status === 'BELUM_DIPAKAI' || status === 'SEBAGIAN') &&
          sisa > 0
            ? ` • Sisa ${formatCurrency(sisa)}`
            : ''}
        </span>
        <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
          {METODE_KOMPENSASI_LABEL_MAP[metode]}
        </span>
      </div>
    );
  };

  const renderMobileCard = (record: ReturRecord) => (
    <div
      key={record.id}
      role="button"
      tabIndex={0}
      onClick={(e) => {
        if (shouldIgnoreRowActivation(e)) return;
        handleViewDetail(record);
      }}
      onKeyDown={getInteractiveRowKeyDown(() => handleViewDetail(record))}
      className={`rounded-2xl border border-neutral-100 bg-white p-3.5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900 ${INTERACTIVE_CARD_CLASSES}`}
    >
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="mb-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            {formatDateTime(record.created_at || record.tanggal)}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <p className={`font-mono text-xs font-bold text-neutral-900 dark:text-white ${INTERACTIVE_TITLE_CLASSES}`}>
              RET-{record.id.slice(0, 8).toUpperCase()}
            </p>
            {record.supplier_nama && (
              <span className="truncate text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                • {record.supplier_nama}
              </span>
            )}
          </div>
        </div>
        <div className="p-1">
          <RowChevronHint showLabel={false} size={20} />
        </div>
      </div>

      <div className="mt-2.5 flex items-end justify-between gap-2 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
        {renderCompensationBadge(record)}
        <div className="shrink-0 text-right">
          <p className="text-[11px] text-neutral-500">Total Retur</p>
          <p
            className={`text-sm font-bold tabular-nums ${
              record.status_kompensasi === 'DITOLAK'
                ? 'text-neutral-400 line-through dark:text-neutral-500'
                : 'text-accent-rose-600 dark:text-accent-rose-400'
            }`}
          >
            {formatCurrency(record.total)}
          </p>
        </div>
      </div>
    </div>
  );

  const renderTableHeader = () => (
    <tr>
      <th className="w-14 px-4 py-4 text-left text-xs font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
        #
      </th>
      <th className="px-4 py-4 text-left text-xs font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
        No. Retur &amp; Supplier
      </th>
      <th className="px-4 py-4 text-left text-xs font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
        Tanggal &amp; Waktu
      </th>
      <th className="px-4 py-4 text-right text-xs font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
        Total Nominal
      </th>
      <th className="px-4 py-4 text-right text-xs font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400">
        Kompensasi &amp; Status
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
      <td className="px-4 py-3.5 text-sm text-neutral-600 tabular-nums dark:text-neutral-400">
        {pageOffset + index + 1}
      </td>
      <td className="px-4 py-3.5">
        <p className={`font-mono text-sm font-bold text-neutral-900 dark:text-neutral-100 ${INTERACTIVE_TITLE_CLASSES}`}>
          RET-{record.id.slice(0, 8).toUpperCase()}
        </p>
        <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
          {record.supplier_nama || '-'}
          {record.gudang?.nama ? ` • ${record.gudang.nama}` : ''}
        </p>
      </td>
      <td className="px-4 py-3.5 text-sm text-neutral-600 tabular-nums dark:text-neutral-400">
        {formatDateTime(record.created_at || record.tanggal)}
      </td>
      <td
        className={`px-4 py-3.5 text-right text-sm font-bold tabular-nums ${
          record.status_kompensasi === 'DITOLAK'
            ? 'text-neutral-400 line-through dark:text-neutral-500'
            : 'text-accent-rose-600 dark:text-accent-rose-400'
        }`}
      >
        {formatCurrency(record.total)}
      </td>
      <td className="px-4 py-3.5 text-right">
        <div className="flex items-center justify-end gap-2">
          {renderCompensationBadge(record)}
          <RowChevronHint label="Detail" />
        </div>
      </td>
    </tr>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { value: 'all', label: 'Semua Status' },
            { value: 'active', label: 'Aktif / Belum Selesai' },
            { value: 'settled', label: 'Selesai' },
            { value: 'rejected', label: 'Ditolak' },
          ] as const
        ).map((pill) => (
          <button
            key={pill.value}
            type="button"
            onClick={() => setStatusFilter(pill.value)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              statusFilter === pill.value
                ? 'bg-brand-600 text-white shadow-xs'
                : 'border border-neutral-200 bg-white/80 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-900/70 dark:text-neutral-300'
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      <TransactionHistoryTable<ReturRecord>
        key={statusFilter}
        fetchFn={(opts) => returnApi.getAllPembelianReturns({ ...opts, statusFilter })}
        queryKeyPrefix={['retur_pembelian', statusFilter]}
        search={search}
        startDate={startDate}
        endDate={endDate}
        gudangId={gudangId}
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
        transactionType="pembelian_return"
        initialData={selectedRecord}
      />
    </div>
  );
}
