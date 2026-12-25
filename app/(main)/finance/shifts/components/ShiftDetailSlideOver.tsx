'use client';

import { useState, useCallback } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  IconAlertCircle,
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconInfoCircle,
  IconPrinter,
  IconReceipt,
  IconReportAnalytics,
  IconWallet,
} from '@tabler/icons-react';
import {
  Badge,
  Button,
  ModernPagination,
  SlideOver,
  Tabs,
  Tooltip,
} from '@/components/ui';
import { kasApi, penjualanApi, shiftsApi } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { formatCurrency, formatDateTimeWIB } from '@/lib/utils';
import {
  formatShiftDuration,
  formatShiftWaText,
  getCloseReasonLabel,
  isAutoClosedShift,
  isLegacyShift,
  parseReportSnapshot,
} from '@/lib/utils/shiftReport';
import { getTypeBadge } from '@/app/(main)/finance/cash-flow/components/utils';
import {
  DifferenceDisplay,
  PlatformBadge,
  SaleStatusBadge,
  ShiftStatusBadges,
} from './shiftBadges';
import { PrintableZReport } from './PrintableZReport';

interface ShiftDetailSlideOverProps {
  shiftId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenTransaction: (penjualanId: string) => void;
}

const DRILLDOWN_LIMIT = 15;

export function ShiftDetailSlideOver({
  shiftId,
  isOpen,
  onClose,
  onOpenTransaction,
}: ShiftDetailSlideOverProps) {
  return (
    <SlideOver
      isOpen={isOpen}
      onClose={onClose}
      title="Detail Laporan Tutup Kasir"
      size="xl"
      hideOnPrint
    >
      {shiftId ? (
        <ShiftDetailContent
          key={shiftId}
          shiftId={shiftId}
          isOpen={isOpen}
          onOpenTransaction={onOpenTransaction}
        />
      ) : null}
    </SlideOver>
  );
}

function ShiftDetailContent({
  shiftId,
  isOpen,
  onOpenTransaction,
}: {
  shiftId: string;
  isOpen: boolean;
  onOpenTransaction: (penjualanId: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<'summary' | 'transactions' | 'kas'>(
    'summary',
  );
  const [txPage, setTxPage] = useState(1);
  const [kasPage, setKasPage] = useState(1);

  const {
    data: detailRes,
    isLoading: isLoadingDetail,
    isError: isErrorDetail,
  } = useQuery({
    queryKey: queryKeys.shifts.detail(shiftId),
    queryFn: () => shiftsApi.getById(shiftId),
    enabled: isOpen && !!shiftId,
    staleTime: 60 * 1000,
  });

  const shift = detailRes?.data?.shift ?? null;
  const legacyParsed = detailRes?.data?.legacyParsed ?? null;

  const { data: ledgerRes, isLoading: isLoadingLedger } = useQuery({
    queryKey: queryKeys.shifts.ledger(shiftId),
    queryFn: () => shiftsApi.getLedgerEntries(shiftId),
    enabled: isOpen && !!shiftId && !!shift,
    staleTime: 60 * 1000,
  });

  const ledgerTotals = ledgerRes?.data ?? null;

  // Lazy fetch tab 2 (Daftar Transaksi)
  const { data: txRes, isLoading: isLoadingTx } = useQuery({
    queryKey: queryKeys.shifts.transactions(shiftId, txPage),
    queryFn: () =>
      penjualanApi.getAll({
        shiftId,
        limit: DRILLDOWN_LIMIT,
        offset: (txPage - 1) * DRILLDOWN_LIMIT,
        sortBy: 'created_at',
        sortDir: 'desc',
      }),
    enabled: isOpen && !!shiftId && activeTab === 'transactions',
    staleTime: 60 * 1000,
  });

  // Lazy fetch tab 3 (Mutasi Kas)
  const { data: kasRes, isLoading: isLoadingKas } = useQuery({
    queryKey: queryKeys.shifts.kasLog(shiftId, kasPage),
    queryFn: () =>
      kasApi.getPaginated({
        shiftId,
        page: kasPage,
        limit: DRILLDOWN_LIMIT,
        sortBy: 'created_at',
        sortDir: 'desc',
      }),
    enabled: isOpen && !!shiftId && activeTab === 'kas',
    staleTime: 60 * 1000,
  });

  const handleCopyWa = useCallback(async () => {
    if (!shift) return;
    const text = formatShiftWaText(shift, legacyParsed);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      toast.success('Ringkasan Z-Report berhasil disalin');
    } catch {
      toast.error('Gagal menyalin ringkasan ke clipboard');
    }
  }, [shift, legacyParsed]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  if (isLoadingDetail) {
    return (
      <div className="space-y-4 py-4">
        <div className="h-10 w-full animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-28 w-full animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-800" />
        <div className="h-44 w-full animate-pulse rounded-2xl bg-neutral-100 dark:bg-neutral-800" />
      </div>
    );
  }

  if (isErrorDetail || detailRes?.error || !shift) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center dark:border-rose-900/50 dark:bg-rose-950/30">
        <IconAlertCircle className="mx-auto mb-2 h-8 w-8 text-rose-500" />
        <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">
          {detailRes?.error?.message || 'Data shift tidak ditemukan atau tidak memiliki akses.'}
        </p>
      </div>
    );
  }

  const autoClosed = isAutoClosedShift(shift);
  const legacy = isLegacyShift(shift);
  const snapshot = parseReportSnapshot(shift.report_snapshot);

  const expectedCash = shift.expected_cash ?? legacyParsed?.expectedCash ?? null;
  const actualCash = shift.actual_cash ?? legacyParsed?.actualCash ?? null;
  const retainedCash = shift.retained_cash ?? legacyParsed?.retainedCash ?? null;
  const closingCash = shift.closing_cash ?? legacyParsed?.closingCash ?? null;

  const netSalesSnapshot =
    shift.total_cash_sales != null || shift.total_non_cash_sales != null
      ? (shift.total_cash_sales || 0) + (shift.total_non_cash_sales || 0)
      : null;

  const renderReconcileRow = (
    label: string,
    expected: number | null,
    ledger: { nominal: number; rowCount: number } | undefined,
    tooltipText: string,
  ) => {
    const isShiftOpen = shift.status === 'OPEN';
    const ledgerAmount = ledger?.nominal ?? 0;
    const rowCount = ledger?.rowCount ?? 0;

    let statusBadge: React.ReactNode;
    if (isLoadingLedger) {
      statusBadge = <span className="text-xs text-neutral-400">Memuat...</span>;
    } else if (isShiftOpen) {
      statusBadge = <Badge variant="warning" size="sm">Menunggu Tutup Shift</Badge>;
    } else if (expected == null) {
      statusBadge = (
        <Badge variant="default" size="sm">
          {rowCount > 0 ? formatCurrency(ledgerAmount) : 'Snapshot -'}
        </Badge>
      );
    } else if (rowCount === 0 && expected === 0) {
      statusBadge = (
        <Badge variant="success" size="sm" icon={<IconCheck size={12} />}>
          Cocok (Rp 0)
        </Badge>
      );
    } else if (rowCount === 0 && expected > 0) {
      statusBadge = (
        <Badge variant="danger" size="sm">
          Belum tercatat
        </Badge>
      );
    } else if (Math.abs(ledgerAmount - expected) < 1) {
      statusBadge = (
        <Badge variant="success" size="sm" icon={<IconCheck size={12} />}>
          Cocok
        </Badge>
      );
    } else {
      const delta = ledgerAmount - expected;
      statusBadge = (
        <Badge variant="warning" size="sm">
          Selisih {delta > 0 ? '+' : '-'}
          {formatCurrency(Math.abs(delta))}
        </Badge>
      );
    }

    return (
      <div className="space-y-1 py-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            <span className="font-semibold text-neutral-800 dark:text-neutral-200">
              {label}
            </span>
            <Tooltip content={tooltipText} position="top" usePortal>
              <button
                type="button"
                aria-label={`Info ${label}`}
                className="shrink-0 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
              >
                <IconInfoCircle size={14} />
              </button>
            </Tooltip>
          </div>
          <div className="shrink-0">{statusBadge}</div>
        </div>
        <p className="text-[11px] leading-relaxed text-neutral-500 tabular-nums dark:text-neutral-400">
          Snapshot: {expected != null ? formatCurrency(expected) : '-'} · Buku Besar:{' '}
          {rowCount > 0 ? `${formatCurrency(ledgerAmount)} (${rowCount} baris)` : 'Rp 0'}
        </p>
      </div>
    );
  };

  const infoRow = (label: string, value: React.ReactNode, bold = false) => (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="min-w-0 text-neutral-500 dark:text-neutral-400">{label}</span>
      <span
        className={`shrink-0 text-right tabular-nums ${bold ? 'font-bold text-neutral-900 dark:text-white' : 'font-medium text-neutral-800 dark:text-neutral-200'}`}
      >
        {value}
      </span>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <PrintableZReport
        shift={shift}
        legacyParsed={legacyParsed}
        ledgerTotals={ledgerTotals}
      />

      {/* Action Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800 dark:bg-neutral-900/60">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-bold text-neutral-900 dark:text-white">
              {shift.kasir_name || '-'}
            </span>
            <ShiftStatusBadges shift={shift} />
            <PlatformBadge platform={shift.platform} />
          </div>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            {shift.gudang_name || 'Tanpa outlet'}
            {shift.device_name ? ` · ${shift.device_name}` : ''}
            {snapshot?.app_version ? ` · v${snapshot.app_version}` : ''}
          </p>
        </div>
        {/* Mobile: Salin WA jadi aksi utama (50/50) */}
        <div className="grid grid-cols-2 gap-2 sm:hidden">
          <Button
            variant="primary"
            size="sm"
            onClick={handleCopyWa}
            leftIcon={<IconCopy size={15} />}
          >
            Salin WA
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handlePrint}
            leftIcon={<IconPrinter size={15} />}
          >
            Cetak
          </Button>
        </div>
        {/* Desktop: Cetak Z-Report jadi aksi utama */}
        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopyWa}
            leftIcon={<IconCopy size={15} />}
          >
            Salin
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handlePrint}
            leftIcon={<IconPrinter size={15} />}
          >
            Cetak Z-Report
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        activeId={activeTab}
        onChange={(id) =>
          setActiveTab(id as 'summary' | 'transactions' | 'kas')
        }
        items={[
          {
            id: 'summary',
            label: 'Ringkasan',
            icon: <IconReportAnalytics size={16} />,
          },
          {
            id: 'transactions',
            label: 'Transaksi',
            icon: <IconReceipt size={16} />,
            count: txRes?.total,
          },
          {
            id: 'kas',
            label: 'Mutasi Kas',
            icon: <IconWallet size={16} />,
            count: kasRes?.total,
          },
        ]}
      />

      {/* Tab 1: Ringkasan Z-Report */}
      {activeTab === 'summary' && (
        <div className="space-y-4">
          {legacy && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-800 dark:border-indigo-800/60 dark:bg-indigo-950/30 dark:text-indigo-200">
              {legacyParsed
                ? 'Shift ini ditutup sebelum pencatatan ringkasan otomatis. Nilai Saldo Sistem, Fisik, Setoran, dan Laci direkonstruksi dari catatan tutup shift.'
                : 'Shift ini ditutup sebelum pencatatan ringkasan otomatis dan catatan tutup shift tidak ditemukan. Gunakan tab Transaksi & Mutasi Kas untuk pengecekan detail.'}
            </div>
          )}

          {autoClosed && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
              Shift ini ditutup otomatis oleh sistem ({getCloseReasonLabel(shift.close_reason)}).
              Uang fisik, selisih, dan sisa modal laci tidak dihitung dan dikecualikan dari KPI selisih kas.
            </div>
          )}

          {/* Periode */}
          <div className="rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
            <h3 className="mb-2 text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Periode Shift
            </h3>
            {infoRow(
              'Waktu Mulai',
              formatDateTimeWIB(shift.start_time, {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              }),
            )}
            {infoRow(
              'Waktu Tutup',
              shift.end_time
                ? formatDateTimeWIB(shift.end_time, {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Masih Aktif',
            )}
            {infoRow('Durasi', formatShiftDuration(shift.start_time, shift.end_time))}
            {infoRow(
              'Alasan Tutup',
              shift.status === 'OPEN' ? 'OPEN' : getCloseReasonLabel(shift.close_reason),
            )}
          </div>

          {/* Arus Kas & Penjualan */}
          <div className="rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
            <h3 className="mb-2 text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Arus Kas &amp; Penjualan
            </h3>
            {infoRow('Modal Awal', formatCurrency(shift.opening_cash || 0))}
            {infoRow(
              'Kas Masuk Manual',
              shift.total_cash_in != null ? formatCurrency(shift.total_cash_in) : '-',
            )}
            {infoRow(
              'Penjualan Tunai',
              shift.total_cash_sales != null
                ? formatCurrency(shift.total_cash_sales)
                : '-',
            )}
            {infoRow(
              'Penjualan Non-Tunai',
              shift.total_non_cash_sales != null
                ? formatCurrency(shift.total_non_cash_sales)
                : '-',
            )}
            {infoRow(
              'Kas Keluar / Tarik',
              shift.total_cash_out != null
                ? formatCurrency(shift.total_cash_out)
                : '-',
            )}
            {infoRow(
              'Retur Tunai',
              shift.total_returns != null ? formatCurrency(shift.total_returns) : '-',
            )}
            {infoRow(
              'Jumlah Transaksi Sukses',
              shift.total_transactions != null ? `${shift.total_transactions} tx` : '-',
              true,
            )}
          </div>

          {/* Rekonsiliasi Kas Laci */}
          <div className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 dark:border-neutral-800 dark:bg-neutral-900/50">
            <h3 className="mb-2 text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
              Rekonsiliasi Kas Laci
            </h3>
            {infoRow(
              'Saldo Sistem',
              expectedCash != null ? formatCurrency(expectedCash) : '-',
            )}
            {infoRow(
              'Uang Fisik (Hitung Kasir)',
              autoClosed
                ? 'Tidak dihitung'
                : actualCash != null
                  ? formatCurrency(actualCash)
                  : '-',
            )}
            {infoRow('Selisih Kas', <DifferenceDisplay shift={shift} />, true)}
            <div className="my-1.5 border-t border-neutral-200 dark:border-neutral-700" />
            {infoRow(
              'Setor ke Owner',
              closingCash != null ? formatCurrency(closingCash) : '-',
              true,
            )}
            {infoRow(
              'Sisa Modal di Laci',
              autoClosed
                ? '-'
                : retainedCash != null
                  ? formatCurrency(retainedCash)
                  : '-',
            )}
          </div>

          {/* Snapshot Extras */}
          {snapshot && (
            <div className="rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
              <h3 className="mb-2 text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Rincian Tambahan
              </h3>
              {infoRow(
                'Penjualan Kotor',
                formatCurrency(snapshot.gross_sales),
              )}
              {infoRow(
                'Total Diskon',
                formatCurrency(snapshot.total_discount),
              )}
              {infoRow(
                'Nilai Item Complimentary',
                formatCurrency(snapshot.total_complimentary_value),
              )}
              {infoRow(
                'Poin Member Ditukar',
                formatCurrency(snapshot.total_member_points_redeemed),
              )}
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6">
                {[
                  ['Cash', snapshot.counts.cash_tx],
                  ['QRIS', snapshot.counts.qris_tx],
                  ['Split', snapshot.counts.split_tx],
                  ['Retur', snapshot.counts.return_tx],
                  ['Kas In', snapshot.counts.kas_in_count],
                  ['Kas Out', snapshot.counts.kas_out_count],
                ].map(([label, val]) => (
                  <div
                    key={label as string}
                    className="rounded-xl border border-neutral-100 bg-neutral-50 px-2 py-2 dark:border-neutral-800 dark:bg-neutral-900"
                  >
                    <p className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                      {label}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-neutral-900 tabular-nums dark:text-white">
                      {val}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rekonsiliasi 3 Sumber Buku Besar */}
          <div className="rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold tracking-wider text-neutral-500 uppercase dark:text-neutral-400">
                Rekonsiliasi Buku Besar
              </h3>
              <Link
                href="/finance/ledger"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
              >
                Lihat Buku Besar
                <IconExternalLink size={12} />
              </Link>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {renderReconcileRow(
                'Penjualan Shift',
                netSalesSnapshot,
                ledgerTotals?.penjualanShift,
                'Dibandingkan dengan total penjualan bersih (Tunai + Non-Tunai). Pencatatan otomatis buku besar menghitung berdasarkan kasir dan rentang waktu, sehingga selisih jam perangkat atau transaksi susulan dapat memunculkan perbedaan kecil.',
              )}
              {renderReconcileRow(
                'Biaya Operasional',
                shift.total_cash_out ?? null,
                ledgerTotals?.biayaOperasional,
                'Pencatatan otomatis buku besar mengecualikan penarikan gaji, kasbon, atau setoran owner, serta mutasi terkait penggajian.',
              )}
              {renderReconcileRow(
                'Retur Penjualan',
                shift.total_returns ?? null,
                ledgerTotals?.returPenjualan,
                'Perbandingan total retur tunai pada laporan shift dengan entri retur penjualan di Buku Besar (berbasis kasir dan rentang waktu).',
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Daftar Transaksi */}
      {activeTab === 'transactions' && (
        <div className="space-y-3">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Menampilkan transaksi terkini pada shift ini (termasuk perubahan status retur atau void setelah shift ditutup).
          </p>
          {isLoadingTx ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800"
                />
              ))}
            </div>
          ) : !txRes?.data?.length ? (
            <div className="rounded-2xl border border-neutral-200 py-10 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
              Tidak ada transaksi penjualan terhubung ke shift ini.
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              {txRes.data.map((tx: any) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onOpenTransaction(tx.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-neutral-900 dark:text-white">
                      {tx.nomor_struk || tx.id}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      {formatDateTimeWIB(tx.created_at || tx.tanggal)} ·{' '}
                      {tx.payment_method || 'CASH'}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-sm font-bold text-neutral-900 tabular-nums dark:text-white">
                      {formatCurrency(Number(tx.total || 0))}
                    </span>
                    <SaleStatusBadge status={tx.status} />
                  </div>
                </button>
              ))}
            </div>
          )}

          {(txRes?.total || 0) > DRILLDOWN_LIMIT && (
            <div className="overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
              <ModernPagination
                page={txPage}
                totalPages={Math.ceil((txRes?.total || 0) / DRILLDOWN_LIMIT)}
                total={txRes?.total || 0}
                limit={DRILLDOWN_LIMIT}
                onPageChange={setTxPage}
              />
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Mutasi Kas */}
      {activeTab === 'kas' && (
        <div className="space-y-3">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Menampilkan mutasi kas masuk dan keluar pada shift ini.
          </p>
          {isLoadingKas ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-xl bg-neutral-100 dark:bg-neutral-800"
                />
              ))}
            </div>
          ) : !kasRes?.data?.length ? (
            <div className="rounded-2xl border border-neutral-200 py-10 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
              Tidak ada mutasi kas terhubung ke shift ini.
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              {kasRes.data.map((log: any) => (
                <div
                  key={log.id}
                  className="flex items-start justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {getTypeBadge(log.tipe, 'text-[10px] px-2 py-0.5')}
                      {log.kategori && (
                        <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                          {log.kategori}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-300">
                      {log.catatan || '-'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                      {formatDateTimeWIB(log.created_at)} · {log.payment_method || 'CASH'}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-neutral-900 tabular-nums dark:text-white">
                    {formatCurrency(Number(log.jumlah || 0))}
                  </span>
                </div>
              ))}
            </div>
          )}

          {(kasRes?.total || 0) > DRILLDOWN_LIMIT && (
            <div className="overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
              <ModernPagination
                page={kasPage}
                totalPages={Math.ceil((kasRes?.total || 0) / DRILLDOWN_LIMIT)}
                total={kasRes?.total || 0}
                limit={DRILLDOWN_LIMIT}
                onPageChange={setKasPage}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
